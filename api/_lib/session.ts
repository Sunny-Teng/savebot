import { Redis } from '@upstash/redis';
import crypto from 'crypto';
import { getEnv } from '../_config/env.js';
import type { Session, SessionStep, UrlType } from '../_types/index.js';

let redis: Redis | null = null;

function getRedis(): Redis {
  if (redis) return redis;

  const env = getEnv();
  redis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
  return redis;
}

const SESSION_PREFIX = 'session:';
const SESSION_TTL = 30 * 60; // 30 minutes

// Generate session ID from URL and group using cryptographic hash
// Uses SHA-256 to prevent reverse-engineering the URL from the session ID
function generateSessionId(url: string, groupId: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${url}:${groupId}`)
    .digest('hex')
    .substring(0, 32); // Use first 32 chars (128 bits) for reasonable key length
  return `${SESSION_PREFIX}${hash}`;
}

// Create a new session
export async function createSession(params: {
  userId: string;
  groupId: string;
  url: string;
  urlType: UrlType;
  step: SessionStep;
  data?: Record<string, unknown>;
}): Promise<Session> {
  const redis = getRedis();
  const id = generateSessionId(params.url, params.groupId);
  const now = Date.now();

  const session: Session = {
    id,
    userId: params.userId,
    groupId: params.groupId,
    url: params.url,
    urlType: params.urlType,
    step: params.step,
    data: params.data || {},
    createdAt: now,
    expiresAt: now + SESSION_TTL * 1000,
  };

  await redis.setex(id, SESSION_TTL, JSON.stringify(session));

  return session;
}

// Get session by URL and group
export async function getSession(
  url: string,
  groupId: string
): Promise<Session | null> {
  const redis = getRedis();
  const id = generateSessionId(url, groupId);
  const data = await redis.get<string>(id);

  if (!data) return null;

  try {
    return typeof data === 'string' ? JSON.parse(data) : data;
  } catch {
    return null;
  }
}

// Update session
export async function updateSession(
  session: Session,
  updates: Partial<Pick<Session, 'step' | 'data'>>
): Promise<Session> {
  const redis = getRedis();

  const updatedSession: Session = {
    ...session,
    step: updates.step ?? session.step,
    data: { ...session.data, ...updates.data },
  };

  // Reset TTL on update
  const ttl = Math.max(
    1,
    Math.floor((session.expiresAt - Date.now()) / 1000)
  );
  await redis.setex(session.id, ttl, JSON.stringify(updatedSession));

  return updatedSession;
}

// Delete session (complete or cancel)
export async function deleteSession(
  url: string,
  groupId: string
): Promise<void> {
  const redis = getRedis();
  const id = generateSessionId(url, groupId);
  await redis.del(id);
}

// Rate limiting
const RATE_LIMIT_PREFIX = 'ratelimit:';
const RATE_LIMIT_WINDOW = 60; // 1 minute

export async function checkRateLimit(
  userId: string,
  limit: number
): Promise<{ allowed: boolean; remaining: number; resetIn: number }> {
  const redis = getRedis();
  const key = `${RATE_LIMIT_PREFIX}${userId}`;

  const count = await redis.incr(key);

  // Set expiry on first request
  if (count === 1) {
    await redis.expire(key, RATE_LIMIT_WINDOW);
  }

  const ttl = await redis.ttl(key);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetIn: ttl > 0 ? ttl : RATE_LIMIT_WINDOW,
  };
}

// Undo tracking
const UNDO_PREFIX = 'undo:';
const UNDO_TTL = 300; // 5 minutes

export async function setUndoable(
  itemId: string,
  groupId: string
): Promise<void> {
  const redis = getRedis();
  const key = `${UNDO_PREFIX}${groupId}:${itemId}`;
  await redis.setex(key, UNDO_TTL, '1');
}

export async function isUndoable(
  itemId: string,
  groupId: string
): Promise<boolean> {
  const redis = getRedis();
  const key = `${UNDO_PREFIX}${groupId}:${itemId}`;
  const exists = await redis.exists(key);
  return exists === 1;
}

export async function clearUndoable(
  itemId: string,
  groupId: string
): Promise<void> {
  const redis = getRedis();
  const key = `${UNDO_PREFIX}${groupId}:${itemId}`;
  await redis.del(key);
}

// Prefix for atomic array storage
const ARRAY_PREFIX = 'arr:';

// Atomically append to a session array field using Redis RPUSH
// This avoids race conditions when multiple items are added rapidly
export async function appendToSessionArray(
  sessionId: string,
  field: string,
  value: string
): Promise<void> {
  const redis = getRedis();

  // Use a separate Redis list key for atomic operations
  const listKey = `${ARRAY_PREFIX}${sessionId}:${field}`;

  // RPUSH is atomic - no read-modify-write race condition
  await redis.rpush(listKey, value);

  // Set TTL on the list to match session TTL
  await redis.expire(listKey, SESSION_TTL);
}

// Get array values stored with appendToSessionArray
export async function getSessionArray(
  sessionId: string,
  field: string
): Promise<string[]> {
  const redis = getRedis();
  const listKey = `${ARRAY_PREFIX}${sessionId}:${field}`;

  // LRANGE 0 -1 gets all items in the list
  const values = await redis.lrange(listKey, 0, -1);
  return values || [];
}

// Active session tracking (for photo handling where we don't have URL)
const ACTIVE_SESSION_PREFIX = 'active_session:';

export async function setActiveSession(
  groupId: string,
  userId: string,
  sessionUrl: string
): Promise<void> {
  const redis = getRedis();
  const key = `${ACTIVE_SESSION_PREFIX}${groupId}:${userId}`;
  await redis.setex(key, SESSION_TTL, sessionUrl);
}

export async function getActiveSession(
  groupId: string,
  userId: string
): Promise<Session | null> {
  const redis = getRedis();
  const key = `${ACTIVE_SESSION_PREFIX}${groupId}:${userId}`;
  const sessionUrl = await redis.get<string>(key);

  if (!sessionUrl) return null;

  return getSession(sessionUrl, groupId);
}

export async function clearActiveSession(
  groupId: string,
  userId: string
): Promise<void> {
  const redis = getRedis();
  const key = `${ACTIVE_SESSION_PREFIX}${groupId}:${userId}`;
  await redis.del(key);
}
