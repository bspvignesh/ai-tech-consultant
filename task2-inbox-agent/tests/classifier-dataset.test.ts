import { describe, expect, it } from "vitest";
import sampleEmails from "./emails.json";
import { classifyEmail } from "../src/email/classifier";

describe("email classifier on the 50 prepared examples", () => {
  it("matches the expected category for each sample", () => {
    const mismatches = sampleEmails.flatMap(email => {
      const expected = email.category.toLowerCase();
      const actual = classifyEmail(`${email.subject}\n${email.body}`);
      return actual === expected ? [] : [`${email.id}: expected ${expected}, got ${actual}`];
    });

    expect(mismatches).toEqual([]);
  });
});
