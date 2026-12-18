# 0068 — WhatsApp-style chat list

- Status: Accepted
- Date: 2026-12-18
- Refines: 0052 (archive, favourites), 0067

## Context

The product owner asked for the Chats list to follow WhatsApp's iOS list (screen recording, 2026-12-18).

## Decision

- **Layout:** a big "Chats" title and a search field scroll away under a slim bar. The bar has "…" on the left, the small title once scrolled, and a coral + (New chat) on the right. Below come filter chips (All, Unread, Favourites, Friends) and a quiet Archived row. Chats are flat rows: a round photo, name and time, two lines of the last message, then a pin, mute and unread badge.
- **Swipes:** swipe right for Unread/Read and Pin/Unpin; swipe left for More (the same menu as a long press) and Archive. Pin is the existing per-member `favourite` flag: pinned chats sit at the top and fill the Favourites chip.
- **Mark as unread:** `conversation_members.marked_unread` is the member's own flag, shown as a coral dot and counted under Unread. Opening the chat clears it, and so does marking it read. `PATCH /conversations/:id/prefs { read }` sets it (false) or marks everything read (true). Marking read turns the other person's ticks, exactly as opening the chat does.
- **"…" menu:** Select Chats, Read All (`POST /conversations/read-all`, every chat you're in) and Starred.
- **New chat (+):** lists your friends to message, with Add a Friend at the top. Matches and circle members are still messaged from their own pages.
- **Left out on purpose:** no camera button, because there is no "photo to anyone" flow. No custom lists (the "+" chip). No AI assistant or search button.
- **Kept:** "New for you" cards (likes and fresh matches), check-in requests and the Likes moment, above the chips.
