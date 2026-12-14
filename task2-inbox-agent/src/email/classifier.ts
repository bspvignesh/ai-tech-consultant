export type EmailCategory = "how-to" | "troubleshooting" | "project" | "refund" | "complaint" | "quote" | "follow-up";

export function classifyEmail(text: string): EmailCategory {
  const value = text.toLowerCase();
  if (/previous|follow[\s-]?up|did you receive|status of|update on .*project|still waiting/.test(value)) return "follow-up";
  if (/refund|cancel|money back|duplicate charge|duplicate payment|chargeback/.test(value)) return "refund";
  if (/quote|price|cost|estimate/.test(value)) return "quote";
  if (/complain|frustrat|unacceptable|broke|lost listings|disappeared|incorrect data|unavailable during|downtime/.test(value)) return "complaint";
  if (/broken|stopped|not working|error|failed|no results|missing|slow|wrong address|wrong location|stuck|loop|not resolving|not arriving|unavailable/.test(value)) return "troubleshooting";
  if (/\b(build|custom|project|feature|booking|redesign|deposit|workflow|analytics|dashboard|affiliate|referral)\b|develop\w*/.test(value) || /add.{0,30}(feature|system|integration)/.test(value)) return "project";
  return "how-to";
}
