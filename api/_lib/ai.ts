import Anthropic from '@anthropic-ai/sdk';
import { getEnv } from '../_config/env.js';
import { getSettings } from '../_lib/notion.js';

const AI_MODEL = 'claude-3-5-haiku-20241022';

let anthropic: Anthropic | null = null;

function getAnthropic(): Anthropic {
  if (anthropic) return anthropic;

  const env = getEnv();
  anthropic = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
  });
  return anthropic;
}

// Result type that indicates whether fallback was used
export interface AIResult<T> {
  data: T;
  usedFallback: boolean;
  error?: string;
}

// Categorize restaurant based on name and any available metadata
export async function categorizeRestaurant(
  name: string,
  address?: string
): Promise<AIResult<{ category: string; confidence: number }>> {
  const client = getAnthropic();
  const settings = await getSettings();
  const categories = settings.restaurantCategories || [
    'Coffee',
    'Ramen',
    'Dessert',
    'Fine Dining',
    'Casual',
    'Fast Food',
    'Bar',
    'Cafe',
  ];

  const prompt = `Categorize this restaurant into ONE of these categories: ${categories.join(', ')}

Restaurant name: ${name}
${address ? `Address: ${address}` : ''}

Respond with JSON only:
{
  "category": "category name",
  "confidence": 0-100
}`;

  try {
    const response = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 100,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    const json = JSON.parse(text);

    return {
      data: {
        category: json.category,
        confidence: json.confidence,
      },
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to categorize restaurant:', { name, address, error: errorMsg });
    return {
      data: {
        category: 'Casual',
        confidence: 50,
      },
      usedFallback: true,
      error: errorMsg,
    };
  }
}

// Article metadata result type
export interface ArticleMetadata {
  title: string;
  author?: string;
  summary: string;
  tags: string[];
  suggestedLinks: string[];
  readTime: number;
}

// Extract article metadata and generate tags
export async function extractArticleMetadata(
  content: string,
  url: string
): Promise<AIResult<ArticleMetadata>> {
  const client = getAnthropic();

  const prompt = `Analyze this article and extract metadata.

URL: ${url}
Content (first 3000 chars):
${content.substring(0, 3000)}

Respond with JSON only:
{
  "title": "article title",
  "author": "author name if found, or null",
  "summary": "2-3 sentence summary",
  "tags": ["tag1", "tag2", "tag3"],
  "suggestedLinks": ["Related Topic 1", "Related Topic 2"],
  "readTime": estimated_minutes_to_read
}

For tags, use lowercase single words or hyphenated phrases.
For suggestedLinks, suggest topics that might exist in an Obsidian knowledge vault.`;

  try {
    const response = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    const json = JSON.parse(text);

    return {
      data: {
        title: json.title || 'Untitled Article',
        author: json.author || undefined,
        summary: json.summary || '',
        tags: json.tags || [],
        suggestedLinks: json.suggestedLinks || [],
        readTime: json.readTime || 5,
      },
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to extract article metadata:', { url, error: errorMsg });
    return {
      data: {
        title: 'Untitled Article',
        summary: '',
        tags: [],
        suggestedLinks: [],
        readTime: 5,
      },
      usedFallback: true,
      error: errorMsg,
    };
  }
}

// Book metadata result type
export interface BookMetadata {
  title: string;
  author: string;
  isbn?: string;
  publisher?: string;
  description?: string;
}

// Extract book metadata from page content (fallback when ISBN lookup fails)
export async function extractBookMetadata(
  pageContent: string,
  url: string
): Promise<AIResult<BookMetadata>> {
  const client = getAnthropic();

  // Use more content to find author info (it's often far down the page)
  const prompt = `Extract book information from this bookstore page.

URL: ${url}
Page content (first 6000 chars):
${pageContent.substring(0, 6000)}

Respond with JSON only:
{
  "title": "book title",
  "author": "author name",
  "isbn": "ISBN if found, or null",
  "publisher": "publisher if found, or null",
  "description": "brief description if found, or null"
}

IMPORTANT: Look carefully for the author name. On Chinese book sites like books.com.tw,
the author appears after "作者：" or "作者:". The author name is usually in brackets like [作者名].`;

  try {
    const response = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 200,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    const json = JSON.parse(text);

    return {
      data: {
        title: json.title || 'Unknown Book',
        author: json.author || 'Unknown Author',
        isbn: json.isbn || undefined,
        publisher: json.publisher || undefined,
        description: json.description || undefined,
      },
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to extract book metadata:', { url, error: errorMsg });
    return {
      data: {
        title: 'Unknown Book',
        author: 'Unknown Author',
      },
      usedFallback: true,
      error: errorMsg,
    };
  }
}

// URL classification result type
export interface UrlClassification {
  type: 'restaurant' | 'book' | 'article' | 'unknown';
  confidence: number;
}

// Classify unknown URL type
export async function classifyUrlWithAI(
  url: string,
  pageTitle?: string
): Promise<AIResult<UrlClassification>> {
  const client = getAnthropic();

  const prompt = `Classify this URL into one of these categories: restaurant, book, article, or unknown.

URL: ${url}
${pageTitle ? `Page title: ${pageTitle}` : ''}

Respond with JSON only:
{
  "type": "restaurant" | "book" | "article" | "unknown",
  "confidence": 0-100
}`;

  try {
    const response = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 50,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    const json = JSON.parse(text);

    return {
      data: {
        type: json.type,
        confidence: json.confidence,
      },
      usedFallback: false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to classify URL:', { url, pageTitle, error: errorMsg });
    return {
      data: {
        type: 'unknown',
        confidence: 0,
      },
      usedFallback: true,
      error: errorMsg,
    };
  }
}
