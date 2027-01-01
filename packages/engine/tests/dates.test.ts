import { describe, expect, it } from "vitest";
import { findNumbers, isDateClaim, numberInText, ruleChecks, sentences } from "@/lib/quality";

const src = (t: string) => `${t} The rest of this page is filler text so that it reads like a page.`;

describe("dates are one claim, not bare numbers", () => {
  it("takes each usual date form as a single claim", () => {
    const cases: [string, string][] = [
      ["The event is on October 25.", "October 25"],
      ["The event is on Oct. 25.", "Oct. 25"],
      ["The event is on 25 October.", "25 October"],
      ["The event is on the 25th of October.", "25th of October"],
      ["The event is on October 25, 2026.", "October 25, 2026"],
      ["The event is on October 25th.", "October 25th"],
      ["The event runs October 25-27.", "October 25-27"],
      ["The event runs 25-27 October.", "25-27 October"],
      ["The event runs October 25 to November 2.", "October 25 to November 2"],
      ["The event is on 2026-10-25.", "2026-10-25"],
      ["The event is on 10/25/2026.", "10/25/2026"],
      ["The event is on 25/10/2026.", "25/10/2026"],
      ["The event is on 25 Oct.", "25 Oct"],
    ];
    for (const [sentence, claim] of cases) {
      expect(findNumbers(sentence), sentence).toEqual([claim]);
      expect(isDateClaim(claim), claim).toBe(true);
    }
  });

  it("does not count the day or year of a date as separate numbers", () => {
    expect(findNumbers("On October 25, 2026 we shipped 40 fixes.")).toEqual(["October 25, 2026", "40"]);
    expect(findNumbers("From October 25 to 27, 40 percent of users stayed.")).toEqual(["October 25 to 27", "40 percent"]);
  });

  it("finds each date form in a source, in any usual form", () => {
    const forms = [
      "The conference is October 25.",
      "The conference is Oct. 25.",
      "The conference is Oct 25.",
      "The conference is 25 October.",
      "The conference is the 25th of October.",
      "The conference is October 25th.",
      "The conference is on 2026-10-25.",
      "The conference is on 10/25/2026.",
      "The conference is on 25/10/2026.",
      "The conference is on 10/25/26.",
    ];
    for (const claim of ["October 25", "Oct. 25", "25 October"]) {
      for (const f of forms) expect(numberInText(claim, src(f)), `${claim} vs ${f}`).toBe(true);
    }
  });

  it("requires the year when the claim has one", () => {
    expect(numberInText("October 25, 2026", src("Held October 25, 2026 in Lisbon."))).toBe(true);
    expect(numberInText("October 25, 2026", src("Held 25 October 2026 in Lisbon."))).toBe(true);
    expect(numberInText("October 25, 2026", src("Held on 2026-10-25 in Lisbon."))).toBe(true);
    expect(numberInText("October 25, 2026", src("Held on 10/25/2026 in Lisbon."))).toBe(true);
    expect(numberInText("October 25, 2026", src("Held October 25, 2025 in Lisbon."))).toBe(false);
    expect(numberInText("October 25, 2026", src("Held October 25 in Lisbon."))).toBe(false);
    expect(numberInText("2026-10-25", src("Held October 25, 2026 in Lisbon."))).toBe(true);
    expect(numberInText("10/25/2026", src("Held 25 October 2026 in Lisbon."))).toBe(true);
  });

  it("does not find a date that the source does not have", () => {
    expect(numberInText("October 25", src("The conference is October 26."))).toBe(false);
    expect(numberInText("October 25", src("The conference is October 250 seats."))).toBe(false);
    expect(numberInText("October 25", src("The conference is November 25."))).toBe(false);
    expect(numberInText("October 5", src("The conference is October 15."))).toBe(false);
    expect(numberInText("October 25", src("There are 25 seats and October is busy."))).toBe(false);
    expect(numberInText("October 25", src("The conference is on 2026-11-25."))).toBe(false);
    expect(numberInText("2026-10-25", src("Seats: 25. Year 2026. Month 10."))).toBe(false);
    // A numeric date in a source is read month first ("5/6/2026" is May 6), never guessed day first unless the day is over 12.
    expect(numberInText("May 6", src("Held on 5/6/2026."))).toBe(true);
    expect(numberInText("June 5", src("Held on 5/6/2026."))).toBe(false);
  });

  it("does not take the numbers inside a date in the source as evidence for a figure", () => {
    const page = src("The summit is held on 25 October 2026 and on 2026-11-30 in Lisbon.");
    expect(numberInText("25 percent", page)).toBe(false);
    expect(numberInText("25", page)).toBe(false);
    expect(numberInText("30", page)).toBe(false);
    expect(numberInText("25", src("The summit has 25 seats and is held on 25 October 2026."))).toBe(true);
    expect(numberInText("25 percent", src("The summit is held on 25 October 2026. About 25 percent of seats are free."))).toBe(true);
    // a count after a month name in the source is a count, not a date
    expect(numberInText("25 percent", src("In May 25 percent of users left."))).toBe(true);
  });

  it("reads a hostile source in linear time", () => {
    const pages = ["25 October to ".repeat(70000), "October".concat(" ".repeat(900000), "25"), ("25 Oct to" + " ".repeat(300)).repeat(3000), "October 25 - ".repeat(80000)];
    const t = Date.now();
    for (const page of pages) {
      numberInText("October 25, 2026", page);
      numberInText("25 percent", page);
    }
    expect(Date.now() - t).toBeLessThan(5000);
  });

  it("matches ranges only as a range", () => {
    expect(numberInText("October 25-27", src("Join us October 25\u201327 for the show."))).toBe(true);
    expect(numberInText("October 25-27", src("Join us October 25 to 27 for the show."))).toBe(true);
    expect(numberInText("October 25-27", src("Join us October 25 - October 27 for the show."))).toBe(true);
    expect(numberInText("October 25-27", src("Join us 25-27 October for the show."))).toBe(true);
    expect(numberInText("October 25-27", src("Join us 25 October to 27 October for the show."))).toBe(true);
    expect(numberInText("October 25-27", src("Join us October 25 for the show, then October 27 for the party."))).toBe(false);
    expect(numberInText("October 25-27", src("Join us October 25-28 for the show."))).toBe(false);
    expect(numberInText("October 25-27", src("Join us October 25 for the show."))).toBe(false);
    expect(numberInText("October 25 to November 2", src("Open from Oct 25 through Nov 2 each year."))).toBe(true);
  });

  it("leaves real numbers next to a month name as number claims", () => {
    expect(findNumbers("In May 25 percent of users left.")).toEqual(["25 percent"]);
    expect(findNumbers("In March 25% of users left.")).toEqual(["25%"]);
    expect(findNumbers("March 40 employees joined.")).toEqual(["40"]);
    expect(findNumbers("In May 25 people left.")).toEqual(["25"]);
    expect(findNumbers("By June 30 customers had joined.")).toEqual(["30"]);
    expect(findNumbers("Feb 30 people came.")).toEqual(["30"]);
    expect(findNumbers("In May, 25 people left.")).toEqual(["25"]);
    // a month word that is not written as a name is a word
    expect(findNumbers("You may 25 times a day.")).toEqual(["25"]);
  });

  it("still takes a date when a plain word like is or and follows it", () => {
    expect(findNumbers("October 25 is the deadline.")).toEqual(["October 25"]);
    expect(findNumbers("Registration closes on October 25 and opens in May.")).toEqual(["October 25"]);
    expect(findNumbers("Registration closes October 25, and 40 seats remain.")).toEqual(["October 25", "40"]);
  });

  it("does not split a sentence after an abbreviated month", () => {
    const s = sentences("The summit is on Oct. 25 in Lisbon. It ends on Oct. 27.");
    expect(s.map((x) => x.text)).toEqual(["The summit is on Oct. 25 in Lisbon.", "It ends on Oct. 27."]);
  });

  it("keeps the old behaviour for years and plain numbers", () => {
    expect(findNumbers("Pricing in 2026 is up 12.5%.")).toEqual(["12.5%"]);
    expect(findNumbers("About 45% of 1,200 owners paid $2.65 in 2024, in 3 steps.")).toEqual(["45%", "1,200", "$2.65"]);
    expect(findNumbers("Sales were 25 in October 2026.")).toEqual(["25"]);
  });
});

describe("the rule check words a missing date as a date", () => {
  const sources = [{ url: "https://a.example/news", text: src("The summit takes place on 25 October 2026 in Lisbon.") }];
  const run = (md: string) => ruleChecks({ article: { title: "T", bodyMarkdown: md }, sources }, sentences(md));

  it("passes a date the source carries, in another form", () => {
    expect(run("The summit is on [October 25, 2026](https://a.example/news) in Lisbon.").stats).toEqual([]);
    expect(run("The summit is on October 25, 2026, says [the organisers](https://a.example/news).").stats).toEqual([]);
  });

  it("blocks a date the source does not carry", () => {
    const stats = run("The summit is on October 26, 2026, says [the organisers](https://a.example/news).").stats;
    expect(stats).toHaveLength(1);
    expect(stats[0]!.severity).toBe("block");
    expect(stats[0]!.problem).toBe("The date October 26, 2026 does not appear in the linked source.");
    expect(stats[0]!.problem).not.toMatch(/\b26 does not\b/);
  });

  it("words a wrong number in the same sentence as a number and a wrong date as a date", () => {
    const stats = run("On October 26, 2026 some 500 people came, says [the organisers](https://a.example/news).").stats;
    expect(stats).toHaveLength(1);
    expect(stats[0]!.problem).toBe("500 does not appear in the linked source. The date October 26, 2026 does not appear in the linked source.");
  });

  it("notes a date with no link, and does not block it", () => {
    const r = run("Updated October 5, 2026 after the summit.");
    expect(r.stats).toEqual([]);
    expect(r.unsourced).toHaveLength(1);
    expect(r.unsourced[0]!.severity).toBe("warn");
    expect(r.unsourced[0]!.problem).toBe("The date October 5, 2026 has no source link.");
  });

  it("still blocks a bare number with no link next to a date", () => {
    const r = run("On October 25, 2026 some 500 people came.");
    expect(r.stats).toHaveLength(1);
    expect(r.stats[0]!.problem).toBe("The number 500 has no source link.");
    expect(r.unsourced).toHaveLength(1);
  });

  it("checks a percentage after a month name as a percentage", () => {
    const other = [{ url: "https://a.example/news", text: src("About 30 percent of users left in May, the survey says.") }];
    const md = "In May 25 percent of users left, says [the survey](https://a.example/news).";
    const stats = ruleChecks({ article: { title: "T", bodyMarkdown: md }, sources: other }, sentences(md)).stats;
    expect(stats).toHaveLength(1);
    expect(stats[0]!.problem).toBe("25 percent does not appear in the linked source.");
  });
});
