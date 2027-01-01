# Changelog

All notable changes. Dates are UTC.

## 0.1.1 (2027-01-01)

Name: Check without an account
Headline: Keyless check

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
