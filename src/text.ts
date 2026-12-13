// Small, dependency-free text helpers used by the offline reasoner and the silo baseline.
const STOP = new Set(("the a an and or but for with from that this those these our we us you your they them their is are was were be been " +
  "it its of on in at to by as all any can cant not no every when after before since into out up down one two same very most " +
  "keeps keep get gets got just now then than also only still has have had do does did customer customers say says said tell told " +
  "time try trying use using issue problem please help").split(" "));

export function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("es") && !w.endsWith("ses")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3 && !/^\d+$/.test(raw)) continue;
    if (STOP.has(raw)) continue;
    out.add(stem(raw));
  }
  return out;
}

/** Share of the reference keywords (e.g. a fix's symptom list) that appear in the query. */
export function coverage(query: Set<string>, reference: Set<string>): number {
  if (reference.size === 0) return 0;
  let hit = 0;
  for (const k of reference) if (query.has(k)) hit++;
  return hit / Math.min(reference.size, 8);
}

/** Rough token estimate (about 4 characters per token for English). Used identically for every mode. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
