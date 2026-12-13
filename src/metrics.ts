import type { Mode, TicketResult } from "./pipeline.ts";

export interface Agg { tickets: number; tokens: number; tokensPerTicket: number; llmCalls: number; toolCalls: number; mekoCallsPerTicket: number; stepsPerTicket: number; modeledMinutes: number; humanMinutes: number; humanEscalations: number; humanReviews: number; accuracy: number; }
export interface ModeSummary { mode: Mode; all: Agg; firstTime: Agg; repeat: Agg; reused: number; crossAgentReuse: number; }

export function aggregate(rs: TicketResult[]): Agg {
  const n = rs.length || 1;
  const sum = (f: (r: TicketResult) => number) => rs.reduce((a, r) => a + f(r), 0);
  const tokens = sum((r) => r.tokensIn + r.tokensOut);
  return {
    tickets: rs.length, tokens, tokensPerTicket: Math.round(tokens / n), llmCalls: sum((r) => r.llmCalls), toolCalls: sum((r) => r.toolCalls),
    // Work steps = LLM calls + non-Meko tool calls + human touches. Meko calls are reported separately.
    stepsPerTicket: +(sum((r) => r.llmCalls + (r.toolCalls - (r.mekoCalls ?? 0)) + r.humanReviews + r.humanEscalations) / n).toFixed(1),
    mekoCallsPerTicket: +(sum((r) => r.mekoCalls ?? 0) / n).toFixed(1),
    modeledMinutes: +((sum((r) => r.modeledSeconds) / 60) + sum((r) => r.humanMinutes)).toFixed(1),
    humanMinutes: sum((r) => r.humanMinutes), humanEscalations: sum((r) => r.humanEscalations), humanReviews: sum((r) => r.humanReviews),
    accuracy: +(sum((r) => (r.correct ? 1 : 0)) / n).toFixed(3),
  };
}

export function summarize(mode: Mode, rs: TicketResult[]): ModeSummary {
  return { mode, all: aggregate(rs), firstTime: aggregate(rs.filter((r) => r.firstSeen)), repeat: aggregate(rs.filter((r) => !r.firstSeen)),
    reused: rs.filter((r) => r.path === "reused").length,
    crossAgentReuse: rs.filter((r) => r.path === "reused" && r.reused?.learnedBy && r.reused.learnedBy !== r.agent).length };
}

export function markdownTable(s: ModeSummary[]): string {
  const rows = [
    "| Mode | Tokens total | Tokens / ticket | Repeat-ticket tokens | Work steps / ticket | Repeat-ticket work steps | Meko calls / ticket | Human escalations | Human minutes | Handling time (modeled, min) | Reused fixes (cross-agent) | Accuracy |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const m of s) rows.push(`| ${m.mode} | ${m.all.tokens.toLocaleString("en-US")} | ${m.all.tokensPerTicket} | ${m.repeat.tokensPerTicket} | ${m.all.stepsPerTicket} | ${m.repeat.stepsPerTicket} | ${m.all.mekoCallsPerTicket} | ${m.all.humanEscalations} | ${m.all.humanMinutes} | ${m.all.modeledMinutes} | ${m.reused} (${m.crossAgentReuse}) | ${(m.all.accuracy * 100).toFixed(0)}% |`);
  return rows.join("\n");
}

export function firstVsRepeat(m: ModeSummary): string {
  const f = m.firstTime, r = m.repeat;
  return [`| ${m.mode} | First-time (n=${f.tickets}) | Repeat (n=${r.tickets}) |`, "|---|---:|---:|",
    `| Tokens / ticket | ${f.tokensPerTicket} | ${r.tokensPerTicket} |`, `| Work steps / ticket | ${f.stepsPerTicket} | ${r.stepsPerTicket} |`,
    `| Modeled minutes / ticket | ${(f.modeledMinutes / (f.tickets || 1)).toFixed(1)} | ${(r.modeledMinutes / (r.tickets || 1)).toFixed(1)} |`].join("\n");
}
