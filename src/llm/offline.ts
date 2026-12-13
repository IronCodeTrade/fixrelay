// Deterministic, zero-cost reasoner. It builds exactly the prompt a real LLM would receive (so token counts are
// comparable across modes) and decides with transparent keyword matching. Swap in OpenAICompatibleReasoner for a real model.
import { coverage, estimateTokens, keywords } from "../text.ts";
import { parseKbSections } from "../fixes.ts";
import type { Fix } from "../fixes.ts";
import type { Decision, Reasoner, Ticket } from "../types.ts";
import { diagPrompt, judgePrompt, replyPrompt } from "./prompts.ts";

export const REUSE_THRESHOLD = 0.3;
export const DIAG_THRESHOLD = 0.3;

export class OfflineReasoner implements Reasoner {
  readonly name = "offline-deterministic";

  async judgeReuse(t: Ticket, candidates: Fix[]): Promise<Decision> {
    const prompt = judgePrompt(t, candidates);
    const q = keywords(t.text);
    let best: Fix | null = null, bestScore = 0;
    for (const c of candidates) {
      const s = coverage(q, keywords(c.symptoms.split("|")[0]));
      if (s > bestScore) { bestScore = s; best = c; }
    }
    const ok = best !== null && bestScore >= REUSE_THRESHOLD;
    const answer = JSON.stringify({ fixId: ok ? best!.fixId : null, confidence: +bestScore.toFixed(2), reason: ok ? `symptoms match approved fix ${best!.fixId}` : "no approved fix matches" });
    return { fix: ok ? best : null, confidence: bestScore, reason: answer, usage: { input: estimateTokens(prompt), output: estimateTokens(answer) } };
  }

  async diagnose(t: Ticket, context: string, opts: { withLogs: boolean; avoid: string[] }): Promise<Decision> {
    const prompt = diagPrompt(t, context, opts.withLogs, opts.avoid);
    const q = keywords(t.text + (opts.withLogs ? " " + t.logs.replace(/_/g, " ") : ""));
    let best: Fix | null = null, bestScore = 0;
    for (const s of parseKbSections(context)) {
      if (opts.avoid.includes(s.fixId)) continue;
      const sc = coverage(q, keywords(s.symptoms));
      if (sc > bestScore) { bestScore = sc; best = s; }
    }
    const ok = best !== null && bestScore >= DIAG_THRESHOLD;
    const answer = JSON.stringify({ fixId: ok ? best!.fixId : null, confidence: +bestScore.toFixed(2), reason: ok ? `documented symptoms of ${best!.fixId} match` : "no documented fix matches" });
    return { fix: ok ? best : null, confidence: bestScore, reason: answer, usage: { input: estimateTokens(prompt), output: estimateTokens(answer) } };
  }

  async draftReply(t: Ticket, f: Fix): Promise<{ text: string; usage: { input: number; output: number } }> {
    const prompt = replyPrompt(t, f);
    const text = `Hi, thanks for reporting this. We know this issue (${f.title}). Here is how to fix it: ${f.fix} If anything is still unclear, just reply to this message.`;
    return { text, usage: { input: estimateTokens(prompt), output: estimateTokens(text) } };
  }
}
