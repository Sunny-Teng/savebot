# SaveBot Test Checklist

**Test Date:** _______________
**Tester:** _______________
**Language Tested:** [ ] English [ ] 繁體中文

---

## 🧹 Post-Cleanup Verification (2026/1/7)

After removing unused code (Quick Replies, expiry tracking, autosave cron), verify core functionality.

### Critical Path Tests

| # | Test | Status | Notes |
|---|------|--------|-------|
| 1 | Send Google Maps link → Saved to Notion | [ ] Pass [ ] Fail | |
| 2 | Tap "Review" → Rating buttons appear (1-5) | [ ] Pass [ ] Fail | |
| 3 | Rate → "Skip Photos" button appears | [ ] Pass [ ] Fail | |
| 4 | Skip Photos → "Skip Notes" button appears | [ ] Pass [ ] Fail | |
| 5 | Complete review → Status = "Visited" in Notion | [ ] Pass [ ] Fail | |
| 6 | Tap "Don't Save" within 5 min → Item deleted | [ ] Pass [ ] Fail | |
| 7 | Send `@SaveBot help` → Help text shows | [ ] Pass [ ] Fail | |

### Photo Upload Test

| # | Test | Status | Notes |
|---|------|--------|-------|
| 8 | During review, send 1 photo → "1 photo" message | [ ] Pass [ ] Fail | |
| 9 | "Done with photos" button visible | [ ] Pass [ ] Fail | |
| 10 | Photo saved in Notion Files property | [ ] Pass [ ] Fail | |

### Flex Message Buttons Test

| # | Test | Status | Notes |
|---|------|--------|-------|
| 11 | Buttons visible to ALL users in group | [ ] Pass [ ] Fail | |
| 12 | Button color matches Notion settings | [ ] Pass [ ] Fail | |

**Test URL:** [Any Google Maps restaurant link]

---

## Previous Test Results (2026/1/5)

---

## 1. Language Settings

| Test                                           | Status            | Notes |
| ---------------------------------------------- | ----------------- | ----- |
| Change language in Notion Settings to "繁體中文"   | [x] Pass [ ] Fail |       |
| Messages appear in Chinese                     | [x] Pass [ ] Fail |       |
| Button labels appear in Chinese (儲存, 評論, etc.) | [x] Pass [ ] Fail |       |
| Switch back to English - everything reverts    | [x] Pass [ ] Fail |       |

---

## 2. Restaurant Save Flow

| Test                                                 | Status             | Notes                                                                                                                                                                   |
| ---------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Send Google Maps restaurant link - bot recognizes it | [x] Pass [ ] Fail  |                                                                                                                                                                         |
| AI category suggestion displays                      | [x] Pass [ ] Fail  | How does the bot suggest category? Does it take information from Google Map?                                                                                            |
| Tap "Save" - confirmation message correct            | [x] Pass [ ] Fail  |                                                                                                                                                                         |
| Item appears in Notion with correct Name             | [x ] Pass [ ] Fail |                                                                                                                                                                         |
| Item has correct Category                            | [ ] Pass [ ] Fail  | Abstain, the category sometimes is a bit off. But it's ok for now since I can update it on my own in Notion. This should be Noodle place, but got categorized as casual |
| Item has correct URL                                 | [x] Pass [ ] Fail  |                                                                                                                                                                         |
| Item has Place ID                                    | [x] Pass [ ] Fail  |                                                                                                                                                                         |
| Item has Address                                     | [x] Pass [ ] Fail  |                                                                                                                                                                         |
| Item has Saved By (your name)                        | [x] Pass [ ] Fail  |                                                                                                                                                                         |
| Status = "Want to Go"                                | [x] Pass [ ] Fail  |                                                                                                                                                                         |
**Test URL used:** [Any Google Maps restaurant link]

---

## 3. Restaurant Review Flow

| Test                                                   | Status            | Notes |
| ------------------------------------------------------ | ----------------- | ----- |
| Send link → Tap "Review now"                           | [x] Pass [ ] Fail |       |
| Rating selection (1-5) works                           | [x] Pass [ ] Fail |       |
| Stars display correctly after rating                   | [x] Pass [ ] Fail |       |
| Upload 1st photo - count shows 1                       | [x] Pass [ ] Fail |       |
| Upload 2nd photo - count shows 2 (race condition test) | [x] Pass [ ] Fail |       |
| "Done with photos" button appears                      | [x] Pass [ ] Fail |       |
| Skip photos works                                      | [x] Pass [ ] Fail |       |
| Add notes - text captured                              | [x] Pass [ ] Fail |       |
| Skip notes works                                       | [x] Pass [ ] Fail |       |
| Notion item Status = "Visited"                         | [x] Pass [ ] Fail |       |
| Rating field filled in Notion                          | [x] Pass [ ] Fail |       |
| Photos appear in Files & media property                | [x] Pass [ ] Fail |       |
| Notes saved in Notion                                  | [x] Pass [ ] Fail |       |
| Review history appended to page body                   | [x] Pass [ ] Fail |       |
|                                                        |                   |       |

**Test URL used:** [Any Google Maps restaurant link]
**Rating given:** _______________
**Photos uploaded:** _______________

---

## 4. Duplicate Restaurant Handling

| Test                                         | Status            | Notes |
| -------------------------------------------- | ----------------- | ----- |
| Send same Google Maps link again             | [x] Pass [ ] Fail |       |
| Duplicate message shows with existing status | [x] Pass [ ] Fail |       |
| User added as saver in Notion                | [x] Pass [ ] Fail |       |
| "Review now" button appears                  | [x] Pass [ ] Fail |       |

---

## 5. Undo Functionality

| Test                                      | Status            | Notes                        |
| ----------------------------------------- | ----------------- | ---------------------------- |
| Save restaurant → "Undo" button appears   | [x] Pass [ ] Fail |                              |
| Tap Undo within 5 min → Item removed      | [x] Pass [ ] Fail | Can be undone                |
| Wait >5 min, tap Undo → "expired" message | [ ] Pass [x] Fail | It expired only after 2 mins |
|                                           |                   |                              |

---

## 6. Category Change Flow

Haven't seen this pop up yet.

| Test | Status | Notes |
|------|--------|-------|
| Low confidence → "Yes, [category]" / "Change" buttons | [ ] Pass [ ] Fail | |
| Tap "Change" → Category list appears | [ ] Pass [ ] Fail | |
| Select new category → Confirmation shows | [ ] Pass [ ] Fail | |

---

## 7. Unknown URL Flow

| Test                                                   | Status            | Notes |
| ------------------------------------------------------ | ----------------- | ----- |
| Send ambiguous URL                                     | [x] Pass [ ] Fail |       |
| "What type of link" message appears                    | [x] Pass [ ] Fail |       |
| Type selector buttons appear (Restaurant/Book/Article) | [x] Pass [ ] Fail |       |

**Test URL used:** [Any non-Google Maps URL to test ambiguous handling]

---

## 8. Rate Limiting
This is good. Probably less likely to happen if I need to mention bot to trigger it. Need to try if 2 users send URL at the same time, and see if there would be conflicts

| Test                                       | Status            | Notes |
| ------------------------------------------ | ----------------- | ----- |
| Send 10+ URLs rapidly → Rate limit message | [x] Pass [ ] Fail |       |
| Wait 1 min → Can send again                | [x] Pass [ ] Fail |       |

---

## 9. Help Command

| Test                                        | Status            | Notes |
| ------------------------------------------- | ----------------- | ----- |
| Send "help" → Help text displays            | [x] Pass [ ] Fail |       |
| Mention bot with no content → Help displays | [x] Pass [ ] Fail |       |
| Help text in correct language               | [x] Pass [ ] Fail |       |

---

## 10. Query Commands
This doesn't seem to be implemented, the bot asks for URL when I use the respective command

| Test                                    | Status                                | Notes |
| --------------------------------------- | ------------------------------------- | ----- |
| `random` - Random restaurant suggestion | [ ] Pass [x] Fail [ ] Not Implemented |       |
| `top` - Highest rated restaurants       | [ ] Pass [x] Fail [ ] Not Implemented |       |
| `recent` - Recently saved items         | [ ] Pass [x] Fail [ ] Not Implemented |       |

---

## 11. Group vs Direct Chat

| Test                                      | Status            | Notes |
| ----------------------------------------- | ----------------- | ----- |
| In group: Must @mention to trigger        | [x] Pass [ ] Fail |       |
| In group: No response without @mention    | [x] Pass [ ] Fail |       |
| In direct chat: Responds without @mention | [x] Pass [ ] Fail |       |

---

## 12. Photo Edge Cases

| Test                                                     | Status            | Notes                                         |
| -------------------------------------------------------- | ----------------- | --------------------------------------------- |
| Send photo without active review → Ignored               | [x] Pass [ ] Fail |                                               |
| Upload photo, then skip → Photos saved                   | [x] Pass [ ] Fail |                                               |
| Multiple rapid photos → All captured (no race condition) | [ ] Pass [x] Fail | Sent 12 photos at once. Only saved 9 of them. |

---

## Summary

**Total Passed:** _____ / _____
**Total Failed:** _____
**Total Skipped:** _____

### Critical Issues Found
1.
2.
3.

### Minor Issues Found
1.
2.
3.

### Suggestions for Improvement
1.
2.
3.

---

## Quick Test Script

```
1. Set Notion Settings → Language = "繁體中文"
2. Send: @SaveBot https://maps.app.goo.gl/[restaurant-link]
3. Tap "儲存" → Verify Chinese saved message
4. Send same link again → Verify duplicate handling
5. Tap "立即評論" → Rate 4 → Upload 2 photos → Add notes → Done
6. Check Notion for complete entry
7. Set Language back to English and repeat key tests
```

---

## Test Environment

- **LINE App Version:** _______________
- **Device:** _______________
- **Notion Database ID:** [YOUR_DATABASE_ID]
- **Settings Page ID:** [YOUR_SETTINGS_PAGE_ID]
- **Deployment URL:** https://your-deployment.vercel.app
