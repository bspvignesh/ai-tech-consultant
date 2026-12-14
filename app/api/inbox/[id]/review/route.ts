import { NextResponse } from "next/server";
import {
  consecutiveUneditedApprovals,
  getDraft,
  listEmailHistory,
  saveReview,
} from "../../storage";

export const runtime = "nodejs";

type ReviewRequest = {
  draftId: number;
  outcome: "approved" | "edited" | "rejected" | "escalated";
  finalReply?: string;
  reason?: string;
  reviewer?: string;
};

const protectedCategories = new Set(["refund", "quote", "complaint", "project"]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let input: ReviewRequest;
  try {
    input = await request.json() as ReviewRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!Number.isInteger(input.draftId) || !["approved", "edited", "rejected", "escalated"].includes(input.outcome)) {
    return NextResponse.json({ error: "A valid draftId and review outcome are required." }, { status: 400 });
  }

  const draft = getDraft(input.draftId);
  if (!draft || draft.email_id !== `EM-${id.padStart(3, "0")}`) {
    return NextResponse.json({ error: "Draft was not found for this email." }, { status: 404 });
  }
  const finalReply = input.finalReply || "";
  if (input.outcome === "escalated" && !input.reason?.trim()) {
    input.reason = "Reviewer requested expert assistance.";
  }
  if ((input.outcome === "approved" || input.outcome === "edited") && !finalReply.trim()) {
    return NextResponse.json({ error: "A reply is required before approving." }, { status: 400 });
  }

  const unchanged = input.outcome === "approved"
    && finalReply.trim().replace(/\s+/g, " ") === draft.generated_reply.trim().replace(/\s+/g, " ");
  const outcome = input.outcome === "approved" && !unchanged ? "edited" : input.outcome;
  const reviewId = saveReview({
    draftId: draft.id,
    outcome,
    finalReply,
    reason: input.reason,
    reviewer: input.reviewer || "workspace-reviewer",
    unchanged,
  });
  const consecutiveApprovals = consecutiveUneditedApprovals(draft.category);
  const eligibleForControlledTrial = consecutiveApprovals >= 20 && !protectedCategories.has(draft.category.toLowerCase());

  return NextResponse.json({
    reviewId,
    outcome,
    unchanged,
    consecutiveApprovals,
    eligibleForControlledTrial,
    automaticSendingEnabled: false,
    delivery: "simulated",
    message: "Review recorded. This demo does not send emails.",
    history: listEmailHistory(draft.email_id),
  });
}
