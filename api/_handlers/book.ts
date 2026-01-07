import type { MessageEvent, PostbackEvent } from '@line/bot-sdk';
import {
  replyText,
  replyMessages,
  createUndoFlexMessage,
  getGroupMemberProfile,
} from '../_lib/line.js';
import {
  createItem,
  findItemByUrl,
  addSaverToItem,
  deleteItem,
  updateItem,
} from '../_lib/notion.js';
import {
  createSession,
  deleteSession,
  setUndoable,
} from '../_lib/session.js';
import { lookupBookByIsbn, scrapeBookPage } from '../_lib/scraper.js';
import { extractBookMetadata } from '../_lib/ai.js';
import { extractIsbn } from '../_utils/url.js';
import type { BookData, NotionItem, Session } from '../_types/index.js';
import { t } from '../_lib/i18n.js';

// Handle new book URL
export async function handleBookUrl(
  event: MessageEvent,
  url: string,
  groupId: string,
  userId: string
): Promise<void> {
  const replyToken = event.replyToken;

  // Check for duplicates
  const existing = await findItemByUrl(url);
  if (existing) {
    const profile = await getGroupMemberProfile(groupId, userId);
    await addSaverToItem(existing.id!, profile.displayName);

    // If author is unknown, try to scrape and update
    let authorUpdated = false;
    if (existing.author === 'Unknown Author') {
      const scrapeResult = await scrapeBookPage(url);
      if (scrapeResult.success && scrapeResult.author) {
        await updateItem(existing.id!, { author: scrapeResult.author });
        authorUpdated = true;
      }
    }

    await replyText(
      replyToken,
      authorUpdated ? t('book.duplicateAuthorUpdated') : t('book.duplicate')
    );
    return;
  }

  // Try to extract ISBN from URL
  let isbn = extractIsbn(url);
  let bookData: BookData | null = null;

  // If we have ISBN, try Open Library lookup
  if (isbn) {
    bookData = await lookupBookByIsbn(isbn);
  }

  // If no ISBN or lookup failed, scrape the page
  if (!bookData) {
    const scrapeResult = await scrapeBookPage(url);

    if (!scrapeResult.success) {
      await replyText(
        replyToken,
        t('book.fetchError', { error: scrapeResult.error || 'unknown' })
      );
      return;
    }

    // Try ISBN from scraped content
    if (scrapeResult.isbn && !isbn) {
      isbn = scrapeResult.isbn;
      bookData = await lookupBookByIsbn(isbn);
    }

    // Get scraped title/author (these are more reliable for Chinese book sites)
    const scrapedTitle = scrapeResult.title;
    const scrapedAuthor = scrapeResult.author;

    // If we have book data from Open Library but it's missing author, use scraped author
    if (bookData) {
      if (bookData.author === 'Unknown Author' && scrapedAuthor) {
        bookData.author = scrapedAuthor;
      }
      // Also prefer scraped title for Chinese books (Open Library might have English title)
      if (scrapedTitle && scrapedTitle !== bookData.title) {
        // Keep Open Library title but use scraped if it looks better (non-ASCII = likely Chinese)
        const hasChinese = /[\u4e00-\u9fff]/.test(scrapedTitle);
        if (hasChinese) {
          bookData.title = scrapedTitle;
        }
      }
    }

    // Still no book data? Use scraped data + AI extraction as fallback
    if (!bookData) {
      // Start with scraped data if available
      let title = scrapedTitle;
      let author = scrapedAuthor;
      let description: string | undefined;
      let publisher: string | undefined;

      // If we're missing key info, try AI extraction
      if ((!title || !author) && scrapeResult.content) {
        const extractResult = await extractBookMetadata(scrapeResult.content, url);
        const extracted = extractResult.data;

        // Use AI results as fallback for missing fields
        title = title || extracted.title;
        author = author || extracted.author;
        publisher = extracted.publisher;
        description = extractResult.usedFallback
          ? '(Book metadata could not be extracted automatically)'
          : extracted.description;

        // Also try ISBN from AI if we don't have it
        if (!isbn && extracted.isbn) {
          isbn = extracted.isbn;
        }
      }

      if (title) {
        bookData = {
          isbn: isbn || undefined,
          title,
          author: author || 'Unknown Author',
          publisher,
          description,
        };
      }
    }
  }

  if (!bookData) {
    await replyText(
      replyToken,
      t('book.parseError')
    );
    return;
  }

  // Save to Notion
  const profile = await getGroupMemberProfile(groupId, userId);

  const item: NotionItem = {
    name: bookData.title,
    type: 'Book',
    status: 'Want to Read',
    url,
    isbn: bookData.isbn,
    author: bookData.author,
    coverImage: bookData.coverUrl,
    savedBy: [profile.displayName],
    dateSaved: new Date().toISOString().split('T')[0],
    notes: bookData.description,
  };

  const itemId = await createItem(item);
  await setUndoable(itemId, groupId);

  const message = [
    t('book.saved'),
    `📚 ${bookData.title}`,
    t('book.by', { author: bookData.author }),
    bookData.isbn ? t('book.isbn', { isbn: bookData.isbn }) : null,
  ]
    .filter(Boolean)
    .join('\n');

  await replyMessages(replyToken, [createUndoFlexMessage(message, itemId)]);
}

// Handle postback actions for books
export async function handleBookPostback(
  event: PostbackEvent,
  action: string,
  params: URLSearchParams,
  session: Session,
  groupId: string,
  userId: string
): Promise<void> {
  const replyToken = event.replyToken;

  switch (action) {
    case 'undo': {
      const itemId = params.get('itemId')!;
      await deleteItem(itemId);
      await replyText(replyToken, t('book.undone'));
      break;
    }

    case 'mark_read': {
      // This would be called from query results to mark a book as read
      const itemId = params.get('itemId')!;
      const { updateItem } = await import('../_lib/notion.js');
      await updateItem(itemId, { status: 'Read' });
      await replyText(replyToken, t('book.markedRead'));
      break;
    }
  }
}
