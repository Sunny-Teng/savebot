import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { queryItems } from '../_lib/notion.js';
import { uploadExportFile } from '../_lib/gdrive.js';

// Timing-safe comparison to prevent timing attacks on secret
function isValidAuth(authHeader: string | undefined, secret: string): boolean {
  if (!authHeader) return false;

  const expected = `Bearer ${secret}`;
  const authBuffer = Buffer.from(authHeader);
  const expectedBuffer = Buffer.from(expected);

  // Length check first (constant time)
  if (authBuffer.length !== expectedBuffer.length) {
    return false;
  }

  // Timing-safe comparison
  return crypto.timingSafeEqual(authBuffer, expectedBuffer);
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  // Verify cron authentication
  // Vercel cron jobs include Authorization header with CRON_SECRET
  const authHeader = req.headers.authorization;
  const cronSecret = process.env.CRON_SECRET;

  // Always require authentication in production
  if (process.env.NODE_ENV === 'production' || cronSecret) {
    if (!cronSecret) {
      console.error('CRON_SECRET not configured');
      res.status(500).json({ error: 'Server misconfiguration' });
      return;
    }

    if (!isValidAuth(authHeader, cronSecret)) {
      console.error('Cron endpoint unauthorized access attempt');
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
  }

  try {
    const date = new Date().toISOString().split('T')[0];

    // Export restaurants
    const restaurants = await queryItems({ type: 'Restaurant', limit: 1000 });
    const restaurantsJson = JSON.stringify(restaurants, null, 2);
    await uploadExportFile(restaurantsJson, `restaurants-${date}.json`);

    // Export books
    const books = await queryItems({ type: 'Book', limit: 1000 });
    const booksJson = JSON.stringify(books, null, 2);
    await uploadExportFile(booksJson, `books-${date}.json`);

    // Export articles
    const articles = await queryItems({ type: 'Article', limit: 1000 });
    const articlesJson = JSON.stringify(articles, null, 2);
    await uploadExportFile(articlesJson, `articles-${date}.json`);

    res.status(200).json({
      status: 'success',
      exported: {
        restaurants: restaurants.length,
        books: books.length,
        articles: articles.length,
      },
      date,
    });
  } catch (error) {
    // Log full error server-side
    console.error('Export cron failed:', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
    });
    // Return sanitized error to client (don't leak internal details)
    res.status(500).json({
      status: 'error',
      error: 'Export operation failed',
    });
  }
}
