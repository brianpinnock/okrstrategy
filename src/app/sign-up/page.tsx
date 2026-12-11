import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <Suspense fallback={<AuthForm mode="sign-up" />}>
      <WithNext mode="sign-up" searchParams={searchParams} />
    </Suspense>
  );
}

async function WithNext({
  mode,
  searchParams,
}: {
  mode: "sign-in" | "sign-up";
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { next } = await searchParams;
  return <AuthForm mode={mode} next={typeof next === "string" ? next : undefined} />;
}
