import { describe, it, expect } from "vitest";
import { ConsecutiveApprovalTracker, compareDraft } from "../src/feedback/approval";

describe("consecutive approval tracker", () => {
  it("counts only unchanged approvals", () => {
    const tracker = new ConsecutiveApprovalTracker();
    for (let i = 0; i < 19; i++) expect(tracker.record("how-to", "approved", "same", "same")).toBe(i + 1);
    expect(tracker.eligible("how-to")).toBe(false);
    expect(tracker.record("how-to", "approved", "same", "same")).toBe(20);
    expect(tracker.eligible("how-to")).toBe(true);
  });
  it("resets when edited", () => {
    const tracker = new ConsecutiveApprovalTracker();
    tracker.record("how-to", "approved", "same", "same");
    expect(tracker.record("how-to", "edited", "same", "different")).toBe(0);
  });
  it("normalizes whitespace for comparison", () => {
    expect(compareDraft("Hello   there", "Hello there")).toBe(true);
  });
});
