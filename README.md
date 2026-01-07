# SaveBot

A Line chatbot for organizing shared URLs - restaurants, books, and articles.

## Features

- **Restaurants** (Google Maps URLs): Save to "Want to Go" list or review with rating/photos/notes
- **Books** (bookstore URLs): Add to reading list with metadata from Open Library
- **Articles** (Substack, Medium, etc.): Scrape and save with AI-extracted metadata

## Setup

### 1. Line Messaging API

1. Go to [Line Developers Console](https://developers.line.biz/)
2. Create a new Provider and Messaging API Channel
3. Note your **Channel Access Token** and **Channel Secret**
4. Set webhook URL to: `https://your-vercel-url.vercel.app/webhook`

### 2. Notion

1. Create a [Notion Integration](https://www.notion.so/my-integrations)
2. Create a database with these properties:
   - Name (Title)
   - Type (Select: Restaurant, Book, Article)
   - Status (Select: Want to Go, Visited, Want to Read, Read)
   - Category (Select: Coffee, Ramen, Dessert, etc.)
   - URL (URL)
   - Place ID (Text)
   - Address (Text)
   - Coordinates (Text)
   - ISBN (Text)
   - Author (Text)
   - Cover Image (URL)
   - Saved By (Multi-select)
   - Date Saved (Date)
   - Rating - [User 1] (Number)
   - Rating - [User 2] (Number)
   - Photos (URL)
   - Notes (Text)

3. Share the database with your integration
4. Create a Settings page with configurable options

### 3. Upstash Redis

1. Create a [Upstash Redis database](https://upstash.com/)
2. Note the REST URL and Token

### 4. Google Drive (Optional)

Only needed if you want weekly data exports. Skip this for basic functionality.

1. Create a [Google Cloud Service Account](https://console.cloud.google.com/iam-admin/serviceaccounts)
2. Download the JSON key file
3. Create a shared folder in Google Drive
4. Share the folder with the service account email

### 5. Deploy to Vercel

```bash
# Install dependencies
npm install

# Login to Vercel
vercel login

# Deploy
vercel --prod
```

Set environment variables in Vercel:
- All variables from `.env.example`

## Usage

In your Line group chat, mention the bot with a URL:

```
@SaveBot https://goo.gl/maps/abc123
```

The bot will:
1. Detect the URL type
2. For restaurants: Ask to save or review
3. For books: Auto-save to reading list
4. For articles: Scrape and save with metadata

### Commands

- `@SaveBot help` - Show help
- `@SaveBot show recent` - Last 10 saved items
- `@SaveBot show restaurants` - Want to go list
- `@SaveBot show visited` - Reviewed restaurants
- `@SaveBot show books` - Reading list
- `@SaveBot search [query]` - Search all items

## Architecture

```
Line Group Chat
      ↓
Vercel Edge Function (webhook)
      ↓
URL Classification (AI + patterns)
      ↓
   ┌──┴──┐
   ↓     ↓     ↓
Restaurant  Book  Article
   ↓     ↓     ↓
Notion DB  Notion  Notion
```

## Service Providers

| Service | Role | Cost |
|---------|------|------|
| **Line Messaging API** | Chat interface - receives messages, sends responses, quick replies, flex cards | Free (reply messages) |
| **Vercel** | Serverless hosting - runs webhook handler, cron jobs for weekly export | Free tier sufficient |
| **Notion** | Primary database - stores restaurants, books, ratings, settings | Free |
| **Upstash Redis** | Session management - tracks conversation state, rate limiting, undo window | Free tier (10k commands/day) |
| **Google Drive** | Optional - weekly data exports only (photos stored in Notion) | Free (15GB) |
| **Anthropic Claude** | AI classification - categorizes restaurants, extracts article metadata | Pay per use (~$0.001/request) |
| **Jina Reader** | Article scraping - converts web pages to clean markdown | Free tier |
| **Open Library** | Book metadata - ISBN lookup for title, author, cover | Free |

### Data Flow by URL Type

| URL Type | Services Used |
|----------|---------------|
| **Google Maps** | Line → Vercel → Claude (categorize) → Notion (save + photos) |
| **Bookstore** | Line → Vercel → Open Library (ISBN) → Jina (fallback scrape) → Notion |
| **Article** | Line → Vercel → Jina (scrape) → Claude (metadata) → Notion |

## Development

```bash
# Install
npm install

# Run locally (requires ngrok for webhook)
npm run dev

# Type check
npm run typecheck
```

## License

MIT
