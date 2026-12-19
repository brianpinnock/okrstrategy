import { describe, expect, it } from "vitest";
import { planAccountDeletion } from "./account";

describe("planAccountDeletion", () => {
  it("deletes a workspace no one else is in", () => {
    const plan = planAccountDeletion([{ workspaceId: "w1", name: "Mine", others: [] }]);
    expect(plan).toEqual({ deleteWorkspaces: [{ workspaceId: "w1", name: "Mine" }], handOver: [], blocked: [] });
  });

  it("hands a shared workspace's work to the longest-standing other owner", () => {
    const plan = planAccountDeletion([
      {
        workspaceId: "w2",
        name: "Team",
        others: [
          { userId: "m", name: "Max", role: "member" },
          { userId: "a", name: "Ana", role: "owner" },
          { userId: "b", name: "Ben", role: "owner" },
        ],
      },
    ]);
    expect(plan.handOver).toEqual([{ workspaceId: "w2", name: "Team", toUserId: "a", toName: "Ana" }]);
    expect(plan.deleteWorkspaces).toEqual([]);
    expect(plan.blocked).toEqual([]);
  });

  it("waits when the person is the only owner of a shared workspace", () => {
    const plan = planAccountDeletion([
      { workspaceId: "w3", name: "Club", others: [{ userId: "x", name: "Xi", role: "admin" }] },
    ]);
    expect(plan.blocked).toEqual([{ workspaceId: "w3", name: "Club" }]);
    expect(plan.handOver).toEqual([]);
  });
});
