# Changelog

All notable changes. Dates are UTC.

## 0.1.1 (2027-01-01)

Name: Check without an account
Headline: Keyless check

- Keyless check: `npx @paperboyseo/cli check draft.md` now runs on your machine with no account, no key and no server. It fetches the page if you give a URL, reads each linked source and runs the open rule checks (numbers must be in the cited text, the rule judge compares key words, banned claims), then prints VERIFIED, MISMATCH or COULD NOT READ SOURCE for each linked sentence and ends in PASS or HOLD. A source that cannot be fetched is never counted as verified.
- The keyless check is the rule check without a model. It cannot judge meaning or tone and cannot read pages that need JavaScript or a login. Exit codes are 0 PASS, 1 HOLD, 2 error, and `--json` prints one object.
- Careful fetching: http and https only, private, loopback and link-local addresses refused (also after DNS and after redirects), 3 MB and 15 second limits, at most 20 sources per run, user agent `paperboy-cli`. Printed text has control characters escaped.
- New flags: `--local` (run the keyless check even when signed in) and `--banned <file>`. Signed-in `check` is unchanged and still calls `/api/v1/fact-check` on your own server.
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
