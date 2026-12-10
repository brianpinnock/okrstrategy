import { describe, expect, it } from "vitest";
import { confidenceSignal, worstSignal } from "./confidence";

describe("confidenceSignal", () => {
  it("is none without check-ins", () => {
    expect(confidenceSignal([]).status).toBe("none");
  });

  it("flags a drop of two or more points", () => {
    expect(confidenceSignal([8, 6])).toEqual({ status: "falling", latest: 6, change: -2 });
    expect(confidenceSignal([8, 7]).status).toBe("ok");
  });

  it("flags low confidence whatever the trend", () => {
    expect(confidenceSignal([2, 4]).status).toBe("low");
    expect(confidenceSignal([3]).status).toBe("low");
  });

  it("picks the worst signal across key results", () => {
    expect(worstSignal([confidenceSignal([7]), confidenceSignal([9, 6])])).toBe("falling");
    expect(worstSignal([confidenceSignal([7]), confidenceSignal([3])])).toBe("low");
    expect(worstSignal([confidenceSignal([])])).toBe("none");
  });
});
