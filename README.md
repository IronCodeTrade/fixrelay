# FixRelay: shared, human-approved support memory on Meko

**Live demo:** https://fixrelay-demo.vercel.app

> **If one agent fixed it yesterday, every agent knows it today, once a human approved the fix.**

FixRelay is a multi-agent customer-support desk built for **ContextCon: Remember Everything** (theme: *Agentic support*). A triage agent, three tier-1 agents, a specialist and human experts work the same ticket queue. Every fix a human approves goes into one **Meko datapack**, and from then on any agent can reuse it. Wrong fixes are stopped at a human review gate and never enter shared memory.

![FixRelay dashboard](media/dashboard-full.png)

## Results (36 synthetic tickets, the same agents in 3 memory modes)

| Mode | Tokens total | Tokens / repeat ticket | Human expert escalations | Human minutes | Handling time (modeled) | Reuses (learned by another agent) | Accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|
| No memory | 128,116 | 3,592 | 12 | 292 | 295.7 min | 0 (0) | 100% |
| Siloed memory (each agent keeps its own notes) | 108,745 | 2,772 | 7 | 182 | 186.0 min | 10 (0) | 100% |
| **Meko shared memory** | **34,191** | **766** | **3** | **76** | **79.3 min** | **26 (22)** | **100%** |

- **73% fewer LLM tokens** than no memory, and 69% fewer than siloed memory.
- **Every repeat ticket (26 of 26) reused an approved fix.** 22 of those fixes had been learned by a *different* agent.
- **Each undocumented issue reaches a human once** (3 escalations instead of 12). The fix the human writes flows straight back into agent memory.
- Quality stays equal: 100% correct final fixes in every mode.
- Meko's own `datapack_metrics` for the run reports 90% context saved (107k tokens sent, 967k saved).

Full numbers: [`results/20261213-final/summary.md`](results/20261213-final/summary.md). Raw traces of every ticket in every mode: [`results/20261213-final/run.json`](results/20261213-final/run.json).

## Architecture

```mermaid
flowchart LR
  T[Ticket] --> TR[Triage agent<br/>context_search]
  TR -->|approved fix found| J[Tier-1 agent<br/>judge + reply]
  TR -->|nothing reusable| K[Tier-1 agent<br/>knowledgebase_search + diagnose]
  K -->|proposal| G{Human review gate}
  K -->|no fix| S[Specialist agent<br/>logs + knowledge]
  S -->|proposal| G
  S -->|no fix| H[Human expert<br/>writes the fix]
  H --> M
  G -->|approved| M[(Meko support datapack<br/>memory · knowledge · conversations · artifacts)]
  G -->|rejected| R[(Meko review datapack<br/>rejected proposals)]
  R -.->|never propose again| K
  M -.->|reused 2x| L[memory_promote<br/>Learnings / shared knowledge]
  M -.-> TR
```

| Role | Agent id | What it does |
|---|---|---|
| Triage | `triage-tia` | Opens the ticket thread (`conversation_create`), runs one `context_search` over memory, knowledge and past conversations, and hands the ranked slice to a tier-1 agent. |
| Tier-1 (x3) | `tier1-ava`, `tier1-ben`, `tier1-chen` | Reuse an approved fix if its symptoms match. Otherwise read only the top knowledge chunks and propose a documented fix, skipping fixes a human already rejected for similar tickets. |
| Specialist | `specialist-sam` | Gets escalations, adds the ticket's logs, and tries again. |
| Human lead | `human:lead-maria` | Reviews every *new* proposal. Only approved fixes are written to shared memory. Promotes fixes that were reused twice. |
| Human experts | `human:maria.billing-lead`, `human:tomek.mobile-lead` | Write the fix when the documentation has none. |

## How FixRelay uses shared memory

This is the core of the project, aimed at the **Best use of shared memory** award.

1. **Search before solving.** Every ticket starts with `context_search` in the shared support datapack. Results stay in separate memory, knowledge and conversation buckets. If the best memory hit is weak (Meko score below 0.5), FixRelay follows Meko's guidance that an empty or weak bucket isn't proof that nothing is stored, and confirms with `memory_search`, plus `knowledgebase_search` for already-promoted fixes.
2. **Learn from every approved fix.** When the human lead approves a fix, the solving agent writes it with `memory_add` as self-describing text (`APPROVED FIX [FixID] … Symptoms … Fix … Approved by … first ticket … learned by …`) plus metadata (`fix_id`, `ticket`, `approved_by`, `artifact_hash`). Because the text describes itself, it still works after promotion turns it into knowledge.
3. **Learn from people.** When neither the docs nor the specialist can solve a ticket, a human expert writes the fix. It's saved exactly like an agent fix, so the next agent reuses the human's answer. In the run, each of the 3 undocumented issues reached a human once, not 4 times.
4. **Human-in-the-loop gate.** Only approved fixes are saved. In the dataset, a misleading help-center article ("duplicate charge after card network retry") looks like the answer to the proration double-charge tickets. The tier-1 agent proposes it, the human lead rejects it, and the rejection goes to a **separate review datapack** (`fixrelay-review-*`). It never pollutes the support datapack, and agents check it so they don't propose the same wrong fix again.
5. **Hand-offs through artifacts.** The full resolution report (ticket, logs, every trace step, the approved fix) is stored with `artifact_put`. Its content hash sits in the memory metadata, so any agent can fetch the full report with `artifact_get` instead of re-pasting history.
6. **Learnings.** When a fix has been reused twice, the lead promotes it with `memory_promote`. It moves into the datapack's shared knowledge, where every member's agents can retrieve it. In the run, all 10 fixes were promoted, and later tickets reused them through the knowledge bucket.
7. **Decision traces.** Each agent writes its own conversation thread for the ticket (Meko conversations are agent-owned) with `reasoning`, `plan` and metadata: path, fix id and tokens. The dashboard shows, for every ticket, which memory was reused, who learned it, on which ticket, and who approved it. On Meko Cloud, `track_token_usage` also records token spend for each conversation.

### Meko features used

| Meko feature | Where in FixRelay |
|---|---|
| Datapacks (2, separate) | `fixrelay-support-<run>` (knowledge + approved fixes + threads) and `fixrelay-review-<run>` (rejected proposals) |
| `context_search` | Triage, the first step of every ticket |
| `memory_add` / `memory_search` | Approved fixes; confirmation search; rejected proposals in the review datapack |
| Knowledge base (`knowledgebase_upload_file` / `upload_document`, `knowledgebase_search`) | Product troubleshooting guides (26 documented issues), searched by chunk instead of stuffed into prompts |
| `memory_promote` (Learnings) | Fixes reused twice become shared knowledge |
| Conversations (`conversation_create`, `conversation_add_message`) | One thread per agent per ticket, with reasoning, plan and metadata |
| Artifacts (`artifact_put` / `artifact_get`) | Resolution reports handed to later agents |
| `datapack_metrics` | Context efficiency and relevance read back after the run |
| `track_token_usage` | Used automatically on Meko Cloud (the local build doesn't expose it) |

## Setup

Requirements: Linux or macOS, Node.js **22.18 or newer** (TypeScript runs natively, no build step, no npm dependencies).

### 1. Start Meko (open source, no account needed)

```sh
curl -fsSL https://mekodata.ai/install.sh | sh
meko start
meko status        # wait for "Context engine ready"
```

### 2. Run FixRelay

```sh
git clone https://github.com/IronCodeTrade/fixrelay.git
cd fixrelay
npm run check      # connects to Meko and lists the tools it will use
npm run demo       # 36 tickets x 3 modes, about 1 minute; writes results/<run>/ and web/data/run.json
npm run serve      # dashboard at http://127.0.0.1:8080
npm test           # 10 tests (the integration test runs against your Meko and cleans up after itself)
```

Useful flags: `--mode meko`, `--limit 14`, `--interactive` (**you** are the human reviewer: approve or reject every proposal in the terminal), `--cleanup` (delete the run's datapacks afterwards), `--promote-after 3`.

### Meko Cloud instead of local Meko

```sh
export MEKO_MCP_URL=https://mcp.mekodata.ai/mcp
export MEKO_API_KEY=mko_tkn_...        # Meko Cloud > Settings > API Keys (free tier is enough)
npm run demo
```

### A real LLM instead of the offline reasoner

By default, agents use a deterministic offline reasoner. It builds exactly the prompts a model would get, so token counts are real prompt sizes, and it decides by transparent keyword matching. That makes the benchmark free and reproducible. To use a real model, point FixRelay at any OpenAI-compatible endpoint:

```sh
export LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=llama3.1   # e.g. Ollama, or any hosted OpenAI-compatible API
export LLM_API_KEY=...                                               # if the endpoint needs one
npm run demo
```

## Benchmark methodology

- **Data:** 36 synthetic tickets for a fictional billing SaaS called "Nimbus". There are 10 issue types: 7 documented in the knowledge base and 3 known only to human experts. 26 tickets repeat an earlier issue in different words. The knowledge base has 26 documented issues, so most sections are distractors. Ground-truth labels are used **only** by the scripted reviewer and for scoring.
- **Modes:** the same agents, prompts, routing (round-robin over 3 tier-1 agents) and reviewer. Only the memory changes:
  - *no-memory* stuffs the whole knowledge base into the prompt, and the full hand-off transcript for the specialist.
  - *silo* adds per-agent private notes of approved fixes (stuffed into the prompt).
  - *meko* uses the flow above.
- **Tokens:** computed from the exact prompt and completion strings each agent builds (about 4 characters per token, the same for every mode). With a real LLM, the provider's reported usage is used.
- **Steps:** work steps = LLM calls + external tool calls + human touches. Meko calls are reported separately (6.1 per ticket; average latency 44 ms on a local install).
- **Handling time (modeled):** 1 s per LLM call + 0.4 s per 1k prompt tokens + 0.02 s per output token, 0.3 s per external tool call, measured latency for Meko calls, 2 min per human review, 20 min per human expert escalation.
- **Reviewer:** in the benchmark, a scripted human lead approves a proposal only if it is the confirmed root cause. Use `--interactive` to review yourself.
- **Variance:** knowledge-chunk ranking can vary slightly between runs, so tokens move by a few percent. Reuse counts and accuracy were stable across repeated runs.

## Project structure

```
src/cli.ts              doctor | run | serve
src/pipeline.ts         agents, review gate, the 3 memory backends, Meko memory logic
src/meko/mcp.ts         minimal MCP streamable-HTTP client (local Meko or Meko Cloud)
src/meko/context.ts     ContextLayer interface + MekoContext implementation
src/llm/offline.ts      deterministic reasoner;  src/llm/openai.ts  OpenAI-compatible reasoner
src/fixes.ts            fix format, knowledge-base and memory parsing
src/metrics.ts          aggregation and tables
data/                   tickets.json, kb/*.md, human-experts.json (all synthetic)
web/index.html          dashboard (static; reads web/data/run.json)
test/                   unit, pipeline (with an in-memory fake Meko) and real-Meko integration tests
tools/video/            how the demo video was produced (Puppeteer frames + Piper narration + ffmpeg)
```

## Limitations and next steps

- The benchmark uses synthetic data and a deterministic reasoner, so results are reproducible at zero cost. A real-LLM run is one environment variable away.
- Meko's local build stores data in SQLite with sqlite-vec. On Meko Cloud, the same code runs on the YugabyteDB/PostgreSQL-backed service, with `track_token_usage` and portal trace views.
- Next steps: multilingual tickets with a multilingual embedding model, grouping of similar open tickets ("known issue" detector), and a support copilot view for human agents.

## License and credits

MIT License, © 2026 Krzysztof Michalak. Built on [Meko](https://github.com/yugabyte/meko) (Apache 2.0) by YugabyteDB. The demo video narration uses the Piper voice *en_US-libritts_r-medium* (CC BY 4.0, trained on LibriTTS-R).
