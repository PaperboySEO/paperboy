// SPDX-License-Identifier: AGPL-3.0-only
// The keyless check: the same rule checks and the same rule judge as checkArticle(input, new RuleJudge()), run
// directly with no model object, no zod and no promises, so the CLI can bundle it and run on a laptop with nothing set up.
import { assembleVerdict, citationIssues, citationItems, ruleChecks } from "./rules";
import { ruleCitationResults } from "./rule-judge";
import { sentences } from "./text";
import { NO_EDITORIAL, type QualityInput, type Verdict } from "./types";

export function checkArticleLocal(input: QualityInput): Verdict {
  const list = sentences(input.article.bodyMarkdown);
  const items = citationItems(input, list);
  return assembleVerdict(input, ruleChecks(input, list), citationIssues(items, ruleCitationResults(items.map((p) => ({ id: p.id, sentence: p.sentence.text, passages: p.passages })))), NO_EDITORIAL, "rules-v1");
}
