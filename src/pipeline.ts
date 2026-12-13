// FixRelay pipeline: triage -> tier-1 agents -> specialist -> human expert, with a human review gate.
// The same agents run in three memory modes so the benefit of Meko shared memory can be measured on equal terms.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { APPROVED_PREFIX, REJECTED_PREFIX, fixToMemoryText, parseKbSections, parseMemoryFix } from "./fixes.ts";
import type { Fix } from "./fixes.ts";
import type { ContextLayer } from "./meko/context.ts";
import { coverage, keywords } from "./text.ts";
import type { Reasoner, Ticket, Usage } from "./types.ts";

export type Mode = "no-memory" | "silo" | "meko";
export const MODES: Mode[] = ["no-memory", "silo", "meko"];
export const TIER1 = ["tier1-ava", "tier1-ben", "tier1-chen"];
export const SPECIALIST = "specialist-sam";
export const TRIAGE = "triage-tia";
export const LEAD = "human:lead-maria";
/** Meko relevance score above which a memory hit counts as a strong match (observed: relevant 0.6-0.9, unrelated < 0.45). */
export const STRONG_MATCH = 0.5;

/** Modeled cost of each step, so modes compare on the same scale. Meko calls use their measured latency instead. */
export const COST = { llmBaseSec: 1.0, llmSecPer1kIn: 0.4, llmSecPerOut: 0.02, toolSec: 0.3, humanReviewMin: 2, humanExpertMin: 20 };

export interface Step { agent: string; action: string; detail: string; tokens?: number; ms?: number; }
export interface TicketResult {
  ticketId: string; text: string; agent: string; mode: Mode; firstSeen: boolean;
  path: "reused" | "tier1-kb" | "specialist" | "human"; finalFixId: string; correct: boolean;
  tokensIn: number; tokensOut: number; llmCalls: number; toolCalls: number; mekoCalls: number; humanReviews: number; humanEscalations: number;
  modeledSeconds: number; humanMinutes: number; reused?: { fixId: string; learnedBy?: string; firstTicket?: string; memoryId?: string; via: "memory" | "knowledge" | "private" };
  reply: string; trace: Step[];
}
export interface HumanFix { title: string; symptoms: string; fix: string; expert: string; }
export interface Reviewer { review(t: Ticket, fix: Fix, proposedBy: string): Promise<{ approved: boolean; by: string; note: string }>; }

/** Benchmark reviewer: plays the human lead, approving only the correct fix (ground-truth labels). */
export class ScriptedReviewer implements Reviewer {
  async review(t: Ticket, fix: Fix) {
    const ok = fix.fixId === t.truthFixId;
    return { approved: ok, by: LEAD, note: ok ? "matches the confirmed root cause" : `rejected: ${fix.fixId} does not explain this ticket` };
  }
}

export interface Dataset { tickets: Ticket[]; kbFiles: string[]; kbText: string; kbFixes: Fix[]; humans: Record<string, HumanFix>; }
export function loadDataset(dir: string): Dataset {
  const tickets: Ticket[] = JSON.parse(readFileSync(join(dir, "tickets.json"), "utf8"));
  const kbDir = join(dir, "kb");
  const kbFiles = readdirSync(kbDir).filter((f) => f.endsWith(".md")).sort().map((f) => join(kbDir, f));
  const kbText = kbFiles.map((f) => readFileSync(f, "utf8")).join("\n\n");
  return { tickets, kbFiles, kbText, kbFixes: parseKbSections(kbText), humans: JSON.parse(readFileSync(join(dir, "human-experts.json"), "utf8")) };
}

class Tracker {
  r: TicketResult;
  constructor(t: Ticket, agent: string, mode: Mode, firstSeen: boolean) {
    this.r = { ticketId: t.id, text: t.text, agent, mode, firstSeen, path: "human", finalFixId: "", correct: false, tokensIn: 0, tokensOut: 0,
      llmCalls: 0, toolCalls: 0, mekoCalls: 0, humanReviews: 0, humanEscalations: 0, modeledSeconds: 0, humanMinutes: 0, reply: "", trace: [] };
  }
  llm(agent: string, action: string, u: Usage, detail: string) {
    this.r.tokensIn += u.input; this.r.tokensOut += u.output; this.r.llmCalls++;
    this.r.modeledSeconds += COST.llmBaseSec + (u.input / 1000) * COST.llmSecPer1kIn + u.output * COST.llmSecPerOut;
    this.r.trace.push({ agent, action, detail, tokens: u.input + u.output });
  }
  tool(agent: string, action: string, detail: string, ms?: number) {
    this.r.toolCalls++; if (action.startsWith("meko.")) this.r.mekoCalls++;
    this.r.modeledSeconds += ms !== undefined ? ms / 1000 : COST.toolSec;
    this.r.trace.push({ agent, action, detail, ms: ms !== undefined ? Math.round(ms) : undefined });
  }
  human(agent: string, action: string, minutes: number, detail: string) {
    this.r.humanMinutes += minutes; this.r.trace.push({ agent, action, detail });
    if (action === "review") this.r.humanReviews++; else this.r.humanEscalations++;
  }
}

/** What differs between modes: where approved fixes and documentation come from, and where learning goes. */
interface MemoryBackend {
  begin(t: Ticket, agent: string, tr: Tracker): Promise<void>;
  findApproved(t: Ticket, agent: string, tr: Tracker): Promise<Fix[]>;
  rejectedFor(t: Ticket, agent: string, tr: Tracker): Promise<string[]>;
  docsFor(t: Ticket, agent: string, withLogs: boolean, tr: Tracker): Promise<string>;
  storeApproved(t: Ticket, fix: Fix, agent: string, tr: Tracker): Promise<void>;
  storeRejected(t: Ticket, fix: Fix, agent: string, tr: Tracker): Promise<void>;
  recordReuse(t: Ticket, fix: Fix, agent: string, tr: Tracker): Promise<void>;
  end(t: Ticket, tr: Tracker): Promise<void>;
}

class NoMemory implements MemoryBackend {
  protected ds: Dataset;
  constructor(ds: Dataset) { this.ds = ds; }
  async begin() {}
  async findApproved(): Promise<Fix[]> { return []; }
  async rejectedFor(): Promise<string[]> { return []; }
  async docsFor(_t: Ticket, _a: string, withLogs: boolean, tr: Tracker): Promise<string> {
    // The usual way: the whole knowledge base (and, for the specialist, the full hand-off transcript) goes into the prompt.
    const handoff = withLogs ? "\n\nHAND-OFF TRANSCRIPT:\n" + tr.r.trace.map((s) => `[${s.agent}] ${s.action}: ${s.detail}`).join("\n") : "";
    return this.ds.kbText + handoff;
  }
  async storeApproved() {}
  async storeRejected() {}
  async recordReuse() {}
  async end() {}
}

/** Each agent keeps its own private notes: learning stays in a silo. */
class SiloMemory extends NoMemory {
  notes = new Map<string, Fix[]>();
  async findApproved(_t: Ticket, agent: string): Promise<Fix[]> { return this.notes.get(agent) ?? []; }
  async storeApproved(t: Ticket, fix: Fix, _solver: string, tr: Tracker) {
    const owner = tr.r.agent; const list = this.notes.get(owner) ?? [];
    if (!list.some((f) => f.fixId === fix.fixId)) list.push({ ...fix, learnedBy: owner, firstTicket: t.id });
    this.notes.set(owner, list);
  }
}

export interface LedgerEntry { fixId: string; title: string; memoryId: string; learnedBy: string; approvedBy: string; firstTicket: string; source: string; artifactHash?: string; reuses: { ticket: string; agent: string }[]; promoted: boolean; }

/** Meko: one shared support datapack (knowledge + approved fixes) and a separate review datapack for rejected proposals. */
export class MekoMemory implements MemoryBackend {
  ledger = new Map<string, LedgerEntry>();
  rejected: { fixId: string; ticket: string; memoryId: string }[] = [];
  promotions: { fixId: string; memoryId: string; afterTicket: string }[] = [];
  supportDp = ""; reviewDp = ""; reviewConv = ""; conv = "";
  private ctx: ContextLayer; private ds: Dataset; private runId: string; private promoteAfter: number;
  constructor(ctx: ContextLayer, ds: Dataset, runId: string, promoteAfter = 2) { this.ctx = ctx; this.ds = ds; this.runId = runId; this.promoteAfter = promoteAfter; }

  async setup(log: (s: string) => void) {
    this.supportDp = await this.ctx.ensureDatapack(`fixrelay-support-${this.runId}`);
    this.reviewDp = await this.ctx.ensureDatapack(`fixrelay-review-${this.runId}`);
    const kbConv = await this.ctx.createConversation(this.supportDp, "kb-loader", "Knowledge base load", `${this.runId}-kb`);
    for (const f of this.ds.kbFiles) { await this.ctx.uploadFile(this.supportDp, kbConv, f); log(`  knowledge base: uploaded ${f.split("/").pop()}`); }
    this.reviewConv = await this.ctx.createConversation(this.reviewDp, LEAD, "Review queue", `${this.runId}-review`);
  }

  async begin(t: Ticket, agent: string, tr: Tracker) {
    const t0 = performance.now();
    this.conv = await this.ctx.createConversation(this.supportDp, TRIAGE, `${t.id}: ${t.text.slice(0, 60)}`, `${this.runId}-${t.id}`, { ticket: t.id, assigned_to: agent });
    tr.tool(TRIAGE, "meko.conversation_create", `ticket thread ${t.id} -> ${agent}`, performance.now() - t0);
  }

  async findApproved(t: Ticket, _agent: string, tr: Tracker): Promise<Fix[]> {
    const t0 = performance.now();
    const res = await this.ctx.search(this.supportDp, this.conv, TRIAGE, t.text, 5);
    const out = new Map<string, Fix>();
    let best = 0;
    for (const m of res.memory) {
      const f = parseMemoryFix(m.text);
      if (f?.status === "approved" && !out.has(f.fixId)) { out.set(f.fixId, { ...f, memoryId: m.id }); best = Math.max(best, m.score); }
    }
    for (const k of res.knowledge) {
      const f = k.text.includes(APPROVED_PREFIX) ? parseMemoryFix(k.text.slice(k.text.indexOf(APPROVED_PREFIX))) : null;
      if (f?.status === "approved" && !out.has(f.fixId)) out.set(f.fixId, { ...f, memoryId: k.memoryId, source: "kb" });
    }
    tr.tool(TRIAGE, "meko.context_search", `memory=${res.memory.length} knowledge=${res.knowledge.length} -> ${out.size} approved fix(es): ${[...out.keys()].join(", ") || "none"}`, performance.now() - t0);
    for (const k of res.knowledge) if (k.text.includes(APPROVED_PREFIX)) best = Math.max(best, k.score);
    if (best < STRONG_MATCH && this.ledger.size > 0) {
      // Meko's guidance: a weak or empty memory bucket is not proof that nothing is stored, so confirm with memory_search.
      const t1 = performance.now();
      const mem = await this.ctx.searchMemory(this.supportDp, this.conv, TRIAGE, t.text, 3);
      for (const m of mem) {
        const f = parseMemoryFix(m.text);
        if (f?.status === "approved" && !out.has(f.fixId)) out.set(f.fixId, { ...f, memoryId: m.id });
      }
      tr.tool(TRIAGE, "meko.memory_search", `confirm: ${out.size} approved fix(es): ${[...out.keys()].join(", ") || "none"}`, performance.now() - t1);
      if (this.promotions.length) {
        // Promoted fixes live in shared knowledge (Learnings), so check there too.
        const t2 = performance.now();
        const kn = await this.ctx.searchKnowledge(this.supportDp, this.conv, TRIAGE, t.text, 3);
        for (const k of kn) {
          const f = k.text.includes(APPROVED_PREFIX) ? parseMemoryFix(k.text.slice(k.text.indexOf(APPROVED_PREFIX))) : null;
          if (f?.status === "approved" && !out.has(f.fixId)) out.set(f.fixId, { ...f, memoryId: k.memoryId, source: "kb" });
        }
        tr.tool(TRIAGE, "meko.knowledgebase_search", `confirm in Learnings: ${out.size} approved fix(es)`, performance.now() - t2);
      }
    }
    return [...out.values()];
  }

  async rejectedFor(t: Ticket, agent: string, tr: Tracker): Promise<string[]> {
    const t0 = performance.now();
    const res = await this.ctx.search(this.reviewDp, this.reviewConv, agent, t.text, 5);
    const q = keywords(t.text);
    const ids = new Set<string>();
    for (const m of res.memory) {
      const f = parseMemoryFix(m.text);
      if (f?.status === "rejected" && coverage(q, keywords(f.symptoms.split("|")[1] ?? f.symptoms)) >= 0.3) ids.add(f.fixId);
    }
    tr.tool(agent, "meko.context_search(review)", `rejected proposals for similar tickets: ${[...ids].join(", ") || "none"}`, performance.now() - t0);
    return [...ids];
  }

  async docsFor(t: Ticket, agent: string, withLogs: boolean, tr: Tracker): Promise<string> {
    const t0 = performance.now();
    const hits = await this.ctx.searchKnowledge(this.supportDp, this.conv, agent, withLogs ? `${t.text} ${t.logs}` : t.text, 3);
    const docs = hits.filter((h) => h.source !== "memory" && !h.text.includes(APPROVED_PREFIX));
    tr.tool(agent, "meko.knowledgebase_search", `${docs.length} relevant chunk(s)`, performance.now() - t0);
    return docs.map((h) => h.text).join("\n\n---\n\n");
  }

  async storeApproved(t: Ticket, fix: Fix, agent: string, tr: Tracker) {
    if (this.ledger.has(fix.fixId)) { tr.r.trace.push({ agent, action: "dedupe", detail: `${fix.fixId} is already in shared memory; not stored twice` }); return; }
    let t0 = performance.now();
    const report = [`# Resolution report ${t.id}`, `Ticket: ${t.text}`, `Logs: ${t.logs}`, `Approved fix: ${fix.fixId} (${fix.title})`, fix.fix, "", "## Trace",
      ...tr.r.trace.map((s) => `- [${s.agent}] ${s.action}: ${s.detail}`)].join("\n");
    const hash = await this.ctx.putArtifact(this.supportDp, this.conv, agent, `resolution-${t.id}.md`, report, "text/markdown");
    tr.tool(agent, "meko.artifact_put", `resolution-${t.id}.md (${hash.slice(0, 12)}...)`, performance.now() - t0);
    const learned: Fix = { ...fix, approvedBy: fix.approvedBy ?? LEAD, firstTicket: t.id, learnedBy: agent };
    t0 = performance.now();
    const id = await this.ctx.addMemory(this.supportDp, this.conv, agent, fixToMemoryText(learned, t.text),
      { kind: "approved_fix", fix_id: fix.fixId, ticket: t.id, approved_by: learned.approvedBy, artifact_hash: hash, source: fix.source });
    tr.tool(agent, "meko.memory_add", `APPROVED FIX ${fix.fixId} saved to shared memory (${id.slice(0, 8)})`, performance.now() - t0);
    this.ledger.set(fix.fixId, { fixId: fix.fixId, title: fix.title, memoryId: id, learnedBy: agent, approvedBy: learned.approvedBy!, firstTicket: t.id, source: fix.source, artifactHash: hash, reuses: [], promoted: false });
  }

  async storeRejected(t: Ticket, fix: Fix, agent: string, tr: Tracker) {
    const t0 = performance.now();
    const id = await this.ctx.addMemory(this.reviewDp, this.reviewConv, agent, fixToMemoryText({ ...fix, approvedBy: "REJECTED by " + LEAD, firstTicket: t.id, learnedBy: agent }, t.text, REJECTED_PREFIX),
      { kind: "rejected_fix", fix_id: fix.fixId, ticket: t.id });
    this.rejected.push({ fixId: fix.fixId, ticket: t.id, memoryId: id });
    tr.tool(agent, "meko.memory_add(review)", `REJECTED ${fix.fixId} kept out of shared memory, logged in review datapack`, performance.now() - t0);
  }

  async recordReuse(t: Ticket, fix: Fix, agent: string, tr: Tracker) {
    const e = this.ledger.get(fix.fixId);
    if (!e) return;
    e.reuses.push({ ticket: t.id, agent });
    if (!e.promoted && e.reuses.length >= this.promoteAfter && e.memoryId) {
      const t0 = performance.now();
      await this.ctx.promote(this.supportDp, this.conv, e.learnedBy, [e.memoryId]);
      e.promoted = true; this.promotions.push({ fixId: e.fixId, memoryId: e.memoryId, afterTicket: t.id });
      tr.tool(LEAD, "meko.memory_promote", `${e.fixId} reused ${e.reuses.length}x -> promoted to shared knowledge (Learnings)`, performance.now() - t0);
    }
  }

  async end(t: Ticket, tr: Tracker) {
    const r = tr.r;
    const byAgent = new Map<string, Step[]>();
    for (const s of r.trace) if (!s.agent.startsWith("human:")) byAgent.set(s.agent, [...(byAgent.get(s.agent) ?? []), s]);
    for (const [agent, steps] of byAgent) {
      const t0 = performance.now();
      // Conversations are agent-owned in Meko: each agent keeps its own thread for the ticket, linked by metadata.
      const conv = agent === TRIAGE ? this.conv : await this.ctx.createConversation(this.supportDp, agent, `${t.id} (${agent})`, `${this.runId}-${t.id}-${agent}`, { ticket: t.id, triage_conversation: this.conv });
      await this.ctx.addTurn(this.supportDp, conv, agent, t.text, agent === r.agent ? r.reply : steps.map((s) => s.detail).join(" | "),
        steps.map((s) => `${s.action}: ${s.detail}`).join("\n"), steps.map((s) => s.action),
        { ticket: t.id, path: r.path, fix_id: r.finalFixId, tokens_in: r.tokensIn, tokens_out: r.tokensOut });
      r.toolCalls++; r.mekoCalls++;
      r.trace.push({ agent, action: "meko.conversation_add_message", detail: `trace of ${steps.length} step(s) stored`, ms: Math.round(performance.now() - t0) });
    }
    if (r.tokensIn + r.tokensOut > 0) await this.ctx.trackTokens(this.supportDp, this.conv, "fixrelay-llm", r.tokensIn, r.tokensOut, "fixrelay");
  }
}

export interface RunOptions { mode: Mode; ds: Dataset; reasoner: Reasoner; reviewer: Reviewer; meko?: MekoMemory; limit?: number; onTicket?: (r: TicketResult) => void; }

export async function runMode(o: RunOptions): Promise<TicketResult[]> {
  const mem: MemoryBackend = o.mode === "meko" ? o.meko! : o.mode === "silo" ? new SiloMemory(o.ds) : new NoMemory(o.ds);
  const seen = new Set<string>();
  const results: TicketResult[] = [];
  const tickets = o.ds.tickets.slice(0, o.limit ?? o.ds.tickets.length);
  for (const [i, t] of tickets.entries()) {
    const agent = TIER1[i % TIER1.length];
    const tr = new Tracker(t, agent, o.mode, !seen.has(t.truthFixId));
    seen.add(t.truthFixId);
    tr.r.trace.push({ agent: TRIAGE, action: "route", detail: `${t.id} assigned to ${agent}` });
    await mem.begin(t, agent, tr);
    const final = await solve(t, agent, o, mem, tr);
    tr.r.finalFixId = final.fixId; tr.r.correct = final.fixId === t.truthFixId;
    const reply = await o.reasoner.draftReply(t, final);
    tr.r.reply = reply.text; tr.llm(agent, "llm.draft_reply", reply.usage, "customer reply drafted");
    await mem.end(t, tr);
    tr.r.modeledSeconds = +tr.r.modeledSeconds.toFixed(2);
    results.push(tr.r); o.onTicket?.(tr.r);
  }
  return results;
}

async function solve(t: Ticket, agent: string, o: RunOptions, mem: MemoryBackend, tr: Tracker): Promise<Fix> {
  // 1. Search before solving: is there an approved fix any agent already learned?
  const cands = await mem.findApproved(t, agent, tr);
  if (cands.length) {
    const d = await o.reasoner.judgeReuse(t, cands);
    tr.llm(agent, "llm.judge_reuse", d.usage, d.fix ? `reuse ${d.fix.fixId} (confidence ${d.confidence.toFixed(2)})` : "no approved fix applies");
    if (d.fix) {
      tr.r.path = "reused";
      tr.r.reused = { fixId: d.fix.fixId, learnedBy: d.fix.learnedBy, firstTicket: d.fix.firstTicket, memoryId: d.fix.memoryId,
        via: o.mode === "meko" ? (d.fix.source === "kb" ? "knowledge" : "memory") : "private" };
      await mem.recordReuse(t, d.fix, agent, tr);
      return d.fix;
    }
  }
  // 2. Tier-1 works from documentation, skipping fixes a human already rejected for similar tickets.
  const avoid = await mem.rejectedFor(t, agent, tr);
  const tryFix = async (who: string, withLogs: boolean, path: TicketResult["path"]): Promise<Fix | null> => {
    if (withLogs) tr.tool(who, "tool.fetch_logs", t.logs.slice(0, 80));
    const docs = await mem.docsFor(t, who, withLogs, tr);
    const d = await o.reasoner.diagnose(t, docs, { withLogs, avoid });
    tr.llm(who, "llm.diagnose", d.usage, d.fix ? `proposes ${d.fix.fixId} (confidence ${d.confidence.toFixed(2)})` : "no documented fix found");
    if (!d.fix) return null;
    const rv = await o.reviewer.review(t, d.fix, who);
    tr.human(rv.by, "review", COST.humanReviewMin, `${rv.approved ? "APPROVED" : "REJECTED"} ${d.fix.fixId}: ${rv.note}`);
    if (!rv.approved) { avoid.push(d.fix.fixId); await mem.storeRejected(t, d.fix, who, tr); return null; }
    tr.r.path = path;
    const approved = { ...d.fix, approvedBy: rv.by };
    await mem.storeApproved(t, approved, who, tr);
    return approved;
  };
  const f1 = await tryFix(agent, false, "tier1-kb");
  if (f1) return f1;
  // 3. Escalate to the specialist, who also reads the logs.
  tr.r.trace.push({ agent, action: "escalate", detail: `to ${SPECIALIST}` });
  const f2 = await tryFix(SPECIALIST, true, "specialist");
  if (f2) return f2;
  // 4. Escalate to a human expert. The fix they write flows back into agent memory.
  const h = o.ds.humans[t.truthFixId];
  const kb = o.ds.kbFixes.find((f) => f.fixId === t.truthFixId);
  const fix: Fix = h ? { fixId: t.truthFixId, title: h.title, symptoms: h.symptoms, fix: h.fix, source: "human", approvedBy: h.expert }
    : { ...kb!, source: "human", approvedBy: LEAD };
  tr.human(fix.approvedBy!, "human_escalation", COST.humanExpertMin, `expert wrote fix ${fix.fixId}`);
  tr.r.path = "human";
  await mem.storeApproved(t, fix, SPECIALIST, tr);
  return fix;
}
