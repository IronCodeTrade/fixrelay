// A "fix" is the unit of shared learning: structured text that both humans and agents can read.
export interface Fix {
  fixId: string;
  title: string;
  symptoms: string;
  fix: string;
  source: "kb" | "human" | "memory";
  approvedBy?: string;
  firstTicket?: string;
  learnedBy?: string;
  memoryId?: string;
  artifactHash?: string;
}

/** Parse every issue section of a knowledge-base document or of a Meko knowledge chunk.
 * Works on the raw Markdown ("### Issue: ...") and on Meko's chunk format ("Section: ... > Issue: ..."). */
export function parseKbSections(text: string): Fix[] {
  const out: Fix[] = [];
  const re = /FixID:\s*(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const before = text.slice(0, m.index);
    const titles = [...before.matchAll(/Issue:\s*(.+)/g)];
    const title = titles.length ? titles[titles.length - 1][1].trim() : m[1];
    const rest = text.slice(m.index);
    const end = rest.slice(1).search(/FixID:|###\s+Issue:|Section:/);
    const body = end >= 0 ? rest.slice(0, end + 1) : rest;
    const symptoms = /Symptoms:\s*(.+)/.exec(body)?.[1]?.trim() ?? "";
    const fix = /Fix:\s*([\s\S]+?)(?:\n\s*\n|\n###|$)/.exec(body)?.[1]?.trim() ?? "";
    if (fix) out.push({ fixId: m[1], title, symptoms, fix, source: "kb" });
  }
  return out;
}

export const APPROVED_PREFIX = "APPROVED FIX";
export const REJECTED_PREFIX = "REJECTED FIX";

/** Text stored in Meko memory. It is self-describing so it still works after promotion into knowledge. */
export function fixToMemoryText(f: Fix, ticketSymptoms: string, prefix = APPROVED_PREFIX): string {
  return [
    `${prefix} [FixID: ${f.fixId}] ${f.title}`,
    `Symptoms: ${f.symptoms} | seen as: ${ticketSymptoms}`,
    `Fix: ${f.fix}`,
    `Approved by: ${f.approvedBy ?? "n/a"}; first ticket ${f.firstTicket ?? "n/a"}; learned by ${f.learnedBy ?? "n/a"}`,
  ].join("\n");
}

export function parseMemoryFix(text: string): (Fix & { status: "approved" | "rejected" }) | null {
  const head = /^(APPROVED FIX|REJECTED FIX) \[FixID: ([^\]]+)\]\s*(.*)$/m.exec(text);
  if (!head) return null;
  const symptoms = /^Symptoms:\s*(.+)$/m.exec(text)?.[1] ?? "";
  const fix = /^Fix:\s*(.+)$/m.exec(text)?.[1] ?? "";
  const meta = /^Approved by:\s*([^;]*); first ticket ([^;]*); learned by (.*)$/m.exec(text);
  return {
    status: head[1] === APPROVED_PREFIX ? "approved" : "rejected",
    fixId: head[2], title: head[3], symptoms, fix, source: "memory",
    approvedBy: meta?.[1]?.trim(), firstTicket: meta?.[2]?.trim(), learnedBy: meta?.[3]?.trim(),
  };
}
