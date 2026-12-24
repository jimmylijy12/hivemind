"""HiveMind Ideas: short original pieces on tech history, how things work, company
stories, big ideas and people.

For each topic in idea_topics.json that isn't in the `ideas` table yet:
  1. fetch the listed Wikipedia articles (the only source material),
  2. Claude writes the idea from that material only,
  3. a second Claude pass checks every claim against the material and returns a
     corrected version. Ideas that pass are published; the rest stay as drafts.

Every idea is also written to ideas_out/<slug>.json, plus ideas_out/review.md for a
human read-through.

Run:  venv/bin/python ideas.py            (batch, cheaper)
      venv/bin/python ideas.py --sync     (direct, faster)
      venv/bin/python ideas.py --limit 3  (only the first N new topics)
      venv/bin/python ideas.py --no-db    (write files only)
      venv/bin/python ideas.py --load     (insert ideas_out/*.json into the table)
      venv/bin/python ideas.py --propose 5  (Claude picks 5 new topics not covered yet,
                                            then writes and checks them; the weekly job)
"""
import json
import os
import sys
import time
from datetime import datetime, timezone

import requests

# Reuses the Claude helpers (model, batching, refusal fallback) and the Supabase client.
from pipeline import run_claude_jobs, supabase, log

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "ideas_out")
TOPICS_FILE = os.path.join(HERE, "idea_topics.json")
NO_DB = "--no-db" in sys.argv
LIMIT = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
PROPOSE = int(sys.argv[sys.argv.index("--propose") + 1]) if "--propose" in sys.argv else None

WIKI_API = "https://en.wikipedia.org/w/api.php"
# Wikimedia asks automated clients for a descriptive User-Agent.
WIKI_HEADERS = {"User-Agent": "HiveMindIdeas/1.0 (educational summaries; python-requests)"}
MAX_CHARS_PER_ARTICLE = 14000

KIND_LABEL = {"history": "Tech history", "how": "How it works", "company": "Company story",
              "idea": "Big idea", "people": "People"}


def fetch_wikipedia(title):
    """Plain-text extract of one article, following redirects. Returns (title, url, text).
    Requests are spaced out and 429s are retried, as Wikimedia asks of bots."""
    for attempt in range(6):
        time.sleep(1.5)
        r = requests.get(WIKI_API, headers=WIKI_HEADERS, timeout=30, params={
            "action": "query", "prop": "extracts|info", "explaintext": 1, "redirects": 1,
            "inprop": "url", "format": "json", "titles": title, "maxlag": 5,
        })
        if r.status_code != 429:
            break
        wait = int(r.headers.get("Retry-After", "0") or 0) or 10 * (attempt + 1)
        time.sleep(min(wait, 60))
    r.raise_for_status()
    pages = r.json()["query"]["pages"]
    page = next(iter(pages.values()))
    if "missing" in page or not page.get("extract"):
        raise RuntimeError(f"Wikipedia article not found: {title}")
    text = page["extract"]
    # Drop reference-style tail sections; they add length but no usable facts.
    for marker in ("\n== See also ==", "\n== References ==", "\n== Notes ==", "\n== Further reading =="):
        if marker in text:
            text = text.split(marker)[0]
    return page["title"], page["fullurl"], text[:MAX_CHARS_PER_ARTICLE]


def source_block(sources):
    return "\n\n".join(f"<source n=\"{i + 1}\" title=\"{t}\" url=\"{u}\">\n{text}\n</source>"
                       for i, (t, u, text) in enumerate(sources))


CARD_SCHEMA = {
    "type": "object",
    "properties": {"heading": {"type": "string"}, "body": {"type": "string"}},
    "required": ["heading", "body"],
    "additionalProperties": False,
}

IDEA_FIELDS = {
    "title": {"type": "string"},
    "cards": {"type": "array", "items": CARD_SCHEMA},
    "why_today": {"type": "string"},
    "keywords": {"type": "array", "items": {"type": "string"}},
}

WRITE_SCHEMA = {
    "type": "object",
    "properties": IDEA_FIELDS,
    "required": list(IDEA_FIELDS),
    "additionalProperties": False,
}

CHECK_SCHEMA = {
    "type": "object",
    "properties": {
        "problems": {"type": "array", "items": {"type": "string"}},
        "verdict": {"type": "string", "enum": ["pass", "fixed", "fail"]},
        **IDEA_FIELDS,
    },
    "required": ["problems", "verdict", *IDEA_FIELDS],
    "additionalProperties": False,
}

WRITE_SYSTEM = """You write "Ideas" for HiveMind, a tech news app: short, original pieces on tech history, how things work, company stories, big ideas and people. Readers are curious and smart, not specialists. A piece takes about two minutes to read, swiped card by card.

You receive a topic, an angle, and source material (Wikipedia articles). Write the piece.

Accuracy rules (most important):
- Use ONLY facts stated in the source material. Never add a fact, date, number, name or quote from memory, even if you are sure of it.
- If sources disagree or an account is disputed, say so briefly instead of picking one.
- If the angle claims something the sources don't support, follow the sources, not the angle. Correcting a popular myth is welcome when the sources support it.
- Opinions and characterisations ("a huge bet") must be attributed to someone in the sources, or left out.

Writing rules:
- title: a hook of 6-14 words that makes people want to read. No clickbait, no question marks unless it is a real question, no colons.
- cards: exactly 5. heading: 2-6 words. body: 35-60 words, plain English, concrete details, one idea per card. The five cards should tell a story with a beginning, a turn and a payoff; the last card gives the takeaway.
- Explain any technical term in a few words the first time it appears.
- why_today: 1-2 sentences (under 45 words) on what the idea means for technology people use or read about today: the lesson, pattern or mechanism that still applies. Do not retell or summarise the story; the reader has just read it. Keep to what the sources support; if they say nothing current, draw the connection in general terms without new facts.
- keywords: 5-10 lowercase terms that would appear in a news headline related to this idea (company names, products, technologies, people). Single words or short phrases.
- Do not refer to "the sources", "Wikipedia" or "this article". Write as a self-contained piece."""

CHECK_SYSTEM = """You are the fact-checker for HiveMind Ideas. You receive source material (Wikipedia articles) and a draft piece (title, five cards, why_today, keywords).

Check every factual claim in the draft (dates, numbers, names, events, causes, quotes, characterisations) against the source material only. Your own knowledge does not count as support.

Return:
- problems: one short line per claim that is not supported, is wrong, or is overstated (quote the claim and say why). Empty if none.
- verdict: "pass" if every claim is supported; "fixed" if you corrected or removed every problem in your returned version; "fail" if the piece can't be made accurate without being rewritten.
- the full corrected piece (title, cards, why_today, keywords). Change only what is needed to fix problems; keep the style and the exact shape (5 cards, same length limits). If the verdict is "pass", return the draft unchanged."""


PROPOSE_SCHEMA = {
    "type": "object",
    "properties": {"topics": {"type": "array", "items": {
        "type": "object",
        "properties": {
            "slug": {"type": "string"},
            "kind": {"type": "string", "enum": ["history", "how", "company", "idea", "people"]},
            "topic": {"type": "string", "enum": ["ai", "tech"]},
            "angle": {"type": "string"},
            "wiki": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["slug", "kind", "topic", "angle", "wiki"],
        "additionalProperties": False,
    }}},
    "required": ["topics"],
    "additionalProperties": False,
}

PROPOSE_SYSTEM = """You choose topics for HiveMind Ideas: short pieces on tech history, how things work, company stories, big ideas and people, for curious non-specialists who read tech news.

Good topics have a surprising turn or a payoff (a famous failure, an origin story, a myth corrected, a clever mechanism explained simply) and still connect to technology people use or read about today. Mix the kinds. Avoid anything already covered (the list you receive), near-duplicates of it, and current events.

For each topic return:
- slug: short, lowercase, hyphenated, unique.
- kind: history | how | company | idea | people. topic: ai or tech.
- angle: one sentence on the story to tell.
- wiki: 1-3 exact English Wikipedia article titles that cover the angle in depth (the writer may use only these)."""


def propose_topics(n, done_slugs):
    """Ask Claude for n new topics, keeping only ones whose Wikipedia articles exist."""
    rows = [] if NO_DB else supabase.table("ideas").select("slug, title").execute().data
    covered = "\n".join(f"- {r['slug']}: {r['title']}" for r in rows) or \
        "\n".join(f"- {t['slug']}: {t['angle']}" for t in load_topics())
    res = run_claude_jobs({"propose": (PROPOSE_SYSTEM,
                                       f"Already covered:\n{covered}\n\nPropose {n + 3} new topics.",
                                       PROPOSE_SCHEMA, "high")}, "propose topics")
    status, result = res.get("propose", ("error", None))
    if status != "ok":
        log(f"Ideas: topic proposal failed ({status})")
        return []
    out = []
    for t in result["topics"]:
        if t["slug"] in done_slugs or not t["wiki"]:
            continue
        out.append(t)
        if len(out) >= n:
            break
    return out


def load_topics():
    with open(TOPICS_FILE) as f:
        return json.load(f)


def existing_slugs():
    if NO_DB:  # files already written count as done
        return {f[:-5] for f in os.listdir(OUT_DIR) if f.endswith(".json")}
    rows = supabase.table("ideas").select("slug").execute().data
    return {r["slug"] for r in rows}


def valid_shape(idea):
    cards = idea.get("cards") or []
    return (len(cards) == 5 and all(c.get("heading") and c.get("body") for c in cards)
            and idea.get("title"))


def load_files():
    """Insert every ideas_out/*.json into the table (e.g. after a --no-db run)."""
    n = 0
    for f in sorted(os.listdir(OUT_DIR)):
        if f.endswith(".json"):
            with open(os.path.join(OUT_DIR, f)) as fh:
                supabase.table("ideas").upsert(json.load(fh), on_conflict="slug").execute()
            n += 1
    log(f"Ideas: loaded {n} file(s) into the ideas table")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    if "--load" in sys.argv:
        return load_files()
    done = existing_slugs()
    topics = propose_topics(PROPOSE, done) if PROPOSE else load_topics()
    todo = [t for t in topics if t["slug"] not in done]
    if LIMIT:
        todo = todo[:LIMIT]
    log(f"Ideas: {len(todo)} new topic(s) of {len(topics)}")
    if not todo:
        return

    sources = {}
    for t in todo:
        try:
            sources[t["slug"]] = [fetch_wikipedia(w) for w in t["wiki"]]
        except Exception as e:
            log(f"  {t['slug']}: skipped, could not fetch sources ({e})")
    todo = [t for t in todo if t["slug"] in sources]

    write_jobs = {
        t["slug"]: (WRITE_SYSTEM,
                    f"Topic type: {KIND_LABEL[t['kind']]}\nAngle: {t['angle']}\n\n{source_block(sources[t['slug']])}",
                    WRITE_SCHEMA, "high")
        for t in todo
    }
    drafts = run_claude_jobs(write_jobs, "write ideas")

    check_jobs = {}
    for slug, (status, result) in drafts.items():
        if status != "ok" or not valid_shape(result):
            log(f"  {slug}: write step failed ({status}: {result if status != 'ok' else 'bad shape'})")
            continue
        check_jobs[slug] = (CHECK_SYSTEM,
                            f"{source_block(sources[slug])}\n\n<draft>\n{json.dumps(result, indent=2)}\n</draft>",
                            CHECK_SCHEMA, "high")
    checked = run_claude_jobs(check_jobs, "check ideas")

    by_slug = {t["slug"]: t for t in todo}
    review = [f"# Ideas review ({datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC)\n"]
    published = drafted = 0
    for slug, (status, result) in checked.items():
        if status != "ok" or not valid_shape(result):
            log(f"  {slug}: check step failed ({status})")
            continue
        t = by_slug[slug]
        ok = result["verdict"] in ("pass", "fixed")
        row = {
            "slug": slug,
            "title": result["title"].strip(),
            "kind": t["kind"],
            "topic": t["topic"],
            "read_minutes": 2,
            "cards": [{"heading": c["heading"].strip(), "body": c["body"].strip()} for c in result["cards"]],
            "why_today": result["why_today"].strip(),
            "sources": [{"title": f"Wikipedia: {title}", "url": url} for title, url, _ in sources[slug]],
            "keywords": sorted({k.strip().lower() for k in result["keywords"] if k.strip()}),
            "status": "published" if ok else "draft",
            "check_notes": f"{result['verdict']}: " + (" | ".join(result["problems"]) or "no problems"),
            "published_at": datetime.now(timezone.utc).isoformat() if ok else None,
        }
        with open(os.path.join(OUT_DIR, f"{slug}.json"), "w") as f:
            json.dump(row, f, indent=2, ensure_ascii=False)
        if not NO_DB:
            supabase.table("ideas").upsert(row, on_conflict="slug").execute()
        published += ok
        drafted += not ok

        review.append(f"## {row['title']}\n*{KIND_LABEL[t['kind']]} · {row['status']} · check: {row['check_notes']}*\n")
        for c in row["cards"]:
            review.append(f"**{c['heading']}**  \n{c['body']}\n")
        review.append(f"**Why it matters today:** {row['why_today']}\n")
        review.append("Sources: " + " · ".join(f"[{s['title']}]({s['url']})" for s in row["sources"]) + "\n\n---\n")

    with open(os.path.join(OUT_DIR, "review.md"), "a") as f:
        f.write("\n".join(review))
    log(f"Ideas: {published} published, {drafted} kept as draft. Review: ideas_out/review.md")

    # Pictures and narration for the newly published ones (see ideas_media.py).
    if not NO_DB and published:
        import ideas_media
        new = [r for r in supabase.table("ideas").select("slug, title, cards, sources, why_today")
               .in_("slug", list(checked)).eq("status", "published").execute().data]
        ideas_media.run(new)
        import score_ideas
        score_ideas.run()


if __name__ == "__main__":
    main()
