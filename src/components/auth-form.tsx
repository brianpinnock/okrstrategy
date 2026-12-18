"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";

/** Only same-site paths, so a link can't bounce people to another site after signing in. */
function safeNext(next: string | undefined) {
  return next && /^\/(?![\/\\])/.test(next) ? next : "/dashboard";
}

export function AuthForm({ mode, next }: { mode: "sign-in" | "sign-up"; next?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const signUp = mode === "sign-up";

  // onSubmit (not a form action) so a failed attempt keeps what was typed.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const name = String(formData.get("name") ?? "");
    setError(null);
    startTransition(async () => {
      const result = signUp
        ? await authClient.signUp.email({ email, password, name })
        : await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(result.error.message ?? "Something went wrong. Please try again.");
        return;
      }
      router.push(safeNext(next));
      router.refresh();
    });
  }

  return (
    <Card className="mx-auto w-full max-w-sm">
      <CardHeader>
        <CardTitle>{signUp ? "Create your account" : "Sign in"}</CardTitle>
        <CardDescription>
          {signUp ? "Start setting and tracking your OKRs." : "Welcome back."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* method="post": submitted before the page's script loads, a plain GET
            would put the password in the address bar, history and server logs. */}
        <form method="post" onSubmit={submit} className="grid gap-4">
          {signUp && <Field name="name" label="Name" autoComplete="name" required />}
          <Field name="email" label="Email" type="email" autoComplete="email" required />
          <Field
            name="password"
            label="Password"
            type="password"
            autoComplete={signUp ? "new-password" : "current-password"}
            minLength={signUp ? 10 : undefined}
            required
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? "Please wait…" : signUp ? "Create account" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {signUp ? "Already have an account? " : "New here? "}
            <Link
              href={`${signUp ? "/sign-in" : "/sign-up"}${next ? `?next=${encodeURIComponent(next)}` : ""}`}
              className="underline"
            >
              {signUp ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
