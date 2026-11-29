// thumb(): the small preview copy of a photo, made by
// scripts/make-thumbs.mjs (public/images/photos/thumbs/<same path>.webp,
// about 80 KB instead of the full photo). If a preview is missing, the
// full photo is used so nothing breaks.

import { existsSync } from 'node:fs';
import { join } from 'node:path';

const PHOTOS_DIR = join(process.cwd(), 'public', 'images', 'photos');
export function thumb(src: string): string {
  const rel = decodeURIComponent(src).replace(/^\/images\/photos\//, '');
  if (rel === decodeURIComponent(src)) return src;
  const webp = rel.replace(/\.(jpe?g|png|webp)$/i, '.webp');
  return existsSync(join(PHOTOS_DIR, 'thumbs', webp))
    ? '/images/photos/thumbs/' + webp.split('/').map(encodeURIComponent).join('/')
    : src;
}
