import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/session";
import { SignOutButton } from "./sign-out-button";

export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/sign-in" className={buttonVariants({ variant: "outline", size: "sm" })}>
        Sign in
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <Link href="/dashboard" className="text-sm font-medium hover:underline">
        Dashboard
      </Link>
      <span className="hidden text-sm text-muted-foreground sm:inline">{user.name}</span>
      <SignOutButton />
    </div>
  );
}
