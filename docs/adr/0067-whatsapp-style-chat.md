# 0067 — WhatsApp-style chat: messages stay, view once is a choice, no streaks or screenshot notices

- Status: Accepted (product owner, 2026-12-18)
- Supersedes: 0057's after viewing, Save in Chat, replay and streaks; 0052's view once by default
  (always in match chats), 10-second photo, and screenshot notices.
- Keeps: 0052's encrypted, members-only media, replies, reactions, stars, archive, delete for
  me / for everyone and disappearing messages as an option; 0057's edit, mute, stickers and drawing
  on photos; all of 0058 (photos by agreement in match and circle chats, our photo check, reports).

## Context

The owner found the Snapchat behaviours (messages clearing themselves after viewing, saving to keep
them, streaks, announced screenshots) "shady", and asked for chats to work like WhatsApp's instead.
A matchmaking app whose chats quietly erase themselves also sits badly with a product built on
trust and accountable behaviour.

## Decision

**Messages stay.**
- Every chat keeps its messages; disappearing messages are off by default everywhere.
- Anyone in a chat can turn them on (24 hours or 7 days), as before, and everyone sees who did.
- "After viewing" is gone (`DISAPPEAR_OPTIONS` = off, 24 hours, 7 days). Chats that were on it
  are now off; the migration sets `disappear_seconds` to null, and the check refuses -1.

**Photos and videos stay in the chat.**
- The sender may switch on **View once** in the send preview (off by default, in every kind of chat).
- A view-once photo stays open until closed (no 10-second timer); a view-once video plays once.
- Screenshots stay blocked while a view-once item is open, as on WhatsApp.
- One look each: no replay.
- After every recipient has looked, the bytes stay on the server for 5 minutes, never reopenable,
  so a report made straight after seeing something harmful keeps its own copy (0052). The sweep
  then deletes them.

**Gone:**
- Save in Chat (stars remain, as on WhatsApp).
- Streaks.
- Screenshot notices, and the `SCREENSHOT` message kind, with any notices already posted.
- The "left the chat" signal (`POST /conversations/:id/away`).

**Edit:** your own text, within 15 minutes (`EDIT_MESSAGE_MINUTES`), as on WhatsApp. It shows
**Edited**.

## Consequences

- Migration `whatsapp_style_chat`:
  - drops `conversations.streak_count` and `streak_day`, `conversation_members.left_at` and
    `last_sent_day`, `messages.saved_at` and `message_opens.replayed_at`;
  - rebuilds `MessageKind` without `SCREENSHOT`.
- Routes removed: `POST /conversations/:id/screenshot`, `POST /conversations/:id/away`,
  `PUT /conversations/:id/messages/:messageId/saved`.
- `POST /conversations/:id/media` sends view once only with `viewOnce=true`.
- Older app builds still in use call the removed routes and get a quiet 404, which they ignore.
  Media from them stays in the chat unless they ask for view once.
- Older "turned on disappearing messages" notices that held "after viewing" still read sensibly.
- Kept media now lives as long as its chat (the retention in the data inventory). That is the
  same as kept photos in friend chats under 0052.
- Tests: `chat-extras.e2e` (formerly `snap-chat.e2e`) and `rich-chats.e2e` updated; the access
  probe drops the removed route.
