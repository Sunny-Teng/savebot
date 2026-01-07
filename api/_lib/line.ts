import crypto from 'crypto';
import {
  Client,
  ClientConfig,
  WebhookEvent,
  TextMessage,
  FlexMessage,
  MessageAPIResponseBase,
} from '@line/bot-sdk';
import { getEnv } from '../_config/env.js';
import { cleanGoogleMapsUrl } from '../_utils/url.js';
import { t } from './i18n.js';

let client: Client | null = null;

// Button color cache (set from settings at request start)
let cachedButtonColor = '#06C755'; // LINE green default

export function setButtonColorCache(color: string): void {
  // Validate hex color format
  if (/^#[0-9A-Fa-f]{6}$/.test(color)) {
    cachedButtonColor = color;
  }
}

export function getButtonColor(): string {
  return cachedButtonColor;
}

export function getLineClient(): Client {
  if (client) return client;

  const env = getEnv();
  const config: ClientConfig = {
    channelAccessToken: env.LINE_CHANNEL_ACCESS_TOKEN,
  };

  client = new Client(config);
  return client;
}

// Validate webhook signature using timing-safe comparison
export function validateSignature(body: string, signature: string | undefined): boolean {
  // Reject if signature is missing or invalid
  if (!signature || typeof signature !== 'string' || signature.length === 0) {
    console.error('Missing or invalid signature header');
    return false;
  }

  const env = getEnv();

  const hash = crypto
    .createHmac('sha256', env.LINE_CHANNEL_SECRET)
    .update(body)
    .digest('base64');

  // Use timing-safe comparison to prevent timing attacks
  try {
    const hashBuffer = Buffer.from(hash, 'utf8');
    const signatureBuffer = Buffer.from(signature, 'utf8');

    // Buffers must be same length for timingSafeEqual
    if (hashBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(hashBuffer, signatureBuffer);
  } catch (error) {
    console.error('Signature validation error:', error);
    return false;
  }
}

// Reply with text message
export async function replyText(
  replyToken: string,
  text: string
): Promise<MessageAPIResponseBase> {
  const client = getLineClient();
  return client.replyMessage(replyToken, { type: 'text', text });
}

// Reply with multiple messages
export async function replyMessages(
  replyToken: string,
  messages: (TextMessage | FlexMessage)[]
): Promise<MessageAPIResponseBase> {
  const client = getLineClient();
  return client.replyMessage(replyToken, messages);
}

// Send push message (for delayed responses)
export async function pushText(
  to: string,
  text: string
): Promise<MessageAPIResponseBase> {
  const client = getLineClient();
  return client.pushMessage(to, { type: 'text', text });
}

// Download message content (images, videos, audio)
export async function getMessageContent(messageId: string): Promise<Buffer> {
  const client = getLineClient();
  const stream = await client.getMessageContent(messageId);

  // Collect all chunks into a buffer
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

// ============================================
// Flex Message Buttons (visible to all in groups)
// ============================================

// Build a Flex Message with action buttons
export function buildButtonFlexMessage(
  text: string,
  buttons: Array<{ label: string; data: string }>
): FlexMessage {
  const buttonColor = getButtonColor();
  const buttonComponents = buttons.map((btn) => ({
    type: 'button' as const,
    action: {
      type: 'postback' as const,
      label: btn.label,
      data: btn.data,
      displayText: btn.label,
    },
    style: 'primary' as const,
    color: buttonColor,
    height: 'sm' as const,
    margin: 'sm' as const,
  }));

  return {
    type: 'flex',
    altText: text,
    contents: {
      type: 'bubble',
      size: 'kilo',
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'text',
            text: text,
            wrap: true,
            size: 'sm',
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: buttonComponents,
      },
    },
  };
}

// Create saved confirmation Flex Message with Review + Don't Save buttons
export function createSavedFlexMessage(
  text: string,
  url: string,
  itemId: string
): FlexMessage {
  const shortUrl = cleanGoogleMapsUrl(url);
  const buttonColor = getButtonColor();

  return {
    type: 'flex',
    altText: text,
    contents: {
      type: 'bubble',
      size: 'kilo',
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'text',
            text: text,
            wrap: true,
            size: 'sm',
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            action: {
              type: 'postback',
              label: t('button.review'),
              data: `action=review&url=${encodeURIComponent(shortUrl)}`,
              displayText: t('button.review'),
            },
            style: 'primary',
            color: buttonColor,
            height: 'sm',
            flex: 1,
          },
          {
            type: 'button',
            action: {
              type: 'postback',
              label: t('button.dontSave'),
              data: `action=undo&itemId=${encodeURIComponent(itemId)}`,
              displayText: t('button.dontSave'),
            },
            style: 'secondary',
            height: 'sm',
            flex: 1,
          },
        ],
      },
    },
  };
}

// Create review-only Flex Message for duplicate restaurants (already saved)
export function createDuplicateFlexMessage(
  text: string,
  url: string
): FlexMessage {
  const shortUrl = cleanGoogleMapsUrl(url);
  return buildButtonFlexMessage(text, [
    {
      label: t('button.reviewNow'),
      data: `action=review&url=${encodeURIComponent(shortUrl)}`,
    },
  ]);
}

// Create rating Flex Message (1-5)
export function createRatingFlexMessage(text: string, url: string): FlexMessage {
  const shortUrl = cleanGoogleMapsUrl(url);
  const buttonColor = getButtonColor();
  const ratingButtons = [1, 2, 3, 4, 5].map((rating) => ({
    type: 'button' as const,
    action: {
      type: 'postback' as const,
      label: `${rating}`,
      data: `action=rate&rating=${rating}&url=${encodeURIComponent(shortUrl)}`,
      displayText: `${rating}`,
    },
    style: 'secondary' as const,
    color: buttonColor,
    height: 'sm' as const,
  }));

  return {
    type: 'flex',
    altText: text,
    contents: {
      type: 'bubble',
      size: 'kilo',
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'text',
            text: text,
            wrap: true,
            size: 'sm',
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        contents: ratingButtons,
      },
    },
  };
}

// Create undo Flex Message
export function createUndoFlexMessage(text: string, itemId: string): FlexMessage {
  return buildButtonFlexMessage(text, [
    {
      label: t('button.undo'),
      data: `action=undo&itemId=${encodeURIComponent(itemId)}`,
    },
  ]);
}

// Create skip Flex Message (for photos/notes)
export function createSkipFlexMessage(
  text: string,
  action: string,
  url: string
): FlexMessage {
  const shortUrl = cleanGoogleMapsUrl(url);
  return buildButtonFlexMessage(text, [
    {
      label: action === 'skip_photos' ? t('button.skipPhotos') : t('button.skipNotes'),
      data: `action=${action}&url=${encodeURIComponent(shortUrl)}`,
    },
  ]);
}

// Create done photos Flex Message
export function createDonePhotosFlexMessage(text: string, url: string): FlexMessage {
  const shortUrl = cleanGoogleMapsUrl(url);
  return buildButtonFlexMessage(text, [
    {
      label: t('button.donePhotos'),
      data: `action=skip_photos&url=${encodeURIComponent(shortUrl)}`,
    },
  ]);
}

// Build a Flex Message for displaying saved items
export function buildItemFlexMessage(
  items: Array<{
    name: string;
    type: string;
    category?: string;
    rating?: number;
    imageUrl?: string;
    notionUrl?: string;
  }>
): FlexMessage {
  const bubbles = items.slice(0, 10).map((item) => ({
    type: 'bubble' as const,
    size: 'kilo' as const,
    header: {
      type: 'box' as const,
      layout: 'vertical' as const,
      contents: [
        {
          type: 'text' as const,
          text: item.type,
          size: 'xs' as const,
          color: '#666666',
        },
        {
          type: 'text' as const,
          text: item.name,
          weight: 'bold' as const,
          size: 'md' as const,
          wrap: true,
        },
      ],
    },
    body: {
      type: 'box' as const,
      layout: 'vertical' as const,
      contents: [
        ...(item.category
          ? [
              {
                type: 'text' as const,
                text: item.category,
                size: 'sm' as const,
                color: '#888888',
              },
            ]
          : []),
        ...(item.rating
          ? [
              {
                type: 'text' as const,
                text: `${'★'.repeat(item.rating)}${'☆'.repeat(5 - item.rating)}`,
                size: 'sm' as const,
              },
            ]
          : []),
      ],
    },
    ...(item.notionUrl && {
      footer: {
        type: 'box' as const,
        layout: 'vertical' as const,
        contents: [
          {
            type: 'button' as const,
            action: {
              type: 'uri' as const,
              label: 'Open in Notion',
              uri: item.notionUrl,
            },
            style: 'link' as const,
            height: 'sm' as const,
          },
        ],
      },
    }),
  }));

  return {
    type: 'flex',
    altText: `Showing ${items.length} saved items`,
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  };
}

// Profile result type
export interface ProfileResult {
  displayName: string;
  userId: string;
  usedFallback: boolean;
}

// Get user profile
export async function getUserProfile(userId: string): Promise<ProfileResult> {
  const client = getLineClient();
  try {
    const profile = await client.getProfile(userId);
    return {
      displayName: profile.displayName,
      userId: profile.userId,
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to get user profile:', { userId, error: errorMsg });
    return {
      displayName: 'Unknown User',
      userId,
      usedFallback: true,
    };
  }
}

// Get group member profile
export async function getGroupMemberProfile(
  groupId: string,
  userId: string
): Promise<ProfileResult> {
  const client = getLineClient();
  try {
    const profile = await client.getGroupMemberProfile(groupId, userId);
    return {
      displayName: profile.displayName,
      userId: profile.userId,
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to get group member profile:', { groupId, userId, error: errorMsg });
    // Fall back to user profile lookup
    return getUserProfile(userId);
  }
}

// Extract source info from webhook event
export function getSourceInfo(event: WebhookEvent): {
  userId: string;
  groupId?: string;
  replyToken?: string;
} {
  const source = event.source;
  const replyToken = 'replyToken' in event ? event.replyToken : undefined;

  if (source.type === 'group') {
    return {
      userId: source.userId || '',
      groupId: source.groupId,
      replyToken,
    };
  }

  return {
    userId: source.userId || '',
    replyToken,
  };
}
