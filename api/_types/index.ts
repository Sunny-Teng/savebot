// URL Types
export type UrlType = 'restaurant' | 'book' | 'article' | 'unknown';

export interface ParsedUrl {
  type: UrlType;
  url: string;
  confidence: number;
  metadata?: Record<string, unknown>;
}

// Restaurant Types
export interface RestaurantData {
  placeId: string;
  name: string;
  address: string;
  category?: string;
  categoryConfidence?: number;
}

export interface RestaurantReview {
  rating: number;
  notes?: string;
  photoUrls?: string[];
}

// Book Types
export interface BookData {
  isbn?: string;
  title: string;
  author: string;
  coverUrl?: string;
  publisher?: string;
  publishedDate?: string;
  description?: string;
}

// Article Types
export interface ArticleData {
  title: string;
  author?: string;
  source: string;
  url: string;
  content: string;
  publishedDate?: string;
  readTime?: number;
  mainImage?: string;
  tags?: string[];
  suggestedLinks?: string[];
  summary?: string;
}

// Session Types
export interface Session {
  id: string;
  userId: string;
  groupId: string;
  url: string;
  urlType: UrlType;
  step: SessionStep;
  data: Record<string, unknown>;
  createdAt: number;
  expiresAt: number;
}

export type SessionStep =
  | 'saved' // Item saved, waiting for optional review
  | 'awaiting_action' // Waiting for save/review choice (legacy)
  | 'awaiting_category' // Waiting for category confirmation (legacy)
  | 'awaiting_rating' // Review wizard: rating
  | 'awaiting_photos' // Review wizard: photos
  | 'awaiting_notes' // Review wizard: notes
  | 'awaiting_clarification' // Unknown URL type
  | 'complete';

// Notion Types
export type ItemStatus = 'Want to Go' | 'Visited' | 'Want to Read' | 'Read';
export type ItemType = 'Restaurant' | 'Book' | 'Article';

export interface NotionItem {
  id?: string;
  name: string;
  type: ItemType;
  status: ItemStatus;
  category?: string;
  url: string;
  placeId?: string;
  address?: string;
  isbn?: string;
  author?: string;  // Used by both books and articles
  coverImage?: string;
  savedBy: string[];
  dateSaved: string;
  ratingUser1?: number;  // Customize Notion column name: "Rating - User 1"
  ratingUser2?: number;  // Customize Notion column name: "Rating - User 2"
  photos?: string[];  // Array of Notion file_upload IDs
  notes?: string;
  // Article-specific fields
  readTime?: number;  // Minutes to read
  summary?: string;   // AI-generated summary
  tags?: string[];    // AI-extracted tags
}

// Line Types
export interface LineUser {
  userId: string;
  displayName: string;
}

// Rate Limiting
export interface RateLimitInfo {
  count: number;
  resetAt: number;
}
