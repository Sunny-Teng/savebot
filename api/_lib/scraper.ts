import { extractIsbn, extractDomain } from '../_utils/url.js';
import type { BookData, ArticleData } from '../_types/index.js';

// SSRF protection: blocked hosts and validation
const BLOCKED_HOSTS = [
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '169.254.169.254', // AWS metadata
  'metadata.google.internal', // GCP metadata
  '100.100.100.200', // Alibaba metadata
];

const BLOCKED_IP_PREFIXES = ['10.', '172.16.', '172.17.', '172.18.', '172.19.',
  '172.20.', '172.21.', '172.22.', '172.23.', '172.24.', '172.25.', '172.26.',
  '172.27.', '172.28.', '172.29.', '172.30.', '172.31.', '192.168.', '169.254.'];

function isUrlSafe(urlString: string): boolean {
  try {
    const url = new URL(urlString);

    // Only allow http/https
    if (!['http:', 'https:'].includes(url.protocol)) {
      return false;
    }

    // Block known internal hosts
    if (BLOCKED_HOSTS.includes(url.hostname)) {
      return false;
    }

    // Block private IP ranges
    if (BLOCKED_IP_PREFIXES.some(prefix => url.hostname.startsWith(prefix))) {
      return false;
    }

    // Block IPv6 localhost (URL.hostname strips brackets)
    if (url.hostname === '::1' || url.hostname.startsWith('fe80:')) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

// Fetch article content using Jina Reader
export async function fetchArticleContent(url: string): Promise<{
  success: boolean;
  content?: string;
  title?: string;
  author?: string;
  error?: string;
}> {
  // SSRF protection: validate URL before fetching
  if (!isUrlSafe(url)) {
    console.error('Article fetch blocked - unsafe URL:', url);
    return { success: false, error: 'URL not allowed' };
  }

  try {
    const jinaUrl = `https://r.jina.ai/${url}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000); // 15s timeout

    const response = await fetch(jinaUrl, {
      headers: {
        Accept: 'text/markdown',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      if (response.status === 403 || response.status === 401) {
        return {
          success: false,
          error: 'paywall',
        };
      }
      return {
        success: false,
        error: `Failed to fetch: ${response.status}`,
      };
    }

    const content = await response.text();

    // Jina returns structured metadata at the top:
    // Title: Article Title
    // URL Source: https://...
    // Published Time: ...
    // Markdown Content: ...

    // Extract title from Jina's header (more reliable than markdown heading)
    let title: string | undefined;
    const jinaTitleMatch = content.match(/^Title:\s*(.+)$/m);
    if (jinaTitleMatch) {
      title = jinaTitleMatch[1].trim();
    }

    // Fallback: try markdown heading
    if (!title) {
      const markdownTitleMatch = content.match(/^#\s+(.+)$/m);
      title = markdownTitleMatch ? markdownTitleMatch[1] : undefined;
    }

    return {
      success: true,
      content,
      title,
    };
  } catch (error) {
    console.error('Failed to fetch article:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// Open Library API response types
interface OpenLibraryBook {
  title?: string;
  authors?: Array<{ key: string }>;
  covers?: number[];
  publishers?: string[];
  publish_date?: string;
  description?: string | { value: string };
}

interface OpenLibraryAuthor {
  name?: string;
}

// Lookup book by ISBN using Open Library API
export async function lookupBookByIsbn(isbn: string): Promise<BookData | null> {
  try {
    const response = await fetch(
      `https://openlibrary.org/isbn/${isbn}.json`
    );

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as OpenLibraryBook;

    // Get author info
    let authorName = 'Unknown Author';
    if (data.authors && data.authors.length > 0) {
      const authorKey = data.authors[0].key;
      const authorResponse = await fetch(
        `https://openlibrary.org${authorKey}.json`
      );
      if (authorResponse.ok) {
        const authorData = (await authorResponse.json()) as OpenLibraryAuthor;
        authorName = authorData.name || 'Unknown Author';
      }
    }

    // Get cover image
    let coverUrl: string | undefined;
    if (data.covers && data.covers.length > 0) {
      coverUrl = `https://covers.openlibrary.org/b/id/${data.covers[0]}-M.jpg`;
    }

    return {
      isbn,
      title: data.title || 'Unknown Title',
      author: authorName,
      coverUrl,
      publisher: data.publishers?.[0] || undefined,
      publishedDate: data.publish_date || undefined,
      description:
        typeof data.description === 'string'
          ? data.description
          : data.description?.value || undefined,
    };
  } catch (error) {
    console.error('Failed to lookup ISBN:', error);
    return null;
  }
}

// Scrape book page (fallback when ISBN lookup fails)
export async function scrapeBookPage(url: string): Promise<{
  success: boolean;
  content?: string;
  isbn?: string;
  title?: string;
  author?: string;
  error?: string;
}> {
  // SSRF protection: validate URL before fetching
  if (!isUrlSafe(url)) {
    console.error('Book page fetch blocked - unsafe URL:', url);
    return { success: false, error: 'URL not allowed' };
  }

  try {
    // Use Jina Reader to get page content
    const jinaUrl = `https://r.jina.ai/${url}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000); // 15s timeout

    const response = await fetch(jinaUrl, {
      headers: {
        Accept: 'text/markdown',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return {
        success: false,
        error: `Failed to fetch: ${response.status}`,
      };
    }

    const content = await response.text();

    // Try to extract ISBN from content
    const isbn = extractIsbn(content) || extractIsbn(url);

    // Extract title from Jina's header
    let title: string | undefined;
    const jinaTitleMatch = content.match(/^Title:\s*(.+)$/m);
    if (jinaTitleMatch) {
      title = jinaTitleMatch[1].trim();
    }

    // Try to extract author from common patterns (especially for books.com.tw)
    // Pattern: 作者： [Author Name] or 作者：[Author Name]
    let author: string | undefined;
    const authorPatterns = [
      /作者[：:]\s*\[([^\]]+)\]/,     // Chinese: 作者： [Name]
      /作者[：:]\s*([^\n\[]+)/,       // Chinese: 作者： Name (without link)
      /Author[：:]\s*\[([^\]]+)\]/i,  // English: Author: [Name]
      /Author[：:]\s*([^\n\[]+)/i,    // English: Author: Name
      /by\s+\[([^\]]+)\]/i,           // by [Name]
    ];

    for (const pattern of authorPatterns) {
      const match = content.match(pattern);
      if (match && match[1]) {
        author = match[1].trim();
        break;
      }
    }

    return {
      success: true,
      content,
      isbn: isbn || undefined,
      title,
      author,
    };
  } catch (error) {
    console.error('Failed to scrape book page:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// Expand shortened URLs with SSRF protection (follows multiple redirects)
export async function expandUrl(shortUrl: string): Promise<string> {
  // Validate initial URL
  if (!isUrlSafe(shortUrl)) {
    console.error('URL expansion blocked - unsafe URL:', shortUrl);
    return shortUrl;
  }

  try {
    // For Google Maps short URLs, use GET with auto-redirect (we trust Google)
    // Use proper hostname validation to prevent bypass via path manipulation
    const parsedUrl = new URL(shortUrl);
    const isTrustedShortener =
      parsedUrl.hostname === 'maps.app.goo.gl' ||
      (parsedUrl.hostname === 'goo.gl' && parsedUrl.pathname.startsWith('/maps'));

    if (isTrustedShortener) {
      const response = await fetch(shortUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          // Pretend to be a browser to avoid consent screens
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      const finalUrl = response.url;
      console.log('URL expansion:', shortUrl, '->', finalUrl);
      if (isUrlSafe(finalUrl)) {
        return finalUrl;
      }
      return shortUrl;
    }

    // For other URLs, validate each redirect hop
    const MAX_REDIRECTS = 10;
    let currentUrl = shortUrl;

    for (let i = 0; i < MAX_REDIRECTS; i++) {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
      });

      const location = response.headers.get('location');
      if (!location) {
        return currentUrl;
      }

      const absoluteLocation = new URL(location, currentUrl).toString();
      if (!isUrlSafe(absoluteLocation)) {
        console.error('URL expansion blocked - redirect to unsafe URL:', absoluteLocation);
        return currentUrl;
      }

      currentUrl = absoluteLocation;
    }

    return currentUrl;
  } catch (error) {
    console.error('Failed to expand URL:', error);
    return shortUrl;
  }
}

/**
 * Fetch restaurant name from Google Maps page by extracting it from the HTML title.
 * Google Maps page titles follow the format: "Restaurant Name - Google Maps" or "Restaurant Name - Google 地圖"
 */
export async function fetchGoogleMapsPlaceName(url: string): Promise<string | null> {
  try {
    const title = await fetchPageTitle(url);
    if (!title) return null;

    // Title format: "Restaurant Name - Google Maps" or "Restaurant Name - Google 地圖"
    const match = title.match(/^(.+?)\s*[-–—]\s*Google\s*(Maps|地圖)/i);
    if (match && match[1]) {
      const name = match[1].trim();
      // Reject if the "name" is just Google branding
      if (/^Google\s*(Maps|地圖)?$/i.test(name)) {
        return null;
      }
      return name;
    }

    // Fallback: just remove " - Google Maps" suffix if present
    const cleanedTitle = title.replace(/\s*[-–—]\s*Google\s*(Maps|地圖).*$/i, '').trim();

    // Reject generic Google titles (no restaurant name found)
    if (!cleanedTitle || /^Google\s*(Maps|地圖)?$/i.test(cleanedTitle)) {
      return null;
    }

    return cleanedTitle;
  } catch (error) {
    console.error('Failed to fetch Google Maps place name:', error);
    return null;
  }
}

// Fetch page title (for unknown URL classification) with SSRF protection
export async function fetchPageTitle(url: string): Promise<string | null> {
  // Validate URL before fetching
  if (!isUrlSafe(url)) {
    console.error('Page title fetch blocked - unsafe URL:', url);
    return null;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    const html = await response.text();

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    return titleMatch ? titleMatch[1].trim() : null;
  } catch (error) {
    console.error('Failed to fetch page title:', error);
    return null;
  }
}
