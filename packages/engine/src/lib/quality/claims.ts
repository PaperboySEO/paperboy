// SPDX-License-Identifier: AGPL-3.0-only
// Turns a quality Verdict into the flat claim list the fact-check endpoints and the CLI show. Pure functions with no
// parser, network or database, so the CLI can bundle it next to the rule checks.
import { sentences, type Sentence } from "./text";
import type { Verdict } from "./types";

export type ClaimStatus = "verified" | "held" | "unsupported" | "mismatch";
export type ClaimCheck = { claim: string; status: ClaimStatus; source?: string; note?: string };

const norm = (s: string) => s.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

/** Issue quotes are clipped to 220 characters with an ellipsis, so match on the unclipped start. */
function quoteMatches(quote: string, sentence: string): boolean {
  const q = norm(quote).replace(/…$/, "");
  const s = norm(sentence);
  if (q.length < 3) return false;
  return s.startsWith(q) || s.includes(q) || (q.length > 40 && q.includes(s));
}

const isClaim = (s: Sentence) => !s.isOpinion && !s.isExample && (s.links.length > 0 || s.numbers.length > 0 || s.factSignal);

export type MapOptions = {
  /** Cited URLs that could not be opened, with the reason. Claims that rest on them are `unsupported`. */
  unreadable?: Map<string, string>;
};

/**
 * Flattens a Verdict into claim checks. A claim is a sentence with a number, a link or a factual signal. It is `verified`
 * unless a blocking issue quotes it: a source that does not say it is `mismatch`, a claim with no usable source is
 * `unsupported`, and anything else (style, banned claims, voice) is `held`.
 */
export function verdictToChecks(verdict: Verdict, markdown: string, opts: MapOptions = {}): ClaimCheck[] {
  const unreadable = opts.unreadable ?? new Map<string, string>();
  const issues = verdict.checks.flatMap((c) => c.issues.map((i) => ({ ...i, check: c.id })));
  const blocks = issues.filter((i) => i.severity === "block");
  const used = new Set<number>();
  const checks: ClaimCheck[] = [];

  for (const s of sentences(markdown).filter(isClaim)) {
    const claim = s.text.length > 240 ? `${s.text.slice(0, 239)}…` : s.text;
    const dead = s.links.find((u) => unreadable.has(u));
    const source = dead ?? s.links[0];
    const hit = blocks.findIndex((i, idx) => !used.has(idx) && quoteMatches(i.quote, s.text));
    if (dead && !s.links.some((u) => !unreadable.has(u))) {
      // Every blocking issue about this sentence is the same fact: its source could not be read.
      blocks.forEach((i, idx) => { if (quoteMatches(i.quote, s.text)) used.add(idx); });
      checks.push({ claim, status: "unsupported", source: dead, note: `The cited source could not be opened: ${unreadable.get(dead)}` });
      continue;
    }
    if (hit < 0) {
      const warn = issues.find((i) => i.severity === "warn" && quoteMatches(i.quote, s.text));
      checks.push({ claim, status: "verified", ...(source ? { source } : {}), ...(warn ? { note: warn.problem } : {}) });
      continue;
    }
    // Several blocking issues can quote the same sentence (a wrong number and a source that does not say it): one line, the first issue.
    blocks.forEach((i, idx) => { if (quoteMatches(i.quote, s.text)) used.add(idx); });
    used.add(hit);
    const issue = blocks[hit]!;
    let status: ClaimStatus = "held";
    if (issue.check === "citation_mismatch" || (issue.check === "made_up_stats" && issue.sourceUrl)) status = "mismatch";
    else if (issue.check === "unsourced_claims" || issue.check === "made_up_stats") status = "unsupported";
    checks.push({ claim, status, ...(issue.sourceUrl || source ? { source: issue.sourceUrl ?? source } : {}), note: issue.problem });
  }

  // Blocking problems that are not about one claim (style, banned claims, links to unread pages) are still reported as held.
  blocks.forEach((i, idx) => {
    if (used.has(idx)) return;
    checks.push({ claim: i.quote, status: i.check === "citation_mismatch" ? "mismatch" : "held", ...(i.sourceUrl ? { source: i.sourceUrl } : {}), note: i.problem });
  });
  return checks;
}

