import { z } from 'zod';

const PAGE_ORIGIN = 'https://player.invalid';
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f\\]/;

/** Only HTTPS or a URL relative to this page may reach a Player media element. */
export function isAllowedMediaUrl(value: string): boolean {
  if (!value || value !== value.trim() || UNSAFE_CHARACTERS.test(value) || value.startsWith('//')) return false;
  if (SCHEME.test(value) && !/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value, `${PAGE_ORIGIN}/`);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password &&
      (SCHEME.test(value) || url.origin === PAGE_ORIGIN);
  } catch {
    return false;
  }
}

export const MediaUrlSchema = z.string().refine(isAllowedMediaUrl, {
  message: 'Media URL must be HTTPS or page-relative',
});
