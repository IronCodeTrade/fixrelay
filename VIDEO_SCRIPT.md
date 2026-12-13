# Demo video script: FixRelay (2:34, narrated, 1920x1080)

The rendered video is at `deliverables/fixrelay-demo.mp4`, with captions in `deliverables/captions.srt`. To regenerate it: start the dashboard (`npm run serve -- --port 8091`), then run `node tools/video/capture.mjs` and `node tools/video/assemble.mjs`.

## 1. FixRelay: shared, human-approved support memory on Meko
- Screen: slide 01-title
- Narration: This is FixRelay. If one support agent fixed it yesterday, every agent knows it today. But only after a human has approved the fix.

## 2. The problem: every agent starts from zero
- Screen: slide 02-problem
- Narration: Support teams solve the same problems again and again. An AI agent resolves an issue, but the fix stays in that one conversation. The next agent works it out from scratch. That costs tokens, time, and human experts' attention.

## 3. Five roles, one Meko datapack
- Screen: dashboard meko:T-014, section arch
- Narration: FixRelay has a triage agent, three tier-one agents, a specialist, and a human expert. Every ticket starts with a Meko context search over memory, knowledge and past conversations. A human review gate decides what is allowed into shared memory.

## 4. Every part of Meko's context, in one loop
- Screen: slide 04-meko
- Narration: Approved fixes are saved with memory add, and full resolution reports are stored as artifacts. Product docs live in the knowledge base. Each agent writes its own conversation trace. Rejected proposals go to a separate review datapack, and fixes that keep getting reused are promoted to Learnings.

## 5. One command runs the benchmark against a real Meko
- Screen: terminal output of npm run demo
- Narration: One command runs thirty six synthetic tickets, with ten issue types and twenty six repeats, through three modes: no memory, siloed memory per agent, and Meko shared memory. The same agents, the same tickets.

## 6. Without shared memory: humans are asked again and again
- Screen: dashboard no-memory:T-013, section ticketsSec
- Narration: Without memory, every repeat ticket is solved from scratch. Red tiles are tickets that needed a human expert. The same three undocumented issues reach a human twelve times.

## 7. With Meko: each issue is solved once, then reused
- Screen: dashboard meko:T-013, section ticketsSec
- Narration: With Meko, each issue is solved once. After that, every repeat is green: an agent reuses an approved fix. Twenty two of the twenty six reuses were learned by a different agent.

## 8. Human in the loop: a wrong fix never enters shared memory
- Screen: dashboard meko:T-005, section traceSec
- Narration: Here is the safety story. On ticket five, a tier-one agent finds a misleading help article about duplicate charges. The human lead rejects it. The rejection is logged in the review datapack, the specialist checks the logs, and a human expert writes the real fix. Only that approved fix is saved to memory.

## 9. Cross-agent reuse, with a decision trace
- Screen: dashboard meko:T-013, section traceSec
- Narration: Eight tickets later, a different agent, Ava, gets the same problem in other words. Context search returns the approved fix, she checks that the symptoms match, and replies in two model calls. No human needed. The trace shows exactly which memory she reused and who learned it.

## 10. Fixes reused twice are promoted to shared knowledge
- Screen: dashboard meko:T-025, section traceSec
- Narration: When a fix has been reused twice, the lead promotes it into Learnings, so it becomes knowledge for the whole team. Later tickets find it in the knowledge bucket.

## 11. Results: 73% fewer tokens, 12 → 3 human escalations
- Screen: dashboard meko:T-014, section kpis
- Narration: The results. Seventy three percent fewer tokens than no memory, and repeat tickets drop from about three and a half thousand tokens to under eight hundred. Human escalations fall from twelve to three, and human minutes from two hundred ninety two to seventy six. Accuracy stays at one hundred percent.

## 12. The shared memory ledger: who learned what, who reused it
- Screen: dashboard meko:T-014, section ledgerSec
- Narration: The ledger shows what the agents learned together: who learned each fix, who approved it, who reused it, and which fixes were promoted.

## 13. Open source · runs on local Meko or Meko Cloud · MIT licensed
- Screen: slide 13-close
- Narration: FixRelay is open source. It runs on the open source Meko or on Meko Cloud, with an offline reasoner or any OpenAI compatible model. Every fix is learned once, approved by a human, and shared with every agent.
