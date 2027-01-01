// SPDX-License-Identifier: AGPL-3.0-only
// The rule-based half of the open fact check, with no model, no zod and no network: number-in-source checks, links to
// unread sources, banned claims, house style, plus the helpers that turn judge answers into issues and a verdict.
// Kept free of runtime dependencies so the CLI can bundle it (see packages/cli). index.ts re-exports all of it.
import { CALC, HYPE, hostOf, isDateClaim, numberInText, sameUrl, bestPassages, type Sentence } from "./text";
import type { CheckResult, Editorial, Issue, QualityInput, QualitySource, Verdict } from "./types";

export const PASS_SCORE = 70;

export const LABELS: Record<CheckResult["id"], string> = {
  unsourced_claims: "Every claim has a source",
  made_up_stats: "Numbers match their sources",
  citation_mismatch: "Sources say what the article says",
  voice_drift: "Sounds like the customer",
  banned_claims: "No banned claims",
  house_style: "House style",
};

const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function findSource(url: string, sources: QualitySource[]) {
  return sources.find((s) => sameUrl(s.url, url));
}

// ---------- rule-based checks ----------

const normNum = (n: string) => n.replace(/[$€£,\s]/g, "").replace(/percent|per cent/i, "%").toLowerCase();

/** Figures already verified somewhere in the article (in a sentence linked to a source that contains them, or in a
 *  shown calculation). They do not need a second link when repeated, for example in a summary table or the FAQ. */
function verifiedNumbers(input: QualityInput, list: Sentence[]): Set<string> {
  const verified = new Set<string>();
  for (const s of list) {
    if (CALC.test(s.text)) s.numbers.forEach((n) => verified.add(normNum(n)));
    const text = s.links.map((u) => findSource(u, input.sources)?.text ?? "").join("\n");
    for (const n of s.numbers) if (text && numberInText(n, text)) verified.add(normNum(n));
  }
  return verified;
}

export function ruleChecks(input: QualityInput, list: Sentence[]) {
  const own = new Set((input.ownHosts ?? []).map((h) => h.replace(/^www\./, "").toLowerCase()));
  const isOwn = (u: string) => own.has(hostOf(u));
  const stats: Issue[] = [];
  const unsourced: Issue[] = [];
  const badLinks: Issue[] = [];
  const style: Issue[] = [];
  const banned: Issue[] = [];

  const verified = verifiedNumbers(input, list);

  for (const s of list) {
    // Links to the customer's own site are not citations, unless we read that page as a source (their pricing page
    // is the right source for their own price).
    const ext = s.links.filter((u) => !isOwn(u) || findSource(u, input.sources));
    const knownLinks = ext.filter((u) => findSource(u, input.sources));
    for (const u of ext.filter((x) => !isOwn(x) && !findSource(x, input.sources)))
      badLinks.push({ quote: clip(s.text), problem: `Links to ${u}, which was not one of the sources read for this article.`, fix: "Link to one of the researched sources, or remove the claim.", severity: "block", sourceUrl: u });

    // A shown calculation is checked through its inputs, which are cited where they first appear.
    if (s.numbers.length && !s.isExample && !CALC.test(s.text)) {
      // A link elsewhere in the same paragraph counts, but only if that source really contains the number.
      // A table row or list item also rests on the link in the sentence that introduces its table or list.
      const paraLinks = knownLinks.length ? knownLinks : [...new Set([...list.filter((x) => x.para === s.para).flatMap((x) => x.links), ...s.leadLinks])].filter((u) => findSource(u, input.sources));
      const paraText = paraLinks.map((u) => findSource(u, input.sources)!.text).join("\n");
      if (!knownLinks.length && paraLinks.length && s.numbers.every((n) => numberInText(n, paraText))) {
        // sourced by its paragraph
      } else if (!knownLinks.length && s.numbers.every((n) => verified.has(normNum(n)))) {
        // already cited or calculated elsewhere in the article
      } else if (!knownLinks.length) {
        if (!s.isOpinion) {
          const bare = s.numbers.filter((n) => !isDateClaim(n));
          const dates = s.numbers.filter(isDateClaim);
          if (bare.length) stats.push({ quote: clip(s.text), problem: `The number${bare.length > 1 ? "s" : ""} ${bare.join(", ")} ${bare.length > 1 ? "have" : "has"} no source link.`, fix: "If you calculated it, write the arithmetic in the sentence (\"$1,500 divided by $53 a month is about 29 months\"). Otherwise link the source that gives this number, label it as an example, or remove it.", severity: "block" });
          // A date with no link is a note, not a block ("Updated October 5, 2026"), but it is never shown as checked.
          if (dates.length) unsourced.push({ quote: clip(s.text), problem: `The date${dates.length > 1 ? "s" : ""} ${dates.join(", ")} ${dates.length > 1 ? "have" : "has"} no source link.`, fix: "Link the source that gives this date, or remove it.", severity: "warn" });
        }
      } else {
        const text = knownLinks.map((u) => findSource(u, input.sources)!.text).join("\n");
        const missing = s.numbers.filter((n) => !numberInText(n, text));
        const missingDates = missing.filter(isDateClaim);
        const missingNums = missing.filter((n) => !isDateClaim(n));
        if (missing.length)
          stats.push({
            quote: clip(s.text),
            problem: [
              missingNums.length ? `${missingNums.join(", ")} does not appear in the linked source.` : "",
              missingDates.length ? `The date ${missingDates.join(", ")} does not appear in the linked source.` : "",
            ].filter(Boolean).join(" "),
            fix: missingNums.length
              ? "Use the figure exactly as the source gives it. If you calculated it from the source, write the arithmetic in the sentence. Otherwise remove it."
              : "Use the date as the source gives it (any usual form is accepted, such as October 25, 25 October or 2026-10-25), link a source that gives this date, or remove it.",
            severity: "block",
            sourceUrl: knownLinks[0],
          });
      }
    } else if (s.factSignal && !ext.length && !s.isExample && !s.isOpinion && s.links.length === 0) {
      unsourced.push({ quote: clip(s.text), problem: "Reads as a factual claim but has no source link.", fix: "Add a link to the source, or rephrase it as an opinion and say so.", severity: "warn" });
    }
  }

  // Sources that sell something must be disclosed near where they are cited.
  for (const src of input.sources.filter((x) => x.selling)) {
    const citing = list.filter((s) => s.links.some((u) => sameUrl(u, src.url)));
    if (!citing.length) continue;
    const near = list.filter((s) => citing.some((c) => c.section === s.section)).map((s) => s.text).join(" ");
    if (!/\b(sells?|selling|vendor|makes?|offers?|commercial|affiliate|sponsor|its own product|their product|company that)\b/i.test(near))
      style.push({ quote: clip(citing[0]!.text), problem: `${hostOf(src.url)} sells something related, and the article does not say so.`, fix: "Add a short note that this source sells a related product or service.", severity: "block", sourceUrl: src.url });
  }

  const all = `${input.article.title}\n${input.article.bodyMarkdown}\n${(input.article.faq ?? []).map((f) => `${f.q} ${f.a}`).join("\n")}`;
  if (/—/.test(all)) style.push({ quote: clip(all.slice(Math.max(0, all.indexOf("—") - 60), all.indexOf("—") + 60)), problem: "Contains an em dash.", fix: "Use a period, comma or colon.", severity: "block" });
  for (const re of HYPE) {
    const m = all.match(re);
    if (m) style.push({ quote: m[0], problem: "Hype or machine-sounding phrase.", fix: "Say it plainly and specifically.", severity: "warn" });
  }
  for (const w of input.voice?.wordsToAvoid ?? []) {
    if (w.trim().length > 1 && new RegExp(`\\b${w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(all))
      style.push({ quote: w, problem: `Uses "${w}", which is on the customer's list of words to avoid.`, fix: "Use a different word.", severity: "block" });
  }
  const body = input.article.bodyMarkdown.toLowerCase().replace(/\s+/g, " ");
  for (const claim of input.bannedClaims ?? []) {
    const c = claim.toLowerCase().trim();
    if (c.length > 3 && body.includes(c)) banned.push({ quote: claim, problem: "Makes a claim the customer banned.", fix: "Remove the claim.", severity: "block" });
  }
  const firstPara = input.article.bodyMarkdown.trim().split(/\n\s*\n/)[0] ?? "";
  if (/^#/.test(firstPara.trim())) style.push({ quote: clip(firstPara), problem: "Opens with a heading instead of the answer.", fix: "Start with a paragraph that answers the question.", severity: "warn" });
  if (!(input.article.faq ?? []).length) style.push({ quote: input.article.title, problem: "No FAQ section.", fix: "End with three to six short questions and answers.", severity: "warn" });

  return { stats, unsourced, badLinks, style, banned };
}

// ---------- citation items and verdict assembly (shared by the model judges and the keyless local check) ----------

export type CitationItem = { id: number; sentence: Sentence; url: string; passages: string[] };
export type CitationResult = { id: number; verdict: "supported" | "partly_supported" | "not_supported"; note: string };

/** The cited sentences a judge should read, each with the passages of its source most likely to support it. */
export function citationItems(input: QualityInput, list: Sentence[]): CitationItem[] {
  const own = new Set((input.ownHosts ?? []).map((h) => h.toLowerCase()));
  const items: CitationItem[] = [];
  for (const s of list) {
    if (s.isOpinion) continue;
    const src = [...new Set(s.links)].map((u) => ({ u, src: findSource(u, input.sources) })).filter((x) => x.src && !own.has(hostOf(x.u)));
    if (!src.length || s.text.length < 30) continue;
    items.push({ id: items.length + 1, sentence: s, url: src[0]!.u, passages: src.flatMap((x) => bestPassages(s.text, x.src!.text, 3, 700)) });
  }
  return items;
}

/** Judge answers for a batch of items, as issues. Supported answers produce none. */
export function citationIssues(batch: CitationItem[], results: CitationResult[]): Issue[] {
  const issues: Issue[] = [];
  for (const r of results) {
    const p = batch.find((x) => x.id === r.id);
    if (!p || r.verdict === "supported") continue;
    issues.push({
      quote: clip(p.sentence.text),
      problem: `${r.verdict === "not_supported" ? "The linked source does not say this." : "The source only partly supports this."} ${r.note}`,
      fix: r.verdict === "not_supported" ? "Rewrite the sentence to match the source, link a source that does say it, or remove it." : "Trim the sentence to what the source actually says.",
      severity: r.verdict === "not_supported" ? "block" : "warn",
      sourceUrl: p.url,
    });
  }
  return issues;
}

/** Combines the rule results, the citation issues and the editorial answers into the final verdict. */
export function assembleVerdict(input: QualityInput, rules: ReturnType<typeof ruleChecks>, cites: Issue[], editorial: Editorial, judgeId: string, passScore = PASS_SCORE): Verdict {
  const unsourcedModel: Issue[] = editorial.unsourced.map((u) => ({ quote: clip(u.quote), problem: `No source for a specific claim. ${u.why}`, fix: "Link the source from the research, or remove the claim.", severity: "warn" as const }));
  const opinionIssues: Issue[] = editorial.unlabeled_opinions.map((o) => ({ quote: clip(o.quote), problem: "An opinion stated as a fact.", fix: "Label it as an opinion.", severity: "warn" as const }));
  const bannedModel: Issue[] = editorial.banned_hits.map((b) => ({ quote: clip(b.quote), problem: `Makes the banned claim "${b.banned_claim}".`, fix: "Remove or rewrite the sentence.", severity: "block" as const }));
  const voiceIssues: Issue[] = editorial.voice_issues.map((x) => ({ quote: clip(x.quote), problem: x.problem, fix: x.fix, severity: "warn" as const }));
  if (editorial.voice_score < 60) voiceIssues.unshift({ quote: input.article.title, problem: `Voice match is low (${editorial.voice_score} of 100).`, fix: "Rewrite closer to the stated voice.", severity: "block" });
  if (!editorial.answers_first) rules.style.push({ quote: clip(input.article.bodyMarkdown.split(/\n\s*\n/)[0] ?? ""), problem: "The first paragraph may not answer the question directly.", fix: "Answer the question in the first two or three sentences.", severity: "warn" });

  const mk = (id: CheckResult["id"], issues: Issue[], method: CheckResult["method"], detail?: string): CheckResult => ({
    id, label: LABELS[id], pass: !issues.some((i) => i.severity === "block"), issues, method, detail,
  });
  const checks: CheckResult[] = [
    mk("unsourced_claims", [...unsourcedModel, ...rules.unsourced, ...opinionIssues], "rules+model"),
    mk("made_up_stats", rules.stats, "rules", "Every number in a cited sentence was looked up in the saved source text."),
    mk("citation_mismatch", [...rules.badLinks, ...cites], "rules+model", "Each cited sentence was compared with the passages of its source."),
    mk("voice_drift", voiceIssues, "model", `Voice match ${editorial.voice_score} of 100.`),
    mk("banned_claims", [...rules.banned, ...bannedModel], "rules+model"),
    mk("house_style", rules.style, "rules+model"),
  ];

  const all = checks.flatMap((c) => c.issues);
  const blocks = all.filter((i) => i.severity === "block").length;
  const warns = all.length - blocks;
  const score = Math.max(0, Math.min(100, Math.round(100 - blocks * 12 - Math.min(20, warns * 2))));
  const pass = blocks === 0 && score >= passScore;
  const summary = pass
    ? `Passed. ${warns ? `${warns} small note${warns === 1 ? "" : "s"}.` : "No issues found."}`
    : `${blocks} issue${blocks === 1 ? "" : "s"} must be fixed before publishing${warns ? `, plus ${warns} small note${warns === 1 ? "" : "s"}` : ""}.`;
  return { pass, score, summary, judge: judgeId, checks };
}
