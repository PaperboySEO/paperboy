# Changelog

All notable changes. Dates are UTC.

## 0.1.2 (2027-01-01)

Name: Stricter check
Headline: FOUND IN SOURCE is now given only when it is clearly right

- Update if you used the check in 0.1.0 or 0.1.1. Those versions could mark a wrong number as found: FOUND IN SOURCE in 0.1.1, VERIFIED in the 0.1.0 check that needed a server. A sentence with swapped numbers ("hired 12 staff and opened 7 stores" against "hired 7 staff and opened 12 stores"), a year taken from the next sentence, 1980s against 1990s, Q4 against Q3, $50 against 50 euros or 5 km against 5 miles could all pass. If you relied on a result from those versions, run it again with `npx @paperboyseo/cli@latest check draft.md`.
- FOUND IN SOURCE is now given only when it is clearly right. Everything the check cannot settle is CHECK BY HAND. An extra CHECK BY HAND is the price of that, and it is on purpose.
- One sentence, not a window. All numbers and dates of a linked sentence must stand in one sentence of the source. A number or year from the sentence before or after no longer counts. The share of matching key words is measured on that same sentence, and `source says` shows that sentence.
- Numbers are tied to the word next to them. Each number must have the same value, kind (plain, percent, money, year), unit or currency and qualifier as in the source, and must stand next to the same word. If two or more numbers are in play and the words or the order do not match one to one, the result is CHECK BY HAND. A number that is on the page but not tied to the same thing is CHECK BY HAND. A number that is not on the page at all is NOT IN SOURCE.
- Nothing is skipped in silence inside a checked sentence. Decades (1980s, the 80s), quarters and half years (Q4, fourth quarter, H1), fiscal years (FY2023), year ranges (2019-2021), ordinals, versions, days, weeks, levels, pages, `5G` and `2x` are compared or lead to CHECK BY HAND. Only list numbering such as "Step 3." at the start of a line is left out.
- Units and currencies must match: $ against euro or pound, US$ against C$ or A$, km against miles, kg against lb, hours against days, MB against GB, per month against per year, percent against percentage points, and a bare number against a money amount.
- Fractions and multiples (half, a third, 1/3, double, twice, triple, a dozen), negative numbers and "minus 5", ranges ("5 to 10" is not "5", and "from 20 to 35" is not "from 35 to 20"), "X of Y" in the same order, letters glued to digits (GPT-4, iPhone 15, 555-123-4567, 24/7) and number words (seven) are compared too. What cannot be read safely, such as `1.000` or `7,5`, is CHECK BY HAND.
- Qualifiers must match: about, more than, up to, at least, under, nearly. A different or missing qualifier is CHECK BY HAND. So is an opposite pair such as rose and fell, increase and decrease, more and less, higher and lower, and a negation on one side only.
- Several links in one sentence: FOUND IN SOURCE only when every linked source supports the sentence on its own. If some do and some do not, the result is CHECK BY HAND and the output names the link that does not. An unreadable link among them gives COULD NOT READ SOURCE, also when another link matched.
- No false alarm for the same figure written another way: `1.5 million`, `1,500,000` and `1.5m` are the same number, and so are `$1.2bn`, `$1.2B`, `$1.2 billion` and `$1,200,000,000`. A figure in European style such as `1.000` is CHECK BY HAND.
- The docs and the output now say what the check does not do. It does not judge meaning: it cannot tell "up to 50" from "at least 50" beyond asking for the same qualifier word, it knows only a short list of opposite words, and it cannot see a wrong subject. It reads no grammar: it checks only that names (capitalised words) come in the same order as in the source sentence and knows a short list of opposite verbs (bought and sold), so "Google bought Motorola" against "Motorola bought Google" is CHECK BY HAND, but a swap it cannot see (lowercase words such as "the bank" and "the firm") can still be FOUND IN SOURCE. It needs links written as `[text](url)` (reference links and bare URLs are turned into links where possible) and it cannot read pages that need JavaScript or a login.
- Removed wording that said every number is checked. The README, root README, help text and output footer are corrected, and the README no longer shows `demo.gif`, which used the old words VERIFIED and MISMATCH. The root README now shows real output and says that `check` needs no server and no account.
- Tests: a test for each of the cases above, a list of honest rewordings that must stay FOUND IN SOURCE, and a fuzz test with a fixed seed that changes numbers, units, currencies and years in a set of source sentences and asserts that no changed draft is ever FOUND IN SOURCE.
- Publishing: `repository.url` in `package.json` now uses the same capital letters as the GitHub repository, which npm provenance compares. The release workflow (`ci-workflows/release-cli.yml`) asks for provenance with `npm publish --provenance`. `package.json` does not, so a by-hand publish from a laptop still works.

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
