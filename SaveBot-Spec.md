# SaveBot - Line Chatbot Specification

## Overview

**SaveBot** is a Line chatbot for organizing shared URLs in a couples' group chat. It automatically categorizes and saves restaurants, books, and articles to appropriate services, with AI-powered classification and a streamlined mobile-first experience.

**Priority:** Speed (fast responses, smooth UX over feature completeness)

---

## System Architecture

```
┌─────────────────┐     ┌──────────────────────────────────────────────────────┐
│   Line Group    │     │              Serverless Functions                     │
│   (@SaveBot)    │────▶│  (Vercel Edge Functions / Cloudflare Workers)        │
└─────────────────┘     │                                                       │
                        │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐   │
                        │  │ URL Router  │  │ AI Classify │  │ Session Mgr │   │
                        │  └─────────────┘  └─────────────┘  └─────────────┘   │
                        └───────────────────────┬──────────────────────────────┘
                                                │
                 ┌──────────────────────────────┼──────────────────────────────┐
                 ▼                              ▼                              ▼
        ┌─────────────────┐           ┌─────────────────┐           ┌─────────────────┐
        │  Notion API     │           │  Google Drive   │           │  GitHub API     │
        │  (Unified DB)   │           │  (Photos/Export)│           │  (Obsidian Sync)│
        └─────────────────┘           └─────────────────┘           └─────────────────┘
```

### Technology Stack

| Component | Technology | Rationale |
|-----------|------------|-----------|
| Runtime | TypeScript/Node.js | Line SDK support, serverless-optimized |
| Hosting | Vercel Edge Functions | Free tier, auto-scaling, global edge |
| Database | Notion API | Unified DB, user-editable settings |
| File Storage | Google Drive API | 15GB free, shared access |
| Article Sync | GitHub API → Obsidian Git | Reliable sync to local vault |
| AI Classification | Claude API / OpenAI | Category detection, metadata extraction |
| Article Scraping | Jina Reader API | AI-powered, handles complex layouts |
| Book Metadata | Open Library API + Scraper | ISBN lookup with fallback |

---

## Core Flows

### 1. URL Detection & Routing

**Trigger:** `@SaveBot [url]` in group chat

```
User sends: "@SaveBot https://goo.gl/maps/xyz123"

1. Extract URL from message
2. Identify sender (Line userId → display name)
3. Classify URL type:
   - Google Maps domain → Restaurant flow
   - books.com.tw, amazon.*, etc. → Book flow
   - substack.com, medium.com, twitter.com, etc. → Article flow
   - Unknown → Ask user to clarify
4. Route to appropriate handler
```

**Multi-URL Handling:** Process all URLs in message, create separate prompts for each.

### 2. Restaurant Flow (Google Maps URLs)

```
┌──────────────────────────────────────────────────────────────────────┐
│                        RESTAURANT FLOW                                │
├──────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  @SaveBot [maps-url]                                                 │
│         │                                                             │
│         ▼                                                             │
│  ┌─────────────────┐                                                 │
│  │ Parse Google    │──▶ Extract: place_id, name, address, coords     │
│  │ Maps URL        │                                                 │
│  └────────┬────────┘                                                 │
│           │                                                           │
│           ▼                                                           │
│  ┌─────────────────┐     ┌─────────────────┐                        │
│  │ AI Categorize   │────▶│ Confidence ≥80% │──▶ Auto-assign category │
│  │ (Coffee/Ramen/  │     └────────┬────────┘                        │
│  │  Dessert/etc.)  │              │ <80%                             │
│  └─────────────────┘              ▼                                  │
│                          ┌─────────────────┐                         │
│                          │ Ask user to     │                         │
│                          │ confirm category│                         │
│                          └────────┬────────┘                         │
│                                   │                                   │
│           ┌───────────────────────┴───────────────────────┐          │
│           ▼                                               ▼          │
│  ┌─────────────────┐                           ┌─────────────────┐   │
│  │ "Save for later"│                           │ "Review now"    │   │
│  │ Quick Reply     │                           │ Quick Reply     │   │
│  └────────┬────────┘                           └────────┬────────┘   │
│           │                                             │            │
│           ▼                                             ▼            │
│  ┌─────────────────┐                           ┌─────────────────┐   │
│  │ Save to Notion  │                           │ Multi-step      │   │
│  │ Status: Want-Go │                           │ Wizard:         │   │
│  │ Category: [X]   │                           │ 1. Rating (1-5) │   │
│  │ Saved by: [usr] │                           │ 2. Photos?      │   │
│  └────────┬────────┘                           │ 3. Notes?       │   │
│           │                                    └────────┬────────┘   │
│           ▼                                             │            │
│  ┌─────────────────┐                                    ▼            │
│  │ React: ✓ emoji  │                           ┌─────────────────┐   │
│  │ Show Undo (30s) │                           │ Save to Notion  │   │
│  └─────────────────┘                           │ Status: Visited │   │
│                                                │ Rating: [X]/5   │   │
│                                                │ Photos: [GDrive]│   │
│                                                └────────┬────────┘   │
│                                                         │            │
│                                                         ▼            │
│                                                ┌─────────────────┐   │
│                                                │ React: ✓ emoji  │   │
│                                                │ Show Undo (30s) │   │
│                                                └─────────────────┘   │
└──────────────────────────────────────────────────────────────────────┘
```

**Duplicate Handling (Smart Merge):**
- Check if place_id exists in Notion
- If exists: Add new claimer to "Saved by" field, don't create duplicate
- Notify: "This place was already saved. Added you as a saver."

### 3. Book Flow

```
┌──────────────────────────────────────────────────────────────────────┐
│                           BOOK FLOW                                   │
├──────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  @SaveBot [book-url]                                                 │
│         │                                                             │
│         ▼                                                             │
│  ┌─────────────────┐                                                 │
│  │ Detect source   │──▶ books.com.tw, amazon.*, bn.com, etc.        │
│  └────────┬────────┘                                                 │
│           │                                                           │
│           ▼                                                           │
│  ┌─────────────────┐     ┌─────────────────┐                        │
│  │ Extract ISBN    │────▶│ Lookup Open     │──▶ Found? Use metadata │
│  │ from URL/page   │     │ Library API     │                        │
│  └─────────────────┘     └────────┬────────┘                        │
│                                   │ Not found                        │
│                                   ▼                                  │
│                          ┌─────────────────┐                         │
│                          │ Scrape source   │──▶ Extract title,      │
│                          │ page            │    author, cover, etc. │
│                          └────────┬────────┘                        │
│                                   │                                   │
│                                   ▼                                   │
│                          ┌─────────────────┐                         │
│                          │ Save to Notion  │                         │
│                          │ Type: Book      │                         │
│                          │ Status: Want    │                         │
│                          │ Saved by: [usr] │                         │
│                          └────────┬────────┘                         │
│                                   │                                   │
│                                   ▼                                   │
│                          ┌─────────────────┐                         │
│                          │ React: ✓ emoji  │                         │
│                          │ Show Undo (30s) │                         │
│                          └─────────────────┘                         │
└──────────────────────────────────────────────────────────────────────┘
```

### 4. Article Flow

```
┌──────────────────────────────────────────────────────────────────────┐
│                          ARTICLE FLOW                                 │
├──────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  @SaveBot [article-url]                                              │
│         │                                                             │
│         ▼                                                             │
│  ┌─────────────────┐                                                 │
│  │ Fetch content   │──▶ Jina Reader API (r.jina.ai/[url])           │
│  │ via Jina Reader │                                                 │
│  └────────┬────────┘                                                 │
│           │                                                           │
│           ├──▶ Success ─────────────────────────────────────┐        │
│           │                                                  ▼        │
│           │                                         ┌─────────────────┐
│           │                                         │ Extract metadata│
│           │                                         │ - Title         │
│           │                                         │ - Author        │
│           │                                         │ - Date          │
│           │                                         │ - Read time     │
│           │                                         │ - Summary (AI)  │
│           │                                         │ - Main image    │
│           │                                         │ - Tags (AI)     │
│           │                                         │ - Wikilinks (AI)│
│           │                                         └────────┬────────┘
│           │                                                  │        │
│           │                                                  ▼        │
│           │                                         ┌─────────────────┐
│           │                                         │ Create Markdown │
│           │                                         │ file in GitHub  │
│           │                                         │ repo            │
│           │                                         └────────┬────────┘
│           │                                                  │        │
│           │                                                  ▼        │
│           │                                         ┌─────────────────┐
│           │                                         │ Obsidian Git    │
│           │                                         │ auto-syncs to   │
│           │                                         │ local vault     │
│           │                                         └────────┬────────┘
│           │                                                  │        │
│           ▼                                                  ▼        │
│  ┌─────────────────┐                               ┌─────────────────┐
│  │ Paywall/Login   │                               │ React: ✓ emoji  │
│  │ Required        │                               │ Show Undo (30s) │
│  └────────┬────────┘                               └─────────────────┘
│           │                                                           │
│           ▼                                                           │
│  ┌─────────────────┐                                                 │
│  │ Prompt: "Can't  │                                                 │
│  │ access content. │                                                 │
│  │ Paste it here?" │                                                 │
│  └────────┬────────┘                                                 │
│           │ (wait for user to paste)                                 │
│           ▼                                                           │
│  ┌─────────────────┐                                                 │
│  │ Process pasted  │──▶ Continue with metadata extraction           │
│  │ content         │                                                 │
│  └─────────────────┘                                                 │
└──────────────────────────────────────────────────────────────────────┘
```

**Obsidian File Format:**
```markdown
---
title: "Article Title Here"
author: "Author Name"
source: "Substack"
url: "https://example.substack.com/p/article"
date_saved: 2024-01-15
date_published: 2024-01-10
read_time: 8 min
tags:
  - unread
  - tech
  - ai
---

# Article Title Here

> **Summary:** AI-generated 2-3 sentence summary of the article.

**Suggested connections:** [[Related Note 1]], [[Related Note 2]]

---

[Full article content here...]

---
*Saved via SaveBot on 2024-01-15*
```

**File Naming:** `YYYY-MM-DD-Article-Title-Slug.md`
**Location:** `Inbox/Articles/` folder in the GitHub-synced repo

---

## Data Model

### Unified Notion Database Schema

| Property | Type | Description |
|----------|------|-------------|
| `Name` | Title | Restaurant/Book/Article name |
| `Type` | Select | `Restaurant`, `Book`, `Article` |
| `Status` | Select | `Want to Go/Read` or `Visited/Read` |
| `Category` | Select | Restaurant categories (Coffee, Ramen, etc.) |
| `URL` | URL | Original shared URL |
| `Place ID` | Text | Google Maps place_id (restaurants only) |
| `Address` | Text | Physical address |
| `Coordinates` | Text | `lat,lng` format |
| `ISBN` | Text | Book ISBN (books only) |
| `Author` | Text | Book author or article author |
| `Cover Image` | URL | Book cover or article main image |
| `Saved By` | Multi-select | Who saved this item |
| `Date Saved` | Date | When first saved |
| `Rating - User 1` | Number | 1-5 rating (customize column name for each user) |
| `Rating - User 2` | Number | 1-5 rating (customize column name for each user) |
| `Photos` | URL | Google Drive folder link |
| `Notes` | Text | Review notes |
| `Obsidian Path` | Text | GitHub path for articles |

### Notion Settings Page Schema

| Setting | Type | Description |
|---------|------|-------------|
| `Restaurant Categories` | Multi-select | Coffee, Ramen, Dessert, Fine Dining, etc. |
| `Default Save Behavior` | Select | `Prompt` or `Auto-save` |
| `AI Confidence Threshold` | Number | % threshold for auto-categorization (default: 80) |
| `Notification Preferences` | Multi-select | What to notify about |
| `Google Drive Folder ID` | Text | For photo uploads |
| `GitHub Repo` | Text | For article sync |
| `GitHub Token` | Text | (encrypted) API token |
| `Export Schedule` | Select | Weekly day (e.g., Sunday) |
| `Cooldown Limit` | Number | URLs per minute (default: 10) |

---

## API Integrations

### Line Messaging API

**Webhook Events:**
- `message` - Text message with URL
- `postback` - Quick reply / button clicks
- `follow` - Bot added to chat

**Message Types Used:**
- Text messages (with quick replies)
- Flex messages (rich cards for queries)
- Reactions (emoji responses)

**Authentication:** Channel Access Token (long-lived)

### Notion API

**Endpoints:**
- `POST /databases/{id}/query` - Search items
- `POST /pages` - Create new item
- `PATCH /pages/{id}` - Update item (smart merge)
- `GET /pages/{id}` - Get settings

**Authentication:** Internal integration token

### Google Drive API

**Operations:**
- Create folder per restaurant
- Upload photos to folder
- Generate shareable links
- Weekly export file upload

**Authentication:** Service account with shared folder access

### GitHub API

**Operations:**
- Create/update files in repo
- Commit with meaningful message

**Authentication:** Personal access token (fine-grained, repo scope only)

### Jina Reader API

**Endpoint:** `https://r.jina.ai/{url}`

**Returns:** Clean markdown content with metadata

**Rate Limit:** Free tier allows reasonable usage for 10-30/day

### Open Library API

**Endpoint:** `https://openlibrary.org/isbn/{isbn}.json`

**Fallback:** Scrape source page (books.com.tw, amazon, etc.)

---

## Query Commands

| Command | Description | Example |
|---------|-------------|---------|
| `@SaveBot show recent` | Last 10 saved items | Rich card carousel |
| `@SaveBot show restaurants` | All restaurants (Want to Go) | Filtered list |
| `@SaveBot show visited` | Reviewed restaurants | With ratings |
| `@SaveBot show books` | Reading list | Book covers |
| `@SaveBot search [query]` | Search all items | Fuzzy match name/notes |

**Response Format:** Line Flex Message carousel with:
- Item name
- Category/type badge
- Rating (if reviewed)
- Thumbnail image
- "Open in Notion" button

---

## Session Management

**Session Scope:** URL-based
- Session starts when URL is shared
- Session ends when workflow completes or 5-minute timeout
- Bot remembers context within active URL workflow

**Stored in Session:**
- Current URL being processed
- Extracted metadata
- Current step in wizard
- User who initiated

**Storage:** Redis/Upstash (or Vercel KV for serverless)

---

## Rate Limiting

| Limit | Value | Action |
|-------|-------|--------|
| URLs per user per minute | 10 | Queue excess, notify user |
| Timeout for clarification | 5 minutes | Auto-skip with notification |
| Undo window | 30 seconds | Button expires |

---

## Error Handling

| Error | User Message | Action |
|-------|--------------|--------|
| URL parse failed | "Couldn't understand this URL. Is it a restaurant, book, or article?" | Ask for clarification |
| Notion API error | "Having trouble saving. Try again in a moment." | Retry 3x, then alert |
| Scrape failed | "Can't access this content (paywall?). Paste the text here?" | Prompt for manual input |
| Rate limited | "Slow down! Processing your queue..." | Queue and notify |
| Unknown URL type | "What type of link is this?" [Restaurant] [Book] [Article] | Quick reply buttons |

---

## Export Feature

**Schedule:** Weekly (configurable day)

**Files Generated:**
- `restaurants-YYYY-MM-DD.json`
- `books-YYYY-MM-DD.json`
- `articles-YYYY-MM-DD.json`

**Destination:** Google Drive → `SaveBot/Exports/` folder

**Trigger:** Scheduled Vercel cron job

---

## Future Roadmap (v2+)

| Feature                  | Description                             |
| ------------------------ | --------------------------------------- |
| Google Places enrichment | Fetch hours, phone, price level, photos |
| Map visualization        | Generate shareable map from Notion data |
| Smart recommendations    | "You liked X, try Y nearby"             |
| Expense tracking         | Link restaurant visits to spending      |
| Reading progress         | Track book completion %                 |
| Article highlights       | Save specific quotes/sections           |
| Voice notes              | Transcribe voice messages as reviews    |

---

## Implementation Phases

### Phase 1: Core Infrastructure (Week 1)
- [ ] Line Messaging API setup & webhook
- [ ] Notion database creation
- [ ] Basic URL detection & routing
- [ ] Google Drive authentication

### Phase 2: Restaurant Flow (Week 2)
- [ ] Google Maps URL parsing
- [ ] AI categorization with confidence
- [ ] Save to Notion flow
- [ ] Review wizard (rating, photos, notes)

### Phase 3: Book Flow (Week 3)
- [ ] ISBN extraction & Open Library lookup
- [ ] books.com.tw scraper fallback
- [ ] Book metadata to Notion

### Phase 4: Article Flow (Week 4)
- [ ] Jina Reader integration
- [ ] Metadata extraction & AI tagging
- [ ] GitHub commit → Obsidian sync
- [ ] Manual paste fallback

### Phase 5: Polish & Extras (Week 5)
- [ ] Query commands with Flex Messages
- [ ] Session management
- [ ] Rate limiting
- [ ] Undo feature
- [ ] Weekly export cron
- [ ] Settings page in Notion

---

## Deployment Checklist

### Environment Variables

```env
# Line
LINE_CHANNEL_ACCESS_TOKEN=
LINE_CHANNEL_SECRET=

# Notion
NOTION_TOKEN=
NOTION_DATABASE_ID=
NOTION_SETTINGS_PAGE_ID=

# Google
GOOGLE_SERVICE_ACCOUNT_JSON=
GOOGLE_DRIVE_FOLDER_ID=

# GitHub
GITHUB_TOKEN=
GITHUB_REPO=
GITHUB_BRANCH=main

# AI
ANTHROPIC_API_KEY= (or OPENAI_API_KEY)

# Session Store
UPSTASH_REDIS_URL=
UPSTASH_REDIS_TOKEN=
```

### Pre-Launch

- [ ] Create Line Official Account & Messaging API channel
- [ ] Create Notion integration & share database
- [ ] Set up Google Cloud service account
- [ ] Create GitHub repo for Obsidian articles
- [ ] Configure Obsidian Git plugin
- [ ] Deploy to Vercel & set webhook URL
- [ ] Test all flows end-to-end
- [ ] Add both users to Line group with bot

---

## Security Considerations

1. **Webhook Signature Validation** - Verify all requests from Line using X-Line-Signature
2. **Token Storage** - All API tokens in environment variables, never in code
3. **Rate Limiting** - Prevent abuse via cooldown
4. **Notion Settings** - Encrypt sensitive values in settings page
5. **GitHub Token Scope** - Use fine-grained token with minimal permissions
6. **Google Service Account** - Limit to specific folder access only

---

*Specification Version: 1.0*
*Last Updated: 2024-01*
