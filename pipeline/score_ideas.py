"""Rank Ideas by how likely a casual reader is to tap them (column ideas.score, 0-100).

All published Ideas are scored together in one Claude call so the scores are relative to
each other. The app lists Ideas by score, then newest. Run after new Ideas are published
(ideas.py does this) or by hand:  venv/bin/python score_ideas.py [--dry]
"""
import sys

from pipeline import run_claude_jobs, supabase, log

SYSTEM = """You rank short tech stories for a news app's library. Score each from 0 to 100 for how likely a casual reader (not an engineer) is to tap it when scrolling.

Weigh, in this order:
1. Recognition: famous brands, products, people and things most people have heard of (Apple, Google, iPhone, Nvidia, Steve Jobs, Bitcoin, ChatGPT, GPS, Wi-Fi) score highest. Obscure people, firms and jargon score lowest.
2. Surprise: a twist, rivalry, failure, accident or counter-intuitive fact.
3. Relevance today: ties to things people use or hear about now.

Spread the scores out across the range; avoid ties. Return every slug exactly once."""

SCHEMA = {
    "type": "object",
    "properties": {
        "scores": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"slug": {"type": "string"}, "score": {"type": "integer"}},
                "required": ["slug", "score"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["scores"],
    "additionalProperties": False,
}


def run(dry=False):
    rows = supabase.table("ideas").select("slug, title, cards").eq("status", "published").execute().data
    if not rows:
        return {}
    listing = "\n".join(f"- {r['slug']}: {r['title']} — {(r['cards'][0]['body'] if r['cards'] else '')[:160]}" for r in rows)
    res = run_claude_jobs({"rank": (SYSTEM, f"Stories:\n{listing}", SCHEMA, "medium")}, "score ideas")
    status, body = res.get("rank", ("error", "no result"))
    if status != "ok":
        log(f"score ideas: {status} ({body})")
        return {}
    got = body.get("scores") or []
    known = {r["slug"] for r in rows}
    scores = {s["slug"]: max(0, min(100, int(s["score"]))) for s in got if s["slug"] in known}
    for slug, sc in sorted(scores.items(), key=lambda kv: -kv[1]):
        log(f"  {sc:3d}  {slug}")
        if not dry:
            supabase.table("ideas").update({"score": sc}).eq("slug", slug).execute()
    log(f"Scored {len(scores)}/{len(rows)} ideas" + (" (dry run)" if dry else ""))
    return scores


if __name__ == "__main__":
    run(dry="--dry" in sys.argv)
