export type ShareResult = 'shared' | 'copied' | 'dismissed';

/**
 * Web build: the browser's share sheet where there is one (phones, some laptops), otherwise the
 * message is copied so it can be pasted into WhatsApp or email.
 */
export async function shareMessage(message: string): Promise<ShareResult> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: message });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'dismissed';
      // Not allowed here (e.g. no recent tap): fall through to copying.
    }
  }
  await navigator.clipboard.writeText(message);
  return 'copied';
}
