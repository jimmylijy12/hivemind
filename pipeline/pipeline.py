import os
import re
import io
import sys
import json
import html as html_lib
import time
import uuid
import calendar
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone, date
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

import anthropic
import feedparser
import requests
from dotenv import load_dotenv
from supabase import create_client
from PIL import Image

load_dotenv()

DRY_RUN = "--dry-run" in sys.argv  # fetch feeds and report only; no DB writes, no LLM calls
# Default: Claude calls go through the Message Batches API (50% cheaper, results usually in
# minutes, at most 24h). --sync calls Claude directly (full price, immediate).
SYNC = "--sync" in sys.argv
BATCH_POLL_SECONDS = 30

# Reads ANTHROPIC_API_KEY from the environment / .env. The SDK retries 429/5xx/connection
# errors with exponential backoff on its own.
claude = anthropic.Anthropic(max_retries=4, timeout=300.0)
supabase = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

MODEL = "claude-opus-5-5"
# If Claude's safety classifiers decline a story (e.g. graphic war coverage), the API re-runs
# the request on Anthropic's recommended fallback model inside the same call.
FALLBACK_BETA = "server-side-fallback-2026-07-01"

# Several publishers (Guardian, CoinDesk) return 403/429 to a bare "Mozilla/5.0" UA but
# accept an honest bot UA.
USER_AGENT = "Mozilla/5.0 (compatible; HiveMindBot/1.0; news aggregator)"
HTTP_HEADERS = {"User-Agent": USER_AGENT}

MAX_PER_FEED = 3           # newest N entries considered per feed per run (cost scales with this)
MAX_AGE_HOURS = 48         # ignore entries older than this
ARTICLE_TEXT_CHARS = 6000  # how much article text is sent to Claude
WORKERS = 4                # articles processed in parallel
MIN_IMAGE_SIZE = (300, 200)  # smaller og:images are usually logos/placeholders

# Feeds verified working on 2026-12-07. Removed (dead): Reuters (feeds.reuters.com shut down),
# rsshub.app AP feeds (403), CNN (not updated since 2023), Yahoo Finance rssindex (404),
# VentureBeat (stale + 429).
SOURCES = {
    "politics": [
        # Right-leaning outlets, so "coverage from different sides" isn't one-sided.
        "https://moxie.foxnews.com/google-publisher/politics.xml",
        "https://nypost.com/news/feed/",
        "https://www.washingtonexaminer.com/feed",
        "https://thedispatch.com/feed/",
        "https://feeds.bbci.co.uk/news/rss.xml",
        "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml",
        "https://www.theguardian.com/world/rss",
        "https://feeds.skynews.com/feeds/rss/home.xml",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml",
        "https://www.straitstimes.com/news/world/rss.xml",
        "https://www.straitstimes.com/news/asia/rss.xml",
        "https://feeds.npr.org/1001/rss.xml",
        "https://thehill.com/news/feed/",
        "https://rss.politico.com/politics-news.xml",
        "https://www.pbs.org/newshour/feeds/rss/headlines",
        "https://www.axios.com/feeds/feed.rss",
    ],
    "tech": [
        "https://techcrunch.com/feed/",
        "https://www.theverge.com/rss/index.xml",
        "https://arstechnica.com/feed/",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416",
        "https://www.wired.com/feed/rss",
        "https://www.engadget.com/rss.xml",
        "https://www.theregister.com/headlines.atom",
        "https://feeds.bbci.co.uk/news/technology/rss.xml",
    ],
    "ai": [
        "https://www.technologyreview.com/feed/",
        "https://www.marktechpost.com/feed/",
        "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
        "https://techcrunch.com/category/artificial-intelligence/feed/",
        "https://arstechnica.com/ai/feed/",
        "https://the-decoder.com/feed/",
    ],
    "space": [
        "https://www.nasa.gov/feed/",
        "https://www.space.com/feeds/all",
        "https://spacenews.com/feed/",
        "https://spaceflightnow.com/feed/",
        "https://www.universetoday.com/feed/",
    ],
    "crypto": [
        "https://www.coindesk.com/arc/outboundfeeds/rss/",
        "https://cointelegraph.com/rss",
        "https://decrypt.co/feed",
        "https://www.theblock.co/rss.xml",
        "https://bitcoinmagazine.com/.rss/full/",
    ],
    "finance": [
        "https://feeds.marketwatch.com/marketwatch/topstories/",
        "https://www.investing.com/rss/news.rss",
        "https://feeds.bbci.co.uk/news/business/rss.xml",
        "https://www.cnbc.com/id/100003114/device/rss/rss.html",
        "https://www.cnbc.com/id/10000664/device/rss/rss.html",
        "https://feeds.bloomberg.com/markets/news.rss",
    ],
    "war": [
        "https://feeds.bbci.co.uk/news/world/rss.xml",
        "https://feeds.skynews.com/feeds/rss/world.xml",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6511",
        "https://www.aljazeera.com/xml/rss/all.xml",
        "https://www.france24.com/en/rss",
        "https://kyivindependent.com/news-archive/rss/",
        "https://www.defensenews.com/arc/outboundfeeds/rss/",
        "https://news.un.org/feed/subscribe/en/news/all/rss.xml",
    ],
    "sports": [
        "https://www.espn.com/espn/rss/news",
        "https://feeds.bbci.co.uk/sport/rss.xml",
        "https://www.skysports.com/rss/12040",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10296",
        "https://www.cbssports.com/rss/headlines/",
        "https://sports.yahoo.com/rss/",
    ],
    "health": [
        "https://www.statnews.com/feed/",
        "https://feeds.bbci.co.uk/news/health/rss.xml",
        "https://www.theguardian.com/society/health/rss",
    ],
    "science": [
        "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
        "https://www.newscientist.com/feed/home/",
        "https://www.sciencedaily.com/rss/top/science.xml",
        "https://www.theguardian.com/science/rss",
    ],
    "climate": [
        "https://www.theguardian.com/environment/climate-crisis/rss",
        "https://insideclimatenews.org/feed/",
        "https://grist.org/feed/",
        "https://www.carbonbrief.org/feed/",
    ],
    "entertainment": [
        "https://variety.com/feed/",
        "https://www.hollywoodreporter.com/feed/",
        "https://deadline.com/feed/",
        "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    ],
}

CATEGORIES = [
    "politics", "tech", "ai", "space", "crypto", "finance", "war", "sports",
    "health", "science", "climate", "entertainment",
]
VALID_CATEGORIES = set(CATEGORIES)
PREDICTION_CATEGORIES = set(CATEGORIES)
PREDICTION_TYPES = ["versus", "prediction", "opinion"]

# Approximate political lean of each outlet's news coverage, from public media-bias ratings
# (AllSides / Ad Fontes). Used for the "coverage from different sides" bar. Outlets not
# listed (trade, science, sports press) are stored as "center". Edit freely.
SOURCE_LEAN = {
    "theguardian.com": "left", "nytimes.com": "left", "npr.org": "left", "politico.com": "left",
    "pbs.org": "left", "aljazeera.com": "left", "theverge.com": "left", "wired.com": "left",
    "grist.org": "left", "insideclimatenews.org": "left", "theatlantic.com": "left",
    "bbc.co.uk": "center", "bbc.com": "center", "axios.com": "center", "thehill.com": "center",
    "bloomberg.com": "center", "cnbc.com": "center", "marketwatch.com": "center",
    "news.sky.com": "center", "france24.com": "center", "channelnewsasia.com": "center",
    "straitstimes.com": "center", "news.un.org": "center", "reuters.com": "center",
    "foxnews.com": "right", "nypost.com": "right", "washingtonexaminer.com": "right",
    "thedispatch.com": "right", "nationalreview.com": "right", "wsj.com": "right",
}


def source_lean(link):
    host = urlsplit(link).netloc.lower().removeprefix("www.")
    for domain, lean in SOURCE_LEAN.items():
        if host == domain or host.endswith("." + domain):
            return lean
    return "center"

STOPWORDS = {
    "the", "a", "an", "in", "on", "at", "to", "for", "of", "and", "or", "is", "are", "was",
    "were", "will", "be", "as", "by", "with", "from", "after", "over", "its", "it", "his",
    "her", "their", "new", "says", "say", "amid", "into", "up", "out", "about", "than",
}

TRACKING_PARAMS = re.compile(r"^(utm_.*|at_.*|fbclid|gclid|ocid|cmpid|ref|src|mc_cid|mc_eid|taid|smid)$", re.I)

_print_lock = threading.Lock()


def log(msg):
    with _print_lock:
        print(msg, flush=True)


def utc_now():
    return datetime.now(timezone.utc)


def normalize_url(url):
    """Drop tracking params and fragments so the same article isn't processed twice."""
    parts = urlsplit(url.strip())
    query = urlencode([(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
                       if not TRACKING_PARAMS.match(k)])
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, ""))


# ---------------------------------------------------------------------------
# Supabase helpers
# ---------------------------------------------------------------------------

def supabase_with_retry(fn, retries=3, delay=2):
    for attempt in range(retries):
        try:
            return fn()
        except Exception as e:
            if attempt < retries - 1:
                log(f"  Supabase error (attempt {attempt + 1}): {e}, retrying...")
                time.sleep(delay)
            else:
                log(f"  Supabase failed after {retries} attempts: {e}")
                raise


def already_processed(urls):
    """Return the subset of `urls` already in processed_links (one query, not one per URL)."""
    if not urls:
        return set()
    result = supabase_with_retry(lambda:
        supabase.table("processed_links").select("url").in_("url", list(urls)).execute()
    )
    return {row["url"] for row in result.data}


def mark_processed(url):
    supabase_with_retry(lambda:
        supabase.table("processed_links").upsert({"url": url}).execute()
    )


# ---------------------------------------------------------------------------
# Feed fetching
# ---------------------------------------------------------------------------

def fetch_feed(feed_url):
    """Fetch with a timeout (feedparser.parse(url) has none and can hang the whole run)."""
    try:
        r = requests.get(feed_url, headers=HTTP_HEADERS, timeout=15)
        if r.status_code != 200:
            log(f"Warning: HTTP {r.status_code} from {feed_url}")
            return []
        return feedparser.parse(r.content).entries
    except Exception as e:
        log(f"Warning: could not fetch {feed_url}: {e}")
        return []


def entry_timestamp(entry):
    # *_parsed structs are UTC; time.mktime() would wrongly treat them as local time.
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    return calendar.timegm(parsed) if parsed else None


def get_new_articles():
    cutoff = time.time() - MAX_AGE_HOURS * 3600
    candidates = []
    seen_links = set()

    with ThreadPoolExecutor(8) as pool:
        feeds = [(cat, url) for cat, urls in SOURCES.items() for url in urls]
        results = list(pool.map(lambda f: fetch_feed(f[1]), feeds))

    for (category, feed_url), entries in zip(feeds, results):
        if not entries:
            log(f"Warning: no entries from {feed_url}")
            continue

        # Don't assume feeds are newest-first.
        entries = sorted(entries, key=lambda e: entry_timestamp(e) or 0, reverse=True)

        picked = 0
        for entry in entries:
            if picked >= MAX_PER_FEED:
                break
            raw_link, title = entry.get("link"), entry.get("title")
            if not raw_link or not title:
                continue
            ts = entry_timestamp(entry)
            if ts is not None and ts < cutoff:
                continue
            picked += 1
            link = normalize_url(raw_link)
            if link in seen_links:  # same story in two feeds (e.g. BBC top + BBC world)
                continue
            seen_links.add(link)
            candidates.append({
                "category": category,
                "title": title,
                "link": link,
                "raw_link": raw_link,
                "summary": entry.get("summary", ""),
                "entry": entry,
                "feed": feed_url,
            })

    if DRY_RUN:
        return candidates

    # Check both the normalized and the original URL, so links stored before
    # normalization was added aren't reprocessed.
    lookup = sorted({a["link"] for a in candidates} | {a["raw_link"] for a in candidates})
    done = set()
    for i in range(0, len(lookup), 100):
        done |= already_processed(lookup[i:i + 100])
    return [a for a in candidates if a["link"] not in done and a["raw_link"] not in done]


# ---------------------------------------------------------------------------
# Article content & images
# ---------------------------------------------------------------------------

def fetch_article_html(url):
    try:
        response = requests.get(url, timeout=10, headers=HTTP_HEADERS)
        if response.status_code != 200:
            log(f"  Warning: HTTP {response.status_code} fetching article")
            return None
        return response.text
    except Exception as e:
        log(f"  Failed to fetch {url}: {e}")
        return None


def extract_article_text(page_html):
    """Rough body-text extraction: concatenated <p> contents, tags stripped."""
    if not page_html:
        return ""
    page_html = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", page_html)
    paragraphs = re.findall(r"(?is)<p[^>]*>(.*?)</p>", page_html)
    texts = []
    for p in paragraphs:
        t = html_lib.unescape(re.sub(r"<[^>]+>", " ", p))
        t = re.sub(r"\s+", " ", t).strip()
        if len(t) > 40:  # drop bylines, captions, cookie notices
            texts.append(t)
    return "\n".join(texts)[:ARTICLE_TEXT_CHARS]


def extract_og_image(page_html, entry=None):
    if page_html:
        patterns = [
            r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
            r'<meta[^>]+name=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
        ]
        for pattern in patterns:
            match = re.search(pattern, page_html, re.IGNORECASE)
            if match:
                url = html_lib.unescape(match.group(1).strip())
                if url.startswith("http"):
                    return url

    if entry:
        if entry.get("media_content"):
            url = entry.media_content[0].get("url")
            if url:
                return url
        if entry.get("media_thumbnail"):
            url = entry.media_thumbnail[0].get("url")
            if url:
                return url
        if entry.get("enclosures"):
            url = entry.enclosures[0].get("href") or entry.enclosures[0].get("url")
            if url:
                return url
        for link in entry.get("links", []):
            if "image" in link.get("type", ""):
                return link.get("href")

    return None


def compress_and_upload_image(image_url):
    """Download, compress, and upload an image to Supabase Storage; return its public URL."""
    if not image_url:
        return None
    try:
        response = requests.get(image_url, timeout=10, headers=HTTP_HEADERS)
        if response.status_code != 200:
            log(f"  Warning: image fetch returned {response.status_code}")
            return None

        img = Image.open(io.BytesIO(response.content))
        if img.width < MIN_IMAGE_SIZE[0] or img.height < MIN_IMAGE_SIZE[1]:
            log(f"  Image too small ({img.width}x{img.height}), ignoring")
            return None
        img = img.convert("RGB")
        img.thumbnail((800, 600))
        output = io.BytesIO()
        img.save(output, format="JPEG", quality=75, optimize=True)

        filename = f"{uuid.uuid4()}.jpg"
        supabase.storage.from_("card-images").upload(
            path=filename,
            file=output.getvalue(),
            file_options={"content-type": "image/jpeg"}
        )
        return supabase.storage.from_("card-images").get_public_url(filename)

    except Exception as e:
        log(f"  Warning: could not cache image: {e}")
        return None


UNSPLASH_ACCESS_KEY = os.environ.get("UNSPLASH_ACCESS_KEY")


def _unsplash_search(query):
    response = requests.get(
        "https://api.unsplash.com/search/photos",
        params={"query": query, "per_page": 1, "orientation": "landscape", "content_filter": "high"},
        headers={"Authorization": f"Client-ID {UNSPLASH_ACCESS_KEY}"},
        timeout=10,
    )
    if response.status_code != 200:
        return []
    return response.json().get("results", [])


def fetch_unsplash_image(headline, category):
    """Unsplash API terms require hotlinking their image URL (not re-hosting it) and
    pinging the photo's download_location endpoint when it's used. So this URL is stored
    as-is and never uploaded to our bucket."""
    if not UNSPLASH_ACCESS_KEY:
        return None
    try:
        words = [w for w in tokenize(headline) if w not in STOPWORDS]
        results = _unsplash_search(" ".join(words[:4])) or _unsplash_search(category)
        if not results:
            return None
        photo = results[0]
        download_location = photo.get("links", {}).get("download_location")
        if download_location:
            requests.get(download_location, timeout=10,
                         headers={"Authorization": f"Client-ID {UNSPLASH_ACCESS_KEY}"})
        return photo["urls"]["regular"]
    except Exception as e:
        log(f"  Warning: Unsplash fetch failed: {e}")
        return None


def cleanup_old_images():
    """Delete stored images for cards older than 30 days and clear their image_url,
    so the app shows its no-image fallback instead of a broken link, and so the same
    rows aren't re-selected on every run."""
    cutoff = (utc_now() - timedelta(days=30)).isoformat()

    result = supabase_with_retry(lambda: supabase.table("news_cards")
        .select("id, image_url")
        .lt("published_at", cutoff)
        .like("image_url", "%/card-images/%")
        .limit(500)
        .execute())

    if not result.data:
        return

    filenames = [row["image_url"].split("/card-images/")[-1].split("?")[0] for row in result.data]
    ids = [row["id"] for row in result.data]
    try:
        supabase.storage.from_("card-images").remove(filenames)
        supabase_with_retry(lambda:
            supabase.table("news_cards").update({"image_url": None}).in_("id", ids).execute()
        )
        log(f"Cleaned up {len(ids)} images older than 30 days")
    except Exception as e:
        log(f"  Warning: image cleanup failed: {e}")


# ---------------------------------------------------------------------------
# Claude steps
# ---------------------------------------------------------------------------

class Refused(Exception):
    """Claude (and its fallback) declined to process this article."""


def request_params(job):
    """Messages API params shared by the direct and the batch path.
    job = (system, user, schema, effort). The system prompt is static so it is cached."""
    system, user, schema, effort = job
    return {
        "model": MODEL,
        "max_tokens": 16000,  # room for thinking + the JSON reply
        "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
        "output_config": {"effort": effort, "format": {"type": "json_schema", "schema": schema}},
        "messages": [{"role": "user", "content": user}],
    }


def parse_message(message):
    if message.stop_reason == "refusal":
        category = message.stop_details.category if message.stop_details else None
        raise Refused(f"refusal (category={category})")
    if message.stop_reason == "max_tokens":
        raise RuntimeError("Claude hit max_tokens before finishing")
    text = next((b.text for b in message.content if b.type == "text"), None)
    if not text:
        raise RuntimeError(f"no text in Claude response (stop_reason={message.stop_reason})")
    return json.loads(text)


def claude_json(job):
    """Direct call with server-side refusal fallback."""
    response = claude.beta.messages.create(
        **request_params(job), betas=[FALLBACK_BETA], fallbacks="default",
    )
    return parse_message(response)


def _direct_result(job):
    try:
        return ("ok", claude_json(job))
    except Refused as e:
        return ("refused", str(e))
    except Exception as e:
        return ("error", f"{type(e).__name__}: {e}")


def run_claude_jobs(jobs, label):
    """jobs: {custom_id: (system, user, schema, effort)}.
    Returns {custom_id: ("ok", dict) | ("refused", reason) | ("error", reason)}."""
    if not jobs:
        return {}
    if SYNC:
        with ThreadPoolExecutor(WORKERS) as pool:
            return dict(zip(jobs, pool.map(_direct_result, jobs.values())))

    batch = claude.messages.batches.create(
        requests=[{"custom_id": cid, "params": request_params(job)} for cid, job in jobs.items()]
    )
    log(f"{label}: submitted batch {batch.id} with {len(jobs)} requests")
    started = time.time()
    while batch.processing_status != "ended":
        time.sleep(BATCH_POLL_SECONDS)
        batch = claude.messages.batches.retrieve(batch.id)
        c = batch.request_counts
        log(f"  {label}: {c.succeeded + c.errored + c.expired + c.canceled}/{len(jobs)} done "
            f"({time.time() - started:.0f}s)")

    out = {}
    for result in claude.messages.batches.results(batch.id):
        cid, r = result.custom_id, result.result
        if r.type == "succeeded":
            try:
                out[cid] = ("ok", parse_message(r.message))
            except Refused as e:
                out[cid] = ("refused", str(e))
            except Exception as e:
                out[cid] = ("error", f"{type(e).__name__}: {e}")
        else:  # errored / expired / canceled: not marked processed, so retried next run
            out[cid] = ("error", f"batch result {r.type}")

    # Batches can't use server-side fallbacks, so retry refusals directly with them.
    refused = [cid for cid, (status, _) in out.items() if status == "refused"]
    if refused:
        log(f"  {label}: retrying {len(refused)} refusal(s) with fallback model")
        with ThreadPoolExecutor(WORKERS) as pool:
            out.update(zip(refused, pool.map(_direct_result, [jobs[cid] for cid in refused])))
    return out


SUMMARY_SYSTEM = f"""You write concise news cards for HiveMind, a serious news app.

You receive an article's title, URL, RSS summary, a suggested category, and (when available) extracted article text.

Rules:
- Use ONLY facts stated in the provided material. Never add facts, numbers, names, or quotes that are not there.
- headline: under 15 words, neutral tone, no clickbait.
- body: 3-4 sentences, factual, no opinion.
- category: the best fit from: {", ".join(CATEGORIES)}. "war" covers armed conflict, military and defence; "politics" covers government, elections, diplomacy and general world news; "health" covers medicine, public health, drugs and healthcare policy; "science" covers research and discoveries outside space; "climate" covers climate change, energy transition, extreme weather and environment; "entertainment" covers the film, TV, music, streaming and gaming industries (releases, box office, awards, deals).

Set skip to true (and leave the other text fields empty) if any of these apply:
- lifestyle, food, celebrity gossip, or human-interest content (including film/TV trailers, reviews and anniversary retrospectives). Entertainment industry news (releases, box office, awards, deals, earnings) is fine.
- advertorial, sponsored, deals, product reviews, or listicle content
- previews, explainers, "how X can win"-style analysis, and opinion columns, rather than reports of something that happened
- newsletter roundups or digests that bundle several unrelated stories
- not genuinely newsworthy at a national or international level
- there is not enough information to write an accurate card: if the article text is missing or is only site navigation, and the RSS summary is a single sentence, skip rather than padding a card out of the headline
When skipping, give a few words in skip_reason.

Write the body as a self-contained news report: never refer to "the article", "the title", or "the available text"."""

SUMMARY_SCHEMA = {
    "type": "object",
    "properties": {
        "skip": {"type": "boolean"},
        "skip_reason": {"type": "string"},
        "headline": {"type": "string"},
        "body": {"type": "string"},
        "category": {"type": "string", "enum": CATEGORIES},
    },
    "required": ["skip", "skip_reason", "headline", "body", "category"],
    "additionalProperties": False,
}


def summary_job(article, article_text):
    user = f"""Today's date: {date.today().isoformat()}

Title: {article['title']}
URL: {article['link']}
RSS summary: {re.sub(r"<[^>]+>", " ", article['summary'])[:1000]}
Suggested category: {article['category']}

<article_text>
{article_text or '(not available)'}
</article_text>"""
    return (SUMMARY_SYSTEM, user, SUMMARY_SCHEMA, "low")


PREDICTION_SYSTEM = """You write one question per news card for HiveMind, a news app where users vote on questions in the style of prediction markets such as Polymarket and Kalshi.

Pick the question type in this priority order:

1. versus (highest priority) - when the story involves two named entities that compete, race, or conflict.
   - Companies: "Will OpenAI or Anthropic IPO first?"
   - Countries: "Will the US or China land on the moon next?"
   - People: "Musk or Bezos - who reaches Mars first?"
   - Teams/players: "Sinner or Alcaraz - who wins Wimbledon?"
   - option_a and option_b are the two entity names only, 1-4 words each.

2. prediction - a single clear future outcome that can be verified on a specific date.
   - "Will Bitcoin close above $X on <date>?", "Will the Fed cut rates at its next meeting?"
   - options are "Yes" and "No".

3. opinion - only when neither of the above fits.
   - "Should the US ban TikTok?"
   - options are two clear opposing stances, 1-6 words each.

Rules:
- If two named competing entities appear in the headline or body, use versus. Do not use versus to pick two of several contenders (e.g. two of six award nominees); ask a yes/no prediction about one named contender instead.
- option_a and option_b must be mutually exclusive and together cover every outcome.
- Never ask something the article already answers.
- The outcome must be genuinely uncertain: no thresholds that are already met or wildly out of reach given figures in the story, and no outcomes that are near-certain (e.g. comparing a company that is shutting down with a rival).
- Stay on the story: do not bring in companies, people, or metrics the story does not mention.
- Use explicit dates, never relative phrases like "next week" or "this month".
- Prefer prediction or versus; use opinion only when no verifiable future outcome exists.
- resolves_at: a specific date AFTER today's date (given in the message) for versus and prediction, formatted YYYY-MM-DD; null for opinion.
- resolution_criteria: for prediction, the exact checkable metric, threshold and date; for versus, what winning means; for opinion, the word "opinion".
- resolution_source_url: for prediction, a specific real page where the outcome can be checked; for versus, a plausible authoritative source; for opinion, the article URL.
- Set skip to true only if the story is genuinely too trivial for any question; then leave the other text fields empty."""

PREDICTION_SCHEMA = {
    "type": "object",
    "properties": {
        "skip": {"type": "boolean"},
        "type": {"type": "string", "enum": PREDICTION_TYPES},
        "question": {"type": "string"},
        "option_a": {"type": "string"},
        "option_b": {"type": "string"},
        "resolution_criteria": {"type": "string"},
        "resolution_source_url": {"type": "string"},
        "resolves_at": {"anyOf": [{"type": "string"}, {"type": "null"}]},
    },
    "required": ["skip", "type", "question", "option_a", "option_b",
                 "resolution_criteria", "resolution_source_url", "resolves_at"],
    "additionalProperties": False,
}


def prediction_job(headline, body, source_url):
    user = f"""Today's date: {date.today().isoformat()}

Headline: {headline}
Body: {body}
Article URL: {source_url}"""
    return (PREDICTION_SYSTEM, user, PREDICTION_SCHEMA, "medium")


def clean_prediction(pred):
    """Validate model output; return a row-ready dict or None."""
    if pred.get("skip"):
        return None
    for key in ("type", "question", "option_a", "option_b"):
        if not isinstance(pred.get(key), str) or not pred[key].strip():
            log(f"  Warning: prediction missing '{key}', skipping")
            return None
    ptype = pred["type"].strip().lower()
    if ptype not in PREDICTION_TYPES:
        log(f"  Warning: unknown prediction type {ptype!r}, skipping")
        return None
    if pred["option_a"].strip().lower() == pred["option_b"].strip().lower():
        log("  Warning: identical options, skipping")
        return None

    resolves_at = None
    raw = pred.get("resolves_at")
    if isinstance(raw, str) and raw.strip().lower() not in ("", "null", "none"):
        try:
            d = date.fromisoformat(raw.strip()[:10])
            if d > date.today():
                resolves_at = d.isoformat()
            else:
                log(f"  Warning: resolves_at {d} is not in the future, dropping it")
        except ValueError:
            log(f"  Warning: bad resolves_at {raw!r}, dropping it")
    if ptype in ("prediction", "versus") and resolves_at is None:
        log(f"  Warning: {ptype} question has no valid future resolves_at, skipping")
        return None

    return {
        "question": pred["question"].strip(),
        "option_a": pred["option_a"].strip(),
        "option_b": pred["option_b"].strip(),
        "resolution_criteria": str(pred.get("resolution_criteria") or "").strip(),
        "resolution_source_url": str(pred.get("resolution_source_url") or "").strip(),
        "resolves_at": resolves_at,
        "type": ptype,
        "status": "live",
    }


# ---------------------------------------------------------------------------
# Duplicate detection
# ---------------------------------------------------------------------------

def tokenize(text):
    return re.findall(r"[a-z0-9$%']+", text.lower())


def headline_words(headline):
    return {w for w in tokenize(headline) if w not in STOPWORDS}


def load_recent_headlines():
    """(headline words, card id) for cards from the last 48h: the same window as
    MAX_AGE_HOURS, so a story can't slip back in as a "new" card a day later."""
    since = (utc_now() - timedelta(hours=MAX_AGE_HOURS)).isoformat()
    result = supabase_with_retry(lambda: supabase.table("news_cards")
        .select("id, headline").gte("published_at", since).limit(3000).execute())
    return [(headline_words(row["headline"]), row["id"]) for row in result.data if row.get("headline")]


def is_duplicate_story(headline, recent):
    """Returns the id of the existing card this headline duplicates, or None."""
    new_words = headline_words(headline)
    if len(new_words) < 3:
        return None
    for existing, card_id in recent:
        if len(new_words & existing) / len(new_words) > 0.6:
            return card_id
    return None


_sources_table_ok = True


def record_source(card_id, link):
    """Note that an outlet covered this story (story_sources table). A duplicate from another
    outlet is no longer thrown away: it becomes part of the story's coverage."""
    global _sources_table_ok
    if not _sources_table_ok or not card_id or DRY_RUN:
        return
    host = urlsplit(link).netloc.lower().removeprefix("www.")
    try:
        supabase.table("story_sources").upsert(
            {"news_card_id": card_id, "source_name": host, "source_url": link, "lean": source_lean(link)},
            on_conflict="news_card_id,source_name", ignore_duplicates=True,
        ).execute()
    except Exception as e:
        if "story_sources" in str(e) or "PGRST205" in str(e):
            _sources_table_ok = False
            log("  Note: story_sources table missing; run the migration to enable coverage tracking")
        else:
            log(f"  Warning: could not record source: {e}")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

_card_lock = threading.Lock()  # duplicate check + insert must be atomic across workers


def prepare_article(article):
    page_html = fetch_article_html(article["link"])
    article["text"] = extract_article_text(page_html)
    article["raw_image_url"] = extract_og_image(page_html, entry=article.get("entry"))
    return article


def save_card(article, outcome, recent_headlines):
    """Handle one summary result. Returns ("saved", card) / ("skipped"|"duplicate"|"error", None).
    Raises only on errors worth retrying next run (the link is then left unprocessed)."""
    status, summary = outcome
    if status == "error":
        log(f"  Error summarizing {article['link']}: {summary}")
        return "error", None
    if status == "refused" or summary.get("skip"):
        reason = summary if status == "refused" else (summary.get("skip_reason") or "not newsworthy")
        log(f"  Skipped: {article['title'][:70]} ({reason})")
        mark_processed(article["link"])
        return "skipped", None

    headline, body = summary.get("headline", "").strip(), summary.get("body", "").strip()
    if not headline or not body or summary.get("category") not in VALID_CATEGORIES:
        log(f"  Warning: invalid summary, skipping: {summary}")
        mark_processed(article["link"])
        return "skipped", None

    # Cheap pre-check before spending time on images.
    dup_of = is_duplicate_story(headline, recent_headlines)
    if dup_of:
        log(f"  Duplicate story (added as coverage): {headline}")
        record_source(dup_of, article["link"])
        mark_processed(article["link"])
        return "duplicate", None

    image_url = compress_and_upload_image(article.get("raw_image_url"))
    if not image_url:
        image_url = fetch_unsplash_image(headline, summary["category"])

    card_data = {
        "category": summary["category"],
        "headline": headline,
        "body": body,
        "image_url": image_url,
        "source_name": urlsplit(article["link"]).netloc,
        "source_url": article["link"],
    }

    with _card_lock:
        dup_of = is_duplicate_story(headline, recent_headlines)  # another worker may have just saved it
        if dup_of:
            log(f"  Duplicate story (added as coverage): {headline}")
            record_source(dup_of, article["link"])
            mark_processed(article["link"])
            return "duplicate", None
        card = supabase_with_retry(lambda: supabase.table("news_cards").insert(card_data).execute())
        recent_headlines.append((headline_words(headline), card.data[0]["id"]))
    record_source(card.data[0]["id"], article["link"])

    log(f"Saved card: {headline} {'🖼' if image_url else '(no image)'}")
    # The card exists now; mark the link even if the prediction step fails,
    # otherwise the next run would create a second card for it.
    mark_processed(article["link"])
    return "saved", {"id": card.data[0]["id"], "headline": headline, "body": body,
                     "category": summary["category"], "link": article["link"]}


def acquire_run_lock():
    """A batch run can take a while; make sure a scheduled run can't start a second copy
    that would process the same articles."""
    import fcntl
    lock_file = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".pipeline.lock"), "w")
    try:
        fcntl.flock(lock_file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("Another pipeline run is still in progress - exiting.")
    return lock_file  # keep a reference so the lock is held until the process exits


def run_pipeline():
    started = time.time()
    if not DRY_RUN:
        _lock = acquire_run_lock()  # noqa: F841

    articles = get_new_articles()
    log(f"Found {len(articles)} new articles")

    if DRY_RUN:
        by_feed = {}
        for a in articles:
            by_feed[a["feed"]] = by_feed.get(a["feed"], 0) + 1
        for feed_url in [u for urls in SOURCES.values() for u in urls]:
            log(f"  {by_feed.get(feed_url, 0):>2}  {feed_url}")
        return

    if articles:
        # Fail fast on a missing/invalid ANTHROPIC_API_KEY (free call, no tokens used).
        try:
            claude.models.retrieve(MODEL)
        except anthropic.AuthenticationError:
            sys.exit("ANTHROPIC_API_KEY is missing or invalid - add it to .env")

        # 1. Fetch article pages.
        with ThreadPoolExecutor(8) as pool:
            articles = list(pool.map(prepare_article, articles))

        # 2. Summaries (one batch).
        summaries = run_claude_jobs(
            {f"s-{i}": summary_job(a, a["text"]) for i, a in enumerate(articles)}, "Summaries")

        # 3. Save cards.
        recent_headlines = load_recent_headlines()
        counts = {"saved": 0, "skipped": 0, "duplicate": 0, "error": 0}
        cards = []

        def worker(item):
            i, article = item
            try:
                return save_card(article, summaries[f"s-{i}"], recent_headlines)
            except Exception as e:
                # Not marked processed, so it will be retried on the next run.
                log(f"  Error saving {article['link']}: {type(e).__name__}: {e}")
                return "error", None

        with ThreadPoolExecutor(WORKERS) as pool:
            for outcome, card in pool.map(worker, enumerate(articles)):
                counts[outcome] += 1
                if card:
                    cards.append(card)

        # 4. Predictions for the saved cards (second batch).
        cards = [c for c in cards if c["category"] in PREDICTION_CATEGORIES]
        preds = run_claude_jobs(
            {f"p-{i}": prediction_job(c["headline"], c["body"], c["link"]) for i, c in enumerate(cards)},
            "Predictions")
        pred_count = 0
        for i, card in enumerate(cards):
            status, result = preds[f"p-{i}"]
            if status != "ok":
                log(f"  - No prediction for '{card['headline'][:60]}': {result}")
                continue
            pred = clean_prediction(result)
            if not pred:
                continue
            pred["news_card_id"] = card["id"]
            try:
                supabase_with_retry(lambda: supabase.table("predictions").insert(pred).execute())
                pred_count += 1
                log(f"  + Prediction: {pred['question']}")
            except Exception as e:
                log(f"  Warning: could not save prediction: {e}")

        log(f"Done in {time.time() - started:.0f}s ({'direct' if SYNC else 'batch'} mode): "
            f"{counts['saved']} cards saved, {pred_count} predictions, {counts['skipped']} skipped, "
            f"{counts['duplicate']} duplicates, {counts['error']} errors")

    try:
        cleanup_old_images()
    except Exception as e:
        log(f"  Warning: cleanup failed: {e}")


if __name__ == "__main__":
    run_pipeline()
