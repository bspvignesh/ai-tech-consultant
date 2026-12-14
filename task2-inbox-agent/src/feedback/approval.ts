export type ApprovalOutcome = "approved" | "edited" | "rejected";

export function compareDraft(generated: string, sent: string) {
  const normalize = (text: string) => text.trim().replace(/\s+/g, " ");
  return normalize(generated) === normalize(sent);
}

export class ConsecutiveApprovalTracker {
  private counts = new Map<string, number>();
  record(category: string, outcome: ApprovalOutcome, generated: string, sent: string) {
    if (outcome !== "approved" || !compareDraft(generated, sent)) {
      this.counts.set(category, 0);
      return 0;
    }
    const count = (this.counts.get(category) ?? 0) + 1;
    this.counts.set(category, count);
    return count;
  }
  eligible(category: string) { return (this.counts.get(category) ?? 0) >= 20; }
}
