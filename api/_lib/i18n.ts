/**
 * Internationalization support for SaveBot
 * Supports English (en) and Traditional Chinese (zh-TW)
 */

export type Language = 'en' | 'zh-TW';

const translations = {
  // General
  'help.intro': {
    en: "I'm {botName}! Send me URLs to save.",
    'zh-TW': '我是 {botName}！傳送網址給我來儲存。',
  },
  'help.usage': {
    en: 'Just @mention me with a link:\n• Google Maps → Restaurant list\n• Bookstore link → Reading list\n• Article link → Reading list',
    'zh-TW': '只要 @提及 我並附上連結：\n• Google Maps → 餐廳清單\n• 書店連結 → 閱讀清單\n• 文章連結 → 閱讀清單',
  },
  'join.welcome': {
    en: "Hi! I'm {botName}. Mention me with a URL to save it:\n\n@{botName} [url]\n\nI can save restaurants, books, and articles!",
    'zh-TW': '嗨！我是 {botName}。提及我並附上網址來儲存：\n\n@{botName} [網址]\n\n我可以儲存餐廳、書籍和文章！',
  },

  // Rate limiting
  'rateLimit.exceeded': {
    en: 'Slow down! You can process {limit} URLs per minute. Try again in {resetIn}s.',
    'zh-TW': '慢一點！你每分鐘可以處理 {limit} 個網址。請在 {resetIn} 秒後再試。',
  },

  // URL processing
  'url.notFound': {
    en: "I didn't find any URLs in your message. Send me a link to save!",
    'zh-TW': '我在你的訊息中沒有找到網址。傳送連結給我來儲存！',
  },
  'url.parseError': {
    en: "Couldn't parse this Google Maps URL. Is it a valid place link?",
    'zh-TW': '無法解析這個 Google Maps 網址。這是有效的地點連結嗎？',
  },
  'url.unknownType': {
    en: "I'm not sure what type of link this is. What is it?",
    'zh-TW': '我不確定這是什麼類型的連結。這是什麼？',
  },

  // Restaurant flow
  'restaurant.found': {
    en: 'Found: {name}\nCategory: {category}\n\nWhat would you like to do?',
    'zh-TW': '找到：{name}\n類別：{category}\n\n你想要做什麼？',
  },
  'restaurant.confirmCategory': {
    en: 'Found: {name}\n\nIs this a "{category}"?',
    'zh-TW': '找到：{name}\n\n這是「{category}」嗎？',
  },
  'restaurant.categoryConfirmed': {
    en: 'Great! Category: {category}\n\nWhat would you like to do?',
    'zh-TW': '好的！類別：{category}\n\n你想要做什麼？',
  },
  'restaurant.categorySet': {
    en: 'Category set to: {category}\n\nWhat would you like to do?',
    'zh-TW': '類別設為：{category}\n\n你想要做什麼？',
  },
  'restaurant.selectCategory': {
    en: 'Select a category:',
    'zh-TW': '選擇類別：',
  },
  'restaurant.duplicate': {
    en: '{name} was already saved ({status}).\nAdded you as a saver!\n\nWant to review it?',
    'zh-TW': '{name} 已經儲存過了（{status}）。\n已將你加為儲存者！\n\n要評論嗎？',
  },
  'restaurant.saved': {
    en: '✓ Saved {name} to Want to Go ({category})',
    'zh-TW': '✓ 已將 {name} 儲存到想去的地點（{category}）',
  },
  'save.confirmed': {
    en: '✓ Saved {name} (Want to Go)',
    'zh-TW': '✓ 已儲存 {name}（想去）',
  },
  'restaurant.invalidCategory': {
    en: 'Please select a valid category:',
    'zh-TW': '請選擇有效的類別：',
  },

  // Review flow
  'review.askRating': {
    en: 'Rating for {name}? (1-5)',
    'zh-TW': '{name} 的評分？（1-5）',
  },
  'review.invalidRating': {
    en: 'Please select a rating between 1 and 5.',
    'zh-TW': '請選擇 1 到 5 之間的評分。',
  },
  'review.ratingSet': {
    en: 'Rating: {stars}\n\nWant to add photos? Send them now, or tap Skip.',
    'zh-TW': '評分：{stars}\n\n要加照片嗎？現在傳送，或點擊跳過。',
  },
  'review.askNotes': {
    en: 'Any notes about this place? Send a message, or tap Skip.',
    'zh-TW': '對這個地方有什麼評論嗎？傳送訊息，或點擊跳過。',
  },
  'review.photoUploaded': {
    en: '📷 Photo {count} uploaded! Send more photos or tap Done.',
    'zh-TW': '📷 照片 {count} 已上傳！傳送更多照片或點擊完成。',
  },
  'review.photoFailed': {
    en: 'Failed to upload photo. Try again or tap Done to skip.',
    'zh-TW': '上傳照片失敗。請重試或點擊完成跳過。',
  },
  'review.complete': {
    en: '✓ Reviewed {name}',
    'zh-TW': '✓ 已評論 {name}',
  },
  'review.rating': {
    en: 'Rating: {stars}',
    'zh-TW': '評分：{stars}',
  },
  'review.photos': {
    en: 'Photos: {count} uploaded',
    'zh-TW': '照片：已上傳 {count} 張',
  },
  'review.notes': {
    en: 'Notes: "{preview}"',
    'zh-TW': '評論：「{preview}」',
  },

  // Quick reply labels
  'button.save': {
    en: 'Save',
    'zh-TW': '儲存',
  },
  'button.review': {
    en: 'Review',
    'zh-TW': '評論',
  },
  'button.reviewNow': {
    en: 'Review now',
    'zh-TW': '立即評論',
  },
  'button.yes': {
    en: 'Yes',
    'zh-TW': '是',
  },
  'button.change': {
    en: 'Change',
    'zh-TW': '更改',
  },
  'button.skipPhotos': {
    en: 'Skip photos',
    'zh-TW': '跳過照片',
  },
  'button.donePhotos': {
    en: 'Done with photos',
    'zh-TW': '上傳完成',
  },
  'button.skipNotes': {
    en: 'Skip notes',
    'zh-TW': '跳過評論',
  },
  'button.undo': {
    en: 'Undo',
    'zh-TW': '復原',
  },
  'button.dontSave': {
    en: "Don't Save",
    'zh-TW': '不要儲存',
  },
  'button.restaurant': {
    en: 'Restaurant',
    'zh-TW': '餐廳',
  },
  'button.book': {
    en: 'Book',
    'zh-TW': '書籍',
  },
  'button.article': {
    en: 'Article',
    'zh-TW': '文章',
  },

  // Undo
  'undo.success': {
    en: '✓ Undone!',
    'zh-TW': '✓ 已復原！',
  },
  'undo.expired': {
    en: 'Undo window has expired.',
    'zh-TW': '復原時間已過期。',
  },
  'undo.removed': {
    en: 'Undone! The item has been removed.',
    'zh-TW': '已復原！項目已移除。',
  },

  // Query commands
  'query.help': {
    en: 'Query commands:\n• show recent - Last 10 saved\n• show restaurants - Want to go\n• show visited - Reviewed\n• search [name] - Find items',
    'zh-TW': '查詢指令：\n• show recent - 最近 10 個\n• show restaurants - 想去的\n• show visited - 已評論\n• search [名稱] - 搜尋',
  },

  // Article flow
  'article.saved': {
    en: '✓ Saved:',
    'zh-TW': '✓ 已儲存：',
  },
  'article.by': {
    en: 'by {author}',
    'zh-TW': '作者：{author}',
  },
  'article.source': {
    en: 'Source: {source}',
    'zh-TW': '來源：{source}',
  },
  'article.readTime': {
    en: 'Read time: {minutes} min',
    'zh-TW': '閱讀時間：{minutes} 分鐘',
  },
  'article.tags': {
    en: 'Tags: {tags}',
    'zh-TW': '標籤：{tags}',
  },
  'article.contentUnavailable': {
    en: 'Content unavailable (link saved)',
    'zh-TW': '無法取得內容（已儲存連結）',
  },

  // Book flow
  'book.saved': {
    en: '✓ Added to reading list:',
    'zh-TW': '✓ 已加入閱讀清單：',
  },
  'book.by': {
    en: 'by {author}',
    'zh-TW': '作者：{author}',
  },
  'book.isbn': {
    en: 'ISBN: {isbn}',
    'zh-TW': 'ISBN：{isbn}',
  },
  'book.duplicate': {
    en: 'This book was already saved. Added you as a saver!',
    'zh-TW': '這本書已經儲存過了。已將你加為儲存者！',
  },
  'book.duplicateAuthorUpdated': {
    en: 'This book was already saved. Added you as a saver and updated the author info!',
    'zh-TW': '這本書已經儲存過了。已將你加為儲存者，並更新了作者資訊！',
  },
  'book.fetchError': {
    en: "Couldn't fetch book information. Error: {error}",
    'zh-TW': '無法取得書籍資訊。錯誤：{error}',
  },
  'book.parseError': {
    en: "Couldn't extract book information from this URL. Please check the link.",
    'zh-TW': '無法從此網址取得書籍資訊。請檢查連結。',
  },
  'book.undone': {
    en: 'Undone! The book has been removed from your list.',
    'zh-TW': '已復原！書籍已從清單中移除。',
  },
  'book.markedRead': {
    en: '✓ Marked as read!',
    'zh-TW': '✓ 已標記為已讀！',
  },
} as const;

type TranslationKey = keyof typeof translations;

// Get current language from settings (cached)
let cachedLanguage: Language = 'en';
let languageCacheExpiry = 0;

export function setLanguageCache(lang: Language): void {
  cachedLanguage = lang;
  languageCacheExpiry = Date.now() + 60000; // Cache for 1 minute
}

export function getCachedLanguage(): Language {
  if (Date.now() > languageCacheExpiry) {
    // Cache expired but keep using cached value until refreshed
    // The setLanguageCache() is called at request start anyway
  }
  return cachedLanguage;
}

// Translate a message with optional interpolation
export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  const lang = getCachedLanguage();
  let message: string = translations[key]?.[lang] || translations[key]?.en || key;

  // Interpolate parameters
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      message = message.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }

  return message;
}

// Convert Notion language value to our language code
export function parseLanguage(notionValue: string | undefined): Language {
  if (notionValue === '繁體中文') return 'zh-TW';
  return 'en';
}
