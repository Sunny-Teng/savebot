import { Client } from '@notionhq/client';
import { getEnv } from '../_config/env.js';
import type { NotionItem, ItemStatus, ItemType } from '../_types/index.js';

let notionClient: Client | null = null;

export function getNotionClient(): Client {
  if (notionClient) return notionClient;

  const env = getEnv();
  notionClient = new Client({ auth: env.NOTION_TOKEN });
  return notionClient;
}

// Upload a file to Notion and return the file_upload ID
export async function uploadFileToNotion(
  fileBuffer: Buffer,
  filename: string,
  contentType: string = 'image/jpeg'
): Promise<string> {
  const env = getEnv();

  // Step 1: Create file upload object
  const createResponse = await fetch('https://api.notion.com/v1/file_uploads', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.NOTION_TOKEN}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename,
      content_type: contentType,
    }),
  });

  if (!createResponse.ok) {
    const error = await createResponse.text();
    console.error('Failed to create file upload:', error);
    throw new Error(`Failed to create file upload: ${createResponse.status}`);
  }

  const uploadData = await createResponse.json() as { id: string };
  const fileUploadId = uploadData.id;

  // Step 2: Send file content
  const formData = new FormData();
  formData.append('file', new Blob([fileBuffer], { type: contentType }), filename);

  const sendResponse = await fetch(
    `https://api.notion.com/v1/file_uploads/${fileUploadId}/send`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.NOTION_TOKEN}`,
        'Notion-Version': '2022-06-28',
      },
      body: formData,
    }
  );

  if (!sendResponse.ok) {
    const error = await sendResponse.text();
    console.error('Failed to send file:', error);
    throw new Error(`Failed to send file: ${sendResponse.status}`);
  }

  return fileUploadId;
}

const MAX_RETRIES = 5;

// Create a new item in the database (with automatic retry for missing properties)
export async function createItem(item: NotionItem): Promise<string> {
  const env = getEnv();
  const notion = getNotionClient();

  let properties = buildProperties(item);
  const skippedProperties: string[] = [];
  let retries = 0;

  // Retry loop to handle missing properties in user's database
  while (retries < MAX_RETRIES) {
    try {
      const response = await notion.pages.create({
        parent: { database_id: env.NOTION_DATABASE_ID },
        properties,
      });

      if (skippedProperties.length > 0) {
        console.log('createItem succeeded after skipping properties:', skippedProperties);
      }

      return response.id;
    } catch (error: any) {
      // Check if error is due to missing/incompatible property
      const badProp = extractProblematicProperty(error);
      if (badProp && properties[badProp]) {
        console.warn(`Property "${badProp}" is missing or incompatible, skipping...`);
        skippedProperties.push(badProp);
        delete properties[badProp];
        retries++;
        if (retries >= MAX_RETRIES) {
          throw new Error(`createItem failed after ${MAX_RETRIES} retries: ${error.message}`);
        }
        continue; // Retry without this property
      }
      // Different error - rethrow
      throw error;
    }
  }
  throw new Error(`createItem failed after ${MAX_RETRIES} retries`);
}

// Update an existing item (with automatic retry for missing properties)
export async function updateItem(
  pageId: string,
  updates: Partial<NotionItem>
): Promise<void> {
  const notion = getNotionClient();

  let properties = buildProperties(updates as NotionItem, true);
  const skippedProperties: string[] = [];
  let retries = 0;

  // Retry loop to handle missing properties in user's database
  while (retries < MAX_RETRIES) {
    try {
      await notion.pages.update({
        page_id: pageId,
        properties,
      });

      if (skippedProperties.length > 0) {
        console.log('updateItem succeeded after skipping properties:', skippedProperties);
      }
      return;
    } catch (error: any) {
      // Check if error is due to missing/incompatible property
      const badProp = extractProblematicProperty(error);
      if (badProp && properties[badProp]) {
        console.warn(`Property "${badProp}" is missing or incompatible, skipping...`);
        skippedProperties.push(badProp);
        delete properties[badProp];
        retries++;
        if (retries >= MAX_RETRIES) {
          throw new Error(`updateItem failed after ${MAX_RETRIES} retries: ${error.message}`);
        }
        continue; // Retry without this property
      }
      // Different error - rethrow
      throw error;
    }
  }
  throw new Error(`updateItem failed after ${MAX_RETRIES} retries`);
}

// Extract problematic property name from Notion API error
function extractProblematicProperty(error: any): string | null {
  const message = error?.body?.message || error?.message || '';

  // Pattern 1: "PropertyName is not a property that exists"
  let match = message.match(/^(\w[\w\s-]*) is not a property that exists/i);
  if (match) {
    return match[1].trim();
  }

  // Pattern 2: "PropertyName is expected to be <type>" (type mismatch)
  match = message.match(/^(\w[\w\s-]*) is expected to be \w+/i);
  if (match) {
    return match[1].trim();
  }

  // Pattern 3: "PropertyName should be <type>"
  match = message.match(/^(\w[\w\s-]*) should be \w+/i);
  if (match) {
    return match[1].trim();
  }

  return null;
}

// Find item by URL (for duplicate detection)
export async function findItemByUrl(url: string): Promise<NotionItem | null> {
  const env = getEnv();
  const notion = getNotionClient();

  const response = await notion.databases.query({
    database_id: env.NOTION_DATABASE_ID,
    filter: {
      property: 'URL',
      url: { equals: url },
    },
  });

  if (response.results.length === 0) return null;

  return parseNotionPage(response.results[0]);
}

// Find item by Place ID (for restaurants)
export async function findItemByPlaceId(
  placeId: string
): Promise<NotionItem | null> {
  const env = getEnv();
  const notion = getNotionClient();

  try {
    const response = await notion.databases.query({
      database_id: env.NOTION_DATABASE_ID,
      filter: {
        property: 'Place ID',
        rich_text: { equals: placeId },
      },
    });

    if (response.results.length === 0) return null;

    return parseNotionPage(response.results[0]);
  } catch (error) {
    // Log error but don't block - duplicate check is optional
    console.error('findItemByPlaceId error (continuing without duplicate check):', {
      placeId,
      databaseId: env.NOTION_DATABASE_ID?.slice(0, 8) + '...',
      error: error instanceof Error ? error.message : error,
    });
    return null;
  }
}

// Query items by type and status
export async function queryItems(options: {
  type?: ItemType;
  status?: ItemStatus;
  limit?: number;
  savedBy?: string;
}): Promise<NotionItem[]> {
  const env = getEnv();
  const notion = getNotionClient();

  const filters: any[] = [];

  if (options.type) {
    filters.push({
      property: 'Type',
      select: { equals: options.type },
    });
  }

  if (options.status) {
    filters.push({
      property: 'Status',
      select: { equals: options.status },
    });
  }

  if (options.savedBy) {
    filters.push({
      property: 'Saved By',
      multi_select: { contains: options.savedBy },
    });
  }

  const response = await notion.databases.query({
    database_id: env.NOTION_DATABASE_ID,
    filter: filters.length > 1 ? { and: filters } : filters[0],
    sorts: [{ property: 'Date Saved', direction: 'descending' }],
    page_size: options.limit || 10,
  });

  return response.results.map(parseNotionPage);
}

// Search items by name
export async function searchItems(query: string): Promise<NotionItem[]> {
  const env = getEnv();
  const notion = getNotionClient();

  const response = await notion.databases.query({
    database_id: env.NOTION_DATABASE_ID,
    filter: {
      property: 'Name',
      title: { contains: query },
    },
    page_size: 10,
  });

  return response.results.map(parseNotionPage);
}

// Delete item (for undo)
export async function deleteItem(pageId: string): Promise<void> {
  const notion = getNotionClient();

  await notion.pages.update({
    page_id: pageId,
    archived: true,
  });
}

// Append a review section to a page's content
export async function appendReviewToPage(
  pageId: string,
  review: {
    reviewerName: string;
    rating: number;
    notes?: string;
    photoIds?: string[];
    date: string;
  }
): Promise<void> {
  const notion = getNotionClient();

  const blocks: any[] = [];

  // Divider before each review
  blocks.push({ type: 'divider', divider: {} });

  // Review header with date and reviewer
  const stars = '★'.repeat(review.rating) + '☆'.repeat(5 - review.rating);
  blocks.push({
    type: 'heading_3',
    heading_3: {
      rich_text: [
        { type: 'text', text: { content: `${review.date} - ${review.reviewerName} ${stars}` } },
      ],
    },
  });

  // Add photos if any
  if (review.photoIds && review.photoIds.length > 0) {
    for (const photoId of review.photoIds) {
      blocks.push({
        type: 'image',
        image: {
          type: 'file_upload',
          file_upload: { id: photoId },
        },
      });
    }
  }

  // Add notes if any
  if (review.notes) {
    blocks.push({
      type: 'paragraph',
      paragraph: {
        rich_text: [{ type: 'text', text: { content: review.notes } }],
      },
    });
  }

  // Append blocks to page
  await notion.blocks.children.append({
    block_id: pageId,
    children: blocks,
  });
}

// Append article content to a page's body
export async function appendContentToPage(
  pageId: string,
  content: string,
  source?: string
): Promise<void> {
  const notion = getNotionClient();

  // Split content into chunks (Notion has 2000 char limit per block)
  const MAX_BLOCK_LENGTH = 1900; // Leave some margin
  const paragraphs = content.split(/\n\n+/);
  const blocks: any[] = [];

  // Add source header if provided
  if (source) {
    blocks.push({
      type: 'callout',
      callout: {
        rich_text: [{ type: 'text', text: { content: `Saved from ${source}` } }],
        icon: { type: 'emoji', emoji: '📰' },
        color: 'gray_background',
      },
    });
  }

  blocks.push({ type: 'divider', divider: {} });

  // Convert paragraphs to blocks
  for (const para of paragraphs) {
    if (!para.trim()) continue;

    // Check if it's a heading (starts with # or is very short and capitalized)
    if (para.startsWith('# ')) {
      blocks.push({
        type: 'heading_1',
        heading_1: {
          rich_text: [{ type: 'text', text: { content: para.slice(2).trim() } }],
        },
      });
    } else if (para.startsWith('## ')) {
      blocks.push({
        type: 'heading_2',
        heading_2: {
          rich_text: [{ type: 'text', text: { content: para.slice(3).trim() } }],
        },
      });
    } else if (para.startsWith('### ')) {
      blocks.push({
        type: 'heading_3',
        heading_3: {
          rich_text: [{ type: 'text', text: { content: para.slice(4).trim() } }],
        },
      });
    } else {
      // Regular paragraph - split if too long
      let remaining = para;
      while (remaining.length > 0) {
        const chunk = remaining.slice(0, MAX_BLOCK_LENGTH);
        remaining = remaining.slice(MAX_BLOCK_LENGTH);

        blocks.push({
          type: 'paragraph',
          paragraph: {
            rich_text: [{ type: 'text', text: { content: chunk } }],
          },
        });
      }
    }
  }

  // Notion API allows max 100 blocks per request
  const BATCH_SIZE = 100;
  for (let i = 0; i < blocks.length; i += BATCH_SIZE) {
    const batch = blocks.slice(i, i + BATCH_SIZE);
    await notion.blocks.children.append({
      block_id: pageId,
      children: batch,
    });
  }
}

// Add saver to existing item (smart merge)
export async function addSaverToItem(
  pageId: string,
  saverName: string
): Promise<void> {
  const notion = getNotionClient();

  // Get current savers
  const page = await notion.pages.retrieve({ page_id: pageId });
  const currentSavers = extractMultiSelect(page, 'Saved By');

  if (!currentSavers.includes(saverName)) {
    await notion.pages.update({
      page_id: pageId,
      properties: {
        'Saved By': {
          multi_select: [...currentSavers, saverName].map((name) => ({ name })),
        },
      },
    });
  }
}

// Settings result type
export interface SettingsResult {
  settings: Record<string, any>;
  usedFallback: boolean;
  error?: string;
}

// Get settings from Notion page
export async function getSettings(): Promise<Record<string, any>> {
  const env = getEnv();
  const notion = getNotionClient();

  try {
    const page = await notion.pages.retrieve({
      page_id: env.NOTION_SETTINGS_PAGE_ID,
    });
    // Parse settings from page properties
    return parseSettingsPage(page);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to get settings from Notion, using defaults:', {
      settingsPageId: env.NOTION_SETTINGS_PAGE_ID,
      error: errorMsg,
    });
    return getDefaultSettings();
  }
}

// Get settings with fallback indication
export async function getSettingsWithStatus(): Promise<SettingsResult> {
  const env = getEnv();
  const notion = getNotionClient();

  try {
    const page = await notion.pages.retrieve({
      page_id: env.NOTION_SETTINGS_PAGE_ID,
    });
    return {
      settings: parseSettingsPage(page),
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to get settings from Notion, using defaults:', {
      settingsPageId: env.NOTION_SETTINGS_PAGE_ID,
      error: errorMsg,
    });
    return {
      settings: getDefaultSettings(),
      usedFallback: true,
      error: errorMsg,
    };
  }
}

// Helper: Build Notion properties from item
function buildProperties(item: NotionItem, isUpdate = false) {
  const props: Record<string, any> = {};

  if (item.name) {
    props['Name'] = { title: [{ text: { content: item.name } }] };
  }

  if (item.type) {
    props['Type'] = { select: { name: item.type } };
  }

  if (item.status) {
    props['Status'] = { select: { name: item.status } };
  }

  if (item.category) {
    props['Category'] = { select: { name: item.category } };
  }

  if (item.url) {
    props['URL'] = { url: item.url };
  }

  if (item.placeId) {
    props['Place ID'] = { rich_text: [{ text: { content: item.placeId } }] };
  }

  if (item.address) {
    props['Address'] = { rich_text: [{ text: { content: item.address } }] };
  }

  if (item.isbn) {
    props['ISBN'] = { rich_text: [{ text: { content: item.isbn } }] };
  }

  if (item.author) {
    props['Author'] = { rich_text: [{ text: { content: item.author } }] };
  }

  if (item.coverImage) {
    props['Cover Image'] = { url: item.coverImage };
  }

  if (item.savedBy && item.savedBy.length > 0) {
    props['Saved By'] = {
      multi_select: item.savedBy.map((name) => ({ name })),
    };
  }

  if (item.dateSaved && !isUpdate) {
    props['Date Saved'] = { date: { start: item.dateSaved } };
  }

  if (item.ratingUser1 !== undefined) {
    props['Rating - User 1'] = { number: item.ratingUser1 };
  }

  if (item.ratingUser2 !== undefined) {
    props['Rating - User 2'] = { number: item.ratingUser2 };
  }

  if (item.photos && item.photos.length > 0) {
    // Photos is now an array of file_upload IDs for Files & media property
    props['Photos'] = {
      files: item.photos.map((fileUploadId) => ({
        type: 'file_upload',
        file_upload: { id: fileUploadId },
      })),
    };
  }

  if (item.notes) {
    props['Notes'] = { rich_text: [{ text: { content: item.notes } }] };
  }

  // Article-specific fields
  if (item.readTime !== undefined) {
    props['Read Time'] = { number: item.readTime };
  }

  if (item.summary) {
    props['Summary'] = { rich_text: [{ text: { content: item.summary } }] };
  }

  if (item.tags && item.tags.length > 0) {
    props['Tags'] = {
      multi_select: item.tags.map((tag) => ({ name: tag })),
    };
  }

  return props;
}

// Helper: Parse Notion page to NotionItem
function parseNotionPage(page: any): NotionItem {
  const props = page.properties;

  return {
    id: page.id,
    name: extractTitle(props['Name']),
    type: extractSelect(props['Type']) as ItemType,
    status: extractSelect(props['Status']) as ItemStatus,
    category: extractSelect(props['Category']),
    url: extractUrl(props['URL']),
    placeId: extractRichText(props['Place ID']),
    address: extractRichText(props['Address']),
    isbn: extractRichText(props['ISBN']),
    author: extractRichText(props['Author']),
    coverImage: extractUrl(props['Cover Image']),
    savedBy: extractMultiSelectFromProp(props['Saved By']),
    dateSaved: extractDate(props['Date Saved']),
    ratingUser1: extractNumber(props['Rating - User 1']),
    ratingUser2: extractNumber(props['Rating - User 2']),
    photos: extractFiles(props['Photos']),
    notes: extractRichText(props['Notes']),
    // Article-specific fields
    readTime: extractNumber(props['Read Time']),
    summary: extractRichText(props['Summary']),
    tags: extractMultiSelectFromProp(props['Tags']),
  };
}

// Property extractors
function extractTitle(prop: any): string {
  return prop?.title?.[0]?.text?.content || '';
}

function extractRichText(prop: any): string {
  return prop?.rich_text?.[0]?.text?.content || '';
}

function extractSelect(prop: any): string {
  return prop?.select?.name || '';
}

function extractMultiSelectFromProp(prop: any): string[] {
  return prop?.multi_select?.map((s: any) => s.name) || [];
}

function extractMultiSelect(page: any, propName: string): string[] {
  return page?.properties?.[propName]?.multi_select?.map((s: any) => s.name) || [];
}

function extractUrl(prop: any): string {
  return prop?.url || '';
}

function extractFiles(prop: any): string[] | undefined {
  // Extract file_upload IDs from Files & media property
  if (!prop?.files || prop.files.length === 0) return undefined;
  return prop.files
    .filter((f: any) => f.type === 'file_upload' || f.type === 'file')
    .map((f: any) => f.file_upload?.id || f.file?.url || '')
    .filter(Boolean);
}

function extractDate(prop: any): string {
  return prop?.date?.start || '';
}

function extractNumber(prop: any): number | undefined {
  return prop?.number ?? undefined;
}

function parseSettingsPage(page: any): Record<string, any> {
  // Parse settings from the page - customize based on your settings structure
  const props = page.properties;
  return {
    restaurantCategories: extractMultiSelectFromProp(props['Restaurant Categories']),
    aiConfidenceThreshold: extractNumber(props['AI Confidence Threshold']) || 80,
    cooldownLimit: extractNumber(props['Cooldown Limit']) || 10,
    defaultSaveBehavior: extractSelect(props['Default Save Behavior']) || 'Prompt',
    language: extractSelect(props['Language']) || 'English',
    buttonColor: extractRichText(props['Button Color']) || '#06C755', // LINE green default
    requireMention: props['Require Mention']?.checkbox ?? true, // Default true for backward compatibility
  };
}

function getDefaultSettings(): Record<string, any> {
  return {
    restaurantCategories: [
      'Coffee',
      'Ramen',
      'Dessert',
      'Fine Dining',
      'Casual',
      'Fast Food',
      'Bar',
      'Cafe',
    ],
    aiConfidenceThreshold: 80,
    cooldownLimit: 10,
    defaultSaveBehavior: 'Prompt',
    language: 'English',
    buttonColor: '#06C755', // LINE green
    requireMention: true, // Require @mention in group chats by default
  };
}
