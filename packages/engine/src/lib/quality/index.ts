// SPDX-License-Identifier: AGPL-3.0-only
// The open fact check. One entry point: checkArticle(input, judge) -> Verdict.
//
// Every check compares the article with the saved source text. Rule-based checks run first (numbers must appear in the
// cited source, links must point at sources that were actually read, banned phrases, house style). A Judge then reads
// each cited sentence next to the passages of its source most likely to support it. The Judge is pluggable: the open
// RuleJudge needs no model at all, FastModelJudge uses your own Anthropic key, and the hosted verifier (see verifier.ts)
// is the optional premium option. Nothing passes because it "sounds right".
//
// The rule-based half lives in rules.ts (no zod, no model) so the CLI can run it on its own: see local.ts.
import { z } from "zod";
import { sentences, type Sentence } from "./text";
import { assembleVerdict, citationIssues, citationItems, PASS_SCORE, ruleChecks } from "./rules";
import type { Issue, Judge, QualityInput, Verdict } from "./types";

export type { CheckResult, Editorial, Issue, Judge, QualityInput, QualitySource, Verdict } from "./types";
export { sentences, numberInText, findNumbers, bestPassages, isDateClaim } from "./text";
export { PASS_SCORE, ruleChecks } from "./rules";

// ---------- judge checks (generic prompts; the hosted verifier is tuned further) ----------

const CitationSchema = z.object({
  results: z.array(z.object({
    id: z.number().int(),
    verdict: z.enum(["supported", "partly_supported", "not_supported"]),
    note: z.string().describe("One sentence: what the source says, or what is missing"),
  })),
});

const EditorialSchema = z.object({
  voice_score: z.number().int().describe("0 to 100: how closely the article matches the customer's voice"),
  voice_issues: z.array(z.object({ quote: z.string(), problem: z.string(), fix: z.string() })),
  unsourced: z.array(z.object({ quote: z.string(), why: z.string() })),
  banned_hits: z.array(z.object({ banned_claim: z.string(), quote: z.string() })),
  unlabeled_opinions: z.array(z.object({ quote: z.string() })),
  answers_first: z.boolean(),
});

async function citationCheck(judge: Judge, input: QualityInput, list: Sentence[]): Promise<Issue[]> {
  const items = citationItems(input, list);
  const issues: Issue[] = [];
  for (let i = 0; i < items.length; i += 10) {
    const batch = items.slice(i, i + 10);
    const out = await judge.complete({
      purpose: "quality_citations",
      maxTokens: 8000,
      schema: CitationSchema,
      payload: { kind: "citations", items: batch.map((p) => ({ id: p.id, sentence: p.sentence.text, passages: p.passages })) },
      system: "You are a fact checker. For each item you get one sentence from an article and passages copied from the source it links. Decide only from those passages. 'supported' means the passages state it. 'partly_supported' means the gist is supported but the article adds a detail or certainty the passages do not have. 'not_supported' means the passages do not say it or say something different. Wording differences do not matter; only facts do.",
      prompt: batch.map((p) => `ITEM ${p.id}\nARTICLE SENTENCE: ${p.sentence.text}\nSOURCE PASSAGES:\n${p.passages.map((t, k) => `[${k + 1}] ${t}`).join("\n")}`).join("\n\n---\n\n"),
    });
    issues.push(...citationIssues(batch, out.results));
  }
  return issues;
}

async function editorialCheck(judge: Judge, input: QualityInput) {
  const v = input.voice ?? {};
  return judge.complete({
    purpose: "quality_editorial",
    maxTokens: 8000,
    schema: EditorialSchema,
    payload: { kind: "editorial" },
    system: "You are an editor. Quote the article exactly in every issue. Be specific and brief. Do not invent problems: empty lists are fine.",
    prompt: `VOICE\n${v.description || "Plain, direct, specific writing."}\n\nBANNED CLAIMS (match paraphrases too):\n${(input.bannedClaims ?? []).map((c) => `- ${c}`).join("\n") || "- none"}\n\nTasks: voice_score and voice_issues; unsourced (specific checkable claims with no link); banned_hits; unlabeled_opinions; answers_first (does the first paragraph answer the title?).\n\nARTICLE\nTitle: ${input.article.title}\n\n${input.article.bodyMarkdown.slice(0, 30000)}`,
  });
}

// ---------- the verdict ----------

export async function checkArticle(input: QualityInput, judge: Judge, passScore = PASS_SCORE): Promise<Verdict> {
  const list = sentences(input.article.bodyMarkdown);
  const rules = ruleChecks(input, list);
  const [cites, editorial] = await Promise.all([citationCheck(judge, input, list), editorialCheck(judge, input)]);
  return assembleVerdict(input, rules, cites, editorial, judge.id, passScore);
}

/** Turns a verdict into instructions for the one rewrite. */
export function fixList(v: Verdict): string {
  return v.checks
    .flatMap((c) => c.issues.map((i) => `- [${c.label}${i.severity === "block" ? ", must fix" : ""}] "${i.quote}": ${i.problem} Fix: ${i.fix}`))
    .join("\n");
}

export { RuleJudge } from "./rule-judge";
export { LocalVerifier, HostedVerifier, getVerifier, registerVerifier, type Verifier } from "./verifier";
