import { z } from 'zod';

const envSchema = z.object({
  // Line
  LINE_CHANNEL_ACCESS_TOKEN: z.string().min(1),
  LINE_CHANNEL_SECRET: z.string().min(1),

  // Notion
  NOTION_TOKEN: z.string().min(1),
  NOTION_DATABASE_ID: z.string().min(1),
  NOTION_SETTINGS_PAGE_ID: z.string().min(1),

  // Google Drive (optional - for periodic data export only)
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().min(1).optional(),
  GOOGLE_DRIVE_FOLDER_ID: z.string().min(1).optional(),

  // AI
  ANTHROPIC_API_KEY: z.string().min(1),

  // Redis
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),

  // Bot
  BOT_NAME: z.string().default('SaveBot'),

  // Security
  CRON_SECRET: z.string().min(32).optional(), // Required in production for cron auth
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (cachedEnv) return cachedEnv;

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    console.error('Environment validation failed:', result.error.format());
    throw new Error('Invalid environment variables');
  }

  cachedEnv = result.data;
  return cachedEnv;
}

export const env = getEnv;
