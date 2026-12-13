# HackerEarth submission: ContextCon: Remember Everything

Paste-ready text. Fields follow the Submission Guide on the challenge page. Placeholders in <angle brackets> are filled in after publishing.

- **Theme to select:** Agentic support
- **Project title:** FixRelay
- **Tagline:** If one agent fixed it yesterday, every agent knows it today, once a human approved the fix.
- **Video URL (under 5 min):** <YouTube or Vimeo link to deliverables/fixrelay-demo.mp4, 2:34>
- **Presentation:** upload `deliverables/FixRelay-presentation.pdf` (12 slides; the .pptx with speaker notes is also there)
- **Demo link:** <https://fixrelay-demo.vercel.app> (static dashboard replaying a real run's traces), plus "run it locally in 3 commands" from the README
- **Repository URL:** <https://github.com/IronCodeTrade/fixrelay>
- **Documentation:** the README covers architecture, Meko usage, setup, methodology and metrics

---

## Description

Support teams solve the same problems again and again. An AI agent resolves a ticket, but the fix stays in that one conversation, so the next agent works it out from scratch. That costs tokens, time and expert attention.

**FixRelay** is a multi-agent support desk whose collective memory lives in **Meko**:
- a triage agent;
- three tier-1 agents;
- a specialist;
- a human lead and human experts.

Every ticket starts with a single `context_search`. When a human approves a fix, it's saved to a shared Meko datapack. From then on, every agent reuses it. A fix written by a human expert flows back into agent memory the same way. Wrong proposals are stopped at a human review gate and logged in a separate review datapack, so they never pollute shared memory. Fixes that keep getting reused are promoted into Meko Learnings, where they become shared knowledge.

We benchmarked the same agents in three memory modes on 36 synthetic tickets (10 issue types, 26 repeats):

| | No memory | Siloed memory | **Meko shared memory** |
|---|---:|---:|---:|
| LLM tokens | 128,116 | 108,745 | **34,191 (−73%)** |
| Tokens per repeat ticket | 3,592 | 2,772 | **766** |
| Human expert escalations | 12 | 7 | **3** |
| Human minutes | 292 | 182 | **76** |
| Repeats solved by reuse | 0 of 26 | 10 of 26 | **26 of 26** (22 learned by a different agent) |
| Accuracy | 100% | 100% | 100% |

## How it uses Meko (shared memory)

- **Search before solving.** The triage agent runs `context_search` over memory, knowledge and past conversations. A weak bucket is confirmed with `memory_search` and with `knowledgebase_search` for promoted fixes.
- **Learn from every fix.** Approved fixes are stored with `memory_add` as self-describing records: FixID, symptoms, fix, who approved it, the first ticket, and which agent learned it. Metadata links each record to its artifact.
- **Learn from people.** A human expert's fix is stored the same way, so each undocumented issue reaches a human only once.
- **Human-in-the-loop.** Only approved fixes are saved. Rejected proposals go to a separate review datapack, and agents consult it so they don't repeat the mistake.
- **Artifacts.** Full resolution reports are stored with `artifact_put` and referenced by content hash.
- **Learnings.** Fixes reused twice are promoted with `memory_promote`. All 10 fixes were promoted during the run.
- **Knowledge base.** Product guides are uploaded once and searched by chunk instead of being stuffed into prompts.
- **Conversations and traces.** Every agent writes its own thread per ticket with reasoning, plan and token metadata. The dashboard turns these into a readable decision trace: which memory was reused, who learned it, and who approved it.
- **Metrics.** `datapack_metrics` after the run reports 90% context saved (Meko's estimate).

## How we built it

- **Stack:** Node.js with native TypeScript and zero runtime dependencies.
- **Meko connection:** a small MCP streamable-HTTP client that works with both the open-source local Meko and Meko Cloud.
- **Code structure:** a `ContextLayer` interface keeps the agents independent of transport. The same pipeline runs against real Meko, an in-memory fake (for unit tests), or no memory at all (for baselines).
- **Reasoning:** agents reason through a pluggable reasoner. One is a deterministic offline reasoner, which builds the exact prompts a model would receive, so token counts are real prompt sizes and the benchmark costs nothing. The other is an OpenAI-compatible client for any real model.
- **Dashboard:** a static page that renders the run: benchmark, ticket map, decision traces and the shared-memory ledger.
- **Tests:** 10 automated tests, including an integration test against a real Meko that checks cross-agent reuse.

## Challenges we ran into

- **Agent-owned conversations.** Meko conversations belong to the agent that created them, so a shared ticket thread caused `agent_id_mismatch`. We switched to one thread per agent per ticket, linked by metadata. That also makes traces cleaner.
- **Weak or empty buckets.** `context_search` sometimes returned a weak or empty memory bucket for a repeat ticket. Following Meko's guidance (an empty bucket is not proof that nothing is stored), we added a relevance gate: if the best memory hit scores below 0.5, the agent confirms with `memory_search`. After that, every repeat was reused in every run.
- **Promoted memories.** Promotion moves a memory out of the private store into knowledge. We made fix records self-describing so they still parse when they come back as knowledge chunks.
- **Fair comparison.** All three modes share the same agents, prompts, routing and reviewer. Only the memory changes.

## Accomplishments we're proud of

- Every repeat ticket reused an approved fix, and 85% of reuses crossed agents.
- Humans are asked once per new problem, not once per ticket.
- A wrong fix was caught and never reached shared memory.
- The demo is fully reproducible: one command, no paid services.

## What we learned

Shared memory is only as good as what you let into it. The review gate and a separate datapack for rejected proposals matter as much as retrieval. Self-describing memory records make promotion and cross-agent hand-offs painless.

## What's next

- Multilingual tickets.
- A "known issue" detector that groups open tickets.
- A copilot view for human agents.
- Running the benchmark on Meko Cloud with `track_token_usage` and a real LLM.

## Built with

Meko (MCP: context_search, memory, knowledge base, conversations, artifacts, Learnings, datapack metrics), Node.js, TypeScript, HTML/CSS, Puppeteer, ffmpeg, Piper TTS.
