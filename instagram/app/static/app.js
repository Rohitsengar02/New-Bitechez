/* BiteChez Instagram dashboard. Plain JS, no build step. Every value from Instagram is escaped before it is shown. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const main = $('#main');
  let S = null; // last /api/state
  let tab = 'home';
  let timer = null;
  const draft = { kind: 'photo', files: [], caption: '', when: '' };
  let inboxSel = null;
  let postSel = null;

  async function api(path, opts = {}) {
    const o = { method: opts.method || 'GET', headers: { 'x-ig': '1' }, credentials: 'same-origin' };
    if (opts.body instanceof FormData) o.body = opts.body;
    else if (opts.body !== undefined) { o.body = JSON.stringify(opts.body); o.headers['content-type'] = 'application/json'; }
    const r = await fetch(path, o);
    if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error('Sign in first.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Something went wrong.');
    return data;
  }

  function toast(msg, bad) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast on' + (bad ? ' bad' : '');
    clearTimeout(t._h); t._h = setTimeout(() => (t.className = 'toast'), 3200);
  }
  const fail = (e) => toast(e.message || String(e), true);

  async function busy(btn, fn) {
    const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>';
    try { return await fn(); } catch (e) { fail(e); } finally { btn.disabled = false; btn.innerHTML = html; }
  }

  const ago = (v) => {
    const t = typeof v === 'number' ? v * 1000 : Date.parse(v);
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h';
    return Math.floor(s / 86400) + 'd';
  };
  const fmt = (sec) => new Date(sec * 1000).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  // ---------- auth ----------
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; clearInterval(timer); setTimeout(() => $('#loginPass').focus(), 50); }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginErr').textContent = '';
    try { await api('/api/login', { method: 'POST', body: { password: $('#loginPass').value } }); $('#loginPass').value = ''; boot(); }
    catch (err) { $('#loginErr').textContent = err.message; }
  });
  $('#logoutBtn').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); showLogin(); });

  // ---------- nav ----------
  $$('.side a').forEach((a) => a.addEventListener('click', () => go(a.dataset.tab)));
  function go(t) {
    tab = t; $$('.side a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t));
    history.replaceState(null, '', '#' + t); render(); window.scrollTo(0, 0);
  }

  async function refresh() {
    try { S = await api('/api/state'); } catch { return; }
    const st = S.account.status;
    clearInterval(timer);
    timer = setInterval(refreshQuiet, ['connecting', 'need_code'].includes(st) ? 3000 : 30000);
  }
  async function refreshQuiet() {
    const before = S && S.account.status;
    await refresh();
    if (S && S.account.status !== before && ['home', 'settings'].includes(tab)) render();
  }

  async function boot() {
    try { await refresh(); } catch { return; }
    if (!S) return;
    $('#login').hidden = true; $('#app').hidden = false;
    const h = location.hash.slice(1);
    go(['home', 'post', 'inbox', 'comments', 'auto', 'settings'].includes(h) ? h : 'home');
  }

  function render() {
    if (!S) return;
    main.style.animation = 'none'; void main.offsetWidth; main.style.animation = '';
    ({ home, post, inbox, comments, auto, settings })[tab]();
  }

  const connected = () => S.account.status === 'connected';
  const needConnect = () => `<div class="card"><h2>Instagram is not connected</h2><p class="muted">Connect the account first, under Settings.</p><button class="btn primary" data-go="settings">Connect Instagram</button></div>`;
  const wireGo = () => $$('[data-go]', main).forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

  function statusPill() {
    const a = S.account;
    const map = { connected: ['ok', 'Connected'], connecting: ['warn', 'Connecting'], need_code: ['warn', 'Code needed'], need_2fa: ['warn', 'Code needed'], expired: ['bad', 'Signed out'], error: ['bad', 'Not connected'], disconnected: ['', 'Not connected'] };
    const [c, t] = map[a.status] || ['', a.status];
    return `<span class="pill ${c}">${t}</span>`;
  }

  // ---------- home ----------
  async function home() {
    const a = S.account, p = a.profile || {};
    const u = S.usage;
    const meter = (k, label) => {
      const pct = u[k].cap ? Math.min(100, (u[k].used / u[k].cap) * 100) : 100;
      return `<div class="card stat"><span>${label} today</span><b>${u[k].used}<small class="muted" style="font-size:14px"> / ${u[k].cap}</small></b><div class="meter"><i class="${pct > 80 ? 'hot' : ''}" style="width:${pct}%"></i></div></div>`;
    };
    const s = S.settings;
    main.innerHTML = `
      <div class="grid" style="gap:16px">
        ${a.paused_until ? `<div class="notice">Instagram asked to slow down, so automatic actions are paused until ${fmt(a.paused_until)}.</div>` : ''}
        <div class="grid g2">
          <div class="card">
            <h2>Account ${statusPill()}</h2>
            ${connected() ? `<div class="profile">${p.pic ? `<img class="avatar" src="${esc(p.pic)}" alt="" referrerpolicy="no-referrer">` : `<div class="avatar">${esc((p.username || '?')[0].toUpperCase())}</div>`}
              <div class="grow"><b style="font-size:17px">@${esc(p.username || a.username)}</b><div class="muted sm">${esc(p.full_name || '')}</div>
              <div class="row sm" style="margin-top:6px;gap:14px"><span><b>${p.posts ?? '-'}</b> posts</span><span><b>${p.followers ?? '-'}</b> followers</span><span><b>${p.following ?? '-'}</b> following</span></div></div></div>`
              : `<p class="muted">${esc(a.message || 'Connect your Instagram account to start.')}</p><button class="btn primary" data-go="settings">Connect Instagram</button>`}
          </div>
          <div class="card">
            <h2>Automation</h2>
            <div class="list">
              <div class="item"><div class="grow"><b>Comment replies</b><div class="muted sm">Answers new comments that match your rules</div></div><span class="pill ${s.auto_comments ? 'ok' : ''}">${s.auto_comments ? 'On' : 'Off'}</span></div>
              <div class="item"><div class="grow"><b>DM replies</b><div class="muted sm">Answers new DMs that match your rules</div></div><span class="pill ${s.auto_dms ? 'ok' : ''}">${s.auto_dms ? 'On' : 'Off'}</span></div>
              <div class="item"><div class="grow muted sm">Active ${s.active_from}:00 to ${s.active_to}:00 (${esc(S.tz)}). ${S.active_now ? 'Running now.' : 'Resting now.'}${S.worker.next_poll ? ' Next check ' + fmt(S.worker.next_poll) + '.' : ''}</div><button class="btn sm" data-go="auto">Rules</button></div>
            </div>
          </div>
        </div>
        <div class="grid g4">${meter('post', 'Posts')}${meter('story', 'Stories')}${meter('comment', 'Comment replies')}${meter('dm', 'DMs')}</div>
        <div class="grid g2">
          <div class="card"><h2>Coming up <button class="btn sm" data-go="post">New post</button></h2><div class="list" id="hQueue"><div class="empty"><span class="spin"></span></div></div></div>
          <div class="card"><h2>Activity</h2><div class="list" id="hLog"><div class="empty"><span class="spin"></span></div></div></div>
        </div>
      </div>`;
    wireGo();
    const [q, log] = await Promise.all([api('/api/queue').catch(() => []), api('/api/log?limit=12').catch(() => [])]);
    const up = q.filter((x) => x.status === 'queued' || x.status === 'posting').slice(0, 6);
    $('#hQueue').innerHTML = up.length ? up.map(queueItem).join('') : '<div class="empty">Nothing scheduled.</div>';
    $('#hLog').innerHTML = log.length ? log.map((l) => `<div class="item"><span class="dot ${l.ok ? '' : 'bad'}"></span><div class="grow sm">${esc(l.detail)}</div><span class="t">${ago(l.at)}</span></div>`).join('') : '<div class="empty">No activity yet.</div>';
  }

  const kindName = { photo: 'Photo', album: 'Carousel', reel: 'Reel', story: 'Story' };
  function queueItem(x) {
    const pill = { queued: ['warn', 'Scheduled'], posting: ['warn', 'Posting'], done: ['ok', 'Posted'], failed: ['bad', 'Failed'], cancelled: ['', 'Cancelled'] }[x.status];
    return `<div class="item"><div class="grow"><b>${kindName[x.kind]}</b> <span class="pill ${pill[0]}">${pill[1]}</span>
      <div class="sm" style="margin-top:3px">${esc((x.caption || '').slice(0, 90)) || '<span class="muted">No caption</span>'}</div>
      ${x.error ? `<div class="sm" style="color:var(--red)">${esc(x.error)}</div>` : ''}
      ${x.code ? `<a class="sm" href="https://www.instagram.com/p/${esc(x.code)}/" target="_blank" rel="noopener">Open on Instagram</a>` : ''}</div>
      <div style="text-align:right"><div class="t">${fmt(x.run_at)}</div>
      ${x.status === 'queued' ? `<button class="btn sm ghost danger" data-cancel="${x.id}">Cancel</button>` : ''}
      ${['failed', 'cancelled'].includes(x.status) ? `<button class="btn sm ghost" data-retry="${x.id}">Retry</button>` : ''}</div></div>`;
  }

  // ---------- post ----------
  function post() {
    main.innerHTML = `
      <div class="grid g2" style="align-items:start">
        <div class="card">
          <div class="seg" id="kind">${Object.entries(kindName).map(([k, v]) => `<button data-k="${k}" class="${draft.kind === k ? 'on' : ''}">${v}</button>`).join('')}</div>
          <label>Photos or video</label>
          <div class="drop" id="drop"><b>Drop files here</b><div class="muted sm">or tap to choose. JPG, PNG, WebP or MP4. Photos are cropped to Instagram's 4:5 limit.</div><input type="file" id="file" multiple accept="image/*,video/mp4,video/quicktime" hidden></div>
          <div class="thumbs" id="thumbs"></div>
          <div id="capWrap"><label>Caption</label>
          <textarea id="caption" rows="7" maxlength="2200" placeholder="Write the caption. The first line is all most people see.">${esc(draft.caption)}</textarea>
          <div class="row" style="margin-top:8px"><button class="btn sm" id="humanize">Clean up wording</button><button class="btn sm" id="check">Check caption</button><span class="grow"></span><span class="muted sm" id="count"></span></div>
          <div class="checks" id="checks"></div></div>
          <label>When</label>
          <div class="row"><input type="datetime-local" id="when" class="grow" value="${esc(draft.when)}"><span class="muted sm">Empty = post now</span></div>
          <div class="row" style="margin-top:16px"><button class="btn primary grow" id="queueBtn">${draft.when ? 'Schedule' : 'Post now'}</button></div>
          ${connected() ? '' : '<p class="err">Instagram is not connected yet. You can still schedule; it posts once connected.</p>'}
        </div>
        <div class="grid">
          <div class="card"><h2>Preview</h2><div class="phone"><div class="ph-head"><div class="avatar">${esc(((S.account.profile || {}).username || 'b')[0].toUpperCase())}</div>${esc((S.account.profile || {}).username || 'your_account')}</div><div class="ph-img" id="phImg">No photo yet</div><div class="ph-cap" id="phCap"></div></div></div>
          <div class="card"><h2>Queue</h2><div class="list" id="queue"><div class="empty"><span class="spin"></span></div></div></div>
        </div>
      </div>`;
    const cap = $('#caption');
    const sync = () => {
      draft.caption = cap.value;
      $('#count').textContent = `${cap.value.length} / 2200`;
      const vis = cap.value.slice(0, 125), more = cap.value.length > 125;
      const user = esc((S.account.profile || {}).username || 'your_account');
      $('#phCap').innerHTML = draft.kind === 'story' ? '' : `<b>${user}</b> ${esc(vis)}${more ? '<span class="more">... more</span>' : ''}`;
      $('#capWrap').hidden = draft.kind === 'story';
    };
    cap.addEventListener('input', sync);
    $('#when').addEventListener('input', (e) => { draft.when = e.target.value; $('#queueBtn').textContent = draft.when ? 'Schedule' : 'Post now'; });
    $$('#kind button').forEach((b) => b.addEventListener('click', () => { draft.kind = b.dataset.k; $$('#kind button').forEach((x) => x.classList.toggle('on', x === b)); sync(); }));
    const drop = $('#drop'), file = $('#file');
    drop.addEventListener('click', () => file.click());
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload([...e.dataTransfer.files]); });
    file.addEventListener('change', () => { upload([...file.files]); file.value = ''; });
    async function upload(list) {
      for (const f of list) {
        drop.querySelector('b').textContent = `Uploading ${f.name}...`;
        const fd = new FormData(); fd.append('file', f);
        try { const r = await api('/api/media', { method: 'POST', body: fd }); draft.files.push(r); if (r.type === 'video' && draft.kind === 'photo') draft.kind = 'reel'; } catch (e) { fail(e); }
      }
      if (draft.files.length > 1 && draft.kind === 'photo') draft.kind = 'album';
      $$('#kind button').forEach((x) => x.classList.toggle('on', x.dataset.k === draft.kind));
      drop.querySelector('b').textContent = 'Drop files here';
      thumbs(); sync();
    }
    function thumbs() {
      const media = (f) => f.type === 'video' ? `<video src="/media/${esc(f.name)}" muted playsinline></video>` : `<img src="/media/${esc(f.name)}" alt="">`;
      $('#thumbs').innerHTML = draft.files.map((f, i) => `<figure>${media(f)}<button data-rm="${i}" aria-label="Remove">✕</button></figure>`).join('');
      $$('[data-rm]').forEach((b) => b.addEventListener('click', () => { draft.files.splice(+b.dataset.rm, 1); thumbs(); }));
      $('#phImg').innerHTML = draft.files[0] ? media(draft.files[0]) : 'No photo yet';
      const v = $('#phImg video'); if (v) { v.autoplay = true; v.loop = true; v.play().catch(() => {}); }
    }
    $('#humanize').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      if (!cap.value.trim()) return toast('Write a caption first.', true);
      const r = await api('/api/tools/humanize', { method: 'POST', body: { text: cap.value } });
      const n = (r.report.typographic || []).length + (r.report.lexical || []).length + (r.report.invisible || []).length;
      cap.value = r.text.replace(/\n$/, ''); sync();
      const notes = (r.report.structures || []).map((s) => s.name || s.pattern || JSON.stringify(s));
      toast(n ? `Cleaned ${n} thing${n > 1 ? 's' : ''}.` : 'Already reads clean.');
      if (notes.length) $('#checks').innerHTML = notes.map((t) => `<div><b class="WARN">LOOK</b><span>${esc(t)}</span></div>`).join('');
    }));
    $('#check').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      const r = await api('/api/tools/caption', { method: 'POST', body: { text: cap.value } });
      $('#checks').innerHTML = r.checks.map((c) => `<div><b class="${esc(c.status)}">${esc(c.status)}</b><span><b style="width:auto">${esc(c.check)}</b> ${esc(c.detail)}</span></div>`).join('');
    }));
    $('#queueBtn').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      const run_at = draft.when ? Math.floor(new Date(draft.when).getTime() / 1000) : null;
      await api('/api/queue', { method: 'POST', body: { kind: draft.kind, files: draft.files.map((f) => f.name), caption: draft.kind === 'story' ? '' : cap.value, run_at } });
      toast(run_at ? 'Scheduled.' : 'Queued. It posts within a minute.');
      Object.assign(draft, { files: [], caption: '', when: '' }); post();
    }));
    thumbs(); sync(); loadQueue();
  }

  async function loadQueue() {
    const q = await api('/api/queue').catch(() => []);
    const el = $('#queue'); if (!el) return;
    el.innerHTML = q.length ? q.map(queueItem).join('') : '<div class="empty">Nothing yet.</div>';
    $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', () => busy(b, async () => { await api('/api/queue/' + b.dataset.cancel, { method: 'DELETE' }); loadQueue(); })));
    $$('[data-retry]', el).forEach((b) => b.addEventListener('click', () => busy(b, async () => { await api(`/api/queue/${b.dataset.retry}/retry`, { method: 'POST' }); toast('Queued again.'); loadQueue(); })));
  }

  // ---------- inbox ----------
  async function inbox() {
    if (!connected()) { main.innerHTML = needConnect(); return wireGo(); }
    main.innerHTML = `<div class="grid g2" style="grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);align-items:start" id="ibox">
      <div class="card"><h2>Messages <button class="btn sm" id="ibNew">New</button></h2><div class="list" id="threads"><div class="empty"><span class="spin"></span></div></div></div>
      <div class="card" id="conv"><div class="empty">Pick a conversation.</div></div></div>`;
    if (matchMedia('(max-width:760px)').matches) $('#ibox').style.gridTemplateColumns = '1fr';
    $('#ibNew').addEventListener('click', () => openThread(null));
    try {
      const th = await api('/api/inbox');
      $('#threads').innerHTML = th.length ? th.map((t) => `<div class="item click ${inboxSel === t.id ? 'on' : ''}" data-th="${esc(t.id)}"><div class="avatar" style="width:38px;height:38px;font-size:15px">${esc((t.title || '?')[0].toUpperCase())}</div><div class="grow"><b>${esc(t.title)}</b><div class="muted sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t.last_from_me ? 'You: ' : ''}${esc(t.last)}</div></div><span class="t">${ago(t.at)}</span></div>`).join('') : '<div class="empty">No messages.</div>';
      $$('[data-th]').forEach((el) => el.addEventListener('click', () => { inboxSel = el.dataset.th; $$('[data-th]').forEach((x) => x.classList.toggle('on', x === el)); openThread(el.dataset.th, el.querySelector('b').textContent); }));
      if (inboxSel) { const el = $(`[data-th="${CSS.escape(inboxSel)}"]`); if (el) openThread(inboxSel, el.querySelector('b').textContent); }
    } catch (e) { $('#threads').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  async function openThread(id, title) {
    const conv = $('#conv');
    conv.innerHTML = `<h2>${id ? esc(title) : 'New message'}</h2>${id ? '<div class="chat" id="chat"><div class="empty"><span class="spin"></span></div></div>' : '<label>To (username)</label><input id="dmTo" placeholder="username">'}
      <div class="row" style="margin-top:10px;align-items:flex-end"><textarea id="dmText" rows="2" class="grow" style="min-height:44px" placeholder="Message"></textarea><button class="btn primary" id="dmSend">Send</button></div>
      <p class="muted sm" style="margin:8px 0 0">Only message people who wrote to you or expect to hear from you. Cold DMs get accounts restricted.</p>`;
    if (matchMedia('(max-width:760px)').matches) conv.scrollIntoView({ behavior: 'smooth' });
    $('#dmSend').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      const text = $('#dmText').value;
      await api('/api/dm', { method: 'POST', body: { text, thread_id: id || '', username: id ? '' : $('#dmTo').value } });
      $('#dmText').value = ''; toast('Sent.'); if (id) loadChat(id);
    }));
    if (id) loadChat(id);
  }
  async function loadChat(id) {
    try {
      const msgs = await api('/api/inbox/' + encodeURIComponent(id));
      const chat = $('#chat'); if (!chat) return;
      chat.innerHTML = msgs.map((m) => `<div class="bubble ${m.from_me ? 'me' : ''}">${esc(m.text)}</div>`).join('') || '<div class="empty">No messages.</div>';
      chat.scrollTop = chat.scrollHeight;
    } catch (e) { fail(e); }
  }

  // ---------- comments ----------
  async function comments() {
    if (!connected()) { main.innerHTML = needConnect(); return wireGo(); }
    main.innerHTML = `<div class="grid g2" style="grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);align-items:start" id="cbox">
      <div class="card"><h2>Your posts</h2><div class="list" id="plist"><div class="empty"><span class="spin"></span></div></div></div>
      <div class="card" id="cpane"><div class="empty">Pick a post to see its comments.</div></div></div>`;
    if (matchMedia('(max-width:760px)').matches) $('#cbox').style.gridTemplateColumns = '1fr';
    try {
      const ps = await api('/api/posts');
      $('#plist').innerHTML = ps.length ? ps.map((p) => `<div class="item click ${postSel === p.id ? 'on' : ''}" data-p="${esc(p.id)}"><div class="grow"><div class="sm" style="overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(p.caption) || '<span class="muted">No caption</span>'}</div><div class="muted sm">♥ ${p.likes ?? 0} · ${p.comments ?? 0} comments</div></div><span class="t">${ago(p.taken_at)}</span></div>`).join('') : '<div class="empty">No posts yet.</div>';
      $$('[data-p]').forEach((el) => el.addEventListener('click', () => { postSel = el.dataset.p; $$('[data-p]').forEach((x) => x.classList.toggle('on', x === el)); openComments(el.dataset.p); }));
      if (postSel) openComments(postSel);
    } catch (e) { $('#plist').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
  async function openComments(mid) {
    const pane = $('#cpane');
    pane.innerHTML = '<h2>Comments</h2><div class="list" id="clist"><div class="empty"><span class="spin"></span></div></div>';
    if (matchMedia('(max-width:760px)').matches) pane.scrollIntoView({ behavior: 'smooth' });
    try {
      const cs = await api('/api/comments/' + encodeURIComponent(mid));
      $('#clist').innerHTML = cs.length ? cs.map((c) => `<div class="item"><div class="grow"><b>@${esc(c.user)}</b> <span class="sm">${esc(c.text)}</span>
        <div class="row" style="margin-top:6px" hidden data-box="${esc(c.pk)}"><input class="grow" placeholder="Reply to @${esc(c.user)}" value="@${esc(c.user)} "><button class="btn sm primary" data-send="${esc(c.pk)}">Reply</button></div></div>
        <div style="text-align:right"><div class="t">${ago(c.at)}</div><button class="btn sm ghost" data-rep="${esc(c.pk)}">Reply</button></div></div>`).join('') : '<div class="empty">No comments.</div>';
      $$('[data-rep]').forEach((b) => b.addEventListener('click', () => { const box = $(`[data-box="${CSS.escape(b.dataset.rep)}"]`); box.hidden = !box.hidden; if (!box.hidden) box.querySelector('input').focus(); }));
      $$('[data-send]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
        const inp = b.previousElementSibling;
        await api(`/api/comments/${encodeURIComponent(mid)}/reply`, { method: 'POST', body: { comment_pk: b.dataset.send, text: inp.value } });
        toast('Replied.'); openComments(mid);
      })));
    } catch (e) { $('#clist').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  // ---------- auto-reply ----------
  async function auto() {
    const s = S.settings;
    main.innerHTML = `<div class="grid" style="gap:16px">
      <div class="grid g2">
        <div class="card"><h2>Comment replies <label class="switch"><input type="checkbox" id="aC" ${s.auto_comments ? 'checked' : ''}><span></span></label></h2><p class="muted sm" style="margin:0">Checks your latest ${s.posts_to_watch} posts every ${s.poll_min} to ${s.poll_max} minutes and answers new comments that match a rule. Can also send them a DM (for "comment PRICE and I'll DM you").</p></div>
        <div class="card"><h2>DM replies <label class="switch"><input type="checkbox" id="aD" ${s.auto_dms ? 'checked' : ''}><span></span></label></h2><p class="muted sm" style="margin:0">Answers new DMs that match a rule. Only messages that arrive after you switch it on are answered, never the backlog.</p></div>
      </div>
      <div class="grid g2" style="align-items:start">
        <div class="card"><h2>New rule</h2>
          <div class="seg" id="rScope"><button data-s="comment" class="on">Comment</button><button data-s="dm">DM</button></div>
          <label>When the message contains</label><input id="rKw" placeholder="price, menu, order   (or * for any message)">
          <label>Reply with</label><textarea id="rReply" rows="4" placeholder="Thanks {name}! Sent you the menu in DM.&#10;---&#10;Hi {name}, check your DMs!"></textarea>
          <p class="muted sm" style="margin:4px 0 0">{name} becomes their username. Write a few versions separated by a line with --- and one is picked at random, which looks more human.</p>
          <div id="rDmWrap"><label>Also DM them (optional)</label><textarea id="rDm" rows="3" placeholder="Hi {name}! Here is our menu: bitechez.com"></textarea></div>
          <div class="row" style="margin-top:14px"><button class="btn primary" id="rAdd">Add rule</button><button class="btn" id="checkNow">Check now</button></div>
        </div>
        <div class="card"><h2>Rules</h2><div class="list" id="rules"><div class="empty"><span class="spin"></span></div></div></div>
      </div></div>`;
    let scope = 'comment';
    $$('#rScope button').forEach((b) => b.addEventListener('click', () => { scope = b.dataset.s; $$('#rScope button').forEach((x) => x.classList.toggle('on', x === b)); $('#rDmWrap').hidden = scope !== 'comment'; }));
    const flip = (key) => async (e) => {
      try { S.settings = await api('/api/settings', { method: 'POST', body: { [key]: e.target.checked } }); toast(e.target.checked ? 'Switched on.' : 'Switched off.'); }
      catch (err) { e.target.checked = !e.target.checked; fail(err); }
    };
    $('#aC').addEventListener('change', flip('auto_comments'));
    $('#aD').addEventListener('change', flip('auto_dms'));
    $('#rAdd').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      await api('/api/rules', { method: 'POST', body: { scope, keywords: $('#rKw').value, reply: $('#rReply').value, dm: scope === 'comment' ? $('#rDm').value : '' } });
      $('#rKw').value = $('#rReply').value = $('#rDm').value = ''; toast('Rule added.'); loadRules();
    }));
    $('#checkNow').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      const r = await api('/api/check-now', { method: 'POST' });
      toast(`Checked. Replied to ${r.comments} comment(s), sent ${r.dms} DM(s).`);
    }));
    loadRules();
  }
  async function loadRules() {
    const rs = await api('/api/rules').catch(() => []);
    const el = $('#rules'); if (!el) return;
    el.innerHTML = rs.length ? rs.map((r) => `<div class="item"><div class="grow"><span class="pill ${r.scope === 'dm' ? 'warn' : 'ok'}">${r.scope === 'dm' ? 'DM' : 'Comment'}</span> <b>${esc(r.keywords)}</b>
      <div class="sm" style="white-space:pre-wrap;margin-top:4px">${esc(r.reply)}</div>${r.dm ? `<div class="sm muted" style="white-space:pre-wrap">DM: ${esc(r.dm)}</div>` : ''}<div class="muted sm">Used ${r.hits} time(s)</div></div>
      <div class="row" style="flex-direction:column;align-items:flex-end"><label class="switch"><input type="checkbox" data-en="${r.id}" ${r.enabled ? 'checked' : ''}><span></span></label><button class="btn sm ghost danger" data-del="${r.id}">Delete</button></div></div>`).join('') : '<div class="empty">No rules yet. Add one on the left.</div>';
    $$('[data-en]', el).forEach((c) => c.addEventListener('change', () => api('/api/rules/' + c.dataset.en, { method: 'PATCH', body: { enabled: c.checked } }).catch(fail)));
    $$('[data-del]', el).forEach((b) => b.addEventListener('click', () => busy(b, async () => { await api('/api/rules/' + b.dataset.del, { method: 'DELETE' }); loadRules(); })));
  }

  // ---------- settings ----------
  function settings() {
    const a = S.account, s = S.settings, m = S.mcp;
    const st = a.status;
    let connect;
    if (st === 'connected') {
      connect = `<p>Connected as <b>@${esc(a.username)}</b>. ${a.remembers_password ? 'The password is saved (encrypted) so the agent can sign in again by itself.' : 'No password saved; if Instagram signs the session out you connect again here.'}</p>
        <div class="row">${a.remembers_password ? '<button class="btn sm" id="forget">Forget saved password</button>' : ''}<button class="btn sm danger" id="disc">Disconnect</button></div>`;
    } else if (st === 'need_code' || st === 'need_2fa') {
      connect = `<div class="notice green">${esc(a.message)}</div><label>Security code</label><div class="row"><input id="code" class="grow" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456"><button class="btn primary" id="codeBtn">Confirm</button></div>`;
    } else if (st === 'connecting') {
      connect = `<div class="row"><span class="spin"></span><span>${esc(a.message || 'Connecting...')}</span></div>`;
    } else {
      connect = `${a.message ? `<div class="notice" style="margin-bottom:6px">${esc(a.message)}</div>` : ''}
        <div class="seg" id="cMode"><button data-m="pw" class="on">Username + password</button><button data-m="sid">Session id</button></div>
        <div id="cPw"><label>Instagram username</label><input id="igU" autocomplete="off" autocapitalize="none" placeholder="bitechez">
        <label>Instagram password</label><input id="igP" type="password" autocomplete="new-password">
        <label class="row" style="font-weight:500;gap:8px"><input type="checkbox" id="igR" checked style="width:auto"> Save the password (encrypted on this server) so the agent can sign in again by itself</label>
        <button class="btn primary" id="igGo" style="margin-top:10px">Connect</button></div>
        <div id="cSid" hidden><p class="muted sm">Sign in to instagram.com in your browser, open developer tools, Application, Cookies, instagram.com, and copy the value of <b>sessionid</b>. This skips the login check that a new server often triggers.</p>
        <label>sessionid</label><input id="igS" autocomplete="off" placeholder="1234567890%3AabCdEf..."><button class="btn primary" id="igSGo" style="margin-top:10px">Connect</button></div>`;
    }
    const num = (k, label, min, max) => `<div><label>${label}</label><input type="number" data-set="${k}" value="${s[k]}" min="${min}" max="${max}"></div>`;
    main.innerHTML = `<div class="grid" style="gap:16px">
      <div class="notice"><b>Read this once.</b> This connects without Instagram's official API, which breaks Instagram's terms of use. Instagram can lock or ban accounts that act like bots. The agent keeps volume low, waits random gaps and rests at night, but the risk never goes to zero. Do not raise the limits much, and never send cold DMs.</div>
      <div class="grid g2" style="align-items:start">
        <div class="card"><h2>Instagram ${statusPill()}</h2>${connect}
          <details style="margin-top:14px"><summary class="sm" style="cursor:pointer;font-weight:600">Proxy (optional)</summary>
          <p class="muted sm">Instagram trusts home and mobile internet more than server addresses. If logins keep getting challenged, put a residential or mobile proxy here. ${a.proxy ? '<b>A proxy is set.</b>' : ''}</p>
          <div class="row"><input id="proxy" class="grow" placeholder="http://user:pass@host:port"><button class="btn sm" id="proxyBtn">Save</button></div></details>
        </div>
        <div class="card"><h2>Safety limits</h2>
          <div class="kv">${num('cap_post', 'Posts per day', 0, 25)}${num('cap_story', 'Stories per day', 0, 50)}${num('cap_comment', 'Comment replies per day', 0, 200)}${num('cap_dm', 'DMs per day', 0, 150)}
          ${num('gap_min', 'Shortest gap (seconds)', 20, 3600)}${num('gap_max', 'Longest gap (seconds)', 30, 7200)}
          ${num('active_from', 'Active from (hour)', 0, 23)}${num('active_to', 'Active until (hour)', 1, 24)}
          ${num('poll_min', 'Check every (min, from)', 5, 240)}${num('poll_max', 'Check every (min, to)', 6, 480)}
          ${num('posts_to_watch', 'Posts to watch for comments', 1, 12)}</div>
          <button class="btn primary" id="saveSet" style="margin-top:14px">Save limits</button>
        </div>
      </div>
      <div class="grid g2" style="align-items:start">
        <div class="card"><h2>MCP server</h2>
          <p class="muted sm" style="margin-top:0">Let Claude (or any MCP client) run this account: posting, replies, DMs, rules, plus the writing tools and the 13 ig-* skills as prompts. Keep the token secret; anyone with it can act as your account.</p>
          <label>Claude Code (terminal)</label><div class="code" id="ccCmd">claude mcp add --transport http bitechez-instagram ${esc(m.url)} --header "Authorization: Bearer ${esc(m.token)}"</div>
          <label>Claude.ai or Claude Desktop (Settings, Connectors, Add custom connector)</label><div class="code" id="connUrl">${esc(m.connector_url)}</div>
          <div class="row" style="margin-top:10px"><button class="btn sm" data-copy="ccCmd">Copy command</button><button class="btn sm" data-copy="connUrl">Copy connector URL</button></div>
        </div>
        <div class="card"><h2>Your voice</h2><p class="muted sm" style="margin-top:0">The skills read this before they write anything for you. Fill in how you talk, words you use, and words you never use.</p>
          <textarea id="voice" rows="9"></textarea><button class="btn" id="voiceSave" style="margin-top:10px">Save voice</button></div>
      </div></div>`;
    const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
    $$('#cMode button').forEach((b) => b.addEventListener('click', () => { $$('#cMode button').forEach((x) => x.classList.toggle('on', x === b)); $('#cPw').hidden = b.dataset.m !== 'pw'; $('#cSid').hidden = b.dataset.m !== 'sid'; }));
    on('#igGo', 'click', (e) => busy(e.currentTarget, async () => {
      S.account = await api('/api/connect/password', { method: 'POST', body: { username: $('#igU').value, password: $('#igP').value, remember: $('#igR').checked } });
      await refresh(); settings();
    }));
    on('#igSGo', 'click', (e) => busy(e.currentTarget, async () => {
      S.account = await api('/api/connect/session', { method: 'POST', body: { sessionid: $('#igS').value } });
      await refresh(); toast('Connected.'); settings();
    }));
    on('#codeBtn', 'click', (e) => busy(e.currentTarget, async () => {
      S.account = await api('/api/connect/code', { method: 'POST', body: { code: $('#code').value } });
      await refresh(); settings();
    }));
    on('#disc', 'click', (e) => busy(e.currentTarget, async () => { await api('/api/disconnect', { method: 'POST' }); await refresh(); settings(); }));
    on('#forget', 'click', (e) => busy(e.currentTarget, async () => { await api('/api/forget-password', { method: 'POST' }); await refresh(); toast('Password removed.'); settings(); }));
    on('#proxyBtn', 'click', (e) => busy(e.currentTarget, async () => { await api('/api/connect/proxy', { method: 'POST', body: { proxy: $('#proxy').value } }); $('#proxy').value = ''; toast('Proxy saved. It is used from the next connect.'); }));
    on('#saveSet', 'click', (e) => busy(e.currentTarget, async () => {
      const body = {}; $$('[data-set]').forEach((i) => (body[i.dataset.set] = +i.value));
      S.settings = await api('/api/settings', { method: 'POST', body }); toast('Saved.'); settings();
    }));
    $$('[data-copy]').forEach((b) => b.addEventListener('click', () => { navigator.clipboard.writeText($('#' + b.dataset.copy).textContent).then(() => toast('Copied.')); }));
    api('/api/voice').then((v) => { const t = $('#voice'); if (t) t.value = v.text; }).catch(() => {});
    on('#voiceSave', 'click', (e) => busy(e.currentTarget, async () => { await api('/api/voice', { method: 'POST', body: { text: $('#voice').value } }); toast('Saved.'); }));
  }

  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cancel],[data-retry]');
    if (b && $('#hQueue') && $('#hQueue').contains(b)) {
      const id = b.dataset.cancel || b.dataset.retry;
      busy(b, async () => { await api(b.dataset.cancel ? '/api/queue/' + id : `/api/queue/${id}/retry`, { method: b.dataset.cancel ? 'DELETE' : 'POST' }); home(); });
    }
  });

  boot().catch(() => showLogin());
})();
