(() => {
'use strict';

/* ---------- 小工具 ---------- */
const $ = s => document.querySelector(s);
const ICON_PLAY = '<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2l10 6-10 6z"/></svg>';
const enc = p => p.split('/').map(encodeURIComponent).join('/'); // 中文、空白檔名都能用
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : null);
const canHover = matchMedia('(hover:hover) and (pointer:fine)').matches;
function el(tag, cls, attrs) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}

/* 相容舊版 projects.json（images 只是字串陣列） */
function normalize(p, i) {
  p.id = String(p.id || ('p' + (i + 1)));
  if (p.type === 'photo') {
    p.images = (p.images || []).map(x => (typeof x === 'string' ? { src: x } : x)).filter(x => x && x.src);
  }
  return p;
}
const thumbOf = im => enc(im.thumb || im.src);
const isPortrait = (w, h) => !!(w && h && h > w);

/* YouTube / Vimeo 連結 → 內嵌播放網址 */
function embedOf(url) {
  url = safeUrl(url);
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id = null, vertical = false;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host.endsWith('youtube.com')) {
    const seg = u.pathname.split('/').filter(Boolean);
    if (seg[0] === 'watch') id = u.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(seg[0])) { id = seg[1]; vertical = seg[0] === 'shorts'; }
  }
  if (id && /^[\w-]{6,}$/.test(id)) {
    return { src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`, label: 'YouTube', url, vertical };
  }
  if (host.endsWith('vimeo.com')) {
    const m = u.pathname.match(/(\d{5,})(?:\/([0-9a-f]+))?/);
    if (m) {
      const h = m[2] || u.searchParams.get('h');
      return { src: `https://player.vimeo.com/video/${m[1]}?autoplay=1&dnt=1${h ? '&h=' + h : ''}`, label: 'Vimeo', url, vertical: false };
    }
  }
  return null;
}

/* ---------- 狀態 ---------- */
const heroSlot = $('#hero'), grid = $('#grid'), msg = $('#msg');
let all = [], filter = 'all';
const byId = id => all.find(p => p.id === id);
const href = (p, i) => '#/w/' + encodeURIComponent(p.id) + (i != null ? '/' + (i + 1) : '');

/* 卡片進場動畫 */
const io = 'IntersectionObserver' in window
  ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px' })
  : null;

/* ---------- 卡片 ---------- */
function makeCard(p, hero) {
  const isVideo = p.type === 'video';
  const card = el('article', 'card' + (hero ? ' hero' : ''));
  const media = el('div', 'media');
  const markPortrait = (w, h) => { if (isPortrait(w, h)) card.classList.add('portrait'); };
  markPortrait(p.w, p.h);

  let cover;
  if (isVideo && !p.poster) {
    // 沒有封面圖：用影片第一個畫面
    cover = el('video');
    cover.muted = true; cover.playsInline = true; cover.preload = 'metadata';
    cover.addEventListener('loadedmetadata', () => markPortrait(cover.videoWidth, cover.videoHeight));
    cover.src = enc(p.video) + '#t=0.001';
  } else {
    const first = isVideo ? { src: p.poster } : p.images[0];
    const w = isVideo ? p.w : first.w, h = isVideo ? p.h : first.h;
    if (!isVideo) markPortrait(w, h);
    const bg = el('img', 'bg', { alt: '', 'aria-hidden': 'true', loading: 'lazy', decoding: 'async' });
    bg.src = thumbOf(first);
    media.append(bg);
    cover = el('img', 'fg', { alt: p.title, decoding: 'async', loading: hero ? 'eager' : 'lazy' });
    if (w && h) { cover.width = w; cover.height = h; }
    cover.addEventListener('load', () => markPortrait(cover.naturalWidth, cover.naturalHeight));
    cover.src = thumbOf(first);
  }
  media.append(cover);

  // 滑鼠移上去：靜音預覽影片
  if (isVideo && canHover) {
    let prev = null;
    card.addEventListener('mouseenter', () => {
      if (!prev) {
        prev = el('video', 'prev');
        prev.muted = true; prev.loop = true; prev.playsInline = true; prev.preload = 'auto';
        prev.src = enc(p.video);
        if (card.classList.contains('portrait')) prev.style.objectFit = 'contain';
        prev.addEventListener('playing', () => card.classList.add('previewing'));
        media.insertBefore(prev, hit);
      }
      prev.play().catch(() => {});
    });
    card.addEventListener('mouseleave', () => {
      if (prev) { prev.pause(); card.classList.remove('previewing'); }
    });
  }

  const hit = el('a', 'hit', { href: href(p), 'aria-label': (isVideo ? '播放 ' : '查看 ') + p.title });
  if (isVideo) { const pl = el('span', 'pl'); pl.innerHTML = ICON_PLAY; hit.append(pl); }
  media.append(hit);

  if (!isVideo && p.images.length > 1) {
    const b = el('span', 'badge'); b.textContent = p.images.length + ' PHOTOS'; media.append(b);
  }

  const cap = el('div', 'cap');
  const tt = el('h3', 'tt'); tt.textContent = p.title;
  const meta = el('div', 'meta');
  if (p.category) { const c = el('span', 'tag'); c.textContent = p.category; meta.append(c); }
  const k = el('span', 'tag'); k.textContent = isVideo ? 'VIDEO' : 'PHOTO'; meta.append(k);
  const emb = isVideo && embedOf(p.youtube);
  if (emb) {
    const a = el('a', 'tag tag-link', { href: emb.url, target: '_blank', rel: 'noopener', 'aria-label': p.title + '：在 ' + emb.label + ' 觀看' });
    a.textContent = emb.label + ' ↗';
    meta.append(a);
  }
  cap.append(tt, meta);
  card.append(media, cap);
  if (p.meta) { const s = el('p', 'sub'); s.textContent = p.meta; card.append(s); }

  if (io) io.observe(card); else card.classList.add('in');
  return card;
}

/* 平面分類第一排：左 = 直式封面（完整），右 = 兩個橫式封面上下疊（完整）
   左右欄寬依封面比例計算，讓兩邊圖片高度對齊。找不到直式或橫式不足兩個時，回傳 null 用原本排法 */
const coverAR = p => { const im = p.images[0]; return im && im.w && im.h ? im.w / im.h : null; };
function photoMosaic(list) {
  const tall = list.find(p => { const a = coverAR(p); return a && a < 1; });
  const wide = list.filter(p => p !== tall && (coverAR(p) || 1.5) >= 1).slice(0, 2);
  if (!tall || wide.length < 2) return null;
  const aL = coverAR(tall), a1 = coverAR(wide[0]) || 1.5, a2 = coverAR(wide[1]) || 1.5;
  const row = el('div', 'mosaic');
  // 欄寬比例：左欄寬 = aL × H；右欄寬 = H ÷ (1/a1 + 1/a2)
  row.style.gridTemplateColumns = `${aL.toFixed(4)}fr ${(1 / (1 / a1 + 1 / a2)).toFixed(4)}fr`;
  const left = makeCard(tall, true); left.classList.add('m-tall');
  left.style.setProperty('--ar', aL.toFixed(4));
  const right = el('div', 'm-stack');
  [[wide[0], a1], [wide[1], a2]].forEach(([p, a]) => {
    const c = makeCard(p, true); c.classList.add('m-wide'); c.style.setProperty('--ar', a.toFixed(4)); right.append(c);
  });
  row.append(left, right);
  heroSlot.append(row);
  // 精算左欄寬度：右欄多了一組標題和間距，要扣掉，兩邊圖片的底部才會對齊
  const k = 1 / a1 + 1 / a2;
  const fit = () => {
    if (getComputedStyle(row).gridTemplateColumns.split(' ').length < 2 && matchMedia('(max-width:720px)').matches) { row.style.gridTemplateColumns = ''; return; }
    const W = row.clientWidth, g = parseFloat(getComputedStyle(row).columnGap) || 0;
    const first = right.firstChild;
    const E = first.getBoundingClientRect().height - first.querySelector('.media').getBoundingClientRect().height
            + (parseFloat(getComputedStyle(right).rowGap) || 0);
    const wL = aL * (k * (W - g) + E) / (1 + aL * k);
    if (wL > 0 && wL < W) row.style.gridTemplateColumns = `${wL.toFixed(1)}px minmax(0,1fr)`;
  };
  requestAnimationFrame(fit);
  if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(fit)).observe(row);
  return [tall, ...wide];
}

function render() {
  const list = all.filter(p => filter === 'all' || p.type === filter);
  heroSlot.replaceChildren();
  grid.replaceChildren();
  msg.hidden = true;
  if (!list.length) {
    say(all.length ? '這個分類目前沒有作品。' : '還沒有作品。把作品資料夾放進 projects/ 之後重新部署即可。');
    return;
  }
  // 主打：全部 = 最前面的平面（左、直式）+ 最前面的動態（右、橫幅）；單一分類只放最前面那個
  const v = list.find(p => p.type === 'video'), ph = list.find(p => p.type === 'photo');
  let featured;
  if (filter === 'all' && v && ph) {
    const row = el('div', 'feat-row');
    const left = makeCard(ph, true); left.classList.add('feat-photo');
    const right = makeCard(v, true); right.classList.add('feat-video');
    row.append(left, right);
    heroSlot.append(row);
    featured = [ph, v];
  } else if (filter === 'photo' && (featured = photoMosaic(list))) {
    // 平面：左邊直式完整呈現，右邊兩個橫式上下疊（見 photoMosaic）
  } else {
    const c = makeCard(list[0], true); c.classList.add('single');
    heroSlot.append(c);
    featured = [list[0]];
  }
  list.filter(p => !featured.includes(p)).forEach(p => grid.append(makeCard(p, false)));
}

function say(t) { msg.textContent = t; msg.hidden = false; }

function skeleton() {
  for (let i = 0; i < 6; i++) {
    const c = el('div', 'card in skel'); c.append(el('div', 'media'), el('div', 'cap')); grid.append(c);
  }
}

document.querySelectorAll('.f').forEach(b => b.addEventListener('click', () => {
  filter = b.dataset.filter;
  document.querySelectorAll('.f').forEach(x => {
    const on = x === b;
    x.classList.toggle('on', on);
    x.setAttribute('aria-pressed', on);
  });
  render();
  const w = $('#work');
  if (w.getBoundingClientRect().top < 0) w.scrollIntoView();
}));

/* ---------- 視窗共用 ---------- */
const proj = $('#proj'), lb = $('#lightbox'), player = $('#player');
const dialogs = [proj, lb, player];
function lockScroll() { document.body.classList.toggle('locked', dialogs.some(d => d.open)); }
function openDlg(d) { if (!d.open) d.showModal(); lockScroll(); }
function closeDlg(d) { if (d.open) d.close(); lockScroll(); }

// 關閉 / Esc 一律交給網址處理，讓「上一頁」也能正常關閉
function goUp() {
  // 從站內點進來的：直接回上一頁（不會在瀏覽紀錄留下重複項目）
  if (history.state && history.state.up) { history.back(); return; }
  const m = parse();
  if (m && m.i != null && byId(m.id)) navigate(href(byId(m.id)), true);
  else navigate('', true);
}
dialogs.forEach(d => {
  d.addEventListener('cancel', e => { e.preventDefault(); goUp(); });
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', goUp));
  d.addEventListener('close', lockScroll);
});

/* ---------- 案子頁（整組照片） ---------- */
let projOpen = null;
function openProject(p) {
  if (projOpen !== p) {
    projOpen = p;
    $('#pjTitle').textContent = p.title;
    $('#pjMeta').textContent = [p.category, p.meta, p.images.length + ' PHOTOS'].filter(Boolean).join('  ·  ');
    const d = $('#pjDesc');
    d.textContent = p.description || ''; d.hidden = !p.description;
    const g = $('#pjGrid'); g.replaceChildren();
    p.images.forEach((im, i) => {
      const a = el('a', 'pj-item', { href: href(p, i), 'aria-label': p.title + ' 第 ' + (i + 1) + ' 張' });
      const img = el('img', '', { alt: '', loading: i < 6 ? 'eager' : 'lazy', decoding: 'async' });
      if (im.w && im.h) { img.width = im.w; img.height = im.h; }
      img.addEventListener('load', () => img.classList.add('ok'));
      img.src = thumbOf(im);
      a.append(img); g.append(a);
    });
    proj.querySelector('.sheet-body').scrollTop = 0;
  }
  openDlg(proj);
}

/* ---------- 燈箱 ---------- */
const lbImg = $('#lbImg'), lbPrev = $('#lbPrev'), lbNext = $('#lbNext'), strip = $('#lbStrip');
let cur = { p: null, i: 0 };
function buildStrip(p) {
  strip.replaceChildren();
  p.images.forEach((im, i) => {
    const b = el('button', '', { type: 'button', 'aria-label': '第 ' + (i + 1) + ' 張' });
    const t = el('img', '', { alt: '', loading: 'lazy' }); t.src = thumbOf(im);
    b.append(t);
    b.addEventListener('click', () => step(i - cur.i));
    strip.append(b);
  });
}
function showImg(p, i) {
  const n = p.images.length;
  i = ((i % n) + n) % n;
  if (cur.p !== p) { cur.p = p; buildStrip(p); }
  cur.i = i;
  const im = p.images[i], full = enc(im.src);
  $('#lbTitle').textContent = p.title;
  $('#lbCount').textContent = String(i + 1).padStart(2, '0') + ' / ' + String(n).padStart(2, '0');
  lbImg.alt = p.title + ' ' + (i + 1);
  // 先放縮圖，原圖載完再換上
  if (im.thumb) { lbImg.src = thumbOf(im); lbImg.classList.add('loading'); }
  const big = new Image();
  big.onload = () => { if (cur.p === p && cur.i === i) { lbImg.src = full; lbImg.classList.remove('loading'); } };
  big.src = full;
  lbPrev.hidden = lbNext.hidden = n < 2;
  [...strip.children].forEach((b, k) => {
    b.classList.toggle('on', k === i);
    if (k === i) b.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  if (n > 1) [i + 1, i - 1].forEach(j => { new Image().src = enc(p.images[(j + n) % n].src); });
}
function step(d) {
  if (!cur.p) return;
  const n = cur.p.images.length, i = ((cur.i + d) % n + n) % n;
  navigate(href(cur.p, i), true);
}
lbPrev.addEventListener('click', () => step(-1));
lbNext.addEventListener('click', () => step(1));
lb.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
});
lb.addEventListener('click', e => { if (e.target.classList.contains('lb-stage')) goUp(); });
let sx = null, sy = null;
lbImg.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
lbImg.addEventListener('touchend', e => {
  if (sx === null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  sx = sy = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  else if (dy > 90) goUp(); // 往下滑關閉
});

/* ---------- 影片播放 ---------- */
const plBox = $('#plBox'), plExt = $('#plExt');
let playing = null;
function openPlayer(p) {
  if (playing !== p) {
    playing = p;
    plBox.replaceChildren();
    $('#plTitle').textContent = p.title;
    const emb = embedOf(p.youtube);
    let vertical = isPortrait(p.w, p.h) || (emb && emb.vertical);
    if (emb) {
      // 有 YouTube / Vimeo 連結：播放平台上的高畫質版本
      const f = el('iframe', '', { src: emb.src, title: p.title, allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: '' });
      plBox.append(f);
      plExt.href = emb.url; plExt.textContent = emb.label + ' ↗'; plExt.hidden = false;
    } else {
      const v = el('video');
      v.controls = true; v.autoplay = true; v.playsInline = true;
      if (p.poster) v.poster = enc(p.poster);
      v.addEventListener('loadedmetadata', () => plBox.classList.toggle('v', isPortrait(v.videoWidth, v.videoHeight)));
      v.src = enc(p.video);
      plBox.append(v);
      plExt.hidden = true;
    }
    plBox.classList.toggle('v', !!vertical);
  }
  openDlg(player);
}
player.addEventListener('close', () => { playing = null; plBox.replaceChildren(); });

/* ---------- 網址路由：#/w/<案子>[/<第幾張>] ---------- */
function parse() {
  const m = location.hash.match(/^#\/w\/([^/]+)(?:\/(\d+))?$/);
  if (!m) return null;
  return { id: decodeURIComponent(m[1]), i: m[2] ? Math.max(0, parseInt(m[2], 10) - 1) : null };
}
function navigate(h, replace) {
  const url = h || (location.pathname + location.search);
  if (replace) history.replaceState(history.state, '', url); else history.pushState({ up: true }, '', url);
  route();
}
function route() {
  const m = parse(), p = m && byId(m.id);
  if (!p) {
    dialogs.forEach(closeDlg);
    projOpen = null; cur.p = null;
    return;
  }
  if (p.type === 'video') {
    closeDlg(lb); closeDlg(proj); projOpen = null;
    openPlayer(p);
    return;
  }
  closeDlg(player);
  openProject(p);
  if (m.i != null) { openDlg(lb); showImg(p, m.i); lb.focus(); }
  else { closeDlg(lb); cur.p = null; }
}
window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);

// 卡片與照片連結：用 pushState，這樣手機「返回」會關掉視窗而不是離開網站
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#/w/"]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  const fromLb = lb.open;
  navigate(a.getAttribute('href'), fromLb);
});
document.querySelectorAll('[data-home]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  navigate('', true);
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}));

/* ---------- 載入 ---------- */
$('#yr').textContent = new Date().getFullYear();
skeleton();
fetch('projects.json', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => {
    all = (d.projects || []).map(normalize).filter(p => p.type === 'video' ? p.video : p.images && p.images.length);
    const cnt = { all: all.length, photo: all.filter(p => p.type === 'photo').length, video: all.filter(p => p.type === 'video').length };
    document.querySelectorAll('[data-count]').forEach(s => { s.textContent = cnt[s.dataset.count] || ''; });
    render();
    route();
  })
  .catch(() => {
    grid.replaceChildren();
    say('讀不到 projects.json。本機預覽請先執行 python build.py，再用 python -m http.server 開啟，不要直接點開 index.html。');
  });
})();
