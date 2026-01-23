import type { PostbackEvent, MessageEvent } from '@line/bot-sdk';
import {
  replyText,
  replyMessages,
  getGroupMemberProfile,
  createSavedFlexMessage,
  createDuplicateFlexMessage,
  createRatingFlexMessage,
  createUndoFlexMessage,
  createSkipFlexMessage,
} from '../_lib/line.js';
import {
  createItem,
  updateItem,
  findItemByPlaceId,
  addSaverToItem,
  appendReviewToPage,
} from '../_lib/notion.js';
import {
  createSession,
  updateSession,
  deleteSession,
  setUndoable,
  setActiveSession,
  clearActiveSession,
  getSessionArray,
} from '../_lib/session.js';
import { categorizeRestaurant } from '../_lib/ai.js';
import { parseGoogleMapsUrl, cleanGoogleMapsUrl } from '../_utils/url.js';
import type { RestaurantData, Session, NotionItem } from '../_types/index.js';
import { t } from '../_lib/i18n.js';

// Handle new restaurant URL - SAVE FIRST approach
export async function handleRestaurantUrl(
  event: MessageEvent | PostbackEvent,
  url: string,
  groupId: string,
  userId: string,
  forceCategory?: string // Optional category override for unknown URLs
): Promise<void> {
  const replyToken = event.replyToken;

  // Parse Google Maps URL (use full URL to extract all data)
  const placeData = await parseGoogleMapsUrl(url);
  if (!placeData) {
    await replyText(replyToken, t('url.parseError'));
    return;
  }

  // Clean URL for session key (must match postback URL format)
  const sessionUrl = cleanGoogleMapsUrl(url);

  // Check for duplicates
  const existing = await findItemByPlaceId(placeData.placeId);
  if (existing) {
    // Smart merge - add new saver and offer review option
    const profile = await getGroupMemberProfile(groupId, userId);
    await addSaverToItem(existing.id!, profile.displayName);

    // Create session for potential review (using existing item data)
    await createSession({
      userId,
      groupId,
      url: sessionUrl,
      urlType: 'restaurant',
      step: 'saved',
      data: {
        placeData,
        itemId: existing.id,
        category: existing.category || 'Restaurant',
      },
    });

    // Use Flex Message for buttons (visible to all group members)
    // Only show Review button since it's already saved
    const duplicateText = t('restaurant.duplicate', { name: placeData.name, status: existing.status });
    await replyMessages(replyToken, [
      createDuplicateFlexMessage(duplicateText, sessionUrl),
    ]);
    return;
  }

  // Get AI category suggestion (or use forceCategory for unknown URLs)
  let category: string;
  if (forceCategory) {
    category = forceCategory;
  } else {
    const categoryResult = await categorizeRestaurant(
      placeData.name,
      placeData.address
    );
    const { category: aiCategory, confidence } = categoryResult.data;
    // Use AI category if confident enough, otherwise default to "Other"
    category = confidence >= 50 ? aiCategory : 'Other';
  }

  // SAVE IMMEDIATELY to Notion
  const profile = await getGroupMemberProfile(groupId, userId);
  const item: NotionItem = {
    name: placeData.name,
    type: 'Restaurant',
    status: 'Want to Go',
    category,
    url: sessionUrl,
    placeId: placeData.placeId,
    address: placeData.address,
    savedBy: [profile.displayName],
    dateSaved: new Date().toISOString().split('T')[0],
  };

  const itemId = await createItem(item);
  await setUndoable(itemId, groupId);

  // Create session for potential review (item already saved)
  await createSession({
    userId,
    groupId,
    url: sessionUrl,
    urlType: 'restaurant',
    step: 'saved',
    data: {
      placeData,
      itemId,
      category,
    },
  });

  // Reply with confirmation + Review/Don't Save buttons
  const savedText = t('save.confirmed', { name: placeData.name });
  await replyMessages(replyToken, [
    createSavedFlexMessage(savedText, sessionUrl, itemId),
  ]);
}

// Handle postback actions for restaurants
export async function handleRestaurantPostback(
  event: PostbackEvent,
  action: string,
  params: URLSearchParams,
  session: Session,
  groupId: string,
  userId: string
): Promise<void> {
  const replyToken = event.replyToken;
  const placeData = session.data.placeData as RestaurantData;

  switch (action) {
    case 'review': {
      // Start review flow - item is already saved
      await updateSession(session, { step: 'awaiting_rating' });
      const ratingText = t('review.askRating', { name: placeData.name });
      await replyMessages(replyToken, [
        createRatingFlexMessage(ratingText, session.url),
      ]);
      break;
    }

    case 'rate': {
      const ratingStr = params.get('rating');
      const rating = parseInt(ratingStr || '0', 10);

      // Validate rating is between 1-5
      if (isNaN(rating) || rating < 1 || rating > 5) {
        const invalidText = t('review.invalidRating');
        await replyMessages(replyToken, [
          createRatingFlexMessage(invalidText, session.url),
        ]);
        return;
      }

      await updateSession(session, {
        step: 'awaiting_photos',
        data: { rating },
      });

      // Track active session for photo handling (photos don't include URL)
      await setActiveSession(groupId, userId, session.url);

      const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
      const ratingSetText = t('review.ratingSet', { stars });
      await replyMessages(replyToken, [
        createSkipFlexMessage(ratingSetText, 'skip_photos', session.url),
      ]);
      break;
    }

    case 'skip_photos': {
      await updateSession(session, { step: 'awaiting_notes' });
      // Refresh active session for notes handling
      await setActiveSession(groupId, userId, session.url);
      const notesText = t('review.askNotes');
      await replyMessages(replyToken, [
        createSkipFlexMessage(notesText, 'skip_notes', session.url),
      ]);
      break;
    }

    case 'skip_notes': {
      await finishRestaurantReview(event, session, groupId, userId);
      break;
    }

    // Note: 'undo' action is handled in webhook.ts (works for all types)
  }
}

// Handle photo messages during review
export async function handleRestaurantPhoto(
  event: MessageEvent,
  session: Session,
  groupId: string,
  photoUrl: string
): Promise<void> {
  const photos = (session.data.photos as string[]) || [];
  photos.push(photoUrl);

  await updateSession(session, { data: { photos } });

  // Don't reply for each photo - wait for more or skip
}

// Handle notes message during review
export async function handleRestaurantNotes(
  event: MessageEvent,
  session: Session,
  groupId: string,
  userId: string,
  notes: string
): Promise<void> {
  const updatedSession = await updateSession(session, { data: { notes } });
  await finishRestaurantReview(event, updatedSession, groupId, userId);
}

// Finish the review and update the existing item in Notion
async function finishRestaurantReview(
  event: MessageEvent | PostbackEvent,
  session: Session,
  groupId: string,
  userId: string
): Promise<void> {
  const replyToken = event.replyToken;
  const placeData = session.data.placeData as RestaurantData;
  const profile = await getGroupMemberProfile(groupId, userId);
  const rating = session.data.rating as number;
  const notes = session.data.notes as string | undefined;
  const itemId = session.data.itemId as string;

  // Read photos from atomic Redis list (avoids race conditions)
  const fileUploadIds = await getSessionArray(session.id, 'fileUploadIds');

  // Debug logging
  console.log('finishRestaurantReview session data:', {
    itemId,
    hasNotes: !!notes,
    notesLength: notes?.length,
    hasPhotos: fileUploadIds.length > 0,
    photoCount: fileUploadIds.length,
  });

  // Determine which rating field to use based on user
  // TODO: Customize this logic for your users, or make it configurable via settings
  // Currently assigns User 1 to first saved user, User 2 to others
  const savedUsers = (session.data.savedBy as string[] | undefined) || [];
  const isFirstUser = savedUsers.length === 0 || savedUsers[0] === profile.displayName;
  const ratingField = isFirstUser ? 'ratingUser1' : 'ratingUser2';

  // Always update existing item (item was saved first)
  await updateItem(itemId, {
    status: 'Visited',
    [ratingField]: rating,
    ...(fileUploadIds.length > 0 && { photos: fileUploadIds }),
    notes,
  });

  // Append review to page body for history
  await appendReviewToPage(itemId, {
    reviewerName: profile.displayName,
    rating,
    notes,
    ...(fileUploadIds.length > 0 && { photoIds: fileUploadIds }),
    date: new Date().toISOString().split('T')[0],
  });

  await setUndoable(itemId, groupId);
  await deleteSession(session.url, groupId);
  await clearActiveSession(groupId, userId);

  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  const preview = notes ? notes.substring(0, 50) + (notes.length > 50 ? '...' : '') : '';

  const summary = [
    t('review.complete', { name: placeData.name }),
    t('review.rating', { stars }),
    fileUploadIds.length > 0 ? t('review.photos', { count: fileUploadIds.length }) : null,
    notes ? t('review.notes', { preview }) : null,
  ]
    .filter(Boolean)
    .join('\n');

  await replyMessages(replyToken, [createUndoFlexMessage(summary, itemId)]);
}
