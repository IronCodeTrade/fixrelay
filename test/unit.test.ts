import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { coverage, estimateTokens, keywords } from "../src/text.ts";
import { fixToMemoryText, parseKbSections, parseMemoryFix } from "../src/fixes.ts";
import { OfflineReasoner } from "../src/llm/offline.ts";
import { loadDataset } from "../src/pipeline.ts";

const ds = loadDataset(join(import.meta.dirname, "..", "data"));

test("keywords drop stop words and stem", () => {
  const k = keywords("Our webhooks are rejected after the secret was rotated");
  assert.ok(k.has("webhook") && k.has("reject") && k.has("secret"));
  assert.ok(!k.has("the") && !k.has("our"));
  assert.equal(coverage(keywords("a b"), new Set()), 0);
  assert.equal(estimateTokens("abcd".repeat(10)), 10);
});

test("knowledge base parses in raw Markdown and in Meko chunk format", () => {
  assert.equal(ds.kbFixes.length, 26);
  const chunk = "Document: payments\nSection: Guide > Issue: EU card checkout fails\n\nFixID: KB-3DS-WINDOW\nSymptoms: checkout 3ds\nCause: x\nFix: Raise the window.";
  const [f] = parseKbSections(chunk);
  assert.equal(f.fixId, "KB-3DS-WINDOW");
  assert.equal(f.title, "EU card checkout fails");
  assert.equal(f.fix, "Raise the window.");
});

test("memory text round-trips, so a promoted fix is still usable", () => {
  const f = ds.kbFixes[0];
  const text = fixToMemoryText({ ...f, approvedBy: "human:lead", firstTicket: "T-001", learnedBy: "tier1-ava" }, "ticket words");
  const back = parseMemoryFix("Document: x\n" + text.slice(0))!;
  assert.equal(back.status, "approved");
  assert.equal(back.fixId, f.fixId);
  assert.equal(back.learnedBy, "tier1-ava");
  assert.equal(back.firstTicket, "T-001");
});

test("offline reasoner finds the documented fix for every KB ticket (specialist view)", async () => {
  const r = new OfflineReasoner();
  for (const t of ds.tickets.filter((t) => t.truthFixId.startsWith("KB-"))) {
    const d = await r.diagnose(t, ds.kbText, { withLogs: true, avoid: [] });
    assert.equal(d.fix?.fixId, t.truthFixId, t.id);
  }
});

test("offline reasoner never proposes an avoided fix and finds nothing for undocumented issues", async () => {
  const r = new OfflineReasoner();
  const pdf = ds.tickets.find((t) => t.truthFixId === "HUMAN-PDF-FONT")!;
  assert.equal((await r.diagnose(pdf, ds.kbText, { withLogs: true, avoid: [] })).fix, null);
  const pr = ds.tickets.find((t) => t.truthFixId === "HUMAN-PRORATION")!;
  const first = await r.diagnose(pr, ds.kbText, { withLogs: false, avoid: [] });
  assert.equal(first.fix?.fixId, "KB-DUPRETRY", "the misleading KB article is the trap the reviewer must catch");
  const again = await r.diagnose(pr, ds.kbText, { withLogs: true, avoid: ["KB-DUPRETRY"] });
  assert.notEqual(again.fix?.fixId, "KB-DUPRETRY");
});

test("reuse judge rejects unrelated approved fixes", async () => {
  const r = new OfflineReasoner();
  const sso = ds.kbFixes.find((f) => f.fixId === "KB-SSO-SKEW")!;
  const webhookTicket = ds.tickets.find((t) => t.truthFixId === "KB-WEBHOOK-SECRET")!;
  assert.equal((await r.judgeReuse(webhookTicket, [sso])).fix, null);
  const ssoTicket = ds.tickets.find((t) => t.truthFixId === "KB-SSO-SKEW")!;
  assert.equal((await r.judgeReuse(ssoTicket, [sso])).fix?.fixId, "KB-SSO-SKEW");
});
