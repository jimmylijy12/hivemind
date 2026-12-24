"""One-off (2026-12-24): move the last 30 days of "tech" cards into the finer topics.
AI cards stay in "ai". Uses the same model and batching as the pipeline.
Run: venv/bin/python reclassify.py [--dry]"""
import sys
from datetime import datetime, timedelta, timezone
from pipeline import run_claude_jobs, supabase, log, CATEGORIES, CATEGORY_GUIDE

TOPICS = [c for c in CATEGORIES if c != "ai"]
SYSTEM = f"""You sort tech news stories into one topic for a news app. Topics: {", ".join(TOPICS)}. {CATEGORY_GUIDE}
Return the single best topic."""
SCHEMA = {"type": "object", "properties": {"category": {"type": "string", "enum": TOPICS}},
          "required": ["category"], "additionalProperties": False}

since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
rows = supabase.table("news_cards").select("id, headline, body").eq("category", "tech").gte("published_at", since).execute().data
log(f"Reclassify: {len(rows)} tech card(s)")
jobs = {r["id"]: (SYSTEM, f"Headline: {r['headline']}\n\n{(r['body'] or '')[:700]}", SCHEMA, "low") for r in rows}
res = run_claude_jobs(jobs, "reclassify")
counts = {}
for cid, (status, out) in res.items():
    if status != "ok":
        continue
    cat = out["category"]
    counts[cat] = counts.get(cat, 0) + 1
    if "--dry" not in sys.argv:
        supabase.table("news_cards").update({"category": cat}).eq("id", cid).execute()
log(f"Reclassify: {counts}")
