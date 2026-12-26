const ID = '[A-Za-z0-9_-]{10,}';
const PATTERNS = [
  new RegExp(`/folders/(${ID})`),
  new RegExp(`[?&]id=(${ID})`),
  new RegExp(`/drive/(?:u/\\d+/)?folders/(${ID})`),
];
export function parseDriveFolderLink(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, error: 'Paste a Google Drive folder link first.' };
  if (/\/file\/d\//i.test(raw) || /\/file\/\d+\//i.test(raw))
    return { ok: false, error: 'That looks like a single-file link. Paste the folder link instead — open the folder in Drive and copy its URL.' };
  // Raw folder ID
  if (new RegExp(`^${ID}$`).test(raw)) return { ok: true, folderId: raw };
  let urlCandidate = raw;
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (!/drive\.google\.com/i.test(u.hostname))
      return { ok: false, error: 'Please paste a Google Drive folder link (drive.google.com/…/folders/…).' };
    urlCandidate = u.href;
  } catch { return { ok: false, error: 'That doesn’t look like a valid URL. Paste a Google Drive folder link.' }; }
  for (const re of PATTERNS) {
    const m = urlCandidate.match(re);
    if (m) return { ok: true, folderId: m[1] };
  }
  if (/\/file\//i.test(urlCandidate))
    return { ok: false, error: 'That looks like a single-file link. Paste the folder link instead.' };
  return { ok: false, error: 'Couldn’t find a folder ID in that link. Copy the folder URL from Drive and try again.' };
}
export default parseDriveFolderLink;
