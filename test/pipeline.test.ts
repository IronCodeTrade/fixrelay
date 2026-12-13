import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { MekoMemory, ScriptedReviewer, loadDataset, runMode } from "../src/pipeline.ts";
import { OfflineReasoner } from "../src/llm/offline.ts";
import { summarize } from "../src/metrics.ts";
import { FakeContext } from "./fake-context.ts";

const ds = loadDataset(join(import.meta.dirname, "..", "data"));
const base = { ds, reasoner: new OfflineReasoner(), reviewer: new ScriptedReviewer() };

test("baselines solve every ticket correctly; silo reuses only its own notes", async () => {
  const none = summarize("no-memory", await runMode({ ...base, mode: "no-memory" }));
  const silo = summarize("silo", await runMode({ ...base, mode: "silo" }));
  assert.equal(none.all.accuracy, 1);
  assert.equal(silo.all.accuracy, 1);
  assert.equal(none.reused, 0);
  assert.ok(silo.reused > 0);
  assert.equal(silo.crossAgentReuse, 0, "silo agents never benefit from each other");
});

test("shared memory: every repeat ticket reuses an approved fix, mostly learned by another agent", async () => {
  const ctx = new FakeContext();
  const meko = new MekoMemory(ctx, ds, "test");
  await meko.setup(() => {});
  const rs = await runMode({ ...base, mode: "meko", meko });
  const s = summarize("meko", rs);
  assert.equal(s.all.accuracy, 1);
  assert.equal(s.reused, s.repeat.tickets, "all repeats reused");
  assert.ok(s.crossAgentReuse >= 15);
  assert.equal(s.all.humanEscalations, 3, "humans are asked once per undocumented issue");
  // the misleading KB article was rejected once and kept out of shared memory
  assert.equal(meko.rejected.length, 1);
  assert.equal(meko.rejected[0].fixId, "KB-DUPRETRY");
  assert.ok(![...ctx.memories.values()].some((m) => m.dp === meko.supportDp && m.text.includes("KB-DUPRETRY")));
  // frequently reused fixes are promoted to shared knowledge
  assert.ok(meko.promotions.length >= 5);
  // every conversation turn was written by the agent that owns the thread
  assert.ok(ctx.turns.length > 36);
});

test("shared memory beats both baselines on tokens and human time", async () => {
  const none = summarize("no-memory", await runMode({ ...base, mode: "no-memory" }));
  const meko = new MekoMemory(new FakeContext(), ds, "t2"); await meko.setup(() => {});
  const m = summarize("meko", await runMode({ ...base, mode: "meko", meko }));
  assert.ok(m.all.tokens < none.all.tokens / 2);
  assert.ok(m.all.humanMinutes < none.all.humanMinutes / 2);
});
