# @paperboyseo/cli

The command line for [Paperboy](https://paperboyseo.com), the open-source growth engine. Paperboy reads your Google Search Console data, picks topics worth writing, writes articles and checks them against their sources, publishes them and measures the result. This CLI drives all of that from your terminal or from CI.

- Zero runtime dependencies, Node 22 or newer. `npx @paperboyseo/cli check draft.md` works with no account and no key.
- Works against the hosted service (`https://paperboyseo.com`) or your own self-hosted instance.
- Every command has a stable `--json` mode.

## Install

Install from npm (Node 22 or newer):

```sh
npm install -g @paperboyseo/cli   # installs `paperboy` and `paperboy-seo`
paperboy connect
```

Or run it once without installing: `npx @paperboyseo/cli --help`. To hack on it, build from a clone: `npm ci --prefix packages/cli && npm run build --prefix packages/cli`.

Note: the unscoped npm package named `paperboy` is a different project, so do not `npx paperboy`.

## Quick start

```sh
paperboy connect https://yoursite.com   # sign in, add the site, connect Search Console
paperboy topics                         # what should we write next?
paperboy write --topic top_abc123 --wait
paperboy report
```

## Commands

Global flags: `--json`, `--site <id|domain>`, `--api-key <key>`, `--base-url <url>`, `--no-color`, `--yes`, `--help`, `--version`.

### connect

```sh
paperboy connect [site-url] [--self-host <baseUrl>] [--api-key <key>] [--no-wait] [--no-open]
```

Signs in with the OAuth 2.0 device flow: the CLI prints a short code and a URL, opens your browser, and waits until you approve. The API key is saved to the config file. With `--api-key` the browser step is skipped and the key you paste is saved as it is.

If you pass a site URL, Paperboy adds the site, saves it as your default, and walks you through the Search Console authorization. The CLI waits up to 5 minutes for it to complete; use `--no-wait` to just print the link.

```sh
paperboy connect https://yoursite.com
paperboy connect --self-host http://localhost:3000
paperboy connect --api-key pb_live_xxxxxxxx --self-host https://paperboy.example.com
```

### topics

```sh
paperboy topics [--n 5]
```

Lists the best topics to write next, each with why it was picked and the signals behind it (impressions, average position, SERP gate).

```
1. Best coffee grinders  [top_1]
   query: best coffee grinder
   why: Page two with rising impressions
   signals: 12,400 impressions, position 11.3, serp gate: pass
```

### write

```sh
paperboy write [--topic <id|"free text">] [--publish] [--wait | --no-wait]
```

Starts an article job. `--topic` takes a topic id from `paperboy topics`, or free text in quotes (anything containing whitespace is treated as text). Without `--topic` Paperboy picks one. With `--wait` (the default on a terminal) the CLI follows the job, then prints the title, status, URL and the fact-check summary (claims verified and held). Without it, the job id is printed and the command returns immediately. Each write sends an `Idempotency-Key` so retries never double-charge credits.

### check

```sh
paperboy check <url|file.md> [--json] [--banned banned.txt] [--hosted [--sources sources.txt]]
```

For each sentence that links to a page, `check` looks for the sentence and its numbers in one sentence of the page it links to, and shows you that sentence. It does not judge meaning. It ends in NOTHING FLAGGED or HOLD. Use version 0.1.2 or later: 0.1.0 and 0.1.1 could mark a wrong number as FOUND IN SOURCE (see the changelog).

**Local, the default (no account, no key, no server).** It runs on your machine, also when an API key is saved. It fetches the page if you gave a URL, fetches each linked source and compares. Each linked sentence is reported as:

- `FOUND IN SOURCE`: the sentence and all its numbers and dates are in one sentence of the source, and the check found nothing that differs. Under it, `source says: "..."` shows that source sentence so you can compare the two.
- `NOT IN SOURCE`: a number or a date is not on the page at all, or most of the key words are not in the source sentence.
- `CHECK BY HAND`: the check could not settle it. Examples: a number is on the page but not next to the same word, two or more numbers could have swapped places, a unit, currency or qualifier differs or is missing on one side, an opposite word such as rose and fell is on one side, only one side has a negation, too few meaningful words to compare, only part of the wording matches, a number written in a form it cannot read safely (such as `1.000` in European style), or several links where some support the sentence and some do not (the output names the link that does not).
- `COULD NOT READ SOURCE`: a linked page could not be fetched or has no readable text (404, 500, a PDF, a login page). With several links in one sentence, one unreadable link gives this result even if another link matched.
- `NOT CHECKED`: the line was longer than 5,000 characters, so it was not read.

How a sentence is compared. The check tries the few source sentences that share the most words and numbers with your sentence, one at a time, and keeps the best result. FOUND IN SOURCE needs one single source sentence that clearly supports it. All numbers and dates of your sentence must be in that same source sentence: a number or a year from the sentence before or after does not count. Each number must have the same value, kind (plain, percent, money, year, decade, quarter), unit or currency (km not miles, $ not euro, per month not per year, percent not percentage points) and qualifier (about, more than, up to, at least, under). Each number must also stand next to the same word as in the source: the word after it, and the word before it when there are several numbers. The same figure written another way is the same number: `1.5 million`, `1,500,000` and `1.5m`, or `$1.2bn` and `$1,200,000,000`, and `seven` and `7`. At least 60 percent of the key words must be in that source sentence. If the link between number and word is not clear, or the order of the pairs differs, the result is CHECK BY HAND. Only list numbering such as "Step 3." at the start of a line is left out.

A sentence with several links is FOUND IN SOURCE only when every linked page supports it on its own. A sentence with a number and no link of its own, in a paragraph whose link stands on another sentence, is printed and checked against that link. NUMBER WITHOUT SOURCE and BANNED CLAIM are reported as before. `NOTHING FLAGGED` needs every linked sentence FOUND IN SOURCE and nothing else blocking; a draft with no links is a HOLD, because nothing was compared.

What it does not do:

- It does not judge meaning. `FOUND IN SOURCE` means the words and numbers are in one source sentence, not that the source says the same thing. Read the `source says` line yourself.
- It cannot tell "up to 50" from "at least 50" beyond asking for the same qualifier word, and it knows only a short list of opposite words (rose and fell, more and less, increase and decrease, higher and lower). It cannot see a wrong subject.
- It reads no grammar. It checks that names (capitalised words) come in the same order as in the source sentence, and it knows a short list of opposite verbs (bought and sold, opened and closed). "Google bought Motorola" against "Motorola bought Google" is CHECK BY HAND, but a swap it cannot see (lowercase words such as "the bank" and "the firm") can still be FOUND IN SOURCE.
- It cannot read pages that need JavaScript or a login, or PDFs. It reads only http and https pages, at most 20 sources per run.
- It reads links written as `[text](url)`. Reference links (`[text][1]` with `[1]: url`), `<autolinks>` and bare URLs are turned into links where possible. Images are not citations, fenced code is skipped, and a line over 5,000 characters is not read and is reported as NOT CHECKED.

`--banned` is a text file of claims you never want made, one per line. `--sources` is only used with `--hosted`. `--local` is accepted and does nothing, because local is the default.

Example output (the source sentences are shortened):

```text
Paperboy check (local, no model): draft.md
Read 1 of 1 linked source.

  FOUND IN SOURCE       Mount Everest is 8,848 m above sea level, according to Wikipedia.
                         source says: "...cause the Earth bulges at the equator.(50) This is despite Chimborazo having a peak of 6,268 m (20,564.3 ft) above sea level versus Mount Everest's 8,848 m (29,028.9 ft)."
                         source: https://en.wikipedia.org/wiki/Mount_Everest
  NOT IN SOURCE         The mountain is about 9,100 m tall, says the same article.
                         source says: "...of base to summit, Denali (also called Mount McKinley) in Alaska is taller than Everest as well.(note 6) Despite its height above sea level of only 6,190 m (20,308 ft),..."
                         about 9,100 m does not appear in the linked source. The source sentence shares only part of the wording (50 percent of the key words). | source: https://en.wikipedia.org/wiki/Mount_Everest

HOLD: 1 of 2 linked sentences were found in their source. The rest need a look.
FOUND IN SOURCE means the numbers and words are in one sentence of the source. It does not mean the source says the same thing.

This check runs on your machine with no model and no account. It looks for each linked sentence and its numbers in one
sentence of the page it links to, and shows you that sentence. It does not judge meaning: a source can share the words
and still disagree. It reads no grammar: who did what to whom is only checked by the order of the names. Read the two side by side.
It cannot read pages that need JavaScript or a login.
The full check, and the writing: https://paperboyseo.com/?utm_source=cli
```

Fetching is careful: http and https only, no private, loopback or link-local addresses (checked on the address, after DNS, at connect time and after every redirect), at most 5 redirects, 3 MB per page, 15 seconds per request, at most 20 sources per run, user agent `paperboy-cli`. Printed text has control characters escaped.

**Hosted, only with `--hosted`.** The draft is sent to the server you connected to (the command prints `Sending this draft to <base url>` first), through `POST /api/v1/fact-check`, which your self-hosted server provides. It needs an API key (`paperboy connect`, `--api-key` or `PAPERBOY_API_KEY`). `--sources` is a text file with one extra source URL per line (blank lines and lines starting with `#` are ignored). The hosted service exposes its check as `/api/v1/check` instead, so point `--hosted` at your own server.

Exit codes: 0 NOTHING FLAGGED, 1 HOLD (or a failed hosted check), 2 error (missing file, unreadable page, bad usage). With `--json` one object is printed, for example:

```json
{"ok":true,"command":"check","data":{"mode":"local","model_used":false,"verdict":"HOLD","pass":false,"claims_total":2,"claims_found":1,"checks":[{"claim":"...","status":"found","source":"https://...","closest_source_sentence":"..."}],"sources":[{"url":"https://...","read":true}],"note":"..."}}
```

Statuses in local mode: `found`, `not_in_source`, `check_by_hand`, `could_not_read`, `not_checked`, `no_source`, `banned_claim`, `unlinked`. In CI:

```sh
paperboy check docs/launch-post.md || exit 1
```

### publish

```sh
paperboy publish <article-id>
```

Publishes an article through the site's configured publish method. On a terminal it asks for confirmation unless you pass `--yes`.

### status

```sh
paperboy status
```

Shows the account owner, the credits balance (when credits are enabled), the site domain, its publish method, whether Search Console is connected, and the latest articles.

### report

```sh
paperboy report [--days 28] [--markdown]
```

Prints totals (clicks, impressions, average position, CTR), a unicode sparkline of daily clicks and the last seven days. With `--markdown` the server renders a full markdown report instead.

### mcp

```sh
paperboy mcp
```

Runs a Model Context Protocol server on stdio, so an AI agent can use the commands above as tools (`list_sites`, `suggest_topics`, `write_article`, `get_job`, `get_article`, `fact_check`, `publish_article`, `get_performance`). It uses the same key and base URL as every other command. Setup for Claude Code, Claude Desktop and Cursor: [docs/mcp.md](../../docs/mcp.md).

## Choosing a site

Resolution order: `--site <id|domain>`, then the saved `default_site`, then the only site on your account. If you have several sites and none is selected, the CLI lists them and exits with an error.

## JSON output

With `--json`, every command prints exactly one JSON object on stdout and nothing else. Progress text and the device-flow code go to stderr.

Success:

```json
{ "ok": true, "command": "topics", "data": { "topics": [] } }
```

`data` is the API response for the command (for `write --wait` it is `{ "job_id", "article" }`, for `connect` it holds the base URL, a masked key preview, the config path and the site).

Failure:

```json
{ "ok": false, "error": { "code": "unauthorized", "message": "...", "status": 401 } }
```

`status` is present for HTTP errors. Error codes come from the API when available, plus CLI codes such as `usage`, `network_error`, `timeout`, `bad_response`, `job_failed`, `site_required`, `no_site`, `expired_token` and `access_denied`.

## Exit codes

| Code | Meaning |
| ---- | ------- |
| 0 | Success (for `check`: NOTHING FLAGGED) |
| 1 | `check` did not pass (HOLD), or `publish` did not publish |
| 2 | Error: bad usage, network or API error, job failure |

In `--json` mode a failing `check` still prints `"ok": true` (the command ran) with `data.pass` set to `false`, and exits 1.

## Configuration

Settings resolve in this order: command-line flag, then environment variable, then config file.

| Setting | Flag | Environment | Config key |
| ------- | ---- | ----------- | ---------- |
| API key | `--api-key` | `PAPERBOY_API_KEY` | `api_key` |
| Base URL | `--base-url` | `PAPERBOY_BASE_URL` | `base_url` |
| Site | `--site` | none | `default_site` |

The config file lives at `~/.config/paperboy/config.json` (or `$XDG_CONFIG_HOME/paperboy/config.json`; `PAPERBOY_CONFIG_DIR` overrides the directory). The directory is created with mode 0700 and the file with mode 0600. The CLI never prints your API key, only the first 12 characters followed by `...`.

Other environment variables: `NO_COLOR` (disable color), `FORCE_COLOR` (enable color), `PAPERBOY_NO_OPEN=1` (never open a browser).

## Self-hosting

Point the CLI at your own instance once and it remembers:

```sh
paperboy connect --self-host http://localhost:3000
paperboy status
```

Or per command: `paperboy topics --base-url http://localhost:3000`, or set `PAPERBOY_BASE_URL`.

## Development

```sh
npm ci
npm run build
npm test
```

Tests run the CLI end to end against a local mock HTTP server.

## License

AGPL-3.0-only, copyright Hive Asset Group, LLC. See the LICENSE file in this package.
