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

For each sentence that links to a page, `check` looks for it in one sentence of that page and shows you both. It ends in NOTHING FLAGGED or HOLD. Use version 0.1.2 or later: 0.1.0 and 0.1.1 could mark a wrong number as FOUND IN SOURCE (see the changelog).

**Local, the default (no account, no key, no server).** It runs on your machine, also when an API key is saved. It fetches the page if you gave a URL, fetches each linked source and compares. Each linked sentence is reported as:

- `FOUND IN SOURCE`: a sentence on the linked page says it in the same words and with the same numbers. Only a, an, the, capital letters, punctuation, hyphens and quote marks, the way a number or unit is written (`1.5 million` or `1,500,000`, `km` or `kilometres`; `5m` with no currency sign is CHECK BY HAND), and who said it ("according to X", "says X", "(X)" at the start or end, where X is the link text) may differ. The name in that attribution is not checked against the page. The text around the sentence (for example a page that lists it as a myth) is not read. Under it, `source says: "..."` shows that source sentence.
- `NOT IN SOURCE`: a number is nowhere on the page, or the page shares almost no words.
- `CHECK BY HAND`: everything in between, so expect it for every reworded sentence. The tool puts your sentence and the closest source sentence side by side, says which words only one of them has, and a person decides.
- `COULD NOT READ SOURCE`: a linked page could not be fetched or has no readable text (404, 500, a PDF, a login page). With several links in one sentence, one unreadable link gives this result even if another link matched.
- `NOT CHECKED`: the line was longer than 5,000 characters, so it was not read.

A sentence with several links is FOUND IN SOURCE only when every linked page says it on its own. A sentence with a number and no link of its own, in a paragraph whose link stands on another sentence, is checked against that link. `NOTHING FLAGGED` needs every linked sentence FOUND IN SOURCE and nothing else blocking; a draft with no links is a HOLD, because nothing was compared.

What it does not do:

- It says nothing about the meaning or the context around that sentence, and nothing about whether the source itself is right.
- It cannot read pages that need JavaScript or a login, or PDFs. It reads only http and https pages, at most 20 sources per run.
- It reads links written as `[text](url)`. Reference links (`[text][1]` with `[1]: url`), `<autolinks>` and bare URLs are turned into links where possible. Images are not citations, fenced code is skipped, and a line over 5,000 characters is not read and is reported as NOT CHECKED.

`--banned` is a text file of claims you never want made, one per line. `--sources` is only used with `--hosted`. `--local` is accepted and does nothing, because local is the default.

Example output, from a real run on this `draft.md`:

```text
# Mount Everest facts

In 2010, both sides agreed that the height of Everest is 8,848 m, and Nepal recognises China's claim that the rock height of Everest is 8,844 m, according to [Wikipedia](https://en.wikipedia.org/wiki/Mount_Everest).

In 2010, both sides agreed that Everest is 8,848 m high, says [the same article](https://en.wikipedia.org/wiki/Mount_Everest).

In 2010, both sides agreed that the height of Everest is 9,100 m, says [the same article](https://en.wikipedia.org/wiki/Mount_Everest).
```

```text
Paperboy check (local, no model): draft.md
Read 1 of 1 linked source.

  FOUND IN SOURCE       In 2010, both sides agreed that the height of Everest is 8,848 m, and Nepal recognises China's claim that the rock height of Everest is 8,844 m, according to Wikipedia.
                         source says: "In 2010, both sides agreed that the height of Everest is 8,848 m, and Nepal recognises China's claim that the rock height of Everest is 8,844 m."
                         source: https://en.wikipedia.org/wiki/Mount_Everest
  CHECK BY HAND         In 2010, both sides agreed that Everest is 8,848 m high, says the same article.
                         source says: "In 2010, both sides agreed that the height of Everest is 8,848 m, and Nepal recognises China's claim that the rock height of Everest is 8,844 m."
                         The source sentence shares only part of the wording (57 percent of the key words). | source: https://en.wikipedia.org/wiki/Mount_Everest
  NOT IN SOURCE         In 2010, both sides agreed that the height of Everest is 9,100 m, says the same article.
                         source says: "In 2010, both sides agreed that the height of Everest is 8,848 m, and Nepal recognises China's claim that the rock height of Everest is 8,844 m."
                         9,100 m does not appear in the linked source. | source: https://en.wikipedia.org/wiki/Mount_Everest

HOLD: 1 of 3 linked sentences were found in their source. The rest need a look.
FOUND IN SOURCE means a sentence on the page says it in the same words and with the same numbers. It does not mean the source is right.

This check runs on your machine with no model and no account. It looks for each linked sentence in one sentence of the page
it links to, and shows you that sentence. FOUND IN SOURCE needs the same words and the same numbers. A reworded sentence is
CHECK BY HAND: you compare the two. It says nothing about the meaning or the context around that sentence, or whether the source is right.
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
