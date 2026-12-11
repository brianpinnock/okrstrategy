import { onePageCsv } from "@/lib/one-page";
import { loadOnePage } from "@/lib/one-page-data";
import { getCurrent } from "@/lib/session";

/** The one-page strategy as a CSV file for spreadsheets. */
export async function GET() {
  const current = await getCurrent();
  if (!current) return new Response("Sign in first", { status: 401 });
  const page = await loadOnePage(current);
  const slug = current.workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
  return new Response(onePageCsv(page), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-strategy-${page.quarter}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
