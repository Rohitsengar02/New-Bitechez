// Clay-mascot reels (1080x1920, VO): node kit/render-reel.cjs clay --k c001|c002|c003  -> media/clay-<k>-silent.mp4
// Images: assets/clay/*.jpg (ElevenLabs gpt-image-2.5, BiteChez clay mascot). Captions = Hinglish chunks timed to the VO.
const K = new URL(document.currentScript.src).searchParams.get('k') || 'c001';
const CSS = `<style>
.shot{position:absolute;inset:0;overflow:hidden;background:#0e1a14}
.shot .im{position:absolute;inset:-4%;background-size:cover;background-position:center}
.vig{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.45) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 62%,rgba(0,0,0,.35) 100%)}
.ttl{position:absolute;left:40px;right:40px;top:120px;text-align:center;font-weight:800;font-size:54px;letter-spacing:1px;color:#5dff9e;text-transform:uppercase;
  text-shadow:0 0 18px rgba(62,224,138,.75),0 4px 0 #0b3d22,0 0 2px #0b3d22;z-index:20}
.cw{position:absolute;left:50px;right:50px;top:1180px;text-align:center;z-index:21}
.cw span{display:inline-block;font-weight:800;font-size:78px;line-height:1.1;color:#ffe14d;letter-spacing:-1px;
  -webkit-text-stroke:3px #111;paint-order:stroke fill;text-shadow:0 6px 0 rgba(0,0,0,.45)}
.ui{position:absolute;background:#fff;border-radius:34px;box-shadow:0 30px 70px rgba(0,0,0,.35);color:#0e1a14;z-index:15}
.row2{display:flex;align-items:center;gap:18px;font-weight:700;font-size:36px;margin-top:18px}
.row2 i{flex:none;width:22px;height:22px;border-radius:50%}
.row2 .tr{flex:1;height:22px;border-radius:11px;background:#eef3f0;overflow:hidden}
.row2 .tr b{display:block;height:100%;border-radius:11px;transform-origin:left}
.row2 span{width:170px;text-align:right}
.kot{background:#fffef8;padding:36px 40px 44px;font:500 34px/1.7 'JetBrains Mono',ui-monospace,monospace;color:#0e1a14;border-radius:0 0 18px 18px}
.end{position:absolute;inset:0;background:linear-gradient(160deg,#27c770,#0c8a45);color:#fff;z-index:25}
.end .m{position:absolute;left:390px;top:520px;width:300px;height:300px;border-radius:80px;background:#fff;display:grid;place-items:center;box-shadow:0 40px 100px rgba(0,0,0,.25)}
.end .m svg{width:200px;height:200px}
.pill2{display:inline-block;padding:26px 46px;border-radius:999px;background:#fff;color:#0f9a4f;font-weight:800;font-size:50px}
@keyframes kbIn{from{transform:scale(1.02)}to{transform:scale(1.16)}}
@keyframes kbOut{from{transform:scale(1.18)}to{transform:scale(1.03)}}
@keyframes kbL{from{transform:scale(1.14) translateX(3%)}to{transform:scale(1.14) translateX(-3%)}}
@keyframes kbUp{from{transform:scale(1.14) translateY(3%)}to{transform:scale(1.14) translateY(-3%)}}
@keyframes cutIn{0%{opacity:0;transform:scale(1.25)}100%{opacity:1;transform:none}}
@keyframes cap{0%{opacity:0;transform:scale(.5) translateY(30px)}60%{opacity:1;transform:scale(1.1)}100%{opacity:1;transform:none}}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes print{from{transform:translateY(-100%)}to{transform:none}}
@keyframes wob{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
@keyframes sh2{0%,100%{transform:translateX(0)}25%{transform:translateX(-10px) rotate(-1deg)}75%{transform:translateX(10px) rotate(1deg)}}
@keyframes ring{0%,100%{transform:rotate(0)}20%{transform:rotate(18deg)}40%{transform:rotate(-16deg)}60%{transform:rotate(10deg)}80%{transform:rotate(-6deg)}}
</style>`;
const R = {
  c001: { dur: 26.2, title: 'Galla ka hisaab → 2 minute',
    shots: [['g1', 0, 3.9, 'kbIn'], ['g2', 3.9, 9.5, 'kbUp'], ['g3', 9.5, 18.6, 'kbOut'], ['g4', 18.6, 22.0, 'kbIn']],
    caps: [[0.21, 'Raat ke 11 baj gaye...'], [2.05, 'Aur galla phir se'], [2.85, 'nahi mil raha?'], [3.92, 'Cash alag,'], [5.2, 'UPI alag,'], [6.04, 'Card alag...'], [7.12, 'Hisaab har roz'], [8.04, 'gadbad!'],
      [9.59, 'BiteChez mein'], [10.32, 'har bill apne aap'], [11.28, 'Cash, UPI aur Card'], [12.6, 'mein bant jaata hai'], [14.28, 'Din band karo,'], [15.34, 'poori report phone par,'], [17.28, 'ek tap mein.'],
      [18.7, 'Ab hisaab 2 minute mein...'], [20.45, 'aur neend poori!']],
    ui: (s) => `
      ${['Cash', 'UPI', 'Card'].map((t, i) => `<div data-a="cap .35 ${4.0 + i * 1.1}" data-hide="9.5" style="position:absolute;left:${[90, 600, 330][i]}px;top:${[640, 760, 940][i]}px;z-index:16"><div data-a="sh2 .3 ${4.4 + i * 1.1} 4" style="padding:18px 30px;border-radius:24px;background:#ff4d3d;color:#fff;font-weight:800;font-size:44px;box-shadow:0 20px 40px rgba(0,0,0,.3)">${t} ≠</div></div>`).join('')}
      <div class="ui" data-a="cutIn .5 11.0" data-hide="18.6" style="left:110px;top:1340px;width:860px;padding:36px 46px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:40px">Aaj ka galla <span style="font-size:28px;color:#0f9a4f;background:#e8f8ee;padding:8px 18px;border-radius:999px">LIVE</span></div>
        ${[['Cash', '#22c36b', .55, '₹8,420'], ['UPI', '#3d7bfd', .85, '₹12,960'], ['Card', '#ffb02e', .3, '₹4,150']].map(([n, c, w, v], i) =>
          `<div class="row2"><i style="background:${c}"></i>${n}<div class="tr"><b data-a="grow .7 ${11.4 + i * .4}" style="width:${w * 100}%;background:${c}"></b></div><span>${v}</span></div>`).join('')}
        <div data-a="cap .4 14.4" style="margin-top:30px;padding:22px;border-radius:22px;background:#0f9a4f;color:#fff;text-align:center;font-weight:800;font-size:38px">Day close ✓ Report ready</div></div>` },
  c002: { dur: 25.8, title: 'Parchi kho gayi? → KOT seedha kitchen',
    shots: [['k1', 0, 9.2, 'kbIn'], ['k2', 9.2, 13.2, 'kbUp'], ['k3', 13.2, 18.1, 'kbL'], ['k4', 18.1, 21.0, 'kbOut']],
    caps: [[0.07, 'Waiter ne order liya...'], [2.29, 'par parchi rasoi tak'], [3.33, 'pahunchi hi nahi!'], [4.92, 'Customer 20 minute se'], [6.84, 'intezaar mein...'], [7.95, 'aur gusse mein.'],
      [9.37, 'BiteChez mein'], [9.8, 'order lete hi,'], [10.72, 'KOT seedha'], [11.48, 'kitchen printer par!'], [13.36, 'Kitchen screen par bhi,'], [15.41, 'aur khana ready hote hi,'], [17.2, 'GHANTI! 🔔'],
      [18.24, 'Na parchi khoyegi,'], [19.88, 'na order.']],
    ui: (s) => `
      <div data-a="cap .4 5.0" data-hide="9.2" style="position:absolute;right:80px;top:560px;z-index:16"><div data-a="wob .5 5.4 6" style="padding:20px 32px;border-radius:26px;background:#ff4d3d;color:#fff;font-weight:800;font-size:48px;box-shadow:0 20px 40px rgba(0,0,0,.3)">⏱ 20 min</div></div>
      <div data-hide="13.2" style="position:absolute;left:250px;top:520px;width:580px;height:600px;overflow:hidden;z-index:16">
        <div class="kot" data-a="print 1.3 10.6" style="box-shadow:0 20px 50px rgba(0,0,0,.3)"><div style="text-align:center"><b>KOT #31</b> · Table 6</div><div style="border-top:3px dashed #c9d3ce;margin:10px 0"></div>
          <b>2</b> × Butter Naan<br><b>1</b> × Dal Makhani<br><b>1</b> × Paneer Tikka<div style="border-top:3px dashed #c9d3ce;margin:10px 0"></div>Note: <b>jaldi</b></div></div>
      <div data-a="cap .4 17.1" data-hide="18.1" style="position:absolute;left:400px;top:560px;width:280px;height:280px;border-radius:80px;background:#ffb02e;display:grid;place-items:center;box-shadow:0 30px 60px rgba(255,176,46,.5);z-index:16">
        <div data-a="ring .7 17.4 2">${ICON.bell.replace('<svg', '<svg style="width:160px;height:160px;color:#fff"')}</div></div>` },
  c003: { dur: 26.8, title: 'Sunday rush → QR order',
    shots: [['q1', 0, 9.4, 'kbIn'], ['q2', 9.4, 15.5, 'kbUp'], ['q3', 15.5, 19.0, 'kbOut'], ['q4', 19.0, 22.0, 'kbIn']],
    caps: [[0.15, 'Sunday ki bheed...'], [1.36, 'aur waiter sirf do!'], [3.76, 'Har table se ek hi awaaz:'], [6.52, '"Bhaiya, menu dena!"'],
      [9.59, 'BiteChez ke QR menu se'], [11.72, 'customer table par scan kare'], [13.47, 'aur khud order kare.'], [15.64, 'Order seedha aapki screen par,'], [17.68, 'ek tap mein Accept.'],
      [19.16, 'Waiter kam...'], [20.52, 'order zyada!']],
    ui: (s) => `
      ${[0, 1, 2].map(i => `<div data-a="cap .3 ${6.5 + i * .35}" data-hide="9.4" style="position:absolute;left:${[80, 640, 340][i]}px;top:${[620, 700, 860][i]}px;z-index:16"><div data-a="wob .4 ${6.9 + i * .3} 5" style="padding:16px 26px;border-radius:26px;background:#fff;border:4px solid #111;font-weight:800;font-size:40px;box-shadow:8px 8px 0 #111">Menu dena! 🙋</div></div>`).join('')}
      <div data-a="cap .45 12.0" data-hide="15.5" style="position:absolute;left:0;right:0;top:560px;text-align:center;z-index:16"><span style="display:inline-flex;gap:18px;align-items:center;padding:22px 36px;border-radius:999px;background:#fff;font-weight:800;font-size:42px;color:#0e1a14;box-shadow:0 20px 50px rgba(0,0,0,.3)">Scan <b style="color:#0f9a4f">→</b> Menu <b style="color:#0f9a4f">→</b> Order</span></div>
      <div class="ui" data-a="cutIn .5 16.0" data-hide="19.0" style="left:130px;top:1340px;width:820px;padding:34px 40px">
        <div style="font-size:24px;letter-spacing:2px;color:#5b6b63;font-weight:700">🔔 NEW ORDER · JUST NOW</div>
        <div style="font-weight:800;font-size:46px;margin-top:6px">QR order · Table 5</div>
        <div style="font-size:30px;color:#5b6b63;margin-top:6px">2 × Masala Dosa · 2 × Filter Coffee</div>
        <div style="display:flex;gap:18px;margin-top:24px"><div style="flex:1;padding:22px;border-radius:20px;background:#f1f4f2;text-align:center;font-weight:700;font-size:34px">Reject</div>
          <div data-a="cap .4 17.9" style="flex:1.4;padding:22px;border-radius:20px;background:#22c36b;color:#fff;text-align:center;font-weight:800;font-size:38px">Accept ✓</div></div></div>` },
};
const C = R[K];
const last = C.shots[C.shots.length - 1][2];
const html = CSS + C.shots.map(([img, a, b, kb]) => `<div class="shot" data-a="cutIn .35 ${a}" style="z-index:${Math.round(a)}"><div class="im" data-a="${kb} ${(b - a + .4).toFixed(2)} ${a}" style="background-image:url(../assets/clay/${img}.jpg)"></div><div class="vig"></div></div>`).join('')
  + `<div class="ttl" data-a="cap .5 .1">${C.title}</div>`
  + C.caps.map(([t, s], i) => { const e = i + 1 < C.caps.length ? C.caps[i + 1][0] : last; return `<div class="cw" data-a="cap .22 ${t}" data-hide="${e}"><span>${s}</span></div>`; }).join('')
  + C.ui()
  + `<div class="end" data-a="cutIn .45 ${last}"><div class="m" data-a="cap .6 ${last + .2}">${MARK('#13a557', '#fff')}</div>
      <div style="position:absolute;left:0;right:0;top:900px;text-align:center"><div data-a="cap .5 ${last + .5}" style="font-weight:800;font-size:150px;letter-spacing:-6px">BiteChez</div>
      <div data-a="cap .5 ${last + .9}" style="margin-top:30px;font-weight:600;font-size:46px;opacity:.92">Restaurant POS · Billing · KOT · QR</div>
      <div data-a="cap .5 ${last + 1.3}" style="margin-top:70px"><span class="pill2">5 din free · bitechez.com</span></div></div></div>`;
window.REEL = { dur: C.dur, segs: [{ start: 0, end: 99, cls: '', html }] };
// hide each caption when the next one starts (render() only seeks animations)
window.addEventListener('load', () => {});
const _r = () => { if (!window.render || window.render._c) return setTimeout(_r, 50); const o = window.render; window.render = t => { document.querySelectorAll('[data-hide]').forEach(n => { n.style.visibility = t < +n.dataset.hide ? '' : 'hidden'; }); return o(t); }; window.render._c = 1; };
_r();
