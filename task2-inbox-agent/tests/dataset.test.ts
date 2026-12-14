import { describe, expect, it } from "vitest";
import emails from "./emails.json";

describe("sample inbox dataset", () => {
  it("contains all 50 PRD example emails across the requested categories", () => {
    expect(emails).toHaveLength(50);
    expect(new Set(emails.map(email => email.category))).toEqual(
      new Set(["How-to", "Troubleshooting", "Project", "Refund", "Complaint", "Quote", "Follow-up"]),
    );
  });
});
