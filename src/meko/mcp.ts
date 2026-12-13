// Minimal MCP (streamable HTTP) client for Meko. Works with local Meko (meko token) and Meko Cloud (mko_tkn_ key).
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

export interface MekoEndpoint { url: string; token: string; kind: "local" | "cloud" | "custom"; }

/** Resolve the endpoint: MEKO_MCP_URL + MEKO_TOKEN/MEKO_API_KEY, else the local install via `meko token --json`. */
export function resolveEndpoint(): MekoEndpoint {
  const envUrl = process.env.MEKO_MCP_URL;
  const envTok = process.env.MEKO_TOKEN ?? process.env.MEKO_API_KEY;
  if (envUrl && envTok) return { url: envUrl, token: envTok, kind: envUrl.includes("mekodata.ai") ? "cloud" : "custom" };
  const bin = process.env.MEKO_BIN ?? join(homedir(), ".local", "bin", "meko");
  let out: string;
  try { out = execFileSync(bin, ["token", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
  catch { throw new Error("Meko not found. Install it (curl -fsSL https://mekodata.ai/install.sh | sh), run `meko start`, or set MEKO_MCP_URL and MEKO_API_KEY."); }
  const j = JSON.parse(out);
  const base = String(j.url ?? "http://127.0.0.1:7777/mcp").replace(/\/$/, "");
  return { url: base.endsWith("/mcp") ? base : base + "/mcp", token: j.token, kind: "local" };
}

export class McpError extends Error {}

export class McpClient {
  private sessionId: string | null = null;
  private nextId = 0;
  private initialized = false;
  calls = 0;
  readonly endpoint: MekoEndpoint;
  constructor(endpoint: MekoEndpoint) { this.endpoint = endpoint; }

  private async post(body: unknown): Promise<any> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: "Bearer " + this.endpoint.token,
      "user-agent": "fixrelay/1.0 (+meko-mcp)",
    };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(this.endpoint.url, { method: "POST", headers, body: JSON.stringify(body) });
        const sid = res.headers.get("mcp-session-id");
        if (sid) this.sessionId = sid;
        const text = await res.text();
        if (res.status === 429 || res.status >= 500) throw new McpError(`HTTP ${res.status}`);
        if (!res.ok) throw new McpError(`HTTP ${res.status}: ${text.slice(0, 200)}`);
        if (!text) return null;
        if ((res.headers.get("content-type") ?? "").includes("event-stream")) {
          const data = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).filter(Boolean);
          return data.length ? JSON.parse(data[data.length - 1]) : null;
        }
        return JSON.parse(text);
      } catch (e) {
        lastErr = e;
        if (e instanceof McpError && !/HTTP (429|5\d\d)/.test(e.message)) throw e;
        await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      }
    }
    throw lastErr;
  }

  async init(): Promise<{ name: string; version: string }> {
    const r = await this.post({ jsonrpc: "2.0", id: ++this.nextId, method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fixrelay", version: "1.0.0" } } });
    if (r?.error) throw new McpError(r.error.message);
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });
    this.initialized = true;
    return r.result.serverInfo;
  }

  async listTools(): Promise<string[]> {
    if (!this.initialized) await this.init();
    const r = await this.post({ jsonrpc: "2.0", id: ++this.nextId, method: "tools/list", params: {} });
    return (r?.result?.tools ?? []).map((t: any) => t.name);
  }

  /** Call a Meko tool; returns parsed JSON of the text content. Throws on tool-level errors. */
  async call<T = any>(name: string, args: Record<string, unknown>): Promise<T> {
    if (!this.initialized) await this.init();
    this.calls++;
    const r = await this.post({ jsonrpc: "2.0", id: ++this.nextId, method: "tools/call", params: { name, arguments: args } });
    if (r?.error) throw new McpError(`${name}: ${r.error.message}`);
    const txt = r?.result?.content?.find((c: any) => c.type === "text")?.text;
    let parsed: any = txt;
    try { parsed = JSON.parse(txt); } catch { /* plain text */ }
    if (r?.result?.isError) throw new McpError(`${name}: ${typeof txt === "string" ? txt.slice(0, 300) : "error"}`);
    if (parsed && typeof parsed === "object" && "error" in parsed && typeof parsed.error === "string" && !("results" in parsed))
      throw new McpError(`${name}: ${parsed.error} ${parsed.detail ?? ""}`.trim());
    return parsed as T;
  }
}
