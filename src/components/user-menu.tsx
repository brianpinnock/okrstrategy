import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getCurrent } from "@/lib/session";
import { MainNav } from "./main-nav";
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
    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
      <MainNav />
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
