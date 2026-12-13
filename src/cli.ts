#!/usr/bin/env node
// FixRelay command line: doctor | run | serve | cleanup
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { McpClient, resolveEndpoint } from "./meko/mcp.ts";
import { MekoContext } from "./meko/context.ts";
import { MekoMemory, MODES, ScriptedReviewer, loadDataset, runMode, LEAD } from "./pipeline.ts";
import type { Mode, Reviewer, TicketResult } from "./pipeline.ts";
import { OfflineReasoner } from "./llm/offline.ts";
import { OpenAICompatibleReasoner } from "./llm/openai.ts";
import { firstVsRepeat, markdownTable, summarize } from "./metrics.ts";
import type { Ticket } from "./types.ts";
import type { Fix } from "./fixes.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const cmd = args[0] ?? "help";
const flag = (n: string, d?: string) => { const i = args.indexOf("--" + n); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : "true") : d; };

class InteractiveReviewer implements Reviewer {
  private lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  async review(t: Ticket, fix: Fix, proposedBy: string) {
    process.stdout.write(`\n[review] ${t.id}: "${t.text}"\n  ${proposedBy} proposes ${fix.fixId}: ${fix.fix}\n  Approve and save to shared memory? [y/N] `);
    const next = await this.lines.next();
    const a = next.done ? "" : String(next.value);
    process.stdout.write(a + "\n");
    const ok = /^y/i.test(a.trim());
    return { approved: ok, by: "human:you", note: ok ? "approved interactively" : "rejected interactively" };
  }
}

async function doctor() {
  const ep = resolveEndpoint();
  const c = new McpClient(ep);
  const info = await c.init();
  const tools = await c.listTools();
  console.log(`Meko ${info.version} at ${ep.url} (${ep.kind}); ${tools.length} tools`);
  for (const t of ["context_search", "memory_add", "memory_promote", "knowledgebase_search", "conversation_add_message", "artifact_put", "track_token_usage", "datapack_metrics"])
    console.log(`  ${tools.includes(t) ? "OK " : "-- "} ${t}`);
  console.log(`LLM: ${process.env.LLM_BASE_URL ? "openai-compatible " + (process.env.LLM_MODEL ?? "") : "offline deterministic reasoner (no API key needed)"}`);
}

async function run() {
  const modes = (flag("mode", "all") === "all" ? MODES : flag("mode")!.split(",")) as Mode[];
  const ds = loadDataset(join(ROOT, "data"));
  const reasoner = flag("llm", process.env.LLM_BASE_URL ? "openai" : "offline") === "openai" ? new OpenAICompatibleReasoner() : new OfflineReasoner();
  const reviewer: Reviewer = flag("interactive") ? new InteractiveReviewer() : new ScriptedReviewer();
  const limit = flag("limit") ? Number(flag("limit")) : undefined;
  const runId = flag("run-id", new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12))!;
  const outDir = join(ROOT, "results", runId);
  mkdirSync(outDir, { recursive: true });
  console.log(`FixRelay run ${runId}: ${ds.tickets.length} tickets, ${ds.kbFixes.length} documented fixes, reasoner=${reasoner.name}`);
  const all: Record<string, TicketResult[]> = {};
  let mekoInfo: any = null;
  for (const mode of modes) {
    console.log(`\n== mode: ${mode} ==`);
    let meko: MekoMemory | undefined; let ctx: MekoContext | undefined;
    if (mode === "meko") {
      const client = new McpClient(resolveEndpoint());
      ctx = new MekoContext(client);
      await ctx.connect();
      meko = new MekoMemory(ctx, ds, runId, Number(flag("promote-after", "2")));
      await meko.setup((s) => console.log(s));
    }
    const rs = await runMode({ mode, ds, reasoner, reviewer, meko, limit, onTicket: (r) =>
      console.log(`  ${r.ticketId} ${r.agent.padEnd(10)} ${r.path.padEnd(10)} ${r.finalFixId.padEnd(18)} ${r.correct ? "ok " : "BAD"} tokens=${r.tokensIn + r.tokensOut}${r.reused ? ` reused from ${r.reused.learnedBy} (${r.reused.firstTicket}) via ${r.reused.via}` : ""}`) });
    all[mode] = rs;
    if (meko && ctx) {
      const metrics = await ctx.metrics(meko.supportDp, meko.conv).catch(() => null);
      mekoInfo = { supportDatapack: meko.supportDp, reviewDatapack: meko.reviewDp, ledger: [...meko.ledger.values()], rejected: meko.rejected, promotions: meko.promotions,
        mekoCalls: ctx.calls.length, mekoCallMsAvg: +(ctx.calls.reduce((a, c) => a + c.ms, 0) / (ctx.calls.length || 1)).toFixed(1),
        callsByTool: ctx.calls.reduce((a: Record<string, number>, c) => { a[c.tool] = (a[c.tool] ?? 0) + 1; return a; }, {}), datapackMetrics: metrics };
      if (flag("cleanup")) { await ctx.deleteDatapack(meko.supportDp, meko.conv); await ctx.deleteDatapack(meko.reviewDp, meko.reviewConv); }
    }
  }
  const summaries = Object.entries(all).map(([m, rs]) => summarize(m as Mode, rs));
  const report = { runId, createdAt: new Date().toISOString(), reasoner: reasoner.name, reviewer: flag("interactive") ? "interactive" : "scripted (" + LEAD + ")",
    tickets: ds.tickets.map(({ truthFixId, ...t }) => ({ ...t, family: truthFixId })), summaries, results: all, meko: mekoInfo };
  writeFileSync(join(outDir, "run.json"), JSON.stringify(report, null, 2));
  const md = [`# FixRelay results ${runId}`, "", markdownTable(summaries), "", ...summaries.map(firstVsRepeat).flatMap((t) => [t, ""])].join("\n");
  writeFileSync(join(outDir, "summary.md"), md);
  if (modes.length === 3) { mkdirSync(join(ROOT, "web", "data"), { recursive: true }); writeFileSync(join(ROOT, "web", "data", "run.json"), JSON.stringify(report)); }
  console.log("\n" + md);
  console.log(`\nSaved results/${runId}/run.json and summary.md${modes.length === 3 ? " (dashboard data updated)" : ""}`);
  process.exit(0);
}

function serve() {
  const port = Number(flag("port", "8080"));
  const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
  createServer((req, res) => {
    const p = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const file = resolve(ROOT, "web", "." + (p === "/" ? "/index.html" : p));
    if (!file.startsWith(resolve(ROOT, "web")) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  }).listen(port, "127.0.0.1", () => console.log(`FixRelay dashboard: http://127.0.0.1:${port}`));
}

const help = `FixRelay - shared, human-approved support memory on Meko
  node src/cli.ts doctor                       check the Meko connection and tools
  node src/cli.ts run [--mode all|meko|no-memory|silo] [--limit N] [--interactive] [--llm offline|openai] [--cleanup]
  node src/cli.ts serve [--port 8080]          open the dashboard (web/)`;
if (cmd === "doctor") await doctor();
else if (cmd === "run") await run();
else if (cmd === "serve") serve();
else console.log(help);
