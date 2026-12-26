import './style.css';
import { wrap, relative, pose } from './layout.js';
import { parseDriveFolderLink } from './utils/parseDriveLink.js';
import { fetchDrivePhotos, cleanTitle } from './services/googleDrivePhotos.js';

const $ = (s) => document.querySelector(s);
const stage = $('#collection'), orbit = $('#orbit'), buttons = [...document.querySelectorAll('[data-view]')];
const counter = $('#counter'), capTitle = $('#captionTitle'), capPlace = $('#captionPlace'), capDate = $('#captionDate');
const capSource = $('#captionSource'), capCount = $('#captionCount');
const driveForm = $('#driveForm'), driveInput = $('#driveInput'), copyBtn = $('#copyBtn'), previewBtn = $('#previewBtn'), statusEl = $('#driveStatus');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY || '';
const DEFAULT_FOLDER = import.meta.env.VITE_DEFAULT_DRIVE_FOLDER_ID || '';

let photos = [], cards = [], states = [], centers = [];
let view = 'flat', position = 0, targetPosition = 0, width = 0, height = 0, centerY = 0, fullHeight = 0;
let pointer = null, drag = null, frame = 0, lastTime = 0, active = -1, currentFolderId = null, loadToken = 0;
let lbIndex = 0, lbOpen = false, lastFocus = null;

const samplePhotos = () => Array.from({ length: 24 }, (_, i) => {
  const n = String(i + 1).padStart(2, '0');
  const src = `${import.meta.env.BASE_URL}placeholders/photo-${n}.svg`;
  return { id: `sample-${n}`, name: `Photo ${n}`, title: `Photo ${n}`, thumb: src, src, imageUrl: src, large: src, largeSrc: src, imageUrlLarge: src, fallback: src, fallbackSrc: src, fallbackLarge: src, driveUrl: '', createdTime: '', sample: true };
});

function imgWithFallback(photo, sizeKey, fallbackKey, alt) {
  const img = document.createElement('img');
  const primary = photo[sizeKey] || photo.src || photo.imageUrl;
  const fallback = photo[fallbackKey] || photo.fallbackSrc;
  // MUST be set before src: Google's thumbnail CDN 403s requests carrying a
  // localhost/Netlify Referer. no-referrer fixes both primary + lh3 fallback.
  img.referrerPolicy = 'no-referrer';
  img.setAttribute('referrerpolicy', 'no-referrer');
  img.alt = alt; img.draggable = false; img.decoding = 'async'; img.loading = 'lazy';
  // Handler attached BEFORE src so a fast/cached error can't be missed.
  img.onerror = () => {
    if (fallback && img.src !== fallback && !img.dataset.fb) { img.dataset.fb = '1'; img.src = fallback; }
    else if (!img.dataset.ph) {
      img.dataset.ph = '1';
      console.warn('[Photo Ring] Drive image failed (primary + lh3 fallback):', photo.id, photo.name);
      img.src = `${import.meta.env.BASE_URL}placeholders/photo-01.svg`;
    }
  };
  img.src = primary;
  if (photo.sample) img.dataset.sample = '1'; else img.dataset.driveId = photo.id || '';
  return img;
}

function buildCards(list) {
  photos = list; orbit.innerHTML = ''; cards = []; states = list.map(() => null); centers = [];
  list.forEach((p, i) => {
    const fig = document.createElement('figure');
    fig.className = 'work'; fig.setAttribute('role', 'listitem'); fig.dataset.index = i;
    fig.title = p.title; fig.setAttribute('aria-label', p.title);
    const stack = document.createElement('span'); stack.className = 'photo-stack'; stack.setAttribute('aria-hidden', 'true');
    // Stack ghosts: neighbouring photos behind the front card (template effect)
    for (let d = 5; d >= 1; d--) {
      const sp = list[wrap(i + d * 2, list.length)];
      if (!sp || sp.id === p.id) continue;
      const si = imgWithFallback(sp, 'thumb', 'fallback', ''); si.className = 'stack-photo'; si.style.setProperty('--stack-depth', d); stack.appendChild(si);
    }
    const front = imgWithFallback(p, 'thumb', 'fallback', p.title); front.className = 'photo-front'; front.width = 900; front.height = 1200;
    fig.append(stack, front); orbit.appendChild(fig); cards.push(fig);
  });
  // Preserve browsing position across reloads of photos/views where possible
  if (Math.abs(targetPosition) >= list.length) { targetPosition = 0; position = 0; }
  active = -1; capSource.textContent = currentFolderId ? 'Google Drive' : 'Sample photos';
  capCount.textContent = currentFolderId ? `${list.length} photos` : 'Placeholder preview — paste a Drive folder link above';
  resize();
}

function fmtDate(p) {
  if (p.sample) return 'Sample';
  if (!p.createdTime) return '';
  try { return new Date(p.createdTime).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); } catch { return ''; }
}

function render(instant = false, elapsed = 16.67) {
  const count = cards.length; if (!count) return false;
  const immediate = instant || reducedMotion.matches;
  const rotationEase = immediate ? 1 : 1 - Math.exp(-elapsed / 95);
  const layoutEase = immediate ? 1 : 1 - Math.exp(-elapsed / 135);
  position += (targetPosition - position) * rotationEase;
  let moving = Math.abs(targetPosition - position) > 0.0001;
  const current = wrap(Math.round(position), count);
  if (current !== active) {
    active = current;
    counter.textContent = `${String(current + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')}`;
    counter.setAttribute('aria-label', `Photo ${current + 1} of ${count}`);
    const p = photos[current];
    capTitle.textContent = p.title; capPlace.textContent = p.description || (p.sample ? 'Placeholders' : 'Google Drive'); capDate.textContent = fmtDate(p);
  }
  cards.forEach((card, index) => {
    const distance = relative(index, position, count);
    const next = pose(view, distance, width, height);
    next.y += centerY - fullHeight / 2;
    if (next.opacity <= 0) { card.style.visibility = 'hidden'; card.setAttribute('aria-hidden', 'true'); states[index] = null; centers[index] = null; return; }
    if (pointer && !drag && !reducedMotion.matches && (view === 'flat' || view === 'ring')) {
      const dx = width / 2 + next.x - pointer.x, dy = fullHeight / 2 + next.y - pointer.y, length = Math.hypot(dx, dy), reach = Math.min(width, height) * 0.20;
      if (length > 0.1 && length < reach) { const f = Math.pow(1 - length / reach, 2) * reach * 0.24; next.x += dx / length * f; next.y += dy / length * f; }
    }
    let cur = states[index]; if (!cur) cur = states[index] = { ...next, opacity: immediate ? next.opacity : 0 };
    for (const k of ['x', 'y', 'size', 'tilt', 'opacity']) { cur[k] += (next[k] - cur[k]) * layoutEase; moving ||= Math.abs(next[k] - cur[k]) > (k === 'opacity' ? 0.002 : 0.03); }
    card.style.visibility = 'visible'; card.removeAttribute('aria-hidden');
    card.style.opacity = cur.opacity.toFixed(3); card.style.zIndex = String(Math.round((next.depth + 10) * 100));
    card.style.width = '180px';
    card.style.transform = `translate(-50%, -50%) translate3d(${cur.x.toFixed(3)}px, ${cur.y.toFixed(3)}px, 0) perspective(900px) rotateY(${cur.tilt.toFixed(2)}deg) scale(${(cur.size / 180).toFixed(5)})`;
    centers[index] = { x: width / 2 + cur.x, y: fullHeight / 2 + cur.y, w: cur.size, h: cur.size * 4 / 3, opacity: cur.opacity, depth: next.depth };
  });
  return moving;
}
function animate(now) {
  const elapsed = lastTime ? Math.min(now - lastTime, 50) : 16.67; lastTime = now;
  if (render(false, elapsed)) frame = requestAnimationFrame(animate);
  else { frame = 0; lastTime = 0; const count = cards.length || 1; if (Math.abs(position) > count * 10) { const laps = Math.floor(position / count) * count; position -= laps; targetPosition -= laps; } }
}
function wake() { if (!frame) frame = requestAnimationFrame(animate); }
function resize() {
  const bounds = stage.getBoundingClientRect();
  const top = document.querySelector('.header').getBoundingClientRect().bottom + 15;
  const bottom = bounds.height - document.querySelector('.footer').getBoundingClientRect().top + 15;
  width = bounds.width; fullHeight = bounds.height; height = Math.max(160, bounds.height - top - bottom); centerY = top + height / 2;
  render(true); wake();
}
function switchView(nextView) {
  if (!buttons.some(b => b.dataset.view === nextView)) return;
  view = nextView; stage.dataset.view = view; pointer = null; // position/targetPosition preserved
  buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view))); wake();
}
buttons.forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));

stage.addEventListener('wheel', (e) => {
  if (e.ctrlKey || lbOpen) return; e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1;
  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  targetPosition += Math.max(-180, Math.min(180, delta * unit)) * 0.006; pointer = null; wake();
}, { passive: false });

stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: targetPosition, t: Date.now() };
  try { stage.setPointerCapture(e.pointerId); } catch {} pointer = null;
});
stage.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    targetPosition = drag.start + (-dx + (view === 'gallery' ? 0 : dy)) / Math.max(65, Math.min(width, height) * 0.14);
  } else if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
  wake();
});
function stopDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y), dt = Date.now() - drag.t;
  drag = null; pointer = null;
  try { if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId); } catch {}
  if (moved < 7 && dt < 500) { const idx = hitTest(e.clientX, e.clientY); if (idx >= 0) openLightbox(idx); }
  wake();
}
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => stage.addEventListener(t, stopDrag));
stage.addEventListener('pointerleave', () => { pointer = null; wake(); });

function hitTest(clientX, clientY) {
  const r = stage.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top;
  let best = -1, bestZ = -Infinity;
  centers.forEach((c, i) => { if (!c || c.opacity < 0.4) return; if (Math.abs(x - c.x) <= c.w / 2 && Math.abs(y - c.y) <= c.h / 2 && c.depth > bestZ) { bestZ = c.depth; best = i; } });
  return best;
}

// ---- Lightbox ----
const lb = $('#lightbox'), lbImg = $('#lbImg');
function showLb() {
  const p = photos[wrap(lbIndex, photos.length)]; if (!p) return; lbIndex = wrap(lbIndex, photos.length);
  lbImg.referrerPolicy = 'no-referrer'; lbImg.setAttribute('referrerpolicy', 'no-referrer');
  delete lbImg.dataset.fb; delete lbImg.dataset.ph;
  lbImg.onerror = () => {
    const fb = p.fallbackLarge || p.fallbackSrc;
    if (fb && !lbImg.dataset.fb) { lbImg.dataset.fb = '1'; lbImg.src = fb; }
    else if (!lbImg.dataset.ph) { lbImg.dataset.ph = '1'; console.warn('[Photo Ring] Lightbox image failed:', p.id, p.name); lbImg.src = `${import.meta.env.BASE_URL}placeholders/photo-01.svg`; }
  };
  lbImg.alt = p.title;
  lbImg.src = p.large || p.largeSrc || p.imageUrlLarge;
  $('#lbTitle').textContent = p.title;
  $('#lbMeta').textContent = [fmtDate(p), p.description].filter(Boolean).join(' · ');
  const link = $('#lbDrive'); if (p.driveUrl) { link.href = p.driveUrl; link.hidden = false; } else link.hidden = true;
  $('#lbCounter').textContent = `${lbIndex + 1} / ${photos.length}`;
}
function openLightbox(i) { lbIndex = i; lbOpen = true; lastFocus = document.activeElement; lb.hidden = false; showLb(); $('#lbClose').focus(); }
function closeLightbox() { lbOpen = false; lb.hidden = true; lbImg.src = ''; if (lastFocus) lastFocus.focus?.(); }
const nav = (d) => { lbIndex = wrap(lbIndex + d, photos.length); showLb(); };
$('#lbClose').addEventListener('click', closeLightbox);
$('#lbPrev').addEventListener('click', e => { e.stopPropagation(); nav(-1); });
$('#lbNext').addEventListener('click', e => { e.stopPropagation(); nav(1); });
// Tap (or click) anywhere except nav/close/link closes; a swipe must not also close.
let lbSwipedAt = 0;
lb.addEventListener('click', (e) => {
  if (e.target.closest('button, a')) return;
  if (Date.now() - lbSwipedAt < 350) return;
  closeLightbox();
});
let touchStart = null;
lb.addEventListener('touchstart', e => { const t = e.touches[0]; touchStart = { x: t.clientX, y: t.clientY }; }, { passive: true });
lb.addEventListener('touchend', e => {
  if (!touchStart) return;
  const t = e.changedTouches[0], dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
  touchStart = null;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { lbSwipedAt = Date.now(); nav(dx < 0 ? 1 : -1); }
  else if (Math.hypot(dx, dy) < 10 && !e.target.closest('button, a')) { lbSwipedAt = Date.now(); closeLightbox(); }
}, { passive: true });

document.addEventListener('keydown', (e) => {
  if (lbOpen) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') nav(1); else if (e.key === 'ArrowLeft') nav(-1);
    return;
  }
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  // Don't hijack arrows while typing in the input
  if (e.target === driveInput) return;
  const forward = ['ArrowRight', 'ArrowDown'].includes(e.key), backward = ['ArrowLeft', 'ArrowUp'].includes(e.key);
  if (forward || backward) {
    e.preventDefault();
    if (e.target.closest?.('.views')) { const idx = buttons.findIndex(b => b.dataset.view === view); const btn = buttons[wrap(idx + (forward ? 1 : -1), buttons.length)]; switchView(btn.dataset.view); btn.focus(); }
    else { targetPosition = Math.round(targetPosition) + (forward ? 1 : -1); pointer = null; wake(); }
  } else if (e.key === 'Home') { e.preventDefault(); const c = cards.length || 1; targetPosition = Math.round(position / c) * c; pointer = null; wake(); }
});
reducedMotion.addEventListener?.('change', () => { render(true); wake(); });
addEventListener('resize', resize);
// Mobile address-bar show/hide changes the visual viewport without a window resize on some browsers.
visualViewport?.addEventListener('resize', resize);

// ---- Drive loading ----
function setStatus(msg, isError = true) { statusEl.textContent = msg; statusEl.style.color = isError ? '#8a1f1f' : '#2e5b2e'; }
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200); }

async function loadFolder(folderId) {
  const token = ++loadToken;
  previewBtn.disabled = true; setStatus('Loading photos from Google Drive…', false);
  try {
    const list = await fetchDrivePhotos(folderId, API_KEY);
    if (token !== loadToken) return;
    currentFolderId = folderId;
    const url = new URL(location.href); url.searchParams.set('folder', folderId);
    history.replaceState({}, '', url);
    copyBtn.hidden = false; setStatus(`Loaded ${list.length} photo${list.length === 1 ? '' : 's'} from Drive.`, false);
    buildCards(list);
  } catch (err) {
    if (token !== loadToken) return;
    setStatus(err.message || 'Could not load that folder.');
  } finally { if (token === loadToken) previewBtn.disabled = false; }
}
driveForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const parsed = parseDriveFolderLink(driveInput.value);
  if (!parsed.ok) { setStatus(parsed.error); driveInput.focus(); return; }
  setStatus('', false); loadFolder(parsed.folderId);
});
copyBtn.addEventListener('click', async () => {
  const url = new URL(location.href); if (currentFolderId) url.searchParams.set('folder', currentFolderId);
  try { await navigator.clipboard.writeText(url.href); toast('Shareable link copied'); }
  catch { driveInput.value = url.href; toast('Link ready — copy it from the address bar'); }
});

// ---- Init: ?folder= > env default > samples ----
buildCards(samplePhotos());
const qFolder = new URLSearchParams(location.search).get('folder')?.trim();
const initial = qFolder || (DEFAULT_FOLDER && /^[A-Za-z0-9_-]{10,}$/.test(DEFAULT_FOLDER.trim()) ? DEFAULT_FOLDER.trim() : '');
if (initial) { driveInput.value = `https://drive.google.com/drive/folders/${initial}`; loadFolder(initial); }
resize();
