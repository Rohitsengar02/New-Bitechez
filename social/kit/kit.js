// BiteChez social kit: shared icons + building blocks for posts and reels.
const I = (d, sw = 2.2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  rupee: I('<path d="M6 4h12M6 9h12M14 20 7 13h2a4 4 0 0 0 0-8"/>'),
  chef: I('<path d="M6 14a4 4 0 1 1 2.2-7.4A4 4 0 0 1 16 5a4 4 0 0 1 2 7.5V14"/><path d="M6 14v6h12v-6"/><path d="M6 17h12"/>'),
  box: I('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
  shield: I('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
  heart: I('<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>'),
  chat: I('<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12z"/>'),
  chart: I('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>'),
  bell: I('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
  alert: I('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  tag: I('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
  moon: I('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  phone: I('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>'),
  check: I('<path d="M20 6 9 17l-5-5"/>', 3),
  x: I('<path d="M18 6 6 18M6 6l12 12"/>', 3),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  zap: I('<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>'),
  printer: I('<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>'),
  wifiOff: I('<path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2-1.6M2 8.8A15 15 0 0 1 6.2 6M22 8.8a15 15 0 0 0-11.8-4.2M12 20h.01"/>'),
  qr: I('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'),
  users: I('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 9M22 21a7 7 0 0 0-4-6.3"/>'),
};
// BiteChez "B with fork" mark (white B, fork cut out)
const MARK = (fill = '#fff', cut = '#13a557') => `<svg viewBox="0 0 40 40"><path fill="${fill}" d="M8 5h14.5c6 0 10 3.2 10 8.2 0 3-1.5 5.3-4 6.5 3.4 1.1 5.5 3.8 5.5 7.4 0 5.6-4.4 7.9-10.6 7.9H8z"/><g stroke="${cut}" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M13.5 10v6.5M16.5 10v6.5M19.5 10v6.5M13.5 16.5a3 3 0 0 0 6 0M16.5 19.5V31"/></g><path fill="${cut}" d="M24 10.5c2.6 1 3.6 4 3 7.4l-1.4.6V31h-1.6z"/></svg>`;

const header = (i, n) => `<div class="hd"><div class="brand"><div class="mark">${MARK()}</div>bitechez</div>${n ? `<div class="count"><b>${String(i).padStart(2, '0')}</b> / ${String(n).padStart(2, '0')}</div>` : ''}</div>`;
const headerG = (i, n) => header(i, n).replace(MARK(), MARK('#13a557', '#fff'));
const swipe = (t = 'Swipe') => `<div class="swipe"><span>${t}</span><i></i></div>`;
const phone = (src, style) => `<div class="phone" style="${style}"><img src="../assets/${src}"></div>`;
// crop of a desktop screenshot: x,y,w,h in source px of a 1300px-wide image, shown at width W
const crop = (src, { x, y, w, h, W, sw = 1300, style = '' }) => { const s = W / w; return `<div class="card" style="${style};width:${W + 36}px"><div class="crop" style="width:${W}px;height:${Math.round(h * s)}px"><img src="../assets/${src}" style="width:${Math.round(sw * s)}px;left:${-Math.round(x * s)}px;top:${-Math.round(y * s)}px"></div></div>`; };
const row = (icon, t, s, cls = '') => `<div class="row ${cls}"><div class="ic">${ICON[icon]}</div><div>${t}${s ? `<small>${s}</small>` : ''}</div></div>`;
const chip = (t, s, style, cls = '') => `<div class="chip ${cls}" style="${style}"><span class="dot"></span><div>${t}${s ? `<small>${s}</small>` : ''}</div></div>`;
const orb = (inner, size, style) => `<div class="orb" style="width:${size}px;height:${size}px;${style}">${inner}</div>`;

function renderSlides(post) {
  const q = new URLSearchParams(location.search);
  const only = q.has('s') ? +q.get('s') : null;
  const root = document.getElementById('root');
  post.slides.forEach((sl, k) => {
    if (only !== null && only !== k) return;
    const el = document.createElement('div');
    el.className = 'slide ' + (sl.cls || 'dots');
    el.id = 's' + k;
    el.innerHTML = sl.html;
    root.appendChild(el);
  });
}
