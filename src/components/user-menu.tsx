import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getCurrent } from "@/lib/session";
import { SignOutButton } from "./sign-out-button";

export async function UserMenu() {
  const user = await getCurrent();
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
        <Link href="/meeting" className="hover:underline">
          Meeting
        </Link>
        <Link href="/strategy" className="hover:underline">
          Strategy
        </Link>
        <Link href="/kpis" className="hover:underline">
          KPIs
        </Link>
        <Link href="/risks" className="hover:underline">
          Risks
        </Link>
        <Link href="/assumptions" className="hover:underline">
          Assumptions
        </Link>
        <Link href="/decisions" className="hover:underline">
          Decisions
        </Link>
        <Link href="/people" className="hover:underline">
          People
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
        <Link href="/workspace" className="hover:underline sm:hidden">
          Workspace
        </Link>
      </nav>
      <Link
        href="/workspace"
        title={`${user.name} in ${user.workspaceName}`}
        className="hidden max-w-40 truncate text-sm text-muted-foreground hover:underline sm:inline"
      >
        {user.workspaceName}
      </Link>
      <SignOutButton />
    </div>
  );
}
