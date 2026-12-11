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
    <div className="flex min-w-0 items-center gap-3">
      <nav className="flex items-center gap-3 overflow-x-auto whitespace-nowrap text-sm font-medium">
        <Link href="/dashboard" className="hover:underline">
          Dashboard
        </Link>
        <Link href="/week" className="hover:underline">
          This week
        </Link>
        <Link href="/strategy" className="hover:underline">
          Strategy
        </Link>
        <Link href="/kpis" className="hover:underline">
          KPIs
        </Link>
        <Link href="/review" className="hover:underline">
          Review
        </Link>
        <Link href="/candidates" className="hover:underline">
          Candidates
        </Link>
        <Link href="/not-doing" className="hover:underline">
          Not doing
        </Link>
      </nav>
      <span className="hidden text-sm text-muted-foreground sm:inline">{user.name}</span>
      <SignOutButton />
    </div>
  );
}
