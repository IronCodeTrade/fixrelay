// Runs against a real Meko (local install or MEKO_MCP_URL + MEKO_API_KEY). Skipped when none is reachable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { McpClient, resolveEndpoint } from "../src/meko/mcp.ts";
import { MekoContext } from "../src/meko/context.ts";
import { MekoMemory, ScriptedReviewer, loadDataset, runMode } from "../src/pipeline.ts";
import { OfflineReasoner } from "../src/llm/offline.ts";

async function connect(): Promise<MekoContext | null> {
  try { const ctx = new MekoContext(new McpClient(resolveEndpoint())); await ctx.connect(); return ctx; } catch { return null; }
}

test("real Meko: a fix learned by one agent is reused by another", { timeout: 300_000 }, async (t) => {
  const ctx = await connect();
  if (!ctx) { t.skip("no Meko reachable"); return; }
  const ds = loadDataset(join(import.meta.dirname, "..", "data"));
  const meko = new MekoMemory(ctx, ds, "it-" + Date.now());
  await meko.setup(() => {});
  try {
    const rs = await runMode({ mode: "meko", ds, reasoner: new OfflineReasoner(), reviewer: new ScriptedReviewer(), meko, limit: 14 });
    assert.ok(rs.every((r) => r.correct));
    const t14 = rs.find((r) => r.ticketId === "T-014")!; // 3DS repeat handled by tier1-ben, first solved by tier1-ava on T-001
    assert.equal(t14.path, "reused");
    assert.equal(t14.reused?.learnedBy, "tier1-ava");
    assert.ok(meko.ledger.size >= 8);
  } finally {
    await ctx.deleteDatapack(meko.supportDp, meko.conv).catch(() => {});
    await ctx.deleteDatapack(meko.reviewDp, meko.reviewConv).catch(() => {});
  }
});
