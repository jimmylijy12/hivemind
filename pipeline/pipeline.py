import os
import uuid
import io
import feedparser
import requests
import re
import json
from datetime import datetime, timedelta
from dotenv import load_dotenv
from openai import OpenAI
from supabase import create_client
from PIL import Image
import time

load_dotenv()

deepseek = OpenAI(
    api_key=os.environ["DEEPSEEK_API_KEY"],
    base_url="https://api.deepseek.com"
)
supabase = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

SOURCES = {
    "politics": [
        "http://rss.cnn.com/rss/cnn_topstories.rss",
        "https://feeds.bbci.co.uk/news/rss.xml",
        "https://feeds.reuters.com/reuters/topNews.rss",
        "https://rsshub.app/apnews/topics/apf-topnews",
        "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml",
        "https://www.theguardian.com/world/rss",
        "https://feeds.skynews.com/feeds/rss/home.xml",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml",
        "https://www.straitstimes.com/news/world/rss.xml",
    ],
    "tech": [
        "https://techcrunch.com/feed/",
        "https://www.theverge.com/rss/index.xml",
        "https://arstechnica.com/feed/",
        "http://rss.cnn.com/rss/cnn_tech.rss",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416",
    ],
    "ai": [
        "https://www.technologyreview.com/feed/",
        "https://venturebeat.com/category/ai/feed/",
        "https://www.marktechpost.com/feed/",
    ],
    "space": [
        "https://www.nasa.gov/feed/",
        "https://www.space.com/feeds/all",
        "https://spacenews.com/feed/",
    ],
    "crypto": [
        "https://www.coindesk.com/arc/outboundfeeds/rss/",
        "https://cointelegraph.com/rss",
        "https://decrypt.co/feed",
    ],
    "finance": [
        "https://feeds.marketwatch.com/marketwatch/topstories/",
        "https://finance.yahoo.com/news/rssindex",
        "https://feeds.reuters.com/reuters/businessNews",
        "https://www.investing.com/rss/news.rss",
        "https://feeds.bbci.co.uk/news/business/rss.xml",
    ],
    "war": [
        "https://feeds.bbci.co.uk/news/world/rss.xml",
        "https://feeds.reuters.com/Reuters/worldNews.rss",
        "https://feeds.skynews.com/feeds/rss/world.xml",
        "https://rsshub.app/apnews/topics/apf-intlnews",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6511",
    ],
    "sports": [
        "https://www.espn.com/espn/rss/news",
        "https://feeds.bbci.co.uk/sport/rss.xml",
        "https://www.skysports.com/rss/12040",
        "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10296",
    ],
}

PREDICTION_CATEGORIES = {"war", "politics", "finance", "crypto", "tech", "ai", "space", "sports"}

def is_already_processed(url):
    result = supabase_with_retry(lambda:
        supabase.table("processed_links").select("url").eq("url", url).execute()
    )
    return len(result.data) > 0

def mark_processed(url):
    supabase_with_retry(lambda:
        supabase.table("processed_links").upsert({"url": url}).execute()
    )

def get_new_articles():
    new_articles = []
    cutoff = datetime.now().timestamp() - (48 * 60 * 60)

    for category, feed_urls in SOURCES.items():
        for feed_url in feed_urls:
            feed = feedparser.parse(feed_url)
            if not feed.entries:
                print(f"Warning: no entries from {feed_url}")
                continue
            for entry in feed.entries[:5]:
                published = entry.get("published_parsed")
                if published and datetime.fromtimestamp(
                    __import__("time").mktime(published)
                ).timestamp() < cutoff:
                    continue
                if not is_already_processed(entry.link):
                    new_articles.append({
                        "category": category,
                        "title": entry.title,
                        "link": entry.link,
                        "summary": entry.get("summary", ""),
                        "entry": entry,
                    })
    return new_articles

def fetch_article_html(url):
    try:
        response = requests.get(url, timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        return response.text
    except Exception as e:
        print(f"Failed to fetch {url}: {e}")
        return None

def extract_og_image(html, entry=None):
    if html:
        patterns = [
            r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
            r'<meta[^>]+name=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
        ]
        for pattern in patterns:
            match = re.search(pattern, html, re.IGNORECASE)
            if match:
                url = match.group(1).strip()
                if url.startswith('http'):
                    return url

    if entry:
        if hasattr(entry, 'media_content') and entry.media_content:
            url = entry.media_content[0].get('url')
            if url:
                return url
        if hasattr(entry, 'enclosures') and entry.enclosures:
            url = entry.enclosures[0].get('href') or entry.enclosures[0].get('url')
            if url:
                return url
        for link in getattr(entry, 'links', []):
            if 'image' in link.get('type', ''):
                return link.get('href')

    return None

# ← NEW: download, compress, and upload image to Supabase Storage
def compress_and_upload_image(image_url):
    if not image_url:
        return None
    try:
        response = requests.get(image_url, timeout=10, headers={
            "User-Agent": "Mozilla/5.0",
            "Referer": image_url
        })
        if response.status_code != 200:
            print(f"  Warning: image fetch returned {response.status_code} for {image_url}")
            return None

        # compress with Pillow
        img = Image.open(io.BytesIO(response.content))
        img = img.convert("RGB")
        img.thumbnail((800, 600))
        output = io.BytesIO()
        img.save(output, format="JPEG", quality=75, optimize=True)
        compressed_bytes = output.getvalue()

        # upload to Supabase Storage
        filename = f"{uuid.uuid4()}.jpg"
        supabase.storage.from_("card-images").upload(
            path=filename,
            file=compressed_bytes,
            file_options={"content-type": "image/jpeg"}
        )

        # return permanent public URL
        public_url = supabase.storage.from_("card-images").get_public_url(filename)
        return public_url

    except Exception as e:
        print(f"  Warning: could not cache image: {e}")
        return None

# ← NEW: delete images for cards older than 30 days to save storage
def cleanup_old_images():
    cutoff = (datetime.now() - timedelta(days=30)).isoformat()

    result = supabase.table("news_cards")\
        .select("image_url")\
        .lt("published_at", cutoff)\
        .not_.is_("image_url", "null")\
        .execute()

    deleted = 0
    for row in result.data:
        url = row["image_url"]
        if not url or "card-images" not in url:
            continue
        filename = url.split("/card-images/")[-1]
        # strip any query params (e.g. ?t=...)
        filename = filename.split("?")[0]
        try:
            supabase.storage.from_("card-images").remove([filename])
            deleted += 1
        except Exception as e:
            print(f"  Warning: could not delete {filename}: {e}")

    if deleted > 0:
        print(f"Cleaned up {deleted} images older than 30 days")

def summarize_article(article, html):
    prompt = f"""You are creating a concise news card for a serious news app.

    Title: {article['title']}
    URL: {article['link']}
    RSS summary: {article['summary']}
    Suggested category: {article['category']}

    Write a JSON object with this exact shape, nothing else:
    {{
    "headline": "under 15 words, neutral tone",
    "body": "3-4 sentences, factual, no opinion",
    "category": "pick the best fit from: politics, tech, ai, space, crypto, finance, war, sports",
    "skip": false
    }}
    Return {{"skip": true}} if any of these apply:
    - lifestyle, food, entertainment, celebrity, or human interest content
    - advertorial, sponsored, or listicle content
    - not genuinely newsworthy at a national or international level
    """

    response = deepseek.chat.completions.create(
        model="deepseek-v4-flash",
        max_tokens=500,
        messages=[{"role": "user", "content": prompt}]
    )
    text = response.choices[0].message.content.strip()
    text = text.replace("```json", "").replace("```", "").strip()

    if not text:
        print("  Warning: empty response from DeepSeek, skipping summary")
        return {"skip": True}

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        print(f"  Warning: could not parse summary JSON: {repr(text)}")
        return {"skip": True}

def generate_prediction(headline, body, source_url):
    prompt = f"""Given this news card:
Headline: {headline}
Body: {body}
Source: {source_url}

Generate ONE question. Follow this priority order strictly:

1. VERSUS (highest priority) — use whenever the story mentions two named entities that compete, race, or conflict
   - Named companies: "Will OpenAI or Anthropic IPO first?", "Apple or Google — who releases AR glasses first?"
   - Named countries: "Will the US or China land on the moon next?", "Who imposes more sanctions — US or EU?"
   - Named people: "Who wins the election — Harris or DeSantis?", "Musk or Bezos — who reaches Mars first?"
   - Named teams/players: "Who wins the World Cup — Brazil or France?", "Sinner or Alcaraz — who wins Wimbledon?"
   - option_a and option_b = the two entity names only (e.g. "OpenAI" / "Anthropic"), 1-4 words each

2. PREDICTION — use when there is a single clear future outcome with a verifiable date and source
   - "Will Bitcoin hit $80,000 before September 2026?"
   - "Will the Fed cut rates in July 2026?"
   - options: "Yes" / "No"

3. OPINION — only use if neither VERSUS nor PREDICTION applies
   - "Should the US ban TikTok?", "Is remote work better for productivity?"
   - options: two clear opposing stances, 1-6 words each

Rules:
- If two named entities appear anywhere in the headline or body, you MUST use VERSUS
- option_a and option_b must be mutually exclusive, 1-6 words each
- For PREDICTION: resolution_criteria must name an exact checkable metric, threshold, and date. resolution_source_url must be a specific real verifiable page.
- For VERSUS: resolution_criteria describes what winning means. resolution_source_url is a plausible source.
- For OPINION: resolution_criteria = "opinion", resolution_source_url = article URL
- resolves_at: specific date for PREDICTION/VERSUS, null for OPINION
- The questions should be like the questions in prediction markets such as Polymarket and Kalshi
- Do NOT create questions that has already been answered by the article
- Only return {{"skip": true}} if the story is genuinely too trivial for any question

Return JSON only, no other text:
{{
  "type": "versus" or "prediction" or "opinion",
  "question": "...",
  "option_a": "...",
  "option_b": "...",
  "resolution_criteria": "...",
  "resolution_source_url": "...",
  "resolves_at": "YYYY-MM-DD or null",
  "skip": false
}}"""

    for attempt in range(3):
        response = deepseek.chat.completions.create(
            model="deepseek-v4-flash",
            max_tokens=2048,
            messages=[{"role": "user", "content": prompt}]
        )

        raw = response.choices[0].message.content
        finish_reason = response.choices[0].finish_reason

        if raw is None or finish_reason == "length":
            print(f"  Debug: finish_reason={finish_reason}, retrying attempt {attempt + 1}...")
            time.sleep(2)
            continue

        text = raw.strip().replace("```json", "").replace("```", "").strip()

        if not text:
            print(f"  Warning: empty string after strip, attempt {attempt + 1}")
            time.sleep(2)
            continue

        try:
            return json.loads(text)
        except json.JSONDecodeError:
            print(f"  Warning: could not parse prediction JSON: {repr(text)}")
            return {"skip": True}

    print("  Warning: failed after 3 attempts, skipping prediction")
    return {"skip": True}

def is_duplicate_story(headline):
    result = supabase.table("news_cards")\
        .select("headline")\
        .gte("published_at", (datetime.now() - timedelta(hours=24)).isoformat())\
        .execute()

    existing_headlines = [row["headline"].lower() for row in result.data]
    headline_lower = headline.lower()

    new_words = set(headline_lower.split())
    for existing in existing_headlines:
        existing_words = set(existing.split())
        overlap = new_words & existing_words
        if len(overlap) / max(len(new_words), 1) > 0.6:
            return True
    return False

def supabase_with_retry(fn, retries=3, delay=2):
    for attempt in range(retries):
        try:
            return fn()
        except Exception as e:
            if attempt < retries - 1:
                print(f"  Supabase error (attempt {attempt + 1}): {e}, retrying...")
                time.sleep(delay)
            else:
                print(f"  Supabase failed after {retries} attempts: {e}")
                raise

UNSPLASH_ACCESS_KEY = os.environ.get("UNSPLASH_ACCESS_KEY")

def fetch_unsplash_image(headline, category):
    if not UNSPLASH_ACCESS_KEY:
        return None
    try:
        stopwords = {"the", "a", "an", "in", "on", "at", "to", "for", "of", "and", "or", "is", "are", "was", "were", "will", "be", "as", "by"}
        words = [w.lower() for w in headline.split() if w.lower() not in stopwords]
        query = " ".join(words[:4])

        response = requests.get(
            "https://api.unsplash.com/search/photos",
            params={
                "query": query,
                "per_page": 1,
                "orientation": "landscape",
                "content_filter": "high",
            },
            headers={"Authorization": f"Client-ID {UNSPLASH_ACCESS_KEY}"},
            timeout=10
        )

        if response.status_code != 200:
            return None

        results = response.json().get("results", [])

        if not results:
            # fallback to category name if headline query returns nothing
            response = requests.get(
                "https://api.unsplash.com/search/photos",
                params={
                    "query": category,
                    "per_page": 1,
                    "orientation": "landscape",
                    "content_filter": "high",
                },
                headers={"Authorization": f"Client-ID {UNSPLASH_ACCESS_KEY}"},
                timeout=10
            )
            results = response.json().get("results", [])

        if not results:
            return None

        return results[0]["urls"]["regular"]

    except Exception as e:
        print(f"  Warning: Unsplash fetch failed: {e}")
        return None

# def run_pipeline():
#     articles = get_new_articles()
#     print(f"Found {len(articles)} new articles")

#     card_count = 0
#     for i, article in enumerate(articles):
#         html = fetch_article_html(article["link"])

#         # ← CHANGED: extract raw URL first, then compress and upload to Supabase Storage
#         raw_image_url = extract_og_image(html, entry=article.get('entry'))
#         image_url = compress_and_upload_image(raw_image_url)

#         summary = summarize_article(article, html)
#         if summary.get("skip"):
#             mark_processed(article["link"])
#             continue

#         if is_duplicate_story(summary["headline"]):
#             print(f"  Skipping duplicate story: {summary['headline']}")
#             mark_processed(article["link"])
#             continue

#         card = supabase.table("news_cards").insert({
#             "category": summary["category"],
#             "headline": summary["headline"],
#             "body": summary["body"],
#             "image_url": image_url,
#             "source_name": article["link"].split("/")[2],
#             "source_url": article["link"],
#         }).execute()

#         card_id = card.data[0]["id"]
#         card_count += 1
#         print(f"Saved card: {summary['headline']} {'🖼' if image_url else '(no image)'}")

#         if summary["category"] in PREDICTION_CATEGORIES:
#             time.sleep(1)
#             pred = generate_prediction(summary["headline"], summary["body"], article["link"])
#             if not pred.get("skip"):
#                 supabase.table("predictions").insert({
#                     "news_card_id": card_id,
#                     "question": pred["question"],
#                     "option_a": pred["option_a"],
#                     "option_b": pred["option_b"],
#                     "resolution_criteria": pred["resolution_criteria"],
#                     "resolution_source_url": pred["resolution_source_url"],
#                     "resolves_at": pred["resolves_at"],
#                     "type": pred["type"],
#                     "status": "live",
#                 }).execute()
#                 print(f"  + Generated prediction: {pred['question']}")
#             else:
#                 print(f"  - Prediction skipped (model returned skip)")

#         mark_processed(article["link"])
#         time.sleep(1)

#     # ← NEW: clean up old images after every run
#     cleanup_old_images()

def run_pipeline():
    articles = get_new_articles()
    print(f"Found {len(articles)} new articles")

    card_count = 0
    for i, article in enumerate(articles):
        html = fetch_article_html(article["link"])
        raw_image_url = extract_og_image(html, entry=article.get('entry'))

        summary = summarize_article(article, html)
        if summary.get("skip"):
            mark_processed(article["link"])
            continue
        
        VALID_CATEGORIES = {"politics", "tech", "ai", "space", "crypto", "finance", "war", "sports"}

        required_keys = {"headline", "body", "category"}
        if not required_keys.issubset(summary.keys()) or summary["category"] not in VALID_CATEGORIES:
            print(f"  Warning: invalid summary, skipping: {summary}")
            mark_processed(article["link"])
            continue

        if is_duplicate_story(summary["headline"]):
            print(f"  Skipping duplicate story: {summary['headline']}")
            mark_processed(article["link"])
            continue

        # fallback to Unsplash if no og:image found
        if not raw_image_url:
            print(f"  No og:image, trying Unsplash...")
            raw_image_url = fetch_unsplash_image(summary["headline"], summary["category"])

        image_url = compress_and_upload_image(raw_image_url)

        card_data = {
            "category": summary["category"],
            "headline": summary["headline"],
            "body": summary["body"],
            "image_url": image_url,
            "source_name": article["link"].split("/")[2],
            "source_url": article["link"],
        }
        card = supabase_with_retry(lambda: supabase.table("news_cards").insert(card_data).execute())

        card_id = card.data[0]["id"]
        card_count += 1
        print(f"Saved card: {summary['headline']} {'🖼' if image_url else '(no image)'}")

        if summary["category"] in PREDICTION_CATEGORIES:
            time.sleep(1)
            pred = generate_prediction(summary["headline"], summary["body"], article["link"])
            if not pred.get("skip"):
                pred_data = {
                    "news_card_id": card_id,
                    "question": pred["question"],
                    "option_a": pred["option_a"],
                    "option_b": pred["option_b"],
                    "resolution_criteria": pred["resolution_criteria"],
                    "resolution_source_url": pred["resolution_source_url"],
                    "resolves_at": pred["resolves_at"],
                    "type": pred["type"],
                    "status": "live",
                }
                supabase_with_retry(lambda: supabase.table("predictions").insert(pred_data).execute())
                print(f"  + Generated prediction: {pred['question']}")
            else:
                print(f"  - Prediction skipped (model returned skip)")

        mark_processed(article["link"])
        time.sleep(1)

    cleanup_old_images()


if __name__ == "__main__":
    run_pipeline()