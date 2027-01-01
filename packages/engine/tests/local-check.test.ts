import { describe, expect, it } from "vitest";
import { checkArticle, RuleJudge } from "@/lib/quality";
import { checkArticleLocal } from "@/lib/quality/local";
import type { QualityInput } from "@/lib/quality/types";

const input: QualityInput = {
  article: {
    title: "Reply times",
    bodyMarkdown: [
      "Median first reply time fell to 4 hours in 2026, according to [the support report](https://a.example/report).",
      "",
      "Customers wait 19 percent longer on weekends, says [the same report](https://a.example/report).",
      "",
      "The vendor guarantees a full refund within 90 days, see [their terms](https://b.example/terms).",
    ].join("\n"),
    faq: [{ q: "Why?", a: "Because." }],
  },
  sources: [
    { url: "https://a.example/report", text: "The support report shows the median first reply time fell to 4 hours in 2026. Weekend waits are 9 percent longer." },
    { url: "https://b.example/terms", text: "Refunds are available within 30 days of purchase for annual plans." },
  ],
};

describe("checkArticleLocal", () => {
  it("gives the same verdict as checkArticle with the RuleJudge, without a model object", async () => {
    const viaJudge = await checkArticle(input, new RuleJudge());
    const local = checkArticleLocal(input);
    expect(local).toEqual(viaJudge);
  });

  it("blocks a number that is not in the linked source", () => {
    const v = checkArticleLocal(input);
    const stats = v.checks.find((c) => c.id === "made_up_stats")!;
    expect(stats.issues.map((i) => i.problem).join(" ")).toContain("19 percent");
    expect(v.pass).toBe(false);
  });
});
