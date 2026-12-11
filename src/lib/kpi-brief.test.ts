import { describe, expect, it } from "vitest";
import { type BriefKpi, briefInput, parseStoredBrief, resolveBrief, seriesTrend, swapRefs } from "./kpi-brief";

const kpi = (over: Partial<BriefKpi> = {}): BriefKpi => ({
  id: "id-a",
  name: "Gross margin",
  unit: "%",
  direction: "up",
  target: 40,
  threshold: 35,
  frequency: "monthly",
  isEngine: false,
  team: null,
  element: null,
  objectives: [],
  readings: [
    { readOn: "2026-11-01", value: 36, note: "Supplier price rise" },
    { readOn: "2026-10-01", value: 38, note: null },
  ],
  summary: { status: "watch", trend: "worsening", due: false },
  ...over,
});

describe("briefInput", () => {
  it("lists readings oldest first with references and notes", () => {
    const { prompt, refs } = briefInput([kpi(), kpi({ id: "id-b", name: "Churn" })], "2026-12-11");
    expect(refs.get("K1")).toBe("id-a");
    expect(refs.get("K2")).toBe("id-b");
    expect(prompt).toContain("Today: 2026-12-11");
    expect(prompt).toContain("2026-10-01 38%, 2026-11-01 36%");
    expect(prompt).toContain("Recent notes: 2026-11-01: Supplier price rise");
    expect(prompt).toContain("Active objectives moving it: none");
  });

  it("keeps the fingerprint the same when only the date or due flag changes", () => {
    const a = briefInput([kpi()], "2026-12-11");
    const b = briefInput([kpi({ summary: { status: "watch", trend: "worsening", due: true } })], "2027-01-05");
    expect(b.prompt).toContain("A new reading is due.");
    expect(a.fingerprintSource).toBe(b.fingerprintSource);
  });

  it("changes the fingerprint when a reading changes", () => {
    const a = briefInput([kpi()], "2026-12-11");
    const b = briefInput(
      [kpi({ readings: [{ readOn: "2026-12-01", value: 41, note: null }, ...kpi().readings] })],
      "2026-12-11",
    );
    expect(a.fingerprintSource).not.toBe(b.fingerprintSource);
  });
});

describe("resolveBrief", () => {
  it("maps references to ids and drops made-up or repeated ones", () => {
    const refs = new Map([["K1", "id-a"], ["K2", "id-b"]]);
    const brief = resolveBrief(
      {
        headline: " Margin is slipping. ",
        items: [
          { ref: "k1", tone: "watch", note: "Down two months running." },
          { ref: "K9", tone: "good", note: "Invented." },
          { ref: "K1", tone: "good", note: "Repeat." },
        ],
        suggestions: [
          { text: "Ask why prices rose.", ref: "K1" },
          { text: "Agree a review date.", ref: "" },
        ],
      },
      refs,
    );
    expect(brief.headline).toBe("Margin is slipping.");
    expect(brief.items).toEqual([{ kpiId: "id-a", tone: "watch", note: "Down two months running." }]);
    expect(brief.suggestions.map((s) => s.kpiId)).toEqual(["id-a", null]);
    expect(brief.kpiCount).toBe(2);
    expect(parseStoredBrief(JSON.stringify(brief))).toEqual(brief);
    expect(parseStoredBrief("not json")).toBeNull();
  });
});

describe("swapRefs", () => {
  const names = new Map([["K1", "Gross margin"], ["K2", "Churn"]]);
  it("swaps bare references for names and drops bracketed ones", () => {
    expect(swapRefs("K1 is falling while K2 improves.", "K", names)).toBe("“Gross margin” is falling while “Churn” improves.");
    expect(swapRefs("Gross margin (K1) is falling.", "K", names)).toBe("Gross margin is falling.");
    expect(swapRefs("K9 and KPI names stay.", "K", names)).toBe("K9 and KPI names stay.");
  });
});

describe("seriesTrend", () => {
  it("allows for whether lower is better", () => {
    expect(seriesTrend([7.5, 6.1, 3.9], "down")).toBe("improving");
    expect(seriesTrend([36, 41, 44], "up")).toBe("improving");
    expect(seriesTrend([52, 63, 57], "down")).toBe("worsening");
    expect(seriesTrend([1, 2], "up")).toBe("too few readings to call a trend");
  });
});
