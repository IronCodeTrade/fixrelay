// In-memory stand-in for Meko used by unit tests (keyword scoring instead of embeddings).
import type { ContextLayer, KnowledgeHit, MemoryHit, SearchResult } from "../src/meko/context.ts";
import { readFileSync } from "node:fs";
import { coverage, keywords } from "../src/text.ts";

export class FakeContext implements ContextLayer {
  calls: { tool: string; ms: number; ok: boolean }[] = [];
  memories = new Map<string, { id: string; dp: string; text: string; agent: string; promoted: boolean }>();
  docs: { dp: string; text: string }[] = [];
  turns: { dp: string; conv: string; agent: string }[] = [];
  convOwner = new Map<string, string>();
  private n = 0;
  private log(tool: string) { this.calls.push({ tool, ms: 0, ok: true }); }
  private score(q: string, text: string) { return coverage(keywords(q), keywords(text)); }
  async ensureDatapack(name: string) { this.log("datapack_create"); return "dp:" + name; }
  async createConversation(_dp: string, agent: string) { this.log("conversation_create"); const id = "c" + ++this.n; this.convOwner.set(id, agent); return id; }
  async addTurn(dp: string, conv: string, agent: string) {
    this.log("conversation_add_message");
    if (this.convOwner.get(conv) !== agent) throw new Error("agent_id_mismatch");
    this.turns.push({ dp, conv, agent });
  }
  async search(dp: string, _c: string, _a: string, q: string, limit = 5): Promise<SearchResult> {
    this.log("context_search");
    const memory: MemoryHit[] = [...this.memories.values()].filter((m) => m.dp === dp && !m.promoted)
      .map((m) => ({ id: m.id, text: m.text, score: this.score(q, m.text), agentId: m.agent })).sort((a, b) => b.score - a.score).slice(0, limit);
    return { memory, knowledge: await this.kn(dp, q, 2), conversation: [] };
  }
  async searchMemory(dp: string, c: string, a: string, q: string, limit = 5) { return (await this.search(dp, c, a, q, limit)).memory; }
  private async kn(dp: string, q: string, limit: number): Promise<KnowledgeHit[]> {
    const pool = [...this.docs.filter((d) => d.dp === dp).map((d) => ({ text: d.text, source: "document" })),
      ...[...this.memories.values()].filter((m) => m.dp === dp && m.promoted).map((m) => ({ text: m.text, source: "memory", memoryId: m.id }))];
    return pool.map((p) => ({ ...p, score: this.score(q, p.text) })).sort((a, b) => b.score - a.score).slice(0, limit);
  }
  async searchKnowledge(dp: string, _c: string, _a: string, q: string, limit = 3) { this.log("knowledgebase_search"); return this.kn(dp, q, limit); }
  async addMemory(dp: string, _c: string, agent: string, text: string) { this.log("memory_add"); const id = "m" + ++this.n; this.memories.set(id, { id, dp, text, agent, promoted: false }); return id; }
  async promote(_dp: string, _c: string, _a: string, ids: string[]) { this.log("memory_promote"); for (const i of ids) this.memories.get(i)!.promoted = true; return ids; }
  async uploadFile(dp: string, _c: string, path: string) {
    this.log("knowledgebase_upload_file");
    // chunk per issue section, like Meko does
    const text = readFileSync(path, "utf8");
    for (const part of text.split(/^(?=### Issue:)/m)) this.docs.push({ dp, text: part });
  }
  async putArtifact(_dp: string, _c: string, _a: string, filename: string) { this.log("artifact_put"); return "hash-" + filename; }
  async getArtifact() { return ""; }
  async trackTokens() { return false; }
  async metrics() { return null; }
  async deleteDatapack() {}
}
