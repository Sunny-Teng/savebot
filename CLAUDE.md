# CLAUDE.md - SaveBot Development Guide

## Project Overview

SaveBot is a LINE chatbot that saves URLs (restaurants, books, articles) to Notion. Built with TypeScript on Vercel serverless functions.

**Live URL:** https://your-deployment.vercel.app
**Webhook:** https://your-deployment.vercel.app/api/webhook

---

## Architecture

```
api/
├── webhook.ts              # Main LINE webhook handler
├── _config/
│   └── env.ts              # Zod-validated environment variables
├── _handlers/
│   ├── restaurant.ts       # Google Maps URL handling
│   ├── book.ts             # Book URL handling (ISBN lookup)
│   ├── article.ts          # Article URL handling (scraping)
│   └── query.ts            # Search/list commands
├── _lib/
│   ├── line.ts             # LINE SDK wrapper, Flex Messages
│   ├── notion.ts           # Notion API operations
│   ├── session.ts          # Redis session management
│   ├── ai.ts               # Claude AI for classification
│   ├── i18n.ts             # Internationalization (EN/ZH-TW)
│   ├── scraper.ts          # URL expansion, content scraping
│   └── gdrive.ts           # Google Drive export
├── _types/
│   └── index.ts            # TypeScript type definitions
├── _utils/
│   └── url.ts              # URL parsing utilities
└── cron/
    └── export.ts           # Weekly Google Sheets export
```

---

## Key Design Patterns

### "Save First, Review Later"
Items are saved to Notion immediately when a URL is received. Users can optionally add a review (rating, photos, notes) afterward. This eliminated the need for complex session expiry handling.

### Flex Messages (Not Quick Replies)
All interactive buttons use LINE Flex Messages, which are visible to all group members. Quick Replies were removed as they only appear to the message recipient.

### Atomic Redis Operations
Photo uploads use `RPUSH` for atomic list appending to prevent race conditions when multiple photos are sent rapidly.

### Session Flow
```
URL received → saved (step) → awaiting_rating → awaiting_photos → awaiting_notes → complete
```

---

## Common Commands

```bash
# Development
npx tsc --noEmit                    # Type check
npx vercel --prod                   # Deploy to production
npx vercel logs your-deployment.vercel.app --follow  # View logs

# Environment
npx vercel env ls                   # List env vars
npx vercel env add SECRET_NAME      # Add env var
```

---

## Environment Variables

Required in Vercel:
- `LINE_CHANNEL_SECRET` - LINE webhook signature validation
- `LINE_CHANNEL_ACCESS_TOKEN` - LINE API calls
- `NOTION_API_KEY` - Notion integration token
- `NOTION_DATABASE_ID` - Main database for items
- `NOTION_SETTINGS_PAGE_ID` - Settings page (language, button color)
- `UPSTASH_REDIS_REST_URL` - Redis for sessions
- `UPSTASH_REDIS_REST_TOKEN` - Redis auth
- `ANTHROPIC_API_KEY` - Claude AI for URL classification
- `BOT_NAME` - Bot mention name (e.g., "SaveBot")

Optional:
- `GOOGLE_SERVICE_ACCOUNT_JSON` - For weekly data export (photos stored directly in Notion)
- `GOOGLE_DRIVE_FOLDER_ID` - Target folder for exports

---

## Notion Structure

### Database Properties

**All items:**
- `Name` (title) - Item name
- `Type` (select) - Restaurant, Book, Article
- `Status` (select) - Want to Go, Visited, Want to Read, Read
- `URL` (url) - Original link
- `Saved By` (multi-select) - Who saved it
- `Date Saved` (date)

**Restaurants:**
- `Category` (select) - AI-suggested category
- `Place ID` (text) - Google Maps place ID (for dedup)
- `Address` (text) - Location address
- `Rating (User 1)` / `Rating (User 2)` (number) - 1-5 stars
- `Photos` (files) - Uploaded images
- `Notes` (text) - Review notes

**Books & Articles:**
- `Author` (text) - Author name (shared)

**Articles only:**
- `Read Time` (number) - Minutes to read
- `Summary` (text) - AI-generated summary
- `Tags` (multi-select) - AI-extracted tags

### Settings Page Properties
- `Language` (select) - "English" or "繁體中文"
- `Button Color` (text) - Hex color for buttons
- `Require Mention` (checkbox) - Require @mention in groups
- `Cooldown Limit` (number) - Rate limit per minute

---

## Testing

No automated tests. Use `TEST_CHECKLIST.md` for manual testing.

**Critical paths to test after changes:**
1. Restaurant save flow (URL → Notion)
2. Review flow (rating → photos → notes)
3. Undo functionality (5-min window)
4. Flex Message buttons visible to all users

---

## Known Issues

1. **Undo TTL mismatch** - Code says 300s (5 min), but expires around 2 min
2. **Multi-photo race condition** - Rapid uploads may lose some photos
3. **AI category confidence** - Sometimes miscategorizes restaurants

---

## Code Conventions

- Use `.js` extensions in imports (ESM)
- Prefer Flex Messages over Quick Replies
- Handle errors gracefully - don't crash the webhook
- Log errors with context: `console.error('Failed to X:', { userId, error })`
- Clean Google Maps URLs before storing (remove tracking params)

---

## Recent Changes (2026/1/7)

**Article Migration to Notion:**
- Articles now saved to Notion (previously GitHub/Obsidian)
- Deleted `api/_lib/github.ts`
- Removed GitHub env vars (`GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_BRANCH`)
- Added article properties: `Read Time`, `Summary`, `Tags`
- Added `appendContentToPage()` for article content in Notion page body

**Earlier cleanup:**
- `api/cron/autosave.ts` (obsolete with Save First approach)
- Quick Reply functions from `line.ts`
- Session expiry tracking from `session.ts`
- Unused imports across handlers
