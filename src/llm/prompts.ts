import type { Fix } from "../fixes.ts";
import type { Ticket } from "../types.ts";

export const JUDGE_SYSTEM = "You are a tier-1 support agent. Below are fixes that a human lead has already approved. Decide whether one of them solves the new ticket. Answer JSON: {\"fixId\": string|null, \"confidence\": 0..1, \"reason\": string}. Only choose a fix whose symptoms clearly match.";
export const DIAG_SYSTEM = "You are a support engineer. Using ONLY the documentation (and logs, if given) below, find the documented fix for the ticket. Answer JSON: {\"fixId\": string|null, \"confidence\": 0..1, \"reason\": string}. Use null when no documented fix matches. Never pick a fixId from the AVOID list.";
export const REPLY_SYSTEM = "You are a friendly support agent. Write a short reply (max 90 words) that tells the customer exactly what to do, based on the approved fix.";

export function fixBlock(f: Fix): string {
  return `FixID: ${f.fixId}\nIssue: ${f.title}\nSymptoms: ${f.symptoms}\nFix: ${f.fix}`;
}
export function judgePrompt(t: Ticket, c: Fix[]): string {
  return `${JUDGE_SYSTEM}\n\nAPPROVED FIXES:\n${c.map(fixBlock).join("\n---\n")}\n\nNEW TICKET ${t.id}:\n${t.text}`;
}
export function diagPrompt(t: Ticket, context: string, withLogs: boolean, avoid: string[]): string {
  return `${DIAG_SYSTEM}\n\nDOCUMENTATION:\n${context}\n\nAVOID: ${avoid.join(", ") || "none"}\n\nTICKET ${t.id}:\n${t.text}${withLogs ? "\n\nLOGS:\n" + t.logs : ""}`;
}
export function replyPrompt(t: Ticket, f: Fix): string {
  return `${REPLY_SYSTEM}\n\nAPPROVED FIX:\n${fixBlock(f)}\n\nTICKET:\n${t.text}`;
}
