# 0052 — Rich chats: view-once photos and videos, voice notes, replies, reactions, delete, stars

- Status: Accepted (product owner, 2026-12-06). **Partly superseded by 0067** (2026-12-18): photos and videos stay in the chat unless the sender picks view once; no 10-second timer; no screenshot notices.
- Supersedes: 0010's "text only" rule. Refines: 0010 (retention), 0016 (reports and evidence),
  0017 (realtime signals), 0036 (friend chats), 0043 (check-ins), 0046 (verified match chats).

## Context

The product owner asked for chats to work like WhatsApp: photos, videos, voice notes played at
1×, 1.5× or 2×, replies, archive, starring, selecting and deleting chats, and "delete for me" or
"delete for everyone". They then asked for media to be **safe like Snapchat**, with screenshots
reported. They chose WhatsApp's rule for "delete for everyone", with a copy kept for any report.

Photos in a dating chat carry risk: intimate images shared under pressure, then kept or
forwarded. The design keeps the convenience but makes the default the safe choice.

## Decision

**Media kinds.** A message is `TEXT`, `PHOTO`, `VIDEO` or `VOICE`, or a chat event (`SCREENSHOT`,
`TIMER`). Uploads go to `POST /conversations/:id/media?kind=…` as a raw body:
- Photo: JPEG, up to 3 MB, re-checked and stripped of metadata with the profile-photo sanitiser
  (0027).
- Video: MP4 or MOV, up to 16 MB and 60 seconds.
- Voice note: M4A, up to 4 MB and 5 minutes.

Video and audio files are parsed on the server (`conversations/mp4.ts`):
- The structure must be valid.
- The length is read from the file, never taken from the client.
- The tracks must match the kind sent.
- Location and other metadata boxes (`udta`, `meta`, `uuid`) are neutralised.

Media bytes are kept encrypted (AES-256-GCM, the field keys of 0050) in `message_media`. They are
served only to chat members, with `Cache-Control: no-store`, and have no public URL. The app
downloads them into a private cache folder that is emptied when the chat closes.

**View once (Snapchat-like).**
- Photos and videos in a match chat are always view once. In friend chats and check-ins they are
  view once by default, and the sender may choose "Keep in chat".
- Voice notes stay in the chat like text.
- The sender can never reopen a view-once item.
- Each recipient gets one look. The first fetch records it, with a 120-second window so a video
  can load. Closing the viewer, or the window running out, ends the look.
- Once every recipient has looked, the bytes are deleted. Unopened items are deleted after 30
  days.
- While any photo or video is open full screen, the app blocks screenshots and screen recording
  (`expo-screen-capture`). A view-once photo closes itself after 10 seconds; a view-once video
  plays once.

**Screenshots.**
- When the phone reports a screenshot in an open chat, the app tells the server.
- The server posts "X took a screenshot" in the chat for everyone, at most once in 10 seconds
  per person, with a discreet notification.
- iOS cannot block screenshots of ordinary chat screens, only announce them. Android 14+ also
  announces them.

**Delete.**
- "Delete for me" hides messages for you only (`message_hides`).
- "Delete for everyone" works on your own messages within 48 hours. The text and media are wiped,
  reactions and stars are removed, and everyone sees "This message was deleted".
- Chat events can't be deleted for everyone.
- "Delete chat" (`clearedAt`) clears your view and removes it from your list until someone writes
  again. The others keep their copy.

**Reports keep their own evidence.** When someone reports a chat:
- The recent messages are copied as before (0016).
- Up to 10 media items still held are also copied, still encrypted, into `report_media`, with the
  reported item first.
- Opening, expiry or "delete for everyone" later never removes this evidence.
- A safety reviewer sees the media only from a case already opened with a coded purpose, one item
  at a time. Each look is audited (`safety.evidence_media_viewed`).
- Report media is deleted with the rest of the report's content at `retainUntil`, unless a legal
  hold applies.

**Also:**
- **Replies** (`replyToId`) can quote only a message the replier can see in the same chat.
- **Reactions** come from a fixed set (❤️ 😂 😮 😢 🙏 👍), one per person per message, so a
  reaction can't carry text of its own.
- **Stars** are private. `GET /conversations/starred` lists them.
- **Archive and favourites** are per person (`conversation_members`).
- **Disappearing messages** (off, 24 hours or 7 days) apply to everyone in the chat. Anyone in it
  can change them, and a `TIMER` event shows who did. The maintenance sweep deletes messages past
  `expiresAt`.
- **The chat list** puts archived chats and ended check-ins in their own folders, out of the main
  list.
- **Realtime** gains `messages:changed`, which carries only the conversation id, as 0017 requires.

**Unchanged:**
- Only members reach anything in a chat. Matchmakers and admins have no message route.
- Match chats still need a verified ID to send (0046). That now applies to media too.
- Messages aren't end-to-end encrypted, and the app doesn't claim they are.
- Sends aren't audited.

## Consequences

- The messaging consent card now says that photos open once and screenshots are announced.
- The personal data export lists media messages as placeholders. It doesn't include media files:
  view-once items no longer exist once opened, and kept items can be saved from the app.
- Storing media in Postgres suits the pilot's volume. Moving the encrypted bytes to private S3-compatible
  object storage behind the same routes is the scale-up path (CLAUDE.md §7).
- The native app needs a new build: camera, microphone, `expo-audio`, `expo-screen-capture` and
  `expo-clipboard`.
- Not done:
  - Image moderation and malware scanning of uploads. Re-encoding the JPEG and validating the
    MP4 structure lower the risk; a scanning provider remains open.
  - Forwarding.
  - Reactions in check-in notifications.
