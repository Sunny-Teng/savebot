/**
 * Setup script to create the Notion database schema
 * Run with: npx ts-node scripts/setup-notion.ts
 *
 * Prerequisites:
 * - NOTION_TOKEN environment variable set
 * - NOTION_PARENT_PAGE_ID environment variable set (page where database will be created)
 */

import { Client } from '@notionhq/client';

const notion = new Client({ auth: process.env.NOTION_TOKEN });

async function createDatabase() {
  const parentPageId = process.env.NOTION_PARENT_PAGE_ID;

  if (!parentPageId) {
    console.error('NOTION_PARENT_PAGE_ID environment variable is required');
    process.exit(1);
  }

  console.log('Creating SaveBot database...');

  const response = await notion.databases.create({
    parent: { page_id: parentPageId },
    title: [{ type: 'text', text: { content: 'SaveBot Items' } }],
    properties: {
      'Name': { title: {} },
      'Type': {
        select: {
          options: [
            { name: 'Restaurant', color: 'red' },
            { name: 'Book', color: 'blue' },
            { name: 'Article', color: 'green' },
          ],
        },
      },
      'Status': {
        select: {
          options: [
            { name: 'Want to Go', color: 'yellow' },
            { name: 'Visited', color: 'green' },
            { name: 'Want to Read', color: 'orange' },
            { name: 'Read', color: 'purple' },
          ],
        },
      },
      'Category': {
        select: {
          options: [
            { name: 'Coffee', color: 'brown' },
            { name: 'Ramen', color: 'red' },
            { name: 'Dessert', color: 'pink' },
            { name: 'Fine Dining', color: 'purple' },
            { name: 'Casual', color: 'blue' },
            { name: 'Fast Food', color: 'yellow' },
            { name: 'Bar', color: 'gray' },
            { name: 'Cafe', color: 'orange' },
          ],
        },
      },
      'URL': { url: {} },
      'Place ID': { rich_text: {} },
      'Address': { rich_text: {} },
      'Coordinates': { rich_text: {} },
      'ISBN': { rich_text: {} },
      'Author': { rich_text: {} },
      'Cover Image': { url: {} },
      'Saved By': {
        multi_select: {
          options: [
            // Add your users here, e.g.:
            // { name: 'User 1', color: 'blue' },
            // { name: 'User 2', color: 'pink' },
          ],
        },
      },
      'Date Saved': { date: {} },
      // Add rating columns per user, e.g.:
      // 'Rating - User 1': { number: { format: 'number' } },
      // 'Rating - User 2': { number: { format: 'number' } },
      'Photos': { url: {} },
      'Notes': { rich_text: {} },
      'Obsidian Path': { rich_text: {} },
    },
  });

  console.log('Database created successfully!');
  console.log('Database ID:', response.id);
  console.log('\nAdd this to your .env file:');
  console.log(`NOTION_DATABASE_ID=${response.id}`);
}

async function createSettingsDatabase() {
  const parentPageId = process.env.NOTION_PARENT_PAGE_ID;

  if (!parentPageId) {
    console.error('NOTION_PARENT_PAGE_ID environment variable is required');
    process.exit(1);
  }

  console.log('\nCreating Settings database...');

  // Create a database for settings (single row)
  const dbResponse = await notion.databases.create({
    parent: { page_id: parentPageId },
    title: [{ type: 'text', text: { content: 'SaveBot Settings' } }],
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

  console.log('Settings database created:', dbResponse.id);

  // Create the default settings row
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
        type: 'heading_2',
        heading_2: {
          rich_text: [{ type: 'text', text: { content: '⚙️ SaveBot Configuration Guide' } }],
        },
      },
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [
            {
              type: 'text',
              text: { content: 'Edit the properties above to customize SaveBot. Changes take effect immediately!' },
            },
          ],
        },
      },
      {
        object: 'block',
        type: 'divider',
        divider: {},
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
          rich_text: [
            {
              type: 'text',
              text: { content: 'The categories AI can choose from when auto-categorizing restaurants. Add/remove tags to customize. The AI will pick the most appropriate one based on restaurant name and address.' },
            },
          ],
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
          rich_text: [
            {
              type: 'text',
              text: { content: 'How confident the AI must be (0-100) before auto-assigning a category.' },
            },
          ],
        },
      },
      {
        object: 'block',
        type: 'bulleted_list_item',
        bulleted_list_item: {
          rich_text: [{ type: 'text', text: { content: '80+ (default): Only assigns when very confident, asks for confirmation otherwise' } }],
        },
      },
      {
        object: 'block',
        type: 'bulleted_list_item',
        bulleted_list_item: {
          rich_text: [{ type: 'text', text: { content: '50-79: More auto-assignments, occasional mistakes' } }],
        },
      },
      {
        object: 'block',
        type: 'bulleted_list_item',
        bulleted_list_item: {
          rich_text: [{ type: 'text', text: { content: '100: Always asks for confirmation' } }],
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
          rich_text: [
            {
              type: 'text',
              text: { content: 'Maximum URLs a single user can process per minute. Prevents spam and API abuse. Set to 0 for unlimited.' },
            },
          ],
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
        type: 'bulleted_list_item',
        bulleted_list_item: {
          rich_text: [{ type: 'text', text: { content: 'Prompt (default): Ask "Save or Review?" for each URL' } }],
        },
      },
      {
        object: 'block',
        type: 'bulleted_list_item',
        bulleted_list_item: {
          rich_text: [{ type: 'text', text: { content: 'Auto-save: Automatically save to "Want to Go" without prompting' } }],
        },
      },
    ],
  });

  console.log('Settings row created with documentation!');
  console.log('\nAdd this to your .env file:');
  console.log(`NOTION_SETTINGS_PAGE_ID=${pageResponse.id}`);
}

async function main() {
  try {
    await createDatabase();
    await createSettingsDatabase();
    console.log('\nSetup complete! Update your .env file with the IDs above.');
  } catch (error) {
    console.error('Setup failed:', error);
    process.exit(1);
  }
}

main();
