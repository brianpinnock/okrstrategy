import { describe, expect, it } from "vitest";
import {
  type AssumptionConfidence,
  type AssumptionStatus,
  type TripwireWhen,
  assumptionAlerts,
  describeTripwire,
  newSuggestions,
  reviewDue,
  sortAssumptions,
  suggestionInput,
  tripwireProblem,
  tripwireState,
  tripwireTripped,
} from "./assumption";

type A = {
  id: string;
  status: AssumptionStatus;
  confidence: AssumptionConfidence;
  reviewOn: string | null;
  kpiId: string | null;
  tripwireValue: number | null;
  tripwireWhen: TripwireWhen | null;
  createdAt: Date;
  latest?: number | null;
};

let n = 0;
const make = (over: Partial<A> = {}): A => ({
  id: `a${++n}`,
  status: "open",
  confidence: "untested",
  reviewOn: null,
  kpiId: null,
  tripwireValue: null,
  tripwireWhen: null,
  createdAt: new Date(2026, 0, n),
  ...over,
});
const wire = (when: TripwireWhen, value: number, latest: number | null, over: Partial<A> = {}) =>
  make({ kpiId: "k1", tripwireWhen: when, tripwireValue: value, latest, ...over });
const latest = (a: A) => a.latest;

describe("tripwireState", () => {
  it("is none until the KPI, value and direction are all set", () => {
    expect(tripwireState(make(), 10)).toBe("none");
    expect(tripwireState(make({ kpiId: "k1", tripwireValue: 5 }), 10)).toBe("none");
  });

  it("waits for a reading", () => {
    expect(tripwireState(wire("below", 60, null), null)).toBe("no_data");
    expect(tripwireState(wire("below", 60, null), undefined)).toBe("no_data");
  });

  it("goes off below the value when watching for a drop", () => {
    expect(tripwireTripped(wire("below", 60, 57), 57)).toBe(true);
    expect(tripwireTripped(wire("below", 60, 60), 60)).toBe(false);
    expect(tripwireState(wire("below", 60, 61), 61)).toBe("armed");
  });

  it("goes off above the value when watching for a rise", () => {
    expect(tripwireTripped(wire("above", 6, 6.5), 6.5)).toBe(true);
    expect(tripwireTripped(wire("above", 6, 6), 6)).toBe(false);
  });

  it("never goes off on an assumption that is settled", () => {
    expect(tripwireState(wire("below", 60, 57, { status: "confirmed" }), 57)).toBe("armed");
    expect(tripwireTripped(wire("below", 60, 57, { status: "retired" }), 57)).toBe(false);
  });

  it("handles zero as a real value", () => {
    expect(tripwireTripped(wire("above", 0, 1), 1)).toBe(true);
    expect(tripwireTripped(wire("below", 1, 0), 0)).toBe(true);
  });
});

describe("tripwireProblem", () => {
  it("accepts all three or none", () => {
    expect(tripwireProblem({ kpiId: null, tripwireValue: null, tripwireWhen: null })).toBeNull();
    expect(tripwireProblem({ kpiId: "k", tripwireValue: 0, tripwireWhen: "below" })).toBeNull();
  });
  it("flags a half-set tripwire", () => {
    expect(tripwireProblem({ kpiId: "k", tripwireValue: null, tripwireWhen: null })).toMatch(/all three/);
    expect(tripwireProblem({ kpiId: null, tripwireValue: 4, tripwireWhen: "above" })).toMatch(/all three/);
  });
});

describe("reviewDue", () => {
  it("is due on and after the review date, only while open", () => {
    expect(reviewDue(make({ reviewOn: "2026-12-11" }), "2026-12-11")).toBe(true);
    expect(reviewDue(make({ reviewOn: "2026-12-01" }), "2026-12-11")).toBe(true);
    expect(reviewDue(make({ reviewOn: "2026-12-12" }), "2026-12-11")).toBe(false);
    expect(reviewDue(make({ reviewOn: null }), "2026-12-11")).toBe(false);
    expect(reviewDue(make({ reviewOn: "2026-12-01", status: "confirmed" }), "2026-12-11")).toBe(false);
  });
});

describe("sortAssumptions", () => {
  const today = "2026-12-11";
  it("puts tripped first, then due reviews, then shaky, then the rest", () => {
    const holding = make({ confidence: "holding" });
    const untested = make();
    const shaky = make({ confidence: "shaky" });
    const due = make({ reviewOn: "2026-12-01", confidence: "holding" });
    const tripped = wire("below", 60, 57, { confidence: "holding" });
    const sorted = sortAssumptions([holding, untested, shaky, due, tripped], today, latest);
    expect(sorted.map((a) => a.id)).toEqual([tripped.id, due.id, shaky.id, untested.id, holding.id]);
  });

  it("orders the rest by soonest review date, undated last, then oldest", () => {
    const later = make({ reviewOn: "2027-03-01" });
    const sooner = make({ reviewOn: "2027-01-15" });
    const undatedOld = make({ createdAt: new Date(2025, 0, 1) });
    const undatedNew = make({ createdAt: new Date(2026, 5, 1) });
    const sorted = sortAssumptions([undatedNew, later, undatedOld, sooner], today, latest);
    expect(sorted.map((a) => a.id)).toEqual([sooner.id, later.id, undatedOld.id, undatedNew.id]);
  });

  it("does not change the list it was given", () => {
    const list = [make({ confidence: "holding" }), make({ confidence: "shaky" })];
    const before = list.map((a) => a.id);
    sortAssumptions(list, today, latest);
    expect(list.map((a) => a.id)).toEqual(before);
  });
});

describe("assumptionAlerts", () => {
  it("counts tripped, due and shaky open assumptions only", () => {
    const list = [
      wire("below", 60, 57),
      wire("below", 60, 57, { status: "disproved" }),
      make({ reviewOn: "2026-01-01" }),
      make({ confidence: "shaky" }),
      make({ confidence: "disproved" }),
    ];
    const alerts = assumptionAlerts(list, "2026-12-11", latest);
    expect(alerts.tripped).toHaveLength(1);
    expect(alerts.reviewDue).toHaveLength(1);
    expect(alerts.shaky).toHaveLength(2);
  });
});

describe("describeTripwire", () => {
  it("says the tripwire in words with the KPI's unit", () => {
    expect(describeTripwire({ tripwireValue: 60, tripwireWhen: "below" }, { name: "Same-day repairs", unit: "%" })).toBe(
      "Alert when Same-day repairs goes below 60%",
    );
    expect(describeTripwire({ tripwireValue: 150, tripwireWhen: "above" }, { name: "Wait", unit: "days" })).toBe(
      "Alert when Wait goes above 150 days",
    );
  });
  it("is null without a KPI or value", () => {
    expect(describeTripwire({ tripwireValue: null, tripwireWhen: "below" }, { name: "X", unit: null })).toBeNull();
    expect(describeTripwire({ tripwireValue: 1, tripwireWhen: "below" }, null)).toBeNull();
  });
});

describe("suggestions", () => {
  it("writes the strategy and the existing assumptions for Grok", () => {
    const input = suggestionInput("Diagnosis: slow repairs", ["Riders want speed"]);
    expect(input).toContain("Diagnosis: slow repairs");
    expect(input).toContain("- Riders want speed");
    expect(suggestionInput("  ", [])).toBe("No strategy written yet.");
  });

  it("drops repeats of each other and of what is already written", () => {
    const out = newSuggestions(
      [
        { statement: "Riders want speed." },
        { statement: "Mechanics can be hired in time" },
        { statement: "mechanics can be hired in time!" },
        { statement: "  " },
      ],
      ["Riders want speed"],
    );
    expect(out.map((s) => s.statement)).toEqual(["Mechanics can be hired in time"]);
  });

  it("keeps at most six", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ statement: `Assumption number ${i}` }));
    expect(newSuggestions(many, [])).toHaveLength(6);
  });
});
