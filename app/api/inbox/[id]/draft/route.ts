import { NextResponse } from "next/server";
import sampleEmails from "../../../../../task2-inbox-agent/tests/emails.json";
import { draftEmail, PROMPT_VERSION } from "../../../../../task2-inbox-agent/src/drafting/draft";
import { queryKnowledge } from "../../../../../task2-inbox-agent/src/knowledge-client/client";
import { listEmailHistory, saveDraft } from "../../storage";

export const runtime = "nodejs";

const senders = ["Sarah Mitchell", "Michael Chen", "Emma Rodriguez", "David Kim", "Olivia Patel", "Noah Wilson"];

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const index = Number(id) - 1;
  const email = sampleEmails[index];
  if (!email || !Number.isInteger(index)) {
    return NextResponse.json({ error: "Sample email was not found." }, { status: 404 });
  }

  const emailId = `EM-${String(index + 1).padStart(3, "0")}`;
  const customerName = senders[index % senders.length].split(" ")[0];
  try {
    const knowledgeBaseUrl = process.env.KNOWLEDGE_API_URL
      || process.env.NEXT_PUBLIC_KNOWLEDGE_API_URL
      || "http://127.0.0.1:8004";
    const knowledge = await queryKnowledge(email.body, knowledgeBaseUrl);
    const generated = await draftEmail(email.body, knowledge);
    const suggestedReply = generated.suggestedReply.replaceAll("{{firstName}}", customerName);
    const draftId = saveDraft({
      email_id: emailId,
      category: email.category,
      summary: generated.summary,
      generated_reply: suggestedReply,
      sources_json: JSON.stringify(generated.evidence),
      model: generated.model,
      prompt_version: PROMPT_VERSION,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({
      draftId,
      emailId,
      ...generated,
      suggestedReply,
      evidence: generated.evidence,
      warning: generated.warning || knowledge.warning || null,
      history: listEmailHistory(emailId),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Draft generation failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
