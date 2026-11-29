// Supabase Storage rejects object keys with non-ASCII letters (e.g. Arabic)
// and characters like # % [ ] { }. Uploads keep the real file name as their
// title elsewhere, so the storage key only needs a safe ASCII version.
export function storageFileName(name: string): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot + 1) : '';
  const clean = (s: string) => s.normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const safeBase = clean(base) || 'file';
  const safeExt = clean(ext);
  return safeExt ? `${safeBase}.${safeExt}` : safeBase;
}
