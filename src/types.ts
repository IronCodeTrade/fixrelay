import type { Fix } from "./fixes.ts";
export interface Ticket { id: string; truthFixId: string; text: string; logs: string; }
export interface Usage { input: number; output: number; }
export interface Decision { fix: Fix | null; confidence: number; reason: string; usage: Usage; }
export interface Reasoner {
  readonly name: string;
  /** Does one of these already-approved fixes solve this ticket? */
  judgeReuse(ticket: Ticket, candidates: Fix[]): Promise<Decision>;
  /** Diagnose from documentation (and, for the specialist, logs). Never propose a fix in `avoid`. */
  diagnose(ticket: Ticket, context: string, opts: { withLogs: boolean; avoid: string[] }): Promise<Decision>;
  draftReply(ticket: Ticket, fix: Fix): Promise<{ text: string; usage: Usage }>;
}
