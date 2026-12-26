export const thumbUrl = (id, size = 1000) => `https://drive.google.com/thumbnail?id=${id}&sz=w${size}`;
export const fallbackUrl = (id, size = 1000) => `https://lh3.googleusercontent.com/d/${id}=w${size}`;
export const cleanTitle = (name = '') => String(name).replace(/\.[a-z0-9]{2,5}$/i, '').trim() || 'Untitled photo';

const PRIVATE_MSG = "Folder is private or not found. In Google Drive, set General Access to 'Anyone with the link → Viewer'.";

export async function fetchDrivePhotos(folderId, apiKey, { signal } = {}) {
  const key = (apiKey || import.meta.env?.VITE_GOOGLE_API_KEY || '').trim();
  if (!key) throw new Error('Missing Google API key. Add VITE_GOOGLE_API_KEY (see README) and rebuild.');
  const files = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`,
      fields: 'nextPageToken, files(id, name, description, createdTime, imageMediaMetadata(width, height))',
      orderBy: 'createdTime desc', pageSize: '100', key,
    });
    if (pageToken) params.set('pageToken', pageToken);
    let res;
    try { res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { signal }); }
    catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Network error while loading the folder. Check your connection and try again.'); }
    if (!res.ok) {
      if (res.status === 403 || res.status === 404) throw new Error(PRIVATE_MSG);
      if (res.status === 400) throw new Error(PRIVATE_MSG);
      throw new Error(`Google Drive returned an error (${res.status}). ${PRIVATE_MSG}`);
    }
    const data = await res.json();
    for (const f of data.files || []) files.push({
      id: f.id, name: f.name, title: cleanTitle(f.name),
      description: f.description || '', createdTime: f.createdTime || '',
      width: f.imageMediaMetadata?.width, height: f.imageMediaMetadata?.height,
      // Primary CDN URLs (aliases src/imageUrl kept in sync — never a placeholder)
      thumb: thumbUrl(f.id, 1000), src: thumbUrl(f.id, 1000), imageUrl: thumbUrl(f.id, 1000),
      large: thumbUrl(f.id, 2000), largeSrc: thumbUrl(f.id, 2000), imageUrlLarge: thumbUrl(f.id, 2000),
      fallback: fallbackUrl(f.id, 1000), fallbackSrc: fallbackUrl(f.id, 1000),
      fallbackLarge: fallbackUrl(f.id, 2000),
      driveUrl: `https://drive.google.com/file/d/${f.id}/view`,
    });
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  if (!files.length) throw new Error('No images found in this folder yet.');
  return files;
}
