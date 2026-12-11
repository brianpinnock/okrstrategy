import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "OKRStrategy", template: "%s · OKRStrategy" },
  description: "Open-source OKR and KPI platform: strategy and execution in one place.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-muted/30 print:bg-white">
        <header className="border-b bg-background print:hidden">
          <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between gap-4 px-4">
            <Link href="/" className="shrink-0 font-semibold tracking-tight">
              OKRStrategy
            </Link>
            <Suspense fallback={<div className="h-7 w-20" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 print:max-w-none print:p-0">{children}</main>
        <footer className="border-t bg-background py-4 text-center text-xs text-muted-foreground print:hidden">
          Open source under the Apache 2.0 licence
        </footer>
      </body>
    </html>
  );
}
