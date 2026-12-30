# HiveMind: AI & Tech News

A calm tech news app for iPhone. You get the day's AI and tech news as short, neutral summaries, one story at a time. Ideas are 2-minute illustrated reads on tech history, how things work and the companies behind them. A Python pipeline built on Claude turns tech news feeds into news cards, and turns Wikipedia articles into fact-checked Ideas.

[**App Store**](https://apps.apple.com/us/app/hivemind-news-predictions/id6784940498) · [Website](https://www.hivemindnews.xyz/) · [Full write-up on jimmylijunyu.com](https://jimmylijunyu.com/projects/hivemind)

<p>
  <img src="docs/screenshots/feed.jpg" width="200" alt="Feed: full-screen news card with photo, source, AI summary and Ask button">
  <img src="docs/screenshots/ideas.jpg" width="200" alt="Ideas tab: top pick, category filters and a ranked list of short stories">
  <img src="docs/screenshots/idea.jpg" width="200" alt="An Idea: 'The first computer bug was a moth', with cover photo, Listen button and numbered cards">
</p>
<p>
  <img src="docs/screenshots/today-in-5.jpg" width="200" alt="Today in 5: the five biggest stories in your topics, with an audio briefing player">
  <img src="docs/screenshots/topics.jpg" width="200" alt="Topics: pick from AI, Chips, Gadgets, Software, Developers, Security, Startups, Big Tech, Science">
  <img src="docs/screenshots/search.jpg" width="200" alt="Search: headline search, Today in 5 shortcut, category chips and trending grid">
</p>

## What's in the app

- **Feed.** Each story is a full-screen card with a photo, a neutral headline and a 3–4 sentence summary. Swipe to the next one. You pick topics from AI, Chips, Gadgets, Software, Developers, Security, Startups, Big Tech and Science, and each one also gets its own tab.
- **Today in 5.** The five biggest stories in your topics, which you can read or listen to as a narrated briefing.
- **Ask.** Ask a question about any story and get an answer grounded in the article itself.
- **Ideas.** Short original stories like "The first computer bug was a moth" or "How a Stanford student's gaming rig set Nvidia up to power AI". Each one has photos, a Listen button, likes, saves and search.
- **Premium** (RevenueCat): unlimited stories, 50 Ask questions a day instead of 5, 13 narrator voices and no promo cards. Ideas and the audio briefing are free for everyone.

## Repo layout

| Folder | What it is |
|---|---|
| [`mobile/`](mobile) | Expo / React Native app (TypeScript, Expo Router) with Clerk auth, the Supabase client and RevenueCat. Also holds the Supabase migrations and Edge Functions (`ask-story`, `story-audio`, `clerk-webhook`, `revenuecat-webhook`) and the landing/privacy pages |
| [`pipeline/`](pipeline) | Python content pipeline. `pipeline.py` makes news cards; `ideas.py`, `ideas_media.py` and `score_ideas.py` write, illustrate, narrate and rank Ideas |

## Architecture

```mermaid
flowchart LR
  RSS["Tech news RSS feeds<br/>The Verge, TechCrunch, Ars, Wired,<br/>MIT Tech Review, IEEE Spectrum…"] --> P[pipeline.py]
  P -- "Message Batches API,<br/>structured outputs" --> C[Claude Opus]
  P -- "og:image → RSS media → Unsplash" --> IMG[Pillow resize]
  IMG --> ST[(Supabase Storage)]
  P -- service role key --> DB[(Supabase Postgres<br/>row-level security)]
  W[Wikipedia + Wikimedia Commons] --> I[ideas.py · ideas_media.py]
  I -- "write, then fact-check" --> C
  I -- narration --> TTS[OpenAI TTS]
  I --> DB
  App[Expo app] -- "anon key + Clerk JWT" --> DB
  App -- Ask --> EF1["ask-story<br/>(Claude Haiku)"]
  App -- Listen --> EF2["story-audio<br/>(cached TTS)"]
  App --> Clerk[Clerk auth<br/>email, OAuth, Sign in with Apple]
  App --> RC[RevenueCat] -- webhook --> EF3[Edge Function] --> DB
```

The app only ever holds Supabase's public anon key. Every request also carries a short-lived Clerk JWT, and row-level security policies match its `sub` claim against each row's `user_id`. The service role key, which can bypass RLS, exists only in the pipeline and the Edge Functions.

## Engineering highlights

**From RSS to news cards.** The pipeline reads the newest entries from about 20 tech and AI feeds and keeps only those from the last 48 hours. It sends them to Claude Opus with a JSON schema, so every response parses: a neutral headline, a short summary and one of nine categories. A cheap pre-filter drops deal posts ("Save $N on…") and listicles before any tokens are spent. The model can also answer `skip` for non-news.

**Half-price runs.** Summaries go through the Message Batches API, which costs 50% less, and the static system prompt is cached. A run lock stops a scheduled run from starting while a batch is still in flight. If Claude's safety classifiers decline a story, such as graphic war coverage, the request falls back to Anthropic's recommended model inside the same call.

**Catching the same story twice.** Dedupe by URL isn't enough when five outlets cover one story under five URLs. Each new headline is also compared with every headline from the last 24 hours, and more than 60% word overlap counts as a story already covered. A first pass on the raw feed titles runs before any LLM call, so most duplicates cost nothing. A second pass on the written headline catches the rest.

**Ideas that are checked, not just generated.** Each Idea is written only from the Wikipedia articles listed for its topic. A second Claude pass checks every claim against that material and returns a corrected version. Ideas that fail stay as drafts for a human to review. Photos come from the same articles' Wikimedia Commons files, and each one is stored with its author and licence credit. A separate pass scores every Idea against all the others for how likely a casual reader is to tap it, and the app ranks the Ideas tab by that score.

**Ask, cheaply.** The `ask-story` Edge Function answers questions with Claude Haiku from the article text. It says plainly when the answer isn't in the story. It verifies the caller's Clerk token and enforces per-day limits server-side (5 free, 50 premium), and a typical question costs a few hundredths of a cent.

**Narration without paying twice.** Today in 5 and Ideas are narrated with OpenAI's gpt-4o-mini-tts. Each story is narrated once per voice and style, then served from storage.

**Shipping through App Review.** Two rejections led to adding Sign in with Apple, which is required alongside other sign-in options, and a real in-app account deletion that calls Clerk's delete API.

## Running it

**Mobile app**

```bash
cd mobile
cp .env.example .env   # fill in Clerk, Supabase and RevenueCat keys
npm install
npx expo start
```

**Pipeline**

```bash
cd pipeline
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Supabase URL + service key, Anthropic key, OpenAI key (narration), Unsplash key
python pipeline.py             # news cards (batch mode; --sync for immediate, --dry-run to just read feeds)
python ideas.py --propose 5    # five new Ideas, written and fact-checked
python ideas_media.py          # photos and narration for new Ideas
```

## Tech stack

Expo SDK 54 · React Native 0.81 · TypeScript · Expo Router · Clerk · Supabase (Postgres, RLS, Storage, Edge Functions) · RevenueCat · Python · feedparser · Anthropic API (Claude Opus, Claude Haiku, Message Batches, structured outputs, prompt caching) · OpenAI TTS · Pillow · Wikimedia Commons · Unsplash API

## What I'd do next

- Rank stories by real engagement instead of source reputation, once there's enough traffic for that to mean something.
- Push notifications for Today in 5.
- Submit the Android build, which already works through Expo.

---

Built solo by [Jimmy (Junyu) Li](https://jimmylijunyu.com).
