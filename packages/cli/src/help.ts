export const HELP = `paperboy - the open-source growth engine from the command line

Usage: paperboy <command> [options]

Commands:
  connect [site-url]     Sign in (device flow) and optionally add a site + Search Console
  topics                 Pick topics worth writing, from Search Console data
  write                  Write, fact-check and (optionally) publish an article
  check <url|file.md>    Look for each linked sentence and its numbers in one sentence of the page it links to (exit 1 on HOLD). No account
  publish <article-id>   Publish a drafted article
  status                 Show account, credits and site status
  report                 Search performance report for the site
  mcp                    Run an MCP server on stdio, so an AI agent can use these commands as tools

Global options:
  --json                 Print exactly one JSON object per command
  --site <id|domain>     Site to use (default: saved default, or your only site)
  --api-key <key>        API key (env PAPERBOY_API_KEY)
  --base-url <url>       API base URL (env PAPERBOY_BASE_URL, default https://paperboyseo.com)
  --no-color             Disable colored output (also honors NO_COLOR)
  -y, --yes              Do not ask for confirmation
  -h, --help             Show this help
  -v, --version          Show the version

Command options:
  connect  --self-host <url>  Use a self-hosted instance (saved as base_url)
           --api-key <key>    Skip the browser flow and save this key
           --no-wait          Print the Search Console link without waiting
           --no-open          Do not open the browser
  topics   -n, --n <count>    How many topics (default 5)
  write    --topic <id|text>  A topic id from \`paperboy topics\`, or free text in quotes
           --publish          Publish when the fact-check passes
           --wait / --no-wait Wait for the job (default: wait on a terminal)
  check    --banned <file>    Claims never to make, one per line
           --hosted           Send the draft to the hosted fact-check instead (needs an API key)
           --sources <file>   Extra source URLs or notes, one per line (only with --hosted)
           --local            Accepted, and does nothing: the check is local by default
  report   --days <n>         Window in days (default 28)
           --markdown         Render a markdown report on the server

Exit codes: 0 ok (local check: NOTHING FLAGGED), 1 HOLD or hosted fact-check failed (or nothing published), 2 error.
FOUND IN SOURCE: a sentence on the linked page says it in the same words and with the same numbers (only a, an, the, capital letters, punctuation, hyphens, quote marks, the way a number or
unit is written, and who said it may differ: "according to X", "says X", "(X)". The name X is not checked). NOT IN SOURCE: a number is nowhere on the page, or the page shares almost no words.
CHECK BY HAND: everything in between, so expect it for every reworded sentence. You compare the two sentences it shows.
It says nothing about meaning, about the text around the sentence, or about whether the source is right. A sentence needs a link to be checked: write [text](url).
Docs: https://paperboyseo.com/docs/cli`;
