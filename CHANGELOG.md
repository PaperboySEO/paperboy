# Changelog

All notable changes. Dates are UTC.

## 0.1.2 (2027-01-01)

Name: Same words only
Headline: FOUND IN SOURCE now means the source says it in the same words

- Update if you used the check in 0.1.0 or 0.1.1. Those versions could mark a wrong sentence as found: FOUND IN SOURCE in 0.1.1, VERIFIED in the 0.1.0 check that needed a server. Swapped numbers, a year from the next sentence, 1980s against 1990s, Q4 against Q3, $50 against 50 euros, profit against loss, Korea against North Korea, mg against µg, and "opened March 5" against "closed on March 5 and opened on April 2" all came back found.
- FOUND IN SOURCE is given only when the wording is the same: the sentence and one source sentence must come out as the same list of words, in the same order, with nothing extra on either side. Only a, an, the, capital letters, punctuation, hyphens, quote marks, the way a number or unit is written (`1.5 million` is `1,500,000`, `$5` is `5 dollars`, `km` is `kilometres`, `7` is `seven`), and who said it ("according to X", "says X", "(X)" at the start or end, where X is the link text) may differ. The name in that attribution is not checked against the page, and the text around the sentence (for example a page that lists it as a myth) is not read. A source sentence that is a question never counts.
- Everything else is CHECK BY HAND, with a reason a person can use: `The numbers are in this source sentence, but the wording differs. Only here: "x". Only in the source: "y". Compare the two.` NOT IN SOURCE stays for a number that is nowhere on the page, or a page that shares almost no words.
- Numbers are still tied to the word next to them, with the same value, kind, unit or currency and qualifier, in one source sentence. Several links: FOUND only when every linked page says it on its own. An unreadable link gives COULD NOT READ SOURCE.
- One note marker such as `(41)` stuck to the end of a source sentence (after a full stop, `!`, `?` or a closing quote) is ignored, so the next sentence is not glued to it. Wikipedia's double markers (`.(8)(9)`), `:(7)` and "(citation needed)" are ignored only in the first case: a quote with the others can stay CHECK BY HAND.
- The docs, help text and output now say what FOUND, NOT IN SOURCE and CHECK BY HAND mean, and that the check says nothing about meaning or about whether the source is right. The lines about short lists of opposite words are gone.
- Also CHECK BY HAND now: `a few` against `few`, `+5` against `5`, `5m` without a currency sign, `US` against `us`, a source sentence cut at 700 characters, text split by an abbreviation (`Dr.`, `approx.`), and text in hidden elements is not read.
- Tests: sentence pairs that say something else than their source must never be FOUND IN SOURCE, the older cases (numbers swapped, next-sentence year, decades, currencies, several links) and the fuzz test stay, and real rewordings are CHECK BY HAND.
- Publishing: `repository.url` in `package.json` uses the same capital letters as the GitHub repository, which npm provenance compares. The release workflow (`ci-workflows/release-cli.yml`) asks for provenance with `npm publish --provenance`.

## 0.1.1 (2027-01-01)

Name: Check without an account
Headline: Keyless check

- Use 0.1.2 or later. This version could mark a wrong number as FOUND IN SOURCE, see 0.1.2.
- Keyless check: `npx @paperboyseo/cli check draft.md` runs on your machine with no account, no key and no server, and is the default even when an API key is saved. For each sentence that links to a page it looks for the sentence and its numbers in that page and shows the closest source sentence (`source says: "..."`). It does not judge meaning. Each linked sentence is FOUND IN SOURCE, NOT IN SOURCE, CHECK BY HAND, COULD NOT READ SOURCE or NOT CHECKED, and the run ends in NOTHING FLAGGED (exit 0) or HOLD (exit 1). The words VERIFIED and PASS are not used by the local check.
- Every number in a linked sentence is looked up (years, 1 to 12, spelled-out numbers, percentages, money, `1.5K`), and it only counts next to matching words. A number that is on the page but elsewhere is CHECK BY HAND. Short sentences are compared too; too few meaningful words, or a negation on one side only, is CHECK BY HAND. A sentence with a number in a paragraph whose link stands on another sentence is printed and checked against that link.
- Draft reading: fenced code is skipped, images are not citations, addresses with one level of parentheses (Wikipedia), reference links, autolinks and bare URLs count as links, and a draft or page full of `[` or links no longer stalls the check (a line over 5,000 characters is reported as NOT CHECKED). A source that returns 404 or 500 is COULD NOT READ SOURCE, also when the draft has several sources.
- `--hosted` is the only way to send a draft to a server (it prints where first). `--local` is still accepted and does nothing. The package no longer asks for npm provenance when published.
- Careful fetching: http and https only, private, loopback and link-local addresses refused (also after DNS and after redirects), 3 MB and 15 second limits, at most 20 sources per run, user agent `paperboy-cli`. Printed text has control characters escaped.
- New flags: `--hosted` and `--banned <file>`. The hosted check is unchanged and still calls `/api/v1/fact-check` on your own server.
- The CLI now ships as one bundled file that includes the small part of the engine it uses, so the package still has no runtime dependencies.
- Engine: the rule checks, verdict assembly and claim mapping moved into `rules.ts`, `claims.ts` and `local.ts` (no model or zod needed); `checkArticle` behaves as before. A sentence that several blocking issues quote is now reported once.
- Dates are dates: "October 25", "Oct. 25", "25 October", "October 25th", "October 25, 2026", "October 25-27", "2026-10-25" and "10/25/2026" are one claim, looked up in the source in any of those forms, and reported as "The date ... does not appear in the linked source" when the source does not carry it. The day is no longer checked as a bare number. A number after a month name, as in "In May 25 percent of users" or "March 40 employees", is still checked as a number. A date with no link is shown as a note and is never counted as verified.

## 0.1.0 (2026-10-31)

Release notes: [docs/releases/v0.1.0.md](docs/releases/v0.1.0.md).


- First public cut of the open engine: topic selection with the SERP-strength gate, research, writing, the fact check, publish adapters (WordPress, Ghost, webhook; the hosted-blog and paste-in-prompt adapters need the web app), Search Console sync, rank loop.
- Fact check: rule checks, the pluggable `Judge` interface, the open rule-based `RuleJudge`, a model judge for your own Anthropic key, and the optional hosted verifier.
- Self-host: Docker Compose with Postgres, an API server, a worker and a migration job.
- `@paperboyseo/cli`: connect, topics, write, check, publish, status, report, mcp, with `--json`. Published to npm: `npx @paperboyseo/cli --help`.
- `paperboy mcp`: a stdio MCP server with eight tools (list_sites, suggest_topics, write_article, get_job, get_article, fact_check, publish_article, get_performance).
- `POST /api/v1/sites/{id}/publishing` on the self-host server: set and test a WordPress, Ghost or webhook target.
- `POST /api/v1/sites/{id}/articles` with no topic lets the pipeline pick one, so `paperboy write` works on its own.
- Safe self-host defaults: `PAPERBOY_ARTICLES_PER_WEEK=0` (the worker starts nothing by itself) and new sites hold passed articles for approval (`PAPERBOY_APPROVAL_MODE`).
- `PAPERBOY_ARTICLES_PER_WEEK` overrides a site's plan pace when it is set.
- `paperboy connect` keeps going when the server has no Google OAuth client.
- Migration test: all 14 migrations apply to a fresh in-memory Postgres (PGlite) on every test run.
- Database migrations renumbered into one clean sequence (the hosted product had two migrations sharing a number; they are now `0011` and `0012`).
