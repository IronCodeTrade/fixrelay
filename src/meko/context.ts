// The context layer the agents talk to. MekoContext is the real implementation; the interface keeps the agents
// independent of transport (local Meko, Meko Cloud, or a test double).
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import { McpClient } from "./mcp.ts";

export interface MemoryHit { id: string; text: string; score: number; agentId?: string; metadata?: Record<string, unknown>; }
export interface KnowledgeHit { text: string; score: number; documentId?: string; memoryId?: string; source?: string; }
export interface SearchResult { memory: MemoryHit[]; knowledge: KnowledgeHit[]; conversation: unknown[]; tokensSent?: number; tokensSaved?: number; }
export interface CallLog { tool: string; ms: number; ok: boolean; }

export interface ContextLayer {
  readonly calls: CallLog[];
  ensureDatapack(name: string, description?: string): Promise<string>;
  createConversation(datapackId: string, agentId: string, title: string, sessionId: string, metadata?: Record<string, unknown>): Promise<string>;
  addTurn(datapackId: string, conversationId: string, agentId: string, input: string, output: string, reasoning: string, plan: string[], metadata?: Record<string, unknown>): Promise<void>;
  search(datapackId: string, conversationId: string, agentId: string, query: string, limit?: number): Promise<SearchResult>;
  searchMemory(datapackId: string, conversationId: string, agentId: string, query: string, limit?: number): Promise<MemoryHit[]>;
  searchKnowledge(datapackId: string, conversationId: string, agentId: string, query: string, limit?: number): Promise<KnowledgeHit[]>;
  addMemory(datapackId: string, conversationId: string, agentId: string, text: string, metadata?: Record<string, unknown>): Promise<string>;
  promote(datapackId: string, conversationId: string, agentId: string, memoryIds: string[]): Promise<string[]>;
  uploadFile(datapackId: string, conversationId: string, path: string): Promise<void>;
  putArtifact(datapackId: string, conversationId: string, agentId: string, filename: string, content: string, contentType: string): Promise<string>;
  getArtifact(datapackId: string, conversationId: string, agentId: string, contentHash: string): Promise<string>;
  trackTokens(datapackId: string, conversationId: string, name: string, input: number, output: number, model: string): Promise<boolean>;
  metrics(datapackId: string, conversationId: string): Promise<unknown>;
  deleteDatapack(datapackId: string, conversationId: string): Promise<void>;
}

export class MekoContext implements ContextLayer {
  readonly calls: CallLog[] = [];
  private tools = new Set<string>();
  private bootConversation = "";
  private client: McpClient;
  constructor(client: McpClient) { this.client = client; }

  private async t<T = any>(tool: string, args: Record<string, unknown>): Promise<T> {
    const t0 = performance.now();
    try { const r = await this.client.call<T>(tool, args); this.calls.push({ tool, ms: performance.now() - t0, ok: true }); return r; }
    catch (e) { this.calls.push({ tool, ms: performance.now() - t0, ok: false }); throw e; }
  }

  async connect(): Promise<string[]> {
    for (const n of await this.client.listTools()) this.tools.add(n);
    return [...this.tools];
  }
  has(tool: string): boolean { return this.tools.has(tool); }

  async ensureDatapack(name: string): Promise<string> {
    if (!this.bootConversation) {
      const c = await this.t("conversation_create", { agent_id: "fixrelay-setup", title: "FixRelay setup", session_id: "fixrelay-setup" });
      this.bootConversation = c.id ?? c.conversation_id;
    }
    const list = await this.t<any>("datapack_list", { conversation_id: this.bootConversation, query: name });
    const arr = Array.isArray(list) ? list : (list?.datapacks ?? []);
    const found = arr.find((d: any) => (d.datapack_name ?? d.name) === name);
    if (found) return found.datapack_id;
    const dp = await this.t<any>("datapack_create", { name, conversation_id: this.bootConversation });
    return dp.datapack_id;
  }

  async createConversation(datapackId: string, agentId: string, title: string, sessionId: string, metadata?: Record<string, unknown>): Promise<string> {
    const c = await this.t<any>("conversation_create", { datapack_id: datapackId, agent_id: agentId, title, session_id: sessionId, metadata: metadata ?? {} });
    return c.id ?? c.conversation_id;
  }

  async addTurn(datapackId: string, conversationId: string, agentId: string, input: string, output: string, reasoning: string, plan: string[], metadata?: Record<string, unknown>): Promise<void> {
    await this.t("conversation_add_message", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, input, output, reasoning, plan, metadata: metadata ?? {} });
  }

  async search(datapackId: string, conversationId: string, agentId: string, query: string, limit = 5): Promise<SearchResult> {
    const r = await this.t<any>("context_search", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, query, limit });
    const res = r?.results ?? {};
    return {
      memory: (res.memory ?? []).map((m: any) => ({ id: m.id, text: m.memory, score: m.score ?? 0, agentId: m.agent_id, metadata: m.metadata })),
      knowledge: (res.knowledge_base ?? []).map(mapKnowledge),
      conversation: res.conversation?.hits ?? [],
      tokensSent: r?.token_savings?.memory?.tokens_sent,
      tokensSaved: r?.token_savings?.tokens_saved,
    };
  }

  async searchMemory(datapackId: string, conversationId: string, agentId: string, query: string, limit = 5): Promise<MemoryHit[]> {
    const r = await this.t<any>("memory_search", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, query, limit });
    return (r?.results ?? []).map((m: any) => ({ id: m.id, text: m.memory, score: m.score ?? 0, agentId: m.agent_id, metadata: m.metadata }));
  }

  async searchKnowledge(datapackId: string, conversationId: string, agentId: string, query: string, limit = 3): Promise<KnowledgeHit[]> {
    const r = await this.t<any>("knowledgebase_search", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, query, limit, skip_conversation: true });
    return (r?.results ?? []).map(mapKnowledge);
  }

  async addMemory(datapackId: string, conversationId: string, agentId: string, text: string, metadata?: Record<string, unknown>): Promise<string> {
    const r = await this.t<any>("memory_add", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, text, metadata: metadata ?? {} });
    return r?.results?.[0]?.id ?? r?.id ?? "";
  }

  async promote(datapackId: string, conversationId: string, agentId: string, memoryIds: string[]): Promise<string[]> {
    const r = await this.t<any>("memory_promote", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, memory_ids: memoryIds });
    return [...(r?.inserted_ids ?? []), ...(r?.updated_ids ?? [])];
  }

  async uploadFile(datapackId: string, conversationId: string, path: string): Promise<void> {
    if (this.has("knowledgebase_upload_file")) {
      const r = await this.t<any>("knowledgebase_upload_file", { datapack_id: datapackId, conversation_id: conversationId, path });
      const key = r?.key ?? r?.document_key;
      if (key) await this.waitIndexed(datapackId, conversationId, key);
      return;
    }
    // Meko Cloud: presigned upload (knowledgebase_upload_document), then poll indexing.
    const bytes = readFileSync(path);
    const r = await this.t<any>("knowledgebase_upload_document", {
      datapack_id: datapackId, conversation_id: conversationId, filename: basename(path), size: statSync(path).size,
      content_hash: createHash("sha256").update(bytes).digest("hex"), content_head_base64: bytes.subarray(0, 3072).toString("base64"),
    });
    if (r?.already_uploaded) return;
    const url: string = r?.upload_url ?? r?.url;
    if (!url) throw new Error("upload_document returned no URL");
    const fields: Record<string, string> | undefined = r?.fields;
    let res: Response;
    if (fields) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      fd.append("file", new Blob([bytes]), basename(path));
      res = await fetch(url, { method: "POST", body: fd });
    } else {
      res = await fetch(url, { method: r?.method ?? "PUT", body: bytes, headers: r?.headers ?? {} });
    }
    if (!res.ok) throw new Error(`knowledge upload failed: HTTP ${res.status}`);
    await this.waitIndexed(datapackId, conversationId, r.key ?? r.document_key);
  }

  private async waitIndexed(datapackId: string, conversationId: string, key: string): Promise<void> {
    for (let i = 0; i < 60; i++) {
      const s = await this.t<any>("knowledgebase_document_status", { datapack_id: datapackId, conversation_id: conversationId, document_key: key });
      if (s?.state === "completed") return;
      if (["failed", "abandoned", "oversized"].includes(s?.state)) throw new Error(`indexing ${s.state}: ${s.message ?? ""}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("indexing timed out");
  }

  async putArtifact(datapackId: string, conversationId: string, agentId: string, filename: string, content: string, contentType: string): Promise<string> {
    const r = await this.t<any>("artifact_put", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, filename, content_type: contentType, content_base64: Buffer.from(content).toString("base64") });
    return r.content_hash;
  }

  async getArtifact(datapackId: string, conversationId: string, agentId: string, contentHash: string): Promise<string> {
    const r = await this.t<any>("artifact_get", { datapack_id: datapackId, conversation_id: conversationId, agent_id: agentId, content_hash: contentHash });
    const b64 = r?.content_base64 ?? r?.artifact?.content_base64;
    if (b64) return Buffer.from(b64, "base64").toString("utf8");
    return typeof r?.content === "string" ? r.content : JSON.stringify(r);
  }

  /** track_token_usage exists on Meko Cloud; on a local install the usage is recorded in the turn metadata instead. */
  async trackTokens(datapackId: string, conversationId: string, name: string, input: number, output: number, model: string): Promise<boolean> {
    if (!this.has("track_token_usage")) return false;
    await this.t("track_token_usage", { datapack_id: datapackId, conversation_id: conversationId, name, input_tokens: input, output_tokens: output, total_tokens: input + output, model });
    return true;
  }

  async metrics(datapackId: string, conversationId: string): Promise<unknown> {
    if (!this.has("datapack_metrics")) return null;
    return this.t("datapack_metrics", { datapack_id: datapackId, conversation_id: conversationId, days: 1 });
  }

  async deleteDatapack(datapackId: string, conversationId: string): Promise<void> {
    await this.t("datapack_delete", { datapack_id: datapackId, conversation_id: conversationId });
  }
}

function mapKnowledge(k: any): KnowledgeHit {
  return { text: k.chunk_text ?? k.text ?? "", score: k.rerank_score ?? k.score ?? 0, documentId: k.document_id,
    memoryId: k.metadata_filters?.memory_id, source: k.metadata_filters?.source ?? "document" };
}
