// SPDX-License-Identifier: AGPL-3.0-only
// Helpers for the fact-check endpoints: turn a web page into Markdown that keeps its links, find the cited sources,
// and map a quality Verdict onto the flat claim list the REST API returns. Pure functions, no network or database.
import { parse, type HTMLElement, type Node } from "node-html-parser";

export { verdictToChecks, type ClaimCheck, type ClaimStatus, type MapOptions } from "@/lib/quality/claims";
import type { ClaimCheck } from "@/lib/quality/claims";

const DROP = new Set(["script", "style", "noscript", "svg", "nav", "footer", "header", "form", "iframe", "aside", "button", "select", "template"]);
const BLOCK = new Set(["p", "div", "section", "article", "main", "ul", "ol", "table", "tr", "blockquote", "pre", "figure", "figcaption", "dl", "dt", "dd", "li"]);

/** Converts the main content of an HTML page to Markdown, keeping links as [text](absolute-url) so citations survive. */
export function htmlToMarkdown(html: string, baseUrl: string): string {
  const root = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false, pre: true } });
  const main = root.querySelector("article") ?? root.querySelector("main") ?? root.querySelector("[role=main]") ?? root.querySelector("body") ?? root;
  const out: string[] = [];
  const walk = (node: Node): string => {
    if (node.nodeType === 3) return node.text.replace(/\s+/g, " ");
    if (node.nodeType !== 1) return "";
    const el = node as HTMLElement;
    const tag = (el.rawTagName || "").toLowerCase();
    if (DROP.has(tag)) return "";
    const inner = () => el.childNodes.map(walk).join("");
    if (tag === "a") {
      const text = inner().replace(/\s+/g, " ").trim();
      const href = el.getAttribute("href") ?? "";
      if (!text || /^(mailto:|tel:|javascript:|#)/i.test(href)) return text;
      try {
        const abs = new URL(href, baseUrl);
        abs.hash = "";
        if (!/^https?:$/.test(abs.protocol)) return text;
        return `[${text.replace(/[\[\]]/g, "")}](${abs.toString().replace(/\)/g, "%29")})`;
      } catch {
        return text;
      }
    }
    if (tag === "br") return "\n";
    if (/^h[1-6]$/.test(tag)) {
      const t = inner().replace(/\s+/g, " ").trim();
      return t ? `\n\n${"#".repeat(Number(tag[1]))} ${t}\n\n` : "";
    }
    if (tag === "li") return `\n- ${inner().replace(/\s+/g, " ").trim()}\n`;
    if (tag === "td" || tag === "th") return ` ${inner().replace(/\s+/g, " ").trim()} |`;
    if (tag === "tr") return `\n|${inner()}\n`;
    if (BLOCK.has(tag)) return `\n\n${inner()}\n\n`;
    return inner();
  };
  out.push(main.childNodes.map(walk).join(""));
  return out.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Every http(s) link in Markdown, in order of first appearance, without duplicates. */
export function extractLinks(markdown: string): string[] {
  const seen = new Set<string>();
  for (const m of markdown.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) seen.add(m[1]);
  return [...seen];
}

export function hostOfUrl(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** The first Markdown H1, or the first line, used as the title when only Markdown was given. */
export function titleOfMarkdown(md: string): string {
  const h = /^#\s+(.+)$/m.exec(md);
  if (h) return h[1].trim().slice(0, 200);
  const first = md.split("\n").find((l) => l.trim());
  return (first ?? "Untitled").replace(/^#+\s*/, "").slice(0, 200);
}

/** The article endpoint only knows verified or held. */
export function simplifyChecks(checks: ClaimCheck[]): { claim: string; status: "verified" | "held"; source: string | null }[] {
  return checks.map((c) => ({ claim: c.claim, status: c.status === "verified" ? "verified" : "held", source: c.source ?? null }));
}
