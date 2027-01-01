import { Directory, File, Paths } from 'expo-file-system';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE, CLIENT_HEADER_VALUE_NATIVE, type ApiErrorBody, type MediaKind, type MessageView } from '@alarina/shared';
import { api, ApiError, IS_WEB, readPicked, tokenStore } from './api';
import { API_URL } from './config';

/**
 * Chat photos, videos and voice notes (ADR 0052). Files never have a public address: they are
 * uploaded as raw bodies with the session, and fetched the same way into a private cache folder
 * that is emptied when a view-once item closes and whenever the chat screen goes away.
 */

const CLIENT = IS_WEB ? CLIENT_HEADER_VALUE : CLIENT_HEADER_VALUE_NATIVE;
const NETWORK = "We couldn't reach MyAlárinà. Check your connection and try again.";

const folder = () => {
  const d = new Directory(Paths.cache, 'chat-media');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
};

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a' };

export async function uploadMedia(
  conversationId: string,
  kind: MediaKind,
  fileUri: string,
  mime: string,
  opts: { viewOnce: boolean; replyTo?: string | null },
): Promise<MessageView> {
  const token = await tokenStore.get();
  const query = `kind=${kind}&viewOnce=${opts.viewOnce}${opts.replyTo ? `&replyTo=${opts.replyTo}` : ''}`;
  const blob = await readPicked(fileUri, kind, 'That couldn’t be sent. Please try again.');
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1/conversations/${conversationId}/media?${query}`, {
      method: 'POST',
      headers: {
        [CLIENT_HEADER]: CLIENT,
        Accept: 'application/json',
        'Content-Type': mime,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: blob,
      credentials: IS_WEB ? 'include' : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK);
  }
  const data = (await res.json().catch(() => ({}))) as Partial<ApiErrorBody> & MessageView;
  if (!res.ok) throw new ApiError(res.status, data.code, typeof data.message === 'string' ? data.message : 'That couldn’t be sent. Please try again.');
  return data;
}

/**
 * Fetches a message's media into the private cache and returns a local URI to show or play.
 * For a view-once item this is the one look: the server counts it as opened.
 */
export async function fetchMedia(conversationId: string, messageId: string, mime: string): Promise<string> {
  const url = `${API_URL}/api/v1/conversations/${conversationId}/messages/${messageId}/media`;
  // Web: the browser sends the httpOnly session cookie itself.
  if (IS_WEB) return url;
  const token = await tokenStore.get();
  const target = new File(folder(), `${messageId}.${EXT[mime] ?? 'bin'}`);
  if (target.exists) return target.uri;
  try {
    const file = await File.downloadFileAsync(url, target, {
      headers: { [CLIENT_HEADER]: CLIENT, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      idempotent: true,
    });
    return file.uri;
  } catch {
    throw new ApiError(410, 'MEDIA_GONE', 'This has already been opened, or it has expired.');
  }
}

/** Done with a view-once item: tell the server, and delete the local copy. */
export async function finishViewing(conversationId: string, messageId: string, viewOnce: boolean): Promise<void> {
  forget(messageId);
  if (viewOnce) await api(`/conversations/${conversationId}/messages/${messageId}/closed`, { method: 'POST' }).catch(() => undefined);
}

/** Deletes a cached file (or all of them). */
export function forget(messageId?: string) {
  if (IS_WEB) return;
  try {
    const d = folder();
    for (const entry of d.list()) {
      if (entry instanceof File && (!messageId || entry.name.startsWith(messageId))) entry.delete();
    }
  } catch {
    // Nothing cached.
  }
}
