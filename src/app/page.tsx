import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

const features = [
  {
    title: "Objectives and key results",
    body: "Set clear objectives for the quarter and measure them with numbers, not opinions.",
  },
  {
    title: "Weekly check-ins",
    body: "Update progress and confidence every week, so nothing drifts until the end of the quarter.",
  },
  {
    title: "Yours to run",
    body: "Open source. Run it on a laptop with nothing else to install, or host it for your whole team with Docker.",
  },
];

export default function Home() {
  return (
    <div className="grid gap-12 py-8">
      <section className="grid gap-4 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-balance">
          Strategy and execution in one place
        </h1>
        <p className="mx-auto max-w-xl text-lg text-muted-foreground text-balance">
          OKRStrategy is an open-source platform for setting OKRs, tracking the KPIs behind them
          and checking in every week.
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
            Get started
          </Link>
          <Link href="/dashboard" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Go to dashboard
          </Link>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-xl border bg-background p-5">
            <h2 className="font-medium">{f.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
