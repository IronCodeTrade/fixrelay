// Any OpenAI-compatible chat endpoint (OpenAI, Groq, Together, Ollama at http://localhost:11434/v1, ...).
// Configure with LLM_BASE_URL, LLM_API_KEY (optional for Ollama) and LLM_MODEL.
import { parseKbSections } from "../fixes.ts";
import type { Fix } from "../fixes.ts";
import type { Decision, Reasoner, Ticket, Usage } from "../types.ts";
import { diagPrompt, judgePrompt, replyPrompt } from "./prompts.ts";

export class OpenAICompatibleReasoner implements Reasoner {
  readonly name: string;
  private base: string; private key: string; private model: string;
  constructor() {
    this.base = (process.env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
    this.key = process.env.LLM_API_KEY ?? "";
    this.model = process.env.LLM_MODEL ?? "gpt-4o-mini";
    this.name = "openai-compatible:" + this.model;
  }
  private async chat(prompt: string, json: boolean): Promise<{ text: string; usage: Usage }> {
    const res = await fetch(this.base + "/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", ...(this.key ? { authorization: "Bearer " + this.key } : {}) },
      body: JSON.stringify({ model: this.model, temperature: 0, messages: [{ role: "user", content: prompt }], ...(json ? { response_format: { type: "json_object" } } : {}) }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const j: any = await res.json();
    return { text: j.choices?.[0]?.message?.content ?? "", usage: { input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0 } };
  }
  private pick(text: string, pool: Fix[]): { fix: Fix | null; confidence: number } {
    try {
      const j = JSON.parse(text.replace(/^```(json)?|```$/g, ""));
      const fix = pool.find((f) => f.fixId === j.fixId) ?? null;
      return { fix, confidence: Number(j.confidence ?? 0) };
    } catch { return { fix: null, confidence: 0 }; }
  }
  async judgeReuse(t: Ticket, c: Fix[]): Promise<Decision> {
    const r = await this.chat(judgePrompt(t, c), true);
    return { ...this.pick(r.text, c), reason: r.text, usage: r.usage };
  }
  async diagnose(t: Ticket, context: string, o: { withLogs: boolean; avoid: string[] }): Promise<Decision> {
    const r = await this.chat(diagPrompt(t, context, o.withLogs, o.avoid), true);
    const pool = parseKbSections(context).filter((f) => !o.avoid.includes(f.fixId));
    return { ...this.pick(r.text, pool), reason: r.text, usage: r.usage };
  }
  async draftReply(t: Ticket, f: Fix): Promise<{ text: string; usage: Usage }> {
    return this.chat(replyPrompt(t, f), false);
  }
}
