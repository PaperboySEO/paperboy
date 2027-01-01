<div align="center">

<img src="docs/assets/logo.svg" alt="Paperboy logo" width="72" height="72">

# Paperboy

**An open-source article engine for small business sites. The hosted and self-hosted writer runs a fact check before it publishes and holds the article if it fails. The free local command looks for each linked sentence and its numbers in one sentence of the page it links to.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-%E2%89%A522-339933.svg)
![Status: alpha](https://img.shields.io/badge/status-v0.1%20alpha-orange.svg)

[Hosted version](https://paperboyseo.com) · [Free AI visibility checker](https://paperboyseo.com/tools/ai-visibility) · [Quickstart](#quickstart) · [How the fact check works](#how-the-fact-check-works)

</div>

## Free local check

```bash
npx @paperboyseo/cli check draft.md
```

No account, no key, no server. For each sentence that links to a page, it looks for the sentence and its numbers in one sentence of that page, and shows you that source sentence. It does not judge meaning. With this `draft.md`:

```text
# Mount Everest facts

Mount Everest is 8,848 m above sea level, according to [Wikipedia](https://en.wikipedia.org/wiki/Mount_Everest).

The mountain is about 9,100 m tall, says [the same article](https://en.wikipedia.org/wiki/Mount_Everest).
```

the output looks like this (the exit code is 0 on NOTHING FLAGGED, 1 on HOLD and 2 on an error):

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

Each linked sentence gets one of: FOUND IN SOURCE, NOT IN SOURCE, CHECK BY HAND, COULD NOT READ SOURCE or NOT CHECKED. A sentence is FOUND IN SOURCE only when its words and all its numbers and dates are in one sentence of the source, and each number has the same value, unit or currency, qualifier (about, more than, up to, at least) and the same word next to it. Anything the check cannot settle is CHECK BY HAND, for example a number that is on the page but next to other words, or two numbers that could have swapped places. A number that is not on the page at all is NOT IN SOURCE. An extra CHECK BY HAND is the price of not calling a wrong number found.

What it does not do:

- It does not judge meaning. FOUND IN SOURCE means the words and numbers are in one source sentence, not that the source says the same thing. Read the `source says` line.
- It cannot tell "up to 50" from "at least 50" beyond asking for the same qualifier word, it knows only a short list of opposite words (rose and fell, more and less), and it cannot see a wrong subject.
- It reads no grammar. It checks that names (capitalised words) come in the same order as in the source sentence, and it knows a short list of opposite verbs (bought and sold, opened and closed). "Google bought Motorola" against "Motorola bought Google" is CHECK BY HAND, but a swap it cannot see (lowercase words such as "the bank" and "the firm") can still be FOUND IN SOURCE.
- A sentence with several links is FOUND IN SOURCE only when every linked page supports it on its own. If one link does not, it is CHECK BY HAND and the output names that link. If one link cannot be read, it is COULD NOT READ SOURCE.
- It reads links written as `[text](url)`. Reference links and bare URLs are turned into links where possible. Images are not citations, fenced code is skipped, and a line over 5,000 characters is not read.
- It cannot read pages that need JavaScript or a login, or PDFs. It reads only http and https pages, at most 20 sources per run.

It needs Node 22 or newer and an internet connection, and it does not send your draft anywhere. The default is local, also when you are signed in; `--hosted` is the only way to send it to a server. It works on a live page too: `npx @paperboyseo/cli check https://your-site.com/post`. Add `--json` for machine output. Use version 0.1.2 or later: 0.1.0 and 0.1.1 could mark a wrong number as found (see the [changelog](CHANGELOG.md)).

Also free, no account: the [article checker](https://paperboyseo.com/tools/article-check) runs ten structure checks on any blog post URL (author, sources for numbers, dates, headings and more). It does not compare sentences with their sources; the command above does.

## What it is

Paperboy reads your Google Search Console data, picks a topic, researches it on the live web, and writes the article with Claude. Then it compares the draft with the exact source text it saved while researching.

- A number that is not in the cited page blocks the article.
- A link to a page it never read blocks the article.
- A claim the source does not support blocks the article.

An article that still fails after one fix pass is held for a human. It is never published by itself.

Paperboy does not promise rankings or traffic. It makes articles you can check.

You can run it yourself (this repository, free, you pay your own Anthropic bill) or let us run it at [paperboyseo.com](https://paperboyseo.com). The hosted first article is free, no card.

## Quickstart

You need Docker and an [Anthropic API key](https://console.anthropic.com).

```bash
git clone https://github.com/paperboyseo/paperboy.git && cd paperboy
cp .env.example .env        # set ANTHROPIC_API_KEY, PAPERBOY_ADMIN_EMAIL and PAPERBOY_ADMIN_PASSWORD; change the passwords
docker compose up --build   # Postgres, migrations, API server and worker on http://localhost:3000
```

On every start the `migrate` service applies new database migrations, sets the app role's password and creates your operator account. Then the API server and the worker start. Check it with `curl http://localhost:3000/api/health`.

Drive it with the CLI, published to npm as `@paperboyseo/cli` (Node 22 or newer):

```bash
npm install -g @paperboyseo/cli   # or run any command with: npx @paperboyseo/cli --help

paperboy connect https://your-site.com --self-host http://localhost:3000
paperboy check https://your-site.com/some-article   # local check of any live page; add --hosted to use your server
paperboy topics                                      # what it would write next, and why
paperboy write --wait                                # research, write, fact check; waits for your OK, or is held if it fails
paperboy publish <article-id>                        # publish a passed article to the site's target
```

`connect` prints a URL and a code. Open the URL and enter the code and your `PAPERBOY_ADMIN_PASSWORD`. Nothing is spent on your Anthropic key until you run `paperboy write`: the worker's schedule is off (`PAPERBOY_ARTICLES_PER_WEEK=0`) and a passed article waits for your `publish`. The [self-host guide](docs/self-host.md) covers the two extra steps for a full loop: Search Console needs your own Google OAuth client, and publishing needs a target (WordPress, Ghost or a signed webhook).

## How the fact check works

The code is in `packages/engine/src/lib/quality` and `packages/engine/src/lib/engine/pipeline.ts`.

```mermaid
flowchart TD
  A["Pick a topic<br/>Search Console data + SERP-strength gate"] --> B["Research<br/>web search, read up to 6 pages"]
  B --> C[("Save the exact text of every page read<br/>article_sources")]
  C --> D["Write the draft<br/>every factual sentence links its source"]
  D --> E["Rule checks, no model<br/>numbers are in the cited text<br/>links point at pages that were read<br/>banned claims, house style"]
  E --> F["Judge<br/>each cited sentence vs the best passages of its source"]
  F --> G{"No blocking issue<br/>and score 70 or more?"}
  G -- yes --> H["Publish, or wait for your approval"]
  G -- no --> I["One fix pass<br/>only the flagged paragraphs"]
  I --> J["Check again"]
  J -- passes --> H
  J -- still fails --> K["HELD: status needs_review<br/>never published"]
```

1. **Sources are saved.** Paperboy reads up to 6 pages and stores the text of each, up to 24,000 characters per page. Every check runs against those stored texts.
2. **Rule checks run first and need no model.** A percentage, an amount of money, a decimal or most whole numbers of 13 or more in a cited sentence must appear in the page it links. Bare years and whole numbers from 1 to 12 are not looked up by this rule (the free local command above does compare them). A link must point at a page that was read. Banned claims and words are matched exactly.
3. **A judge reads each cited sentence next to the closest passages of its source** and answers `supported`, `partly_supported` or `not_supported`. With `ANTHROPIC_API_KEY` set, the judge is Claude Haiku 4.5. Without a key it uses `RuleJudge`, a word-overlap score that needs no model.
4. **The verdict is mechanical.** Each blocking issue costs 12 points and each warning costs 2 (warnings capped at 20). An article passes with zero blocking issues and a score of at least 70.
5. **It fails closed.** A failing article gets one fix pass on the flagged paragraphs, then the whole check runs again. If it still fails it goes to `needs_review` and is not published. If you disagree, you can publish anyway through the API with `{"force": true}`.

What it cannot do: it cannot tell whether a source is right, only whether the article says what the source says. `RuleJudge` is a baseline and will accept a paraphrase that overlaps the source's wording. Full method: [docs/fact-check.md](docs/fact-check.md).

You can run the check on any page or draft. It runs locally on your machine by default (the check above). Add `--hosted` to run the fact check on the server you connected to instead; that sends the draft there:

```bash
paperboy check draft.md      # exit code 0 NOTHING FLAGGED, 1 HOLD, 2 error, so it works in CI
paperboy check https://example.com/blog/post
```

## Self-host or hosted

| | Self-host (this repo) | [Paperboy hosted](https://paperboyseo.com) |
|---|---|---|
| Who runs it | You | We do |
| Price | Free, plus your own Anthropic bill | First article free, no card. Plans from $49 a month, see [pricing](https://paperboyseo.com/pricing) |
| Model key | Your Anthropic key | Included |
| Where articles go | WordPress, Ghost, signed webhook | Those, plus a hosted blog on your domain |
| Fact check | Open: rules plus Claude or `RuleJudge` | The hosted verifier |
| CLI, REST API, MCP | Yes | Yes |
| Dashboard and billing | No | Yes |
| Support | GitHub issues | Email |

The loop is open under AGPL-3.0. The hosted verifier, cross-site learning and billing are not in this repository. Self-hosting for your own sites is free. If you modify Paperboy and offer it to others as a service, the AGPL requires you to publish your changes.

## Configuration

Set these in `.env` (see [.env.example](.env.example)). The main ones:

| Variable | Needed | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | To write | Research, writing and the model judge. Without it, `paperboy check` still works (the free local check needs no key), and the self-host fact check uses `RuleJudge`. |
| `POSTGRES_PASSWORD`, `PAPERBOY_DB_PASSWORD` | Yes | Database passwords. |
| `APP_SECRET` | Yes | At least 24 characters. Signs OAuth state and email links. |
| `PAPERBOY_ADMIN_EMAIL`, `PAPERBOY_ADMIN_PASSWORD` | Yes | The operator account. The password (8+ characters) approves CLI logins. |
| `PAPERBOY_ARTICLES_PER_WEEK` | No | Articles per site per week that the worker starts on its own. `0` means only when you run `paperboy write`. |
| `PAPERBOY_APPROVAL_MODE` | No | `approve` (default): a passed article waits for `paperboy publish`. `autopilot`: it publishes by itself. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No | Your Google OAuth client, for Search Console (`webmasters.readonly`). |
| `SERPER_API_KEY` | No | A real Google top 10 for the SERP-strength gate. Without it a web search stands in. |

The full list, with defaults, is in the [self-host guide](docs/self-host.md). Per-article cost caps (6 web searches, 1.50 USD, 600,000 tokens) are in `packages/engine/src/config/models.ts`. An article that would cross one is stopped and held.

## Use it from an AI agent (MCP)

`paperboy mcp` runs a Model Context Protocol server over stdio. Tools: `list_sites`, `suggest_topics`, `get_job`, `get_article`, `get_performance` (read only), `fact_check`, `write_article` (spends your Anthropic credit) and `publish_article` (makes content public).

```bash
claude mcp add paperboy -- node /path/to/paperboy/packages/cli/dist/cli.js mcp
```

Skill install for Claude Code, Cursor, Codex, OpenClaw and Hermes Agent: `npx skills add paperboyseo/paperboy`. Details: [docs/mcp.md](docs/mcp.md), [docs/agents.md](docs/agents.md).

## CLI commands

Every command takes `--json`. Exit codes: 0 ok, 1 fact check failed or nothing published, 2 error.

`connect`, `topics`, `write`, `check`, `publish`, `status`, `report`, `mcp`.

`check` runs on your machine by default and needs no account. `--hosted` sends the draft to the server you connected to, through `/api/v1/fact-check` on your own self-host (the hosted service exposes its check at `/api/v1/check`, so `--hosted` does not work against it yet). Details and JSON shapes: [packages/cli/README.md](packages/cli/README.md). The REST API is in [docs/api.md](docs/api.md).


## What is in this repository

| Path | Contents |
|---|---|
| `packages/engine` | Topic selection, research, writing, fact check, publish adapters, Search Console sync, rank loop, API server and worker |
| `packages/db` | Postgres migrations and the runner |
| `packages/cli` | The `paperboy` command and the MCP server |
| `docs/` | Self-host guide, fact-check method, REST API, MCP |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Security reports go to security@paperboyseo.com, see [SECURITY.md](SECURITY.md). What is planned: [ROADMAP.md](ROADMAP.md).

## License

[AGPL-3.0](LICENSE). Copyright Hive Asset Group, LLC. The name and logo are not licensed, see [NOTICE](NOTICE).
