import type { MessageEvent, PostbackEvent } from '@line/bot-sdk';
import {
  replyMessages,
  buildButtonFlexMessage,
  getGroupMemberProfile,
} from '../_lib/line.js';
import { createItem, deleteItem, appendContentToPage } from '../_lib/notion.js';
import { createSession, deleteSession, setUndoable } from '../_lib/session.js';
import { fetchArticleContent } from '../_lib/scraper.js';
import { extractArticleMetadata } from '../_lib/ai.js';
import { extractDomain } from '../_utils/url.js';
import type { ArticleData, NotionItem, Session } from '../_types/index.js';
import { t } from '../_lib/i18n.js';

// Handle new article URL - Save to Notion
export async function handleArticleUrl(
  event: MessageEvent,
  url: string,
  groupId: string,
  userId: string
): Promise<void> {
  const replyToken = event.replyToken;
  const source = extractDomain(url);
  const profile = await getGroupMemberProfile(groupId, userId);

  // Fetch article content using Jina Reader
  const fetchResult = await fetchArticleContent(url);

  let article: ArticleData;
  let contentAvailable = true;

  if (!fetchResult.success) {
    // Paywall or fetch error - save link with placeholder
    contentAvailable = false;
    article = {
      title: `Article from ${source}`,
      source,
      url,
      content: '',
      tags: ['link-only'],
      summary: 'Content unavailable (paywall or fetch error)',
    };
  } else {
    // Extract metadata with AI
    const metadataResult = await extractArticleMetadata(fetchResult.content!, url);
    const metadata = metadataResult.data;

    article = {
      title: metadata.title || fetchResult.title || 'Untitled Article',
      author: metadata.author,
      source,
      url,
      content: fetchResult.content!,
      readTime: metadata.readTime,
      tags: metadataResult.usedFallback ? ['ai-error'] : metadata.tags,
      suggestedLinks: metadata.suggestedLinks,
      summary: metadata.summary,
    };
  }

  // Create Notion item
  const item: NotionItem = {
    name: article.title,
    type: 'Article',
    status: 'Want to Read',
    url: article.url,
    author: article.author,
    savedBy: [profile.displayName],
    dateSaved: new Date().toISOString().split('T')[0],
    readTime: article.readTime,
    summary: article.summary,
    tags: article.tags,
  };

  const itemId = await createItem(item);

  // Append full content to Notion page body (if available)
  if (contentAvailable && article.content) {
    try {
      await appendContentToPage(itemId, article.content, source);
    } catch (error) {
      console.error('Failed to append content to page:', error);
      // Don't fail the save - content append is optional
    }
  }

  // Track for undo
  await setUndoable(itemId, groupId);

  // Create session for potential future actions
  await createSession({
    userId,
    groupId,
    url,
    urlType: 'article',
    step: 'complete',
    data: { itemId, articleTitle: article.title },
  });

  // Build response message
  const message = [
    t('article.saved'),
    `📄 ${article.title}`,
    article.author ? t('article.by', { author: article.author }) : null,
    t('article.source', { source }),
    article.readTime ? t('article.readTime', { minutes: article.readTime }) : null,
    article.tags && article.tags.length > 0
      ? t('article.tags', { tags: article.tags.slice(0, 3).join(', ') })
      : null,
    !contentAvailable ? '⚠️ ' + t('article.contentUnavailable') : null,
  ]
    .filter(Boolean)
    .join('\n');

  await replyMessages(replyToken, [
    buildButtonFlexMessage(message, [
      {
        label: t('button.undo'),
        data: `action=undo&itemId=${encodeURIComponent(itemId)}`,
      },
    ]),
  ]);
}

// Handle postback actions for articles (simplified - just uses generic undo now)
export async function handleArticlePostback(
  event: PostbackEvent,
  action: string,
  params: URLSearchParams,
  session: Session | null,
  groupId: string,
  userId: string
): Promise<void> {
  // All article actions now use the generic undo handler in webhook.ts
  // This function is kept for potential future article-specific actions
  console.log('handleArticlePostback called with action:', action);
}
