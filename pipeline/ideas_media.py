"""Pictures and narration for HiveMind Ideas.

Images: freely licensed pictures from the Ideas' own Wikipedia source articles (Wikimedia
Commons). Claude picks a cover and one picture per card from the candidates' file names
and descriptions (or none when nothing fits). Each picture is resized, stored in our
`card-images` bucket under ideas/<slug>/ and saved with its credit (author, licence and
the file's page, as the licences require):
    cards[i].image = {url, credit, page}       cards[0].cover = {url, credit, page}

Audio: one narration per Idea (OpenAI gpt-4o-mini-tts, the same voice as Today in 5),
stored at briefing-audio/ideas/<slug>.mp3. The app derives the URL from the slug.

Run:  venv/bin/python ideas_media.py            (every published Idea missing media)
      venv/bin/python ideas_media.py --force    (redo all)
      venv/bin/python ideas_media.py --only <slug>
"""
import html
import io
import os
import re
import sys
import time

import requests
from PIL import Image

from pipeline import run_claude_jobs, supabase, log

WIKI_API = "https://en.wikipedia.org/w/api.php"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
HEADERS = {"User-Agent": "HiveMindIdeas/1.0 (educational summaries; python-requests)"}
IMAGE_BUCKET = "card-images"
AUDIO_BUCKET = "briefing-audio"
# Licences we can show with a credit line. Anything else (fair use, unknown) is skipped.
FREE = re.compile(r"^(cc0|cc[ -]by(-sa)?[ -]?[\d.]*|public domain|pd|attribution|gfdl|no restrictions)", re.I)
SKIP_NAME = re.compile(r"(logo|icon|flag|symbol|signature|wordmark|seal|coat of arms|button|\.svg$|commons-|wiki|question_book|edit-clear|ambox)", re.I)

TTS_MODEL = "gpt-4o-mini-tts"
TTS_VOICE = "marin"
TTS_STYLE = ("You narrate a short, curious story about technology history for a mobile app. Warm, clear and "
             "engaged, like a good podcast host telling a friend something fascinating. Natural pace, short "
             "pauses between sections, light emphasis on names, dates and the twist.")


def _get(url, params):
    for attempt in range(5):
        time.sleep(1.0)
        r = requests.get(url, headers=HEADERS, timeout=30, params={**params, "format": "json", "maxlag": 5})
        if r.status_code != 429:
            r.raise_for_status()
            return r.json()
        time.sleep(10 * (attempt + 1))
    r.raise_for_status()


def _clean(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()


def candidates(article_titles, limit=24):
    """Usable pictures in the given articles: [{file, desc, credit, page, thumb}]."""
    files = []
    for title in article_titles:
        data = _get(WIKI_API, {"action": "query", "titles": title, "redirects": 1,
                                "prop": "images", "imlimit": 60})
        for page in data["query"]["pages"].values():
            for im in page.get("images", []):
                name = im["title"]
                if name not in files and not SKIP_NAME.search(name) and re.search(r"\.(jpe?g|png|tiff?)$", name, re.I):
                    files.append(name)
    out = []
    for i in range(0, len(files), 40):
        data = _get(COMMONS_API, {"action": "query", "titles": "|".join(files[i:i + 40]), "prop": "imageinfo",
                                   "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1200})
        for page in data.get("query", {}).get("pages", {}).values():
            info = (page.get("imageinfo") or [None])[0]
            if not info or info.get("width", 0) < 500 or info.get("height", 0) < 350:
                continue
            meta = info.get("extmetadata", {})
            lic = _clean(meta.get("LicenseShortName", {}).get("value"))
            if not FREE.search(lic):
                continue
            artist = _clean(meta.get("Artist", {}).get("value"))[:80] or "Unknown author"
            out.append({
                "file": page["title"].removeprefix("File:"),
                "desc": _clean(meta.get("ImageDescription", {}).get("value"))[:240],
                "credit": f"{artist} · {lic} · Wikimedia Commons",
                "page": info.get("descriptionurl"),
                "thumb": info.get("thumburl") or info.get("url"),
            })
        if len(out) >= limit:
            break
    return out[:limit]


PICK_SYSTEM = """You choose pictures for a short illustrated story in a tech news app: a cover and one picture per card.

You get the story (title and five cards) and numbered candidate pictures (file name and description) from Wikipedia articles about the topic.
- cover: the most striking picture that shows the story's subject (a person, machine, product, place or document). Prefer real photos of the thing itself.
- cards: for each of the 5 cards, the picture that best shows what that card is about, or -1 if none fits well. A loose but honest fit is fine; a misleading one is not (never show a different person, product or place than the card is about).
- Use each picture at most once, and do not reuse the cover on a card.
- Avoid maps, charts, diagrams with tiny text, screenshots of text, and low-information pictures unless the card is about exactly that."""

PICK_SCHEMA = {
    "type": "object",
    "properties": {"cover": {"type": "integer"}, "cards": {"type": "array", "items": {"type": "integer"}}},
    "required": ["cover", "cards"],
    "additionalProperties": False,
}


def _store_image(slug, name, url):
    # Wikimedia rate-limits fast downloads (429): pace them and back off.
    for attempt in range(5):
        time.sleep(2.0)
        r = requests.get(url, headers=HEADERS, timeout=30)
        if r.status_code != 429:
            break
        time.sleep(20 * (attempt + 1))
    r.raise_for_status()
    img = Image.open(io.BytesIO(r.content)).convert("RGB")
    img.thumbnail((1200, 1200))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=80, optimize=True)
    path = f"ideas/{slug}/{name}.jpg"
    supabase.storage.from_(IMAGE_BUCKET).upload(path=path, file=buf.getvalue(),
                                               file_options={"content-type": "image/jpeg", "upsert": "true"})
    return supabase.storage.from_(IMAGE_BUCKET).get_public_url(path).split("?")[0]


def add_images(ideas):
    """ideas: list of rows (slug, title, cards, sources). Returns {slug: new cards}."""
    cands = {}
    for idea in ideas:
        titles = [s["title"].removeprefix("Wikipedia: ") for s in idea["sources"]]
        try:
            cands[idea["slug"]] = candidates(titles)
        except Exception as e:
            log(f"  {idea['slug']}: could not list pictures ({e})")
    jobs = {}
    for idea in ideas:
        c = cands.get(idea["slug"]) or []
        if not c:
            continue
        story = f"Title: {idea['title']}\n" + "\n".join(f"Card {i + 1}: {k['heading']}. {k['body']}" for i, k in enumerate(idea["cards"]))
        pics = "\n".join(f"[{i}] {p['file']} | {p['desc']}" for i, p in enumerate(c))
        jobs[idea["slug"]] = (PICK_SYSTEM, f"{story}\n\nCandidate pictures:\n{pics}", PICK_SCHEMA, "low")
    picks = run_claude_jobs(jobs, "pick idea pictures")

    out = {}
    for idea in ideas:
        slug = idea["slug"]
        status, pick = picks.get(slug, ("none", None))
        if status != "ok":
            continue
        c = cands[slug]
        valid = lambda i: isinstance(i, int) and 0 <= i < len(c)
        cards = [{k: v for k, v in card.items() if k not in ("image", "cover")} for card in idea["cards"]]
        used = set()

        def attach(i, name):
            if not valid(i) or i in used:
                return None
            used.add(i)
            try:
                return {"url": _store_image(slug, name, c[i]["thumb"]), "credit": c[i]["credit"], "page": c[i]["page"]}
            except Exception as e:
                log(f"  {slug}: picture {name} failed ({e})")
                return None

        cover = attach(pick["cover"], "cover")
        if cover:
            cards[0]["cover"] = cover
        for n, i in enumerate((pick["cards"] + [-1] * 5)[:len(cards)]):
            im = attach(i, f"card{n + 1}")
            if im:
                cards[n]["image"] = im
        out[slug] = cards
        log(f"  {slug}: cover {'yes' if cover else 'no'}, {sum('image' in k for k in cards)} card picture(s)")
    return out


def narration_text(idea):
    parts = [idea["title"] + "."]
    parts += [f"{c['heading']}. {c['body']}" for c in idea["cards"]]
    parts.append(f"Why it matters today. {idea['why_today']}")
    return "\n\n".join(parts)[:3000]


def audio_path(slug):
    return f"ideas/{slug}.mp3"


def add_audio(idea):
    """Narrate one Idea and store it. Returns True on success (False without an OpenAI key)."""
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        return False
    r = requests.post("https://api.openai.com/v1/audio/speech", timeout=180,
                      headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                      json={"model": TTS_MODEL, "voice": TTS_VOICE, "input": narration_text(idea),
                            "instructions": TTS_STYLE, "response_format": "mp3"})
    r.raise_for_status()
    supabase.storage.from_(AUDIO_BUCKET).upload(path=audio_path(idea["slug"]), file=r.content,
                                               file_options={"content-type": "audio/mpeg", "upsert": "true"})
    return True


def has_audio(slug):
    url = supabase.storage.from_(AUDIO_BUCKET).get_public_url(audio_path(slug)).split("?")[0]
    return requests.head(url, timeout=15).ok


def run(ideas, force=False):
    need_img = [i for i in ideas if force or not any("image" in c or "cover" in c for c in i["cards"])]
    if need_img:
        for slug, cards in add_images(need_img).items():
            supabase.table("ideas").update({"cards": cards}).eq("slug", slug).execute()
    narrated = 0
    for idea in ideas:
        if not force and has_audio(idea["slug"]):
            continue
        try:
            narrated += add_audio(idea)
        except Exception as e:
            log(f"  {idea['slug']}: narration failed ({e})")
    log(f"Ideas media: pictures for {len(need_img)} idea(s) checked, {narrated} narration(s) made")


if __name__ == "__main__":
    q = supabase.table("ideas").select("slug, title, cards, sources, why_today").eq("status", "published")
    if "--only" in sys.argv:  # one slug or a comma-separated list
        q = q.in_("slug", sys.argv[sys.argv.index("--only") + 1].split(","))
    rows = q.execute().data
    if "--images-only" in sys.argv:  # redo pictures, keep the narration
        count = lambda cards: sum("image" in c for c in cards) + any("cover" in c for c in cards)
        before = {r["slug"]: count(r["cards"]) for r in rows}
        for slug, cards in add_images(rows).items():
            if count(cards) >= before[slug]:  # never end up with fewer pictures than before
                supabase.table("ideas").update({"cards": cards}).eq("slug", slug).execute()
            else:
                log(f"  {slug}: kept the old pictures ({before[slug]} > {count(cards)})")
    else:
        run(rows, force="--force" in sys.argv)
