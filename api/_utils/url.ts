import type { ParsedUrl, UrlType, RestaurantData } from '../_types/index.js';
import { fetchGoogleMapsPlaceName } from '../_lib/scraper.js';

// URL regex pattern
const URL_REGEX = /(https?:\/\/[^\s]+)/gi;

// Domain patterns for classification (hostname only, no paths)
const RESTAURANT_HOSTNAMES = [
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.app.goo.gl',
  'goo.gl',
];

const BOOK_HOSTNAMES = [
  'books.com.tw',
  'www.books.com.tw',
  'amazon.com',
  'www.amazon.com',
  'amazon.co.jp',
  'www.amazon.co.jp',
  'amazon.co.uk',
  'www.amazon.co.uk',
  'barnesandnoble.com',
  'www.barnesandnoble.com',
  'bn.com',
  'www.bn.com',
  'kobo.com',
  'www.kobo.com',
  'bookdepository.com',
  'www.bookdepository.com',
  'goodreads.com',
  'www.goodreads.com',
];

const ARTICLE_HOSTNAMES = [
  'substack.com',
  'medium.com',
  'twitter.com',
  'x.com',
  'dev.to',
  'hackernoon.com',
  'techcrunch.com',
  'theverge.com',
  'wired.com',
  'arstechnica.com',
];

// Helper to check if hostname matches a domain (exact or subdomain)
function matchesHostname(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith('.' + domain);
}

// Extract URLs from text
export function extractUrls(text: string): string[] {
  const matches = text.match(URL_REGEX);
  return matches || [];
}

// Check if message mentions the bot
export function isBotMentioned(text: string, botName: string): boolean {
  const mentionPattern = new RegExp(`@${botName}`, 'i');
  return mentionPattern.test(text);
}

// Remove bot mention from text
export function removeBotMention(text: string, botName: string): string {
  // Match @BotName followed by any whitespace (including newlines) or line breaks
  // Also handle LINE-specific characters
  const mentionPattern = new RegExp(`@${botName}[\\s\\n\\r]*`, 'gi');
  return text.replace(mentionPattern, '').trim();
}

// Classify URL type with proper hostname validation (prevents domain spoofing)
export function classifyUrl(url: string): ParsedUrl {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    const pathname = urlObj.pathname.toLowerCase();

    // Check for Google Maps (must be valid Google hostname + maps path)
    const isGoogleMaps = RESTAURANT_HOSTNAMES.some((domain) => matchesHostname(hostname, domain)) &&
      (pathname.includes('/maps') || hostname.includes('maps.') || hostname.includes('goo.gl'));
    if (isGoogleMaps) {
      return {
        type: 'restaurant',
        url,
        confidence: 95,
      };
    }

    // Check for book stores (hostname match only)
    if (BOOK_HOSTNAMES.some((domain) => matchesHostname(hostname, domain))) {
      return {
        type: 'book',
        url,
        confidence: 90,
      };
    }

    // Check for article sites (hostname match or subdomain)
    if (ARTICLE_HOSTNAMES.some((domain) => matchesHostname(hostname, domain))) {
      return {
        type: 'article',
        url,
        confidence: 85,
      };
    }

    // Check URL path patterns (lower confidence)
    if (pathname.includes('/article') || pathname.includes('/post') || pathname.includes('/blog')) {
      return {
        type: 'article',
        url,
        confidence: 60,
      };
    }

    // Unknown
    return {
      type: 'unknown',
      url,
      confidence: 0,
    };
  } catch {
    // Invalid URL
    return {
      type: 'unknown',
      url,
      confidence: 0,
    };
  }
}

/**
 * Check if a string is a Google Maps encoded place identifier rather than a restaurant name.
 * These IDs start with 'Eg' and contain only base64 URL-safe characters.
 */
function isEncodedPlaceId(str: string): boolean {
  // Encoded IDs: start with 'Eg', only base64 URL-safe chars, length 40-70
  return /^Eg[A-Za-z0-9_-]{38,68}$/.test(str);
}

/**
 * Check if a string looks like a valid restaurant name vs. an address or garbage.
 * Used to determine if we should fallback to page scraping.
 */
function isLikelyRestaurantName(name: string): boolean {
  if (!name || name.length < 2) {
    return false;
  }

  // Reject if it looks like an English address
  if (/\b(Section|District|Road|Rd|Street|St|Avenue|Ave|City|County|Taiwan|Taipei|New Taipei|Taichung|Kaohsiung)\b/i.test(name)) {
    return false;
  }

  // Reject if starts with address components (號, 樓, 攤位 preceded by numbers)
  if (/^\d+\s*號|^\d+\s*攤位|^\d+\s*樓/.test(name)) {
    return false;
  }

  // Reject if it's primarily just address components (postal code + city + district + road + number)
  // This pattern matches strings that are mostly Chinese address format
  if (/^[\d\s]+[台臺]?灣?[縣市]/.test(name)) {
    return false;
  }

  // Reject if it contains only numbers, spaces, and common address suffixes
  if (/^[\d\s台臺灣北中南東西市區縣鄉鎮村里路街巷弄段號樓層F]+$/i.test(name)) {
    return false;
  }

  return true;
}

// Parse Google Maps URL to extract place data
export async function parseGoogleMapsUrl(url: string): Promise<RestaurantData | null> {
  try {
    const urlObj = new URL(url);

    // Handle different Google Maps URL formats
    // Format 1: https://www.google.com/maps/place/Place+Name/@lat,lng,zoom
    // Format 2: https://maps.google.com/maps?q=address&ftid=xxx (mobile share)
    // Format 3: https://goo.gl/maps/xxxxx (shortened - must be expanded first)
    // Format 4: https://maps.app.goo.gl/xxxxx (new shortened - must be expanded first)

    let placeId = '';
    let name = '';
    let address = '';

    const pathname = urlObj.pathname;

    // Try to extract ftid (Google's place fingerprint) - this is more reliable
    const ftidMatch = url.match(/ftid=([^&]+)/);
    if (ftidMatch) {
      placeId = ftidMatch[1];
    }

    // Try to extract place ID from URL
    if (!placeId) {
      const placeIdMatch = url.match(/place_id[:=]([^&/]+)/i);
      if (placeIdMatch) {
        placeId = placeIdMatch[1];
      }
    }

    // Try to extract place ID from data param (format: !1s0x...:0x...!)
    // This is used in expanded Google Maps URLs
    if (!placeId) {
      const dataParam = urlObj.searchParams.get('data') || url;
      const dataPlaceIdMatch = dataParam.match(/!1s(0x[a-f0-9]+:0x[a-f0-9]+)!/i);
      if (dataPlaceIdMatch) {
        placeId = dataPlaceIdMatch[1];
      }
    }

    // Try to extract from ?q= parameter (mobile share format)
    // This often contains: "address + place name"
    // Example: "23143新北市新店區北新路二段135號老肆滿牛肉麵1樓"
    const qParam = urlObj.searchParams.get('q');
    if (qParam) {
      const decoded = decodeURIComponent(qParam);

      // Chinese address format: "郵遞區號+城市+區+路+號+店名+樓"
      // Find first 號 (house number indicator) and split there
      const haoIndex = decoded.indexOf('號');
      if (haoIndex !== -1) {
        address = decoded.slice(0, haoIndex + 1); // Include 號
        const remainder = decoded.slice(haoIndex + 1);
        // The remainder might have "店名1樓" - extract name (exclude floor suffix)
        const floorMatch = remainder.match(/^(.+?)(\d+樓)?$/);
        if (floorMatch && floorMatch[1]) {
          name = floorMatch[1].trim();
          if (floorMatch[2]) {
            address += floorMatch[2]; // Add floor to address
          }
        } else if (remainder) {
          name = remainder.trim();
        }
      } else {
        // No 號 found - try alternative patterns
        // Pattern 1: Split by comma
        const parts = decoded.split(/[,，]/);
        if (parts.length > 1) {
          name = parts[parts.length - 1].trim();
          address = parts.slice(0, -1).join(',').trim();
        } else {
          // Pattern 2: Look for street suffix (段/路/街) followed by store name
          // Format: "108臺北市萬華區中華路一段品湘園剁椒魚頭館"
          const streetMatch = decoded.match(/^(.+?(?:段|路|街|巷|弄))(.+)$/);
          if (streetMatch && streetMatch[2].length > 0) {
            address = streetMatch[1].trim();
            name = streetMatch[2].trim();
          } else {
            // Last resort: keep full string as address only, name will come from /place/ path
            address = decoded;
          }
        }
      }
    }

    // Try to extract name from /place/Name/ format
    const placeNameMatch = pathname.match(/\/place\/([^/@]+)/);
    if (placeNameMatch) {
      const extractedName = decodeURIComponent(placeNameMatch[1].replace(/\+/g, ' '));
      // Only use extracted name if it's not an encoded place ID
      if (!isEncodedPlaceId(extractedName)) {
        name = extractedName;
      }
    }

    // Store URL-parsed name as fallback (may be address or garbage)
    const urlParsedName = name;

    // If no valid name found OR name looks like an address, fallback to scraping the page title
    if (!name || !isLikelyRestaurantName(name)) {
      console.log('parseGoogleMapsUrl: name missing or invalid, falling back to page scraping', {
        urlParsedName: urlParsedName?.substring(0, 30),
        isValid: name ? isLikelyRestaurantName(name) : false,
      });
      const scrapedName = await fetchGoogleMapsPlaceName(url);
      if (scrapedName) {
        name = scrapedName;
        console.log('parseGoogleMapsUrl: scraped name:', scrapedName);
      } else if (!urlParsedName) {
        // Only use URL-parsed name if scraper failed AND we have something
        name = '';
      }
      // If scraper failed but we have urlParsedName, keep it as last resort (already in name)
    }

    // Log the parsing result for debugging
    console.log('parseGoogleMapsUrl:', {
      url: url.substring(0, 100),
      name: name.substring(0, 30),
      placeId: placeId.substring(0, 20),
    });

    // If we have enough data, return it
    if (name || placeId || address) {
      return {
        placeId: placeId || `addr_${Date.now()}`,
        name: name || address.slice(0, 50) || 'Unknown Place',
        address: address,
      };
    }

    return null;
  } catch (error) {
    console.error('Failed to parse Google Maps URL:', error);
    return null;
  }
}

// Extract ISBN from book URL or page content
export function extractIsbn(text: string): string | null {
  // ISBN-13 pattern
  const isbn13Match = text.match(/(?:ISBN[- ]?13[:\s]*)?(97[89][-\s]?\d{1,5}[-\s]?\d{1,7}[-\s]?\d{1,7}[-\s]?\d)/i);
  if (isbn13Match) {
    return isbn13Match[1].replace(/[-\s]/g, '');
  }

  // ISBN-10 pattern
  const isbn10Match = text.match(/(?:ISBN[- ]?10[:\s]*)?\d{1,5}[-\s]?\d{1,7}[-\s]?\d{1,7}[-\s]?[\dXx]/i);
  if (isbn10Match) {
    return isbn10Match[0].replace(/[-\s]/g, '');
  }

  // Try to find ISBN in URL (common in bookstore URLs)
  const urlIsbnMatch = text.match(/[?&/](?:isbn|product)[=/](\d{10,13})/i);
  if (urlIsbnMatch) {
    return urlIsbnMatch[1];
  }

  return null;
}

// Extract domain from URL
export function extractDomain(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname.replace('www.', '');
  } catch {
    return 'unknown';
  }
}

// Check if URL is a shortened URL that needs expansion
export function isShortUrl(url: string): boolean {
  const shorteners = [
    'goo.gl',
    'bit.ly',
    't.co',
    'tinyurl.com',
    'maps.app.goo.gl',
  ];
  return shorteners.some((domain) => url.includes(domain));
}

// Clean Google Maps URL - keep only ftid (for LINE postback 300-byte limit)
// The full address is stored in the session, so we only need the place ID for deduplication
export function cleanGoogleMapsUrl(url: string): string {
  try {
    const urlObj = new URL(url);

    // Only process Google Maps URLs
    if (!url.includes('google.com/maps') && !url.includes('maps.google.com')) {
      return url;
    }

    // Method 1: Extract ftid from query param
    const ftid = urlObj.searchParams.get('ftid');
    if (ftid) {
      return `https://maps.google.com/maps?ftid=${ftid}`;
    }

    // Method 2: Extract place ID from data param (format: !1s0x...:0x...!)
    // This is used in expanded Google Maps URLs
    const dataParam = urlObj.searchParams.get('data') || url;
    const placeIdMatch = dataParam.match(/!1s(0x[a-f0-9]+:0x[a-f0-9]+)!/i);
    if (placeIdMatch) {
      return `https://maps.google.com/maps?ftid=${placeIdMatch[1]}`;
    }

    // Method 3: Extract coordinates from path (format: @LAT,LNG)
    const coordMatch = url.match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/);
    if (coordMatch) {
      const lat = coordMatch[1];
      const lng = coordMatch[2];
      return `https://maps.google.com/maps?q=${lat},${lng}`;
    }

    // Method 4: Fallback to q param (truncated)
    const q = urlObj.searchParams.get('q');
    if (q) {
      const shortQ = q.slice(0, 50);
      return `https://maps.google.com/maps?q=${encodeURIComponent(shortQ)}`;
    }

    return url;
  } catch {
    return url;
  }
}
