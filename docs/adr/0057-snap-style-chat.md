# 0057 — Snap-style chat: after viewing, save in chat, edit, replay, mute, streaks, stickers (GIFs removed for now), drawing on photos

- Status: Accepted (product owner, 2026-12-09). **Partly superseded by 0067** (2026-12-18): after viewing, Save in Chat, replay and streaks are gone; edit is 15 minutes; mute, stickers and drawing stay.
- Refines: 0052 (rich chats), 0053 (circle chats). Snap Map and location sharing are left out: they
  conflict with Alárinà's privacy principles (CLAUDE.md §3.1).

## Context

The product owner asked for the chat to work like Snapchat's. Alárinà already had view-once photos
and videos, disappearing messages, screenshot notices, read receipts, typing, replies, reactions,
voice notes and delete for everyone (0052). The owner chose these additions. Each works in
Alárinà's own style; nothing copies Snapchat's look.

## Decision

**After viewing, the default.**
- New friend chats start with disappearing messages set to *after viewing* (`disappear_seconds = -1`).
  *Amended by 0058: match and circle chats start with it off, so their history stays visible.*
- A message is deleted for both once everyone has read it and everyone has left the chat screen
  since. The app sends `POST /conversations/:id/away` when the chat closes or the app goes to the
  background.
- View-once items go once everyone has opened them.
- Existing chats keep their setting. Anyone in the chat can change it to after viewing, off,
  24 hours or 7 days, and everyone sees who did.

**Save in chat.**
- Anyone in a chat can save a message (press and hold, then **Save in Chat**). It then stays
  whatever the setting, for everyone, until someone unsaves it.
- After unsaving, a timed setting restarts from that moment, and after viewing applies the next
  time everyone has left.
- View-once items and notices can't be saved.

**Edit.**
- Your own text can be changed within `EDIT_MESSAGE_MINUTES` (5).
- It then shows **Edited** to everyone. The old text isn't kept.

**Replay.**
- After a view-once photo or video closes, each recipient can open it once more within
  `REPLAY_WINDOW_SECONDS` (300). The sender sees **Replayed**.
- The bytes are kept until each recipient has replayed it or the window has passed. Only then does
  the sweep delete them.
- A report made in that window keeps its own copy (0052), so someone can report something harmful
  they've just seen.

**Mute.**
- 8 hours, a week, or until turned back on (`conversation_members.muted_until`).
- Muted members get no `NEW_MESSAGE` notification. The message still arrives.

**Streaks.**
- A chat's streak is the run of days (Lagos time) on which everyone in it sent something:
  text, media, a sticker or a GIF. Notices don't count.
- It's kept on the conversation (`streak_count`, `streak_day`), so disappearing messages don't
  break it.
- It shows from `STREAK_SHOWS_AT` (3) days, as a flame and count beside the name.
- An hourglass shows when it ends tonight unless both write today. Check-ins have no streak.

**Stickers.**
- Our own set of 24 large emoji (`STICKERS`), sent by key, so a sticker can't carry anything else.
- Never photos of people.

**GIFs: removed for now** (product owner, 2026-12-10). Google shut down the Tenor API on
30 June 2026. The search, the routes, the `GIF` message kind (migration `remove_gifs`) and
`GIF_PROVIDER`/`TENOR_API_KEY` are gone. If GIFs come back, it's a new decision with a new provider,
keeping the rule that the server fetches each GIF so the person receiving it never contacts the
provider.

**Drawing and text on photos.**
- Before sending a photo: draw in five colours, add one line of text and drag it into place, undo.
- The marked-up photo is captured on the phone as a new JPEG and goes through the usual checks.
  The server re-strips metadata as for any photo.

## Consequences

- New columns:
  - `messages.edited_at`, `messages.saved_at`;
  - `conversation_members.muted_until`, `left_at`, `last_sent_day`;
  - `conversations.streak_count`, `streak_day`;
  - `message_opens.replayed_at`.
- New message kind `STICKER`. The `disappear_seconds` check now allows -1.
- New routes:
  - `PATCH /conversations/:id/messages/:messageId` (edit);
  - `PUT …/saved`;
  - `POST /conversations/:id/away`;
  - `POST /conversations/:id/stickers`;
  - `PATCH /conversations/:id/prefs` gains `mute`.
- A view-once item's bytes now live up to `REPLAY_WINDOW_SECONDS` longer after the last look.
- Streaks encourage daily chatting. The owner chose them knowingly; they show only between people
  who both write, and never anywhere public.
- Tests: `snap-chat.e2e`; `rich-chats.e2e` updated for replays; the stranger probe covers the new
  routes.
