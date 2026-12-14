import { NextResponse } from "next/server";
import sampleEmails from "../../../task2-inbox-agent/tests/emails.json";
import { listEmailHistory } from "./storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const senders = ["Sarah Mitchell", "Michael Chen", "Emma Rodriguez", "David Kim", "Olivia Patel", "Noah Wilson"];

export async function GET() {
  const emails = sampleEmails.map((email, index) => {
    const id = `EM-${String(index + 1).padStart(3, "0")}`;
    return {
      ...email,
      id,
      name: senders[index % senders.length],
      time: `Sample ${String(index + 1).padStart(2, "0")}`,
      history: listEmailHistory(id),
    };
  });
  return NextResponse.json({ emails });
}
