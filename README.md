# HiveMind: News & Predictions

A distraction-free news app. You see one full-screen story at a time and swipe to move on. Each story carries a prediction you can vote on, so you can see how your read compares with everyone else's. A Python pipeline turns RSS feeds from major outlets into neutral, structured news cards.

[**App Store**](https://apps.apple.com/us/app/hivemind-news-predictions/id6784940498) · [Website](https://www.hivemindnews.xyz/) · [Full write-up on jimmylijunyu.com](https://jimmylijunyu.com/projects/hivemind)

<p>
  <img src="docs/screenshots/feed.jpg" width="220" alt="Full-screen news card with headline, summary and prediction poll">
  <img src="docs/screenshots/predictions.png" width="220" alt="Predictions tab ranked by votes with live percentage bars">
  <img src="docs/screenshots/search-trending.jpg" width="220" alt="Search tab with category shortcuts and trending grid">
</p>

## Repo layout

| Folder | What it is |
|---|---|
| [`mobile/`](mobile) | Expo / React Native app (TypeScript, Expo Router), Clerk auth, Supabase client, RevenueCat, plus a Supabase Edge Function for RevenueCat webhooks and the landing/privacy pages |
| [`pipeline/`](pipeline) | Python content pipeline: RSS ingest → dedupe → DeepSeek summaries and predictions → images → Supabase |

## Architecture

```mermaid
flowchart LR
  RSS["RSS feeds, 8 categories<br/>BBC, Reuters, CNA, NYT…"] --> P[pipeline.py]
  P -- "strict JSON prompt,<br/>retry on truncation" --> DS[DeepSeek API]
  P -- "og:image → RSS media → Unsplash" --> IMG[Pillow resize 800×600]
  IMG --> ST[(Supabase Storage)]
  P -- service role key --> DB[(Supabase Postgres<br/>row-level security)]
  App[Expo app] -- "anon key + Clerk JWT" --> DB
  App --> Clerk[Clerk auth<br/>email, OAuth, Sign in with Apple]
  App --> RC[RevenueCat]
  RC -- webhook --> EF[Edge Function] --> DB
```

The app only ever holds Supabase's public anon key. Every request also carries a short-lived Clerk JWT, and row-level security policies match its `sub` claim against each row's `user_id`. The service role key, which can bypass RLS, exists only in the pipeline and the webhook function.

## Engineering highlights

**From RSS to news cards.** The pipeline pulls feeds across politics, tech, AI, space, crypto, finance, war and sports, keeping only entries from the last 48 hours. DeepSeek returns strict JSON for each article: a neutral headline under 15 words, a 3–4 sentence summary and a category. An explicit exclusion list (lifestyle, celebrity, advertorial) lets the model answer `skip: true` instead of forcing a card out of non-news.

**Catching the same story twice.** URL dedupe alone isn't enough when five outlets cover one story under five URLs. The pipeline also compares each new headline with every headline from the last 24 hours, and treats more than 60% word overlap as a story already covered. It's cheap enough to run on every article.

**When the model runs out of tokens.** Prediction objects are long: question, two options, resolution criteria, source and resolve-by date. Early on they were sometimes cut off mid-JSON. The pipeline now checks `finish_reason`, retries up to three times on truncation or empty output, and gives the call enough token budget to finish in one pass.

**Predictions modelled on real markets.** If a story names two competing entities, the question becomes a head-to-head. If it has a single verifiable outcome with a date, it becomes a yes/no question with a resolution date and source. Only otherwise does it fall back to an opinion poll.

**Voting without double-counting.** Votes are idempotent per user. Tallies re-add the caller's own vote if an RLS policy filtered it out. The predictions tab ranks questions with three batched queries rather than one query per question.

**Shipping through App Review.** Two rejections led to adding Sign in with Apple, required alongside the other sign-in options, and a real in-app account deletion that calls Clerk's delete API.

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
cp .env.example .env   # Supabase URL + service key, DeepSeek key, Unsplash key
python pipeline.py
```

## Tech stack

Expo SDK 54 · React Native 0.81 · TypeScript · Expo Router · Clerk · Supabase (Postgres, RLS, Storage, Edge Functions) · RevenueCat · AsyncStorage · Python · feedparser · DeepSeek API · Pillow · Unsplash API

## What I'd do next

- Rank "Trending" by real engagement instead of source reputation, once there's enough traffic for that to mean something.
- Move bookmarks into a proper RLS-backed table.
- Add push notifications when predictions resolve.
- Submit the Android build, which already works through Expo.

---

Built solo by [Jimmy (Junyu) Li](https://jimmylijunyu.com).
