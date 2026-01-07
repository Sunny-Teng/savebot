import type { VercelRequest, VercelResponse } from '@vercel/node';
import type {
  WebhookEvent,
  MessageEvent,
  PostbackEvent,
  TextEventMessage,
} from '@line/bot-sdk';
import {
  validateSignature,
  replyText,
  replyMessages,
  getSourceInfo,
  createDonePhotosFlexMessage,
  setButtonColorCache,
} from './_lib/line.js';
import { getSession, checkRateLimit, deleteSession, getActiveSession } from './_lib/session.js';
import { getSettings } from './_lib/notion.js';
import {
  extractUrls,
  isBotMentioned,
  removeBotMention,
  classifyUrl,
  isShortUrl,
} from './_utils/url.js';
import { expandUrl } from './_lib/scraper.js';
import { classifyUrlWithAI } from './_lib/ai.js';
import { handleRestaurantUrl, handleRestaurantPostback, handleRestaurantNotes } from './_handlers/restaurant.js';
import { handleBookUrl, handleBookPostback } from './_handlers/book.js';
import { handleArticleUrl } from './_handlers/article.js';
import { parseQueryCommand, handleQueryCommand, getQueryHelpText } from './_handlers/query.js';
import { getEnv } from './_config/env.js';
import { t, setLanguageCache, parseLanguage } from './_lib/i18n.js';

// Disable Vercel's automatic body parsing to get raw body for signature validation
export const config = {
  api: {
    bodyParser: false,
  },
};

// Helper to read raw body from request stream
async function getRawBody(req: VercelRequest): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  // Only accept POST
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  // Read raw body for signature validation
  const rawBody = await getRawBody(req);
  const signature = req.headers['x-line-signature'] as string;

  if (!validateSignature(rawBody, signature)) {
    console.error('Signature validation failed');
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  // Parse body and process events BEFORE responding
  // (Vercel terminates function after response, so we must process first)
  let body: { events?: WebhookEvent[] };
  try {
    body = JSON.parse(rawBody);
  } catch (error) {
    console.error('Invalid JSON body:', error);
    res.status(400).json({ error: 'Invalid JSON' });
    return;
  }
  const events: WebhookEvent[] = body.events || [];

  for (const event of events) {
    try {
      await handleEvent(event);
    } catch (error) {
      console.error('Error handling event:', error);
    }
  }

  // Respond AFTER processing (LINE allows up to 1 second)
  res.status(200).json({ status: 'ok' });
}

async function handleEvent(event: WebhookEvent): Promise<void> {
  try {
    const env = getEnv();
    const botName = env.BOT_NAME;

    // Load settings and set caches for this request
    const settings = await getSettings();
    setLanguageCache(parseLanguage(settings.language));
    setButtonColorCache(settings.buttonColor);

    // Handle message events
    if (event.type === 'message') {
      await handleMessageEvent(event, botName, settings);
      return;
    }

    // Handle postback events (button clicks)
    if (event.type === 'postback') {
      await handlePostbackEvent(event);
      return;
    }

    // Handle join events
    if (event.type === 'join') {
      await replyText(
        event.replyToken,
        t('join.welcome', { botName })
      );
      return;
    }
  } catch (error) {
    console.error('Error in handleEvent:', error);
  }
}

async function handleMessageEvent(
  event: MessageEvent,
  botName: string,
  settings: Record<string, any>
): Promise<void> {
  // Only handle text messages
  if (event.message.type !== 'text') {
    // Check if this is a photo during review session
    if (event.message.type === 'image') {
      await handleImageMessage(event);
    }
    return;
  }

  const { userId, groupId, replyToken } = getSourceInfo(event);
  const text = (event.message as TextEventMessage).text;
  const isDirectChat = !groupId;

  // In groups: require @mention unless disabled in settings. In 1-on-1: respond to everything
  if (!isDirectChat && settings.requireMention && !isBotMentioned(text, botName)) {
    // Check for active session that might need input
    await handleSessionInput(event, text, groupId, userId);
    return;
  }

  // Rate limiting
  const rateLimit = await checkRateLimit(userId, settings.cooldownLimit || 10);

  if (!rateLimit.allowed) {
    await replyText(
      replyToken!,
      t('rateLimit.exceeded', { limit: settings.cooldownLimit || 10, resetIn: rateLimit.resetIn })
    );
    return;
  }

  // Remove bot mention and extract content (only if mentioned)
  const cleanText = isBotMentioned(text, botName) ? removeBotMention(text, botName) : text;

  // Check for query commands first
  const queryCmd = parseQueryCommand(cleanText);
  if (queryCmd) {
    const handled = await handleQueryCommand(event, queryCmd.command, queryCmd.args);
    if (handled) return;
  }

  // Check for help command
  if (cleanText.toLowerCase() === 'help' || cleanText.trim() === '') {
    await replyText(
      replyToken!,
      t('help.intro', { botName }) + '\n\n' + t('help.usage') + '\n\n' + t('query.help')
    );
    return;
  }

  // Extract URLs from message
  const urls = extractUrls(cleanText);

  if (urls.length === 0) {
    await replyText(
      replyToken!,
      t('url.notFound')
    );
    return;
  }

  // Process each URL
  for (const url of urls) {
    await processUrl(event, url, groupId || userId, userId);
  }
}

async function processUrl(
  event: MessageEvent,
  rawUrl: string,
  groupId: string,
  userId: string
): Promise<void> {
  const replyToken = event.replyToken;

  // Expand shortened URLs
  let url = rawUrl;
  if (isShortUrl(url)) {
    url = await expandUrl(url);
  }

  // NOTE: Don't clean URL here - handlers need full URL to parse place data
  // URL cleaning happens in quick reply creation (line.ts)

  // Classify URL
  let classification = classifyUrl(url);

  // If unknown or low confidence, try AI classification
  if (classification.type === 'unknown' || classification.confidence < 60) {
    const aiResult = await classifyUrlWithAI(url);
    const aiClassification = aiResult.data;
    if (aiClassification.confidence > classification.confidence) {
      classification = {
        ...classification,
        type: aiClassification.type,
        confidence: aiClassification.confidence,
      };
    }
  }

  // Route to appropriate handler - save unknown URLs as articles (most flexible)
  switch (classification.type) {
    case 'restaurant':
      await handleRestaurantUrl(event, url, groupId, userId);
      break;

    case 'book':
      await handleBookUrl(event, url, groupId, userId);
      break;

    case 'article':
    case 'unknown':
    default:
      // Save unknown URLs as articles (no need to ask user)
      await handleArticleUrl(event, url, groupId, userId);
      break;
  }
}

async function handlePostbackEvent(event: PostbackEvent): Promise<void> {
  const { userId, groupId } = getSourceInfo(event);
  const data = new URLSearchParams(event.postback.data);
  const action = data.get('action');
  const url = data.get('url');

  if (!action) return;

  // Get session if URL-specific action
  let session = null;
  if (url) {
    session = await getSession(url, groupId || userId);
  }

  // Route based on action type
  const restaurantActions = [
    'review',
    'rate',
    'skip_photos',
    'skip_notes',
  ];

  const bookActions = ['mark_read'];

  if (restaurantActions.includes(action) && session) {
    await handleRestaurantPostback(
      event,
      action,
      data,
      session,
      groupId || userId,
      userId
    );
  } else if (action === 'undo') {
    // Undo works for any type
    const itemId = data.get('itemId')!;
    const { deleteItem } = await import('./_lib/notion.js');
    const { isUndoable, clearUndoable } = await import('./_lib/session.js');

    if (await isUndoable(itemId, groupId || userId)) {
      await deleteItem(itemId);
      await clearUndoable(itemId, groupId || userId);
      await replyText(event.replyToken, t('undo.success'));
    } else {
      await replyText(event.replyToken, t('undo.expired'));
    }
  } else if (bookActions.includes(action)) {
    if (!session) {
      console.error('Book postback without session:', action);
      await replyText(event.replyToken, 'Session expired. Please try again.');
      return;
    }
    await handleBookPostback(event, action, data, session, groupId || userId, userId);
  }
  // Note: Articles use the generic 'undo' action above
}

async function handleImageMessage(event: MessageEvent): Promise<void> {
  const { userId, groupId, replyToken } = getSourceInfo(event);

  // Check if there's an active session awaiting photos
  const session = await getActiveSession(groupId || userId, userId);

  if (!session || session.step !== 'awaiting_photos') {
    // No active photo session - ignore the image
    return;
  }

  // Get message ID to download the image
  const messageId = event.message.id;

  try {
    // Import required modules
    const { getMessageContent } = await import('./_lib/line.js');
    const { uploadFileToNotion } = await import('./_lib/notion.js');
    const { appendToSessionArray, getSessionArray } = await import('./_lib/session.js');

    // Download image from LINE
    const imageBuffer = await getMessageContent(messageId);

    // Upload to Notion (use timestamp for unique filename)
    const filename = `photo_${Date.now()}_${messageId.slice(-6)}.jpg`;
    const fileUploadId = await uploadFileToNotion(imageBuffer, filename, 'image/jpeg');

    // Atomically append to Redis list (avoids race condition with multiple photos)
    await appendToSessionArray(session.id, 'fileUploadIds', fileUploadId);

    // Read photo count from atomic Redis list
    const photos = await getSessionArray(session.id, 'fileUploadIds');
    const photoCount = photos.length;

    // Acknowledge and prompt for more (Flex Message visible to all)
    const uploadedText = t('review.photoUploaded', { count: photoCount });
    await replyMessages(replyToken!, [createDonePhotosFlexMessage(uploadedText, session.url)]);
  } catch (error) {
    console.error('Failed to upload photo:', error);
    const failedText = t('review.photoFailed');
    await replyMessages(replyToken!, [createDonePhotosFlexMessage(failedText, session.url)]);
  }
}

async function handleSessionInput(
  event: MessageEvent,
  text: string,
  groupId: string,
  userId: string
): Promise<void> {
  // Check for active session that might need text input
  const session = await getActiveSession(groupId, userId);

  console.log('handleSessionInput:', {
    groupId,
    userId,
    hasSession: !!session,
    sessionStep: session?.step,
    textLength: text.length,
  });

  if (!session) {
    return; // No active session - ignore non-mentioned messages
  }

  // Handle based on session step
  if (session.step === 'awaiting_notes') {
    // User is adding notes to a restaurant review
    console.log('Processing notes for session:', session.url);
    await handleRestaurantNotes(event, session, groupId, userId, text);
  }
  // Add other session steps here as needed (e.g., article content pasting)
}
