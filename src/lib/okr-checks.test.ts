import { describe, expect, it } from "vitest";
import { checkDraft } from "./okr-checks";

const kr = (title: string, startValue = 0, targetValue = 10) => ({ title, startValue, targetValue });

describe("checkDraft", () => {
  it("passes a clean draft", () => {
    expect(
      checkDraft({
        title: "Become the go-to partner for mid-size firms",
        keyResults: [kr("Net revenue retention reaches 110%"), kr("New clients signed")],
      }),
    ).toEqual([]);
  });

  it("flags numbers in the objective and too few key results", () => {
    const checks = checkDraft({ title: "Grow revenue by 20%", keyResults: [kr("Revenue")] });
    expect(checks.map((c) => c.target)).toEqual(["objective", "objective"]);
  });

  it("flags tasks, yes/no results and repeats on the right key result", () => {
    const checks = checkDraft({
      title: "Delight our customers",
      keyResults: [kr("Launch the new portal", 0, 1), kr("NPS score"), kr("nps score")],
    });
    expect(checks).toEqual([
      expect.objectContaining({ target: 0, message: expect.stringContaining("task") }),
      expect.objectContaining({ target: 0, message: expect.stringContaining("yes/no") }),
      expect.objectContaining({ target: 2, message: expect.stringContaining("repeats key result 2") }),
    ]);
  });

  it("ignores blank rows and accepts string numbers from forms", () => {
    expect(
      checkDraft({ title: "Delight our customers", keyResults: [kr("A"), { title: "", startValue: "0", targetValue: "1" }, { title: "B", startValue: "5", targetValue: "9" }] }),
    ).toEqual([]);
  });
});
