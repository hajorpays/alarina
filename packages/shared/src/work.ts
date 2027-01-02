/** Work, on every profile (ADR 0084): what someone does, in their own words. Never who employs them or what they earn. */

export const WORK_STATUSES = {
  EMPLOYED: 'I have a job',
  BUSINESS_OWNER: 'I run a business',
  SELF_EMPLOYED: 'I work for myself',
  STUDENT: 'I’m studying',
  BETWEEN_JOBS: 'Between jobs',
} as const;
export type WorkStatus = keyof typeof WORK_STATUSES;
export const WORK_STATUS_KEYS = Object.keys(WORK_STATUSES) as WorkStatus[];

export const WORK_TITLE_MAX = 60;

/** The one follow-up for each answer. `required`: the answer needs it. Between jobs asks nothing more. */
export const WORK_TITLE_ASK: Record<WorkStatus, { label: string; example: string; required: boolean } | null> = {
  EMPLOYED: { label: 'What do you do?', example: 'Product designer', required: true },
  BUSINESS_OWNER: { label: 'What kind of business?', example: 'Catering', required: true },
  SELF_EMPLOYED: { label: 'What do you do?', example: 'Photographer', required: true },
  STUDENT: { label: 'What are you studying?', example: 'Law', required: false },
  BETWEEN_JOBS: null,
};

export interface Work {
  status: WorkStatus;
  title: string | null;
}

/** Tidied, or null when it's empty. */
export const cleanWorkTitle = (s: string | null | undefined): string | null => s?.replace(/\s+/g, ' ').trim() || null;

/** Words only: no links, handles, email addresses or phone numbers on a card. */
export function isWorkTitle(s: string): boolean {
  return s.length <= WORK_TITLE_MAX && /^[\p{L}\p{M}0-9 &/,.'’()+-]+$/u.test(s) && /\p{L}{2}/u.test(s) && !/\d[\d\s().-]{4,}\d/.test(s) && !/www\.|\.(com|ng|org|net|io|me)\b/i.test(s);
}

/** Everything that answer needs is there. */
export const workComplete = (status: WorkStatus | null | undefined, title: string | null | undefined): boolean =>
  !!status && (!WORK_TITLE_ASK[status]?.required || !!cleanWorkTitle(title));

/** The one line others see: "Product designer", "Runs a business · Catering", "Studying Law". */
export function workLine(w: Work | null | undefined): string | null {
  if (!w) return null;
  const t = cleanWorkTitle(w.title);
  switch (w.status) {
    case 'EMPLOYED':
      return t;
    case 'BUSINESS_OWNER':
      return t ? `Runs a business · ${t}` : 'Runs a business';
    case 'SELF_EMPLOYED':
      return t ? `Self-employed · ${t}` : 'Self-employed';
    case 'STUDENT':
      return t ? `Studying ${t}` : 'Student';
    case 'BETWEEN_JOBS':
      return 'Between jobs';
  }
}
