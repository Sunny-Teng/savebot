/**
 * Setup/recreate the SaveBot Settings database
 * Run with: npx tsx scripts/setup-settings.ts
 *
 * This creates a proper Settings database with configurable properties.
 * After running, update NOTION_SETTINGS_PAGE_ID in your .env with the new page ID.
 */

import { Client } from '@notionhq/client';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load .env from project root
const envPath = resolve(process.cwd(), '.env');
try {
  const envContent = readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) {
      const [, key, value] = match;
      process.env[key.trim()] = value.trim();
    }
  }
} catch (e) {
  // .env not found, rely on existing env vars
}

const notion = new Client({ auth: process.env.NOTION_TOKEN });

async function createSettingsDatabase() {
  const parentPageId = process.env.NOTION_PARENT_PAGE_ID;

  if (!parentPageId) {
    console.error('NOTION_PARENT_PAGE_ID environment variable is required');
    console.error('Set it to the ID of your SaveBot parent page in Notion');
    process.exit(1);
  }

  console.log('Creating SaveBot Settings database...\n');

  // Create a database for settings (with unique timestamp to avoid conflicts)
  const dbResponse = await notion.databases.create({
    parent: { page_id: parentPageId },
    title: [{ type: 'text', text: { content: 'Settings' } }],
    properties: {
      'Name': { title: {} },
      'Restaurant Categories': {
        multi_select: {
          options: [
            { name: 'Coffee', color: 'brown' },
            { name: 'Ramen', color: 'red' },
            { name: 'Dessert', color: 'pink' },
            { name: 'Fine Dining', color: 'purple' },
            { name: 'Casual', color: 'blue' },
            { name: 'Fast Food', color: 'yellow' },
            { name: 'Bar', color: 'gray' },
            { name: 'Cafe', color: 'orange' },
            { name: 'Bakery', color: 'default' },
            { name: 'Brunch', color: 'green' },
            { name: 'Izakaya', color: 'red' },
            { name: 'Korean BBQ', color: 'orange' },
            { name: 'Thai', color: 'yellow' },
            { name: 'Italian', color: 'green' },
            { name: 'Japanese', color: 'pink' },
            { name: 'Chinese', color: 'red' },
            { name: 'Taiwanese', color: 'orange' },
          ],
        },
      },
      'AI Confidence Threshold': {
        number: { format: 'number' },
      },
      'Cooldown Limit': {
        number: { format: 'number' },
      },
      'Default Save Behavior': {
        select: {
          options: [
            { name: 'Prompt', color: 'blue' },
            { name: 'Auto-save', color: 'green' },
          ],
        },
      },
    },
  });

  console.log('✓ Settings database created');

  // Create the default settings row with documentation
  const pageResponse = await notion.pages.create({
    parent: { database_id: dbResponse.id },
    properties: {
      'Name': { title: [{ text: { content: 'Active Settings' } }] },
      'Restaurant Categories': {
        multi_select: [
          { name: 'Coffee' },
          { name: 'Ramen' },
          { name: 'Dessert' },
          { name: 'Fine Dining' },
          { name: 'Casual' },
          { name: 'Fast Food' },
          { name: 'Bar' },
          { name: 'Cafe' },
        ],
      },
      'AI Confidence Threshold': { number: 80 },
      'Cooldown Limit': { number: 10 },
      'Default Save Behavior': { select: { name: 'Prompt' } },
    },
    children: [
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ type: 'text', text: { content: 'Edit the properties above to customize SaveBot. Changes take effect immediately!' } }],
        },
      },
      {
        object: 'block',
        type: 'divider',
        divider: {},
      },
      {
        object: 'block',
        type: 'heading_2',
        heading_2: {
          rich_text: [{ type: 'text', text: { content: 'Configuration Guide' } }],
        },
      },
      {
        object: 'block',
        type: 'heading_3',
        heading_3: {
          rich_text: [{ type: 'text', text: { content: 'Restaurant Categories' } }],
        },
      },
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ type: 'text', text: { content: 'Categories AI can choose from. Add/remove tags to customize.' } }],
        },
      },
      {
        object: 'block',
        type: 'heading_3',
        heading_3: {
          rich_text: [{ type: 'text', text: { content: 'AI Confidence Threshold' } }],
        },
      },
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ type: 'text', text: { content: '0-100. Higher = more confirmation prompts. Default: 80' } }],
        },
      },
      {
        object: 'block',
        type: 'heading_3',
        heading_3: {
          rich_text: [{ type: 'text', text: { content: 'Cooldown Limit' } }],
        },
      },
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ type: 'text', text: { content: 'Max URLs per user per minute. Default: 10. Set 0 for unlimited.' } }],
        },
      },
      {
        object: 'block',
        type: 'heading_3',
        heading_3: {
          rich_text: [{ type: 'text', text: { content: 'Default Save Behavior' } }],
        },
      },
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ type: 'text', text: { content: 'Prompt = ask Save/Review. Auto-save = save without asking.' } }],
        },
      },
    ],
  });

  console.log('✓ Default settings row created with documentation\n');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('Update your .env file with this new settings page ID:');
  console.log(`NOTION_SETTINGS_PAGE_ID=${pageResponse.id}`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('\nYou can delete the old SaveBot Settings page in Notion.');
}

createSettingsDatabase().catch((error) => {
  console.error('Failed to create settings:', error);
  process.exit(1);
});
