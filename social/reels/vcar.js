// Video carousel (1080x1350, 4 clips x 8 s, SFX only): 1 guests arrive (iso 3D floor), 2 QR order, 3 KOT, 4 WhatsApp automation.
// node kit/render-reel.cjs vcar --h 1350 --k 1..4
const K = +new URL(document.currentScript.src).searchParams.get('k') || 1;
const CSS = `<style>
.top{position:absolute;left:72px;right:72px;top:170px;z-index:6}
.top .h2{margin-top:22px;font-size:90px}
.ft2{position:absolute;left:0;right:0;bottom:52px;text-align:center;z-index:6}
.ft2 span{display:inline-block;padding:16px 34px;border-radius:999px;font-weight:700;font-size:30px;background:#0e1a14;color:#fff}
.green .ft2 span{background:#fff;color:#0f9a4f}
.p3{position:absolute;inset:0;perspective:2600px}
.iso{position:absolute;left:190px;top:520px;width:700px;height:700px;transform:rotateX(58deg) rotateZ(45deg);transform-style:preserve-3d;border-radius:40px;
  background:#eaf6ef;background-image:linear-gradient(rgba(15,154,79,.10) 2px,transparent 2px),linear-gradient(90deg,rgba(15,154,79,.10) 2px,transparent 2px);background-size:70px 70px;box-shadow:0 0 0 10px #d3ecdd}
.p3d{transform-style:preserve-3d;position:absolute}
.bbl{position:absolute;bottom:0;transform-origin:50% 100%;transform:rotateZ(-45deg) rotateX(-58deg)}
.lab{white-space:nowrap;padding:10px 20px;border-radius:999px;background:#0e1a14;color:#fff;font-weight:700;font-size:26px;box-shadow:0 10px 20px rgba(0,0,0,.2)}
.lab b{color:#3ee08a}
.shad{position:absolute;left:-26px;top:-14px;width:52px;height:28px;border-radius:50%;background:rgba(14,26,20,.18)}
.card3{position:absolute;background:#fff;border-radius:26px;box-shadow:0 30px 60px rgba(0,0,0,.25);color:#0e1a14}
.ph{position:absolute;background:#fff;border:14px solid #0e1a14;border-radius:56px;overflow:hidden;box-shadow:0 50px 90px rgba(0,0,0,.35)}
.ph img{width:100%;display:block}
.mi{display:flex;align-items:center;gap:18px;padding:18px 22px;font-weight:700;font-size:31px;white-space:nowrap}
.mi i{font-style:normal;font-size:46px}.mi span{margin-left:auto;color:#0f9a4f}
.mi em{font-style:normal;width:48px;height:48px;border-radius:14px;background:#22c36b;color:#fff;display:grid;place-items:center;font-size:36px}
.okp{position:absolute;padding:22px 40px;border-radius:999px;background:#fff;color:#0f9a4f;font-weight:800;font-size:44px;box-shadow:0 20px 50px rgba(0,0,0,.25);display:flex;align-items:center;gap:14px}
.okp svg{width:46px;height:46px}
.kot{background:#fffef8;padding:40px 40px 50px;font:500 32px/1.75 'JetBrains Mono',ui-monospace,monospace;color:#0e1a14;border-radius:0 0 18px 18px}
.kot b{font-weight:800}
.chat{position:absolute;inset:0;background:#efe9df;background-image:radial-gradient(rgba(0,0,0,.05) 2px,transparent 2px);background-size:26px 26px}
.chd{height:112px;background:#0f7a43;color:#fff;display:flex;align-items:center;gap:16px;padding:0 26px;font-weight:700;font-size:30px}
.chd i{width:62px;height:62px;border-radius:50%;background:#fff;display:grid;place-items:center}
.chd small{display:block;font-weight:400;font-size:20px;opacity:.85}
.b{position:absolute;max-width:380px;padding:18px 22px;border-radius:22px;background:#fff;font-size:26px;line-height:1.4;color:#0e1a14;box-shadow:0 3px 0 rgba(0,0,0,.06)}
.b.me{right:22px;background:#d6f7c8}.b.in{left:22px}
.b small{display:block;text-align:right;font-size:18px;color:#7a8a82;margin-top:4px}
.pdf{display:flex;align-items:center;gap:14px;background:#f3f6f4;border-radius:14px;padding:12px 16px;margin-bottom:8px;font-weight:600}
.pdf i{font-style:normal;background:#e74c3c;color:#fff;font-size:18px;font-weight:800;padding:6px 8px;border-radius:6px}
.flo{position:absolute;display:flex;align-items:center;gap:22px;font-weight:700;font-size:36px;color:#fff}
.flo .o{width:104px;height:104px;border-radius:30px;background:#fff;color:#0f9a4f;display:grid;place-items:center;box-shadow:0 20px 40px rgba(0,0,0,.2)}
.flo .o svg{width:56px;height:56px}
@keyframes appear{from{opacity:0}to{opacity:1}}
@keyframes vanish{from{opacity:1}to{opacity:0}}
@keyframes pin{0%{opacity:0;transform:scale(.2)}30%{opacity:1}70%{transform:scale(1.12)}100%{transform:none}}
@keyframes occ{from{background:#fff}to{background:#22c36b}}
@keyframes dotg{from{background:#d7e3dc}to{background:#22c36b}}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
@keyframes w0{0%{transform:translate(-90px,660px)}45%{transform:translate(90px,660px)}100%{transform:translate(215px,330px)}}
@keyframes w1{0%{transform:translate(-90px,660px)}45%{transform:translate(260px,660px)}100%{transform:translate(515px,330px)}}
@keyframes w2{0%{transform:translate(-90px,660px)}100%{transform:translate(215px,640px)}}
@keyframes w3{0%{transform:translate(-90px,660px)}100%{transform:translate(515px,640px)}}
@keyframes rise3d{from{opacity:0;transform:translateY(420px) rotateY(-60deg) rotateX(20deg)}to{opacity:1;transform:rotateY(-20deg) rotateX(6deg)}}
@keyframes std{from{opacity:0;transform:translateX(-300px) rotateY(70deg)}to{opacity:1;transform:rotateY(24deg) rotateX(4deg)}}
@keyframes out3d{from{opacity:1;transform:rotateY(24deg) rotateX(4deg)}to{opacity:0;transform:translateZ(-600px) rotateY(90deg)}}
@keyframes scan{0%{top:6%;opacity:0}10%{opacity:1}90%{opacity:1}100%{top:92%;opacity:0}}
@keyframes fly3d{from{opacity:0;transform:translate3d(420px,-120px,-500px) rotateY(-70deg) rotateZ(10deg)}to{opacity:1;transform:rotateY(14deg)}}
@keyframes arc{0%{opacity:0;transform:translate(0,0) scale(.6) rotate(-10deg)}15%{opacity:1}50%{transform:translate(260px,-260px) scale(1.15) rotate(8deg)}85%{opacity:1}100%{opacity:0;transform:translate(520px,-20px) scale(.5) rotate(0)}}
@keyframes print{from{transform:translateY(-100%)}to{transform:none}}
@keyframes blink{0%,100%{background:#3ee08a;box-shadow:0 0 30px #3ee08a}50%{background:#1b5e3a;box-shadow:none}}
@keyframes ring{0%,100%{transform:rotate(0)}20%{transform:rotate(18deg)}40%{transform:rotate(-16deg)}60%{transform:rotate(10deg)}80%{transform:rotate(-6deg)}}
@keyframes sway{0%{transform:rotateY(-24deg) rotateX(8deg)}100%{transform:rotateY(-8deg) rotateX(3deg)}}
@keyframes tilt{from{transform:rotateY(18deg) rotateX(4deg)}to{transform:rotateY(10deg) rotateX(2deg)}}
@keyframes pulse{0%,100%{box-shadow:0 0 0 0 rgba(34,195,107,.7)}50%{box-shadow:0 0 0 26px rgba(34,195,107,0)}}
@keyframes conf{0%{opacity:0;transform:translate(0,0) scale(.3)}20%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(260deg) scale(1)}}
</style>`;
const ttl = (k, tag, h) => header(k, 4).replace('<div class="hd">', '<div class="hd" style="z-index:7">') + `<div class="top"><div class="tag" data-a="up .4 .05">${tag}</div><div class="h2" data-a="up .5 .15">${h}</div></div>`;
const ft = (t, d = 0.3) => `<div class="ft2" data-a="up .4 ${d}"><span>${t}</span></div>`;
const ic = (n, px) => ICON[n].replace('<svg', `<svg style="width:${px}px;height:${px}px"`);
// iso helpers (floor coords, z up)
const cube = (x, y, w, d, h, topc, s1, s2, ex = '') => `<div class="p3d" style="left:${x}px;top:${y}px;width:${w}px;height:${d}px">
  <div style="position:absolute;left:0;top:${d - h}px;width:${w}px;height:${h}px;background:${s1};transform-origin:50% 100%;transform:rotateX(-90deg)"></div>
  <div style="position:absolute;left:${w - h}px;top:0;width:${h}px;height:${d}px;background:${s2};transform-origin:100% 50%;transform:rotateY(90deg)"></div>
  <div ${ex} style="position:absolute;inset:0;background:${topc};transform:translateZ(${h}px);border-radius:8px;box-shadow:inset 0 0 0 5px #0f9a4f"></div></div>`;
const bb = (x, y, z, w, inner, a = '') => `<div class="p3d" style="left:0;top:0;transform:translate3d(${x}px,${y}px,${z}px)"><div class="bbl" ${a} style="left:${-w / 2}px;width:${w}px;display:flex;justify-content:center">${inner}</div></div>`;
const guest = (c, skin = '#e8b88a') => `<svg viewBox="0 0 40 92" style="width:64px;height:148px;display:block"><path d="M6 92V48a14 14 0 0 1 28 0v44z" fill="${c}"/><circle cx="20" cy="22" r="12" fill="${skin}"/><path d="M8 20a12 12 0 0 1 24 0c-4-5-10-6-12-6s-8 1-12 6z" fill="#2b2b2b"/></svg>`;
const tables = [[150, 150], [450, 150], [150, 450], [450, 450]];
const T0 = [0.8, 1.6, 2.4, 3.2]; // guest k starts walking; arrives +1.5
const guests = ['#ff7a45', '#3d7bfd', '#ffb02e', '#b05ce6'];
const qr = (() => { let s = '', r = 7; const on = (x, y) => ((x * 7 + y * 13 + x * y * 3) % 5) < 2; const fin = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7" fill="#0e1a14"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="#0e1a14"/>`;
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) { if ((x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)) continue; if (on(x, y)) s += `<rect x="${x}" y="${y}" width="1" height="1" fill="#0e1a14"/>`; }
  return `<svg viewBox="-1 -1 27 27" style="width:250px;height:250px;display:block">${s}${fin(0, 0)}${fin(18, 0)}${fin(0, 18)}</svg>`; })();
const conf = (x, y, t) => Array.from({ length: 14 }, (_, i) => { const a = i / 14 * 6.28; return `<i data-a="conf 1.1 ${t}" style="position:absolute;left:${x}px;top:${y}px;width:18px;height:18px;border-radius:${i % 2 ? 4 : 9}px;background:${['#ffb02e', '#3ee08a', '#ff7a45', '#fff'][i % 4]};--x:${Math.cos(a) * 260}px;--y:${Math.sin(a) * 200}px;z-index:9"></i>`; }).join('');

const CLIPS = {
  1: { cls: '', html: CSS + ttl(1, 'Step 1 · Guest aaye', 'Guest aaye,<br>table <span class="hl">live</span> update.') + `
    <div class="p3"><div class="iso">
      <div style="position:absolute;left:-10px;top:600px;width:130px;height:110px;border-radius:16px;background:#ffb02e;opacity:.9"></div>
      ${tables.map(([x, y], k) => cube(x, y, 120, 120, 44, '#fff', '#cfe3d7', '#b7d3c3', `data-a="occ .35 ${T0[k] + 1.45}"`)
        + cube(x + 135, y + 35, 40, 50, 26, '#fff', '#dfe9e3', '#c9d9cf')).join('')}
      ${tables.map(([x, y], k) => `<div class="p3d" data-a="w${k} 1.5 ${T0[k]}" style="left:0;top:0;transform:translate(-90px,660px)"><div class="shad" data-a="appear .2 ${T0[k]}"></div>
        <div class="bbl" data-a="appear .2 ${T0[k]}" style="left:-32px;width:64px"><div data-a="bob .38 ${T0[k]} 4">${guest(guests[k])}</div></div></div>`).join('')}
      ${tables.map(([x, y], k) => bb(x + 60, y + 60, 95, 230, `<div class="lab" data-a="pin .4 ${T0[k] + 1.5}" style="font-size:22px;padding:8px 16px">Table ${k + 1} · <b>Busy</b></div>`, `data-a="appear .1 ${T0[k] + 1.5}"`)).join('')}
    </div></div>
    <div data-a="up .4 .5" style="position:absolute;left:72px;bottom:150px;display:flex;align-items:center;gap:16px;padding:18px 28px;border-radius:24px;background:#fff;box-shadow:0 16px 40px rgba(14,26,20,.12);font-weight:700;font-size:30px;z-index:6">
      ${ic('users', 40)} Busy tables ${T0.map(t => `<i data-a="dotg .3 ${t + 1.5}" style="width:26px;height:26px;border-radius:50%;background:#d7e3dc"></i>`).join('')}</div>
    ${ft('Table map · bitechez.com', 6.2)}` },
  2: { cls: 'green', html: CSS + ttl(2, 'Step 2 · QR order', 'Scan karo,<br>khud <span style="color:#ffe08a">order</span> karo.') + `
    <div class="p3">
      <div class="p3" data-a="vanish .4 3.0"><div class="card3" data-a="std .7 .3" style="left:96px;top:560px;width:380px;padding:34px 34px 30px;text-align:center;transform:rotateY(24deg) rotateX(4deg)">
        <div style="font-weight:800;font-size:34px;color:#0f9a4f">Scan & Order</div>
        <div style="position:relative;margin:22px auto 18px;width:250px">${qr}<div data-a="scan 1 1.5" style="position:absolute;left:-14px;right:-14px;height:8px;border-radius:8px;background:#22c36b;box-shadow:0 0 24px 8px rgba(34,195,107,.6);top:6%;opacity:0"></div></div>
        <div style="font-weight:700;font-size:30px">Table 3</div></div></div>
      <div class="ph" data-a="rise3d .8 .6" style="left:560px;top:520px;width:430px;height:780px;transform:rotateY(-20deg) rotateX(6deg)">
        <div style="position:absolute;inset:0;background:#0e1a14"><div style="position:absolute;left:70px;top:170px;width:260px;height:260px;border:6px solid #3ee08a;border-radius:30px;opacity:.9"></div>
          <div style="position:absolute;left:0;right:0;top:470px;text-align:center;color:#cfe9db;font-weight:600;font-size:26px">QR scan ho raha hai...</div></div>
        <div data-a="appear .3 2.5" style="position:absolute;inset:0;background:#f6faf8;color:#0e1a14">
          <div style="background:#0f9a4f;color:#fff;padding:34px 26px 22px;font-weight:800;font-size:30px">Aapka Restaurant<div style="font-weight:500;font-size:20px;opacity:.85">Table 3 · Dine-in menu</div></div>
          <div style="display:flex;gap:10px;padding:16px 20px">${['Starters', 'South', 'Drinks'].map((t, i) => `<span style="padding:8px 16px;border-radius:999px;font-weight:700;font-size:18px;${i ? 'background:#e3eae6' : 'background:#0e1a14;color:#fff'}">${t}</span>`).join('')}</div>
          ${[['🧀', 'Paneer Tikka', '₹220', 3.4], ['🥞', 'Masala Dosa', '₹120', 3.85], ['🥤', 'Cold Coffee', '₹90', 4.3], ['🍛', 'Veg Biryani', '₹180', 0], ['🍮', 'Gulab Jamun', '₹60', 0]].map(([e, n, p, t]) =>
            `<div style="display:flex;align-items:center;gap:12px;margin:0 16px 12px;padding:14px;background:#fff;border-radius:18px;font-weight:700;font-size:21px"><span style="font-size:32px">${e}</span>${n}<span style="margin-left:auto;color:#0f9a4f">${p}</span>
             <span style="position:relative;width:34px;height:34px;border-radius:10px;background:#e3eae6;color:#0f9a4f;display:grid;place-items:center">+${t ? `<b data-a="appear .2 ${t + .5}" style="position:absolute;inset:0;border-radius:10px;background:#22c36b;color:#fff;display:grid;place-items:center">1</b>` : ''}</span></div>`).join('')}
          <div data-a="up .4 4.9" style="position:absolute;left:16px;right:16px;bottom:22px;padding:20px 22px;border-radius:20px;background:#0f9a4f;color:#fff;font-weight:800;font-size:22px;display:flex;justify-content:space-between"><span>3 items · ₹430</span><span>Place order →</span></div></div></div>
      <div class="okp" data-a="pin .45 2.4" style="left:600px;top:470px;z-index:8;font-size:34px;padding:16px 28px">${ic('check', 38)} Scanned</div>
      ${[['🧀', 'Paneer Tikka', '₹220'], ['🥞', 'Masala Dosa', '₹120'], ['🥤', 'Cold Coffee', '₹90']].map(([e, n, p], i) =>
        `<div class="card3 mi" data-a="fly3d .6 ${3.4 + i * .45}" style="left:50px;top:${640 + i * 124}px;width:500px">
          <i>${e}</i>${n}<span>${p}</span><em>+</em></div>`).join('')}
      <div class="okp" data-a="pin .5 5.3" style="left:150px;top:1050px;z-index:8">${ic('check', 46)} Order placed!</div>
      ${conf(330, 1080, 5.3)}
    </div>` },
  3: { cls: '', html: CSS + ttl(3, 'Step 3 · KOT', 'Order seedha<br><span class="hl">kitchen</span> mein.') + `
    <div class="p3">
      <div class="ph" data-a="up .6 .3" style="left:70px;top:540px;width:360px;height:700px;border-width:12px;transform:rotateY(18deg) rotateX(4deg)">
        <div style="position:absolute;inset:0;background:#f6faf8">
          <div style="background:#0f7a43;color:#fff;padding:30px 24px 24px"><div style="font-size:16px;letter-spacing:1px;opacity:.85;display:flex;gap:8px;align-items:center">${ic('bell', 20)} NEW ORDER · JUST NOW</div>
            <div style="font-weight:800;font-size:30px;margin-top:6px">QR order · Table 3</div><div style="font-size:18px;opacity:.85">Order #24 · Dine-in</div></div>
          ${[['2', 'Paneer Tikka', '₹440'], ['1', 'Masala Dosa', '₹120'], ['1', 'Cold Coffee', '₹90']].map(([q, n, p]) => `<div style="display:flex;gap:12px;align-items:center;margin:14px 16px 0;padding:16px;background:#fff;border-radius:16px;font-weight:600;font-size:21px"><b style="width:34px;height:34px;border-radius:9px;background:#e8f8ee;color:#0f9a4f;display:grid;place-items:center">${q}</b>${n}<span style="margin-left:auto">${p}</span></div>`).join('')}
          <div style="margin:14px 16px 0;padding:14px 16px;border-radius:14px;background:#fff6e5;color:#b26a00;font-size:19px;font-weight:600">Note: kam teekha</div>
          <div style="display:flex;justify-content:space-between;margin:18px 22px 0;font-weight:800;font-size:24px"><span>Total</span><span style="color:#0f9a4f">₹650</span></div></div></div>
      <div data-a="pin .4 1.0" style="position:absolute;left:150px;top:1140px;padding:16px 36px;border-radius:999px;background:#22c36b;color:#fff;font-weight:800;font-size:34px;z-index:8"><span data-a="pulse .6 1.3 2" style="position:absolute;inset:0;border-radius:999px"></span>Accept ✓</div>
      <div data-a="arc 1 1.8" style="position:absolute;left:220px;top:760px;z-index:9;opacity:0">
        <div class="card3" style="position:static;padding:18px 28px;font-weight:800;font-size:32px;display:flex;gap:12px;align-items:center;color:#0f9a4f">${ic('chef', 40)} Order #24</div></div>
      <div data-a="up .6 .5" style="position:absolute;left:500px;top:560px;width:500px;height:210px;border-radius:40px;background:linear-gradient(180deg,#2b3a33,#0e1a14);box-shadow:0 40px 70px rgba(0,0,0,.3);z-index:3">
        <div style="position:absolute;left:36px;top:34px;color:#cfe9db;font-weight:700;font-size:28px;display:flex;gap:12px;align-items:center">${ic('printer', 36)} Kitchen printer</div>
        <i data-a="blink .4 2.8 6" style="position:absolute;right:40px;top:40px;width:26px;height:26px;border-radius:50%;background:#1b5e3a"></i>
        <div style="position:absolute;left:40px;right:40px;bottom:30px;height:18px;border-radius:9px;background:#050a08"></div></div>
      <div style="position:absolute;left:540px;top:752px;width:420px;height:520px;overflow:hidden;z-index:2">
        <div class="kot" data-a="print 1.4 2.8" style="box-shadow:0 20px 40px rgba(0,0,0,.15)">
          <div style="text-align:center"><b>KOT #24</b><br>Table 3 · 8:04 PM</div>
          <div style="border-top:3px dashed #c9d3ce;margin:12px 0"></div>
          <b>2</b> × Paneer Tikka<br><b>1</b> × Masala Dosa<br><b>1</b> × Cold Coffee
          <div style="border-top:3px dashed #c9d3ce;margin:12px 0"></div>Note: <b>kam teekha</b></div></div>
      <div data-a="pin .45 4.5" style="position:absolute;left:820px;top:470px;width:130px;height:130px;border-radius:40px;background:#ffb02e;color:#fff;display:grid;place-items:center;box-shadow:0 20px 40px rgba(255,176,46,.45);z-index:8"><div data-a="ring .8 4.8 2">${ic('bell', 70)}</div></div>
      <div data-a="right .5 5.4" style="position:absolute;left:560px;top:1230px;z-index:8"><div class="lab" style="font-size:28px;padding:14px 24px">Kitchen screen pe <b>bhi live</b></div></div>
    </div>` },
  4: { cls: 'green', html: CSS + ttl(4, 'Step 4 · WhatsApp', 'Bill, feedback, offer.<br><span style="color:#ffe08a">Sab apne aap.</span>') + `
    <div class="p3">
      <div class="ph" data-a="sway 8 0" style="left:470px;top:470px;width:530px;height:830px;transform:rotateY(-20deg) rotateX(6deg)">
        <div class="chat"><div class="chd"><i>${MARK('#13a557', '#fff').replace('<svg', '<svg style="width:40px;height:40px"')}</i><div>Aapka Restaurant<small>online</small></div></div>
          <div class="b in" data-a="pin .4 .8" style="top:130px;transform-origin:0 0"><div class="pdf"><i>PDF</i>Bill #1042 · ₹330</div>Dhanyavaad! Aapka bill<small>8:41 PM</small></div>
          <div class="b in" data-a="pin .4 2.0" style="top:345px;transform-origin:0 0">Khana kaisa laga? ⭐ 1 se 5 reply karein<small>8:42 PM</small></div>
          <div class="b me" data-a="pin .4 3.1" style="top:495px;transform-origin:100% 0">5 ⭐⭐⭐⭐⭐<small>8:45 PM ✓✓</small></div>
          <div class="b in" data-a="pin .4 4.2" style="top:610px;transform-origin:0 0">🎂 Happy Birthday! Agli visit pe <b>10% off</b>. Code: BDAY10<small>9:00 AM</small></div></div></div>
      ${[['chat', 'Auto bill', .9], ['heart', 'Feedback', 2.1], ['tag', 'Offers', 4.3]].map(([n, t, d], i) =>
        `<div class="flo" data-a="left .5 ${d}" style="left:72px;top:${560 + i * 190}px"><div class="o" data-a="float 2.4 ${d} 3">${ic(n, 56)}</div>${t}</div>`).join('')}
      <div data-a="up .5 5.4" style="position:absolute;left:72px;top:1150px;z-index:8"><span class="pill" style="font-size:30px;padding:18px 30px;background:#fff;color:#0f9a4f;border-radius:999px;font-weight:800;box-shadow:0 20px 40px rgba(0,0,0,.2)">5 din free · bitechez.com</span></div>
    </div>` },
};
const C = CLIPS[K];
window.REEL = { dur: 8, segs: [{ start: 0, end: 99, cls: C.cls, html: C.html }] };
