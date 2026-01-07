import type { MessageEvent } from '@line/bot-sdk';
import { replyText, replyMessages, buildItemFlexMessage } from '../_lib/line.js';
import { queryItems, searchItems } from '../_lib/notion.js';
import type { ItemType, ItemStatus } from '../_types/index.js';

// Parse query command from message
export function parseQueryCommand(text: string): {
  command: string;
  args: string[];
} | null {
  const commandPattern = /^(show|search|list)\s+(.+)$/i;
  const match = text.match(commandPattern);

  if (!match) return null;

  const command = match[1].toLowerCase();
  const args = match[2].toLowerCase().split(/\s+/);

  return { command, args };
}

// Handle query commands
export async function handleQueryCommand(
  event: MessageEvent,
  command: string,
  args: string[]
): Promise<boolean> {
  const replyToken = event.replyToken;

  switch (command) {
    case 'show':
    case 'list':
      return handleShowCommand(event, args);

    case 'search':
      return handleSearchCommand(event, args.join(' '));

    default:
      return false;
  }
}

// Handle "show" command
async function handleShowCommand(
  event: MessageEvent,
  args: string[]
): Promise<boolean> {
  const replyToken = event.replyToken;
  const arg = args[0];

  let type: ItemType | undefined;
  let status: ItemStatus | undefined;

  switch (arg) {
    case 'recent':
      // Show all recent items
      break;

    case 'restaurants':
    case 'restaurant':
    case 'food':
      type = 'Restaurant';
      status = 'Want to Go';
      break;

    case 'visited':
    case 'reviewed':
      type = 'Restaurant';
      status = 'Visited';
      break;

    case 'books':
    case 'book':
    case 'reading':
      type = 'Book';
      status = 'Want to Read';
      break;

    case 'read':
      type = 'Book';
      status = 'Read';
      break;

    case 'articles':
    case 'article':
      type = 'Article';
      status = 'Want to Read';
      break;

    default:
      await replyText(
        replyToken,
        'Unknown filter. Try: recent, restaurants, visited, books, read, articles'
      );
      return true;
  }

  const items = await queryItems({ type, status, limit: 10 });

  if (items.length === 0) {
    await replyText(replyToken, 'No items found.');
    return true;
  }

  // Build flex message carousel
  const flexItems = items.map((item) => ({
    name: item.name,
    type: item.type,
    category: item.category,
    rating: item.ratingUser1 || item.ratingUser2,
    imageUrl: item.coverImage,
    notionUrl: item.id
      ? `https://notion.so/${item.id.replace(/-/g, '')}`
      : undefined,
  }));

  const flexMessage = buildItemFlexMessage(flexItems);

  await replyMessages(replyToken, [flexMessage]);
  return true;
}

// Handle "search" command
async function handleSearchCommand(
  event: MessageEvent,
  query: string
): Promise<boolean> {
  const replyToken = event.replyToken;

  if (!query || query.length < 2) {
    await replyText(replyToken, 'Please provide a search term (at least 2 characters).');
    return true;
  }

  const items = await searchItems(query);

  if (items.length === 0) {
    await replyText(replyToken, `No items found matching "${query}".`);
    return true;
  }

  // Build flex message carousel
  const flexItems = items.map((item) => ({
    name: item.name,
    type: item.type,
    category: item.category,
    rating: item.ratingUser1 || item.ratingUser2,
    imageUrl: item.coverImage,
    notionUrl: item.id
      ? `https://notion.so/${item.id.replace(/-/g, '')}`
      : undefined,
  }));

  const flexMessage = buildItemFlexMessage(flexItems);

  await replyMessages(replyToken, [flexMessage]);
  return true;
}

// Help text for query commands
export function getQueryHelpText(): string {
  return `Available commands:
• show recent - Last 10 saved items
• show restaurants - Want to go list
• show visited - Reviewed restaurants
• show books - Reading list
• show read - Finished books
• show articles - Articles to read
• search [query] - Search all items`;
}
