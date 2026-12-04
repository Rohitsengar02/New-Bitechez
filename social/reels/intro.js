// BiteChez brand intro reel (19.8 s). VO starts at 1.6 s. Technique: logo built live like a design tool, hard cuts on each feature word, match cut phone -> logo.
const BIG_MARK = (px, fill = '#fff', cut = '#13a557') => MARK(fill, cut).replace('<svg', `<svg style="width:${px}px;height:${px}px"`);
const CURSOR = `<svg viewBox="0 0 24 24" style="width:64px;height:64px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.4))"><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#0e1a14" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const css = `<style>
.bp{background:#0b1410;color:#cfe9db;font-family:'JetBrains Mono',ui-monospace,monospace}
.bp .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(62,224,138,.08) 2px,transparent 2px),linear-gradient(90deg,rgba(62,224,138,.08) 2px,transparent 2px);background-size:90px 90px}
.lbl{position:absolute;font-size:26px;letter-spacing:2px;color:#3ee08a;font-weight:600}
.frame{position:absolute;border:3px solid #3ee08a}
.frame i{position:absolute;width:22px;height:22px;background:#0b1410;border:3px solid #3ee08a}
.sq{position:absolute;border-radius:120px;background:linear-gradient(150deg,#27c770,#0c8a45);box-shadow:0 40px 120px rgba(34,195,107,.45)}
@keyframes grow{from{transform:scale(0)}to{transform:scale(1)}}
@keyframes curs1{0%{transform:translate(0,0)}100%{transform:translate(480px,480px)}}
@keyframes curs2{0%{transform:translate(480px,480px)}50%{transform:translate(380px,300px)}100%{transform:translate(380px,300px) scale(.85)}}
@keyframes stroke{from{stroke-dashoffset:400}to{stroke-dashoffset:0}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes print{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes fly{0%{transform:translate(-700px,0) rotate(-12deg)}100%{transform:none}}
@keyframes scan{0%{top:12%}50%{top:82%}100%{top:12%}}
@keyframes bar{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes conv{to{transform:translate(var(--x),var(--y)) scale(.2);opacity:0}}
@keyframes morph{0%{border-radius:70px;width:560px;height:1000px;left:260px;top:460px}100%{border-radius:120px;width:520px;height:520px;left:280px;top:620px}}
@keyframes wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
@keyframes ring{from{transform:scale(.3);opacity:.9}to{transform:scale(2.6);opacity:0}}
.ticket{position:absolute;background:#fff;color:#0e1a14;border-radius:28px;box-shadow:0 40px 90px rgba(0,0,0,.25);font-family:Poppins;padding:44px 48px}
.ticket .r{display:flex;justify-content:space-between;font-size:40px;line-height:1.8}
.word{position:absolute;left:0;right:0;text-align:center;font-weight:800;font-size:150px;letter-spacing:-6px;line-height:1}
</style>`;
const shotWord = (w, color = '#0e1a14') => `<div class="word" data-a="slam .35 0" style="top:250px;color:${color}">${w}</div>`;
window.REEL = { dur: 19.8, segs: [
  // 01 BLUEPRINT 0-1.6: cursor drags out the app-icon square on a grid
  { start: 0, end: 1.6, cls: 'bp', html: css + `<div class="grid"></div>
    <div class="lbl" style="left:70px;top:90px">BITECHEZ / APP ICON</div><div class="lbl" style="right:70px;top:90px">1080 × 1920</div>
    <div class="frame" data-a="grow .9 .2" style="left:280px;top:700px;width:520px;height:520px;transform-origin:0 0"><i style="left:-14px;top:-14px"></i><i style="right:-14px;top:-14px"></i><i style="left:-14px;bottom:-14px"></i><i style="right:-14px;bottom:-14px"></i></div>
    <div class="lbl" data-a="fade .3 .9" style="left:280px;top:1250px">W 520  H 520  R 120</div>
    <div class="lbl" data-a="fade .3 1.1" style="right:280px;top:1250px;color:#ffb02e">#13A557</div>
    <div data-a="curs1 .9 .2" style="position:absolute;left:290px;top:710px">${CURSOR}</div>` },
  // 02 BUILD 1.6-3.6: square fills green, B-fork mark strokes in, "Ek app... poora restaurant"
  { start: 1.6, end: 3.6, cls: 'bp', html: css + `<div class="grid"></div>
    <div class="lbl" style="left:70px;top:90px">BITECHEZ / APP ICON</div><div class="lbl" style="right:70px;top:90px">FILL ✓</div>
    <div class="sq" data-a="grow .45 0" style="left:280px;top:700px;width:520px;height:520px;display:grid;place-items:center">
      <div data-a="fade .5 .35">${BIG_MARK(340)}</div></div>
    <div data-a="curs2 .8 .1" style="position:absolute;left:290px;top:710px">${CURSOR}</div>
    <div class="c" style="top:1360px;text-align:center;font-family:Poppins;color:#fff"><div class="mid" data-a="up .4 .3">Ek app.</div><div class="mid" data-a="up .4 .8" style="color:#3ee08a">Poora restaurant.</div></div>` },
  // 03 BILLING 3.6-4.5
  { start: 3.6, end: 4.5, html: css + shotWord('Billing.') + `
    <div class="ticket" data-a="print .5 .05" style="left:200px;top:600px;width:680px">
      <div style="font-weight:800;font-size:44px;margin-bottom:16px">BiteChez · Table 4</div>
      <div class="r"><span>Paneer Tikka</span><b>₹280</b></div><div class="r"><span>Butter Naan × 4</span><b>₹200</b></div><div class="r"><span>Mango Lassi</span><b>₹120</b></div>
      <div class="r" style="border-top:4px dashed #d7dedb;margin-top:14px;padding-top:14px"><span>Total + GST</span><b style="color:#0f9a4f">₹630</b></div></div>
    <div class="pill dark" data-a="pop .3 .4" style="position:absolute;left:340px;top:1380px;font-size:44px">1 tap ✓</div>` },
  // 04 KOT 4.5-5.6
  { start: 4.5, end: 5.6, cls: 'dark', html: css + shotWord('KOT.', '#fff') + `
    <div class="ticket" data-a="fly .45 0" style="left:240px;top:620px;width:600px;border-left:18px solid #ffb02e">
      <div style="font-weight:800;font-size:44px">KOT #42 · Tandoor</div><div class="r"><span>2 × Paneer Tikka</span></div><div class="r"><span>Note: kam teekha</span></div></div>
    <div class="chip" data-a="pop .3 .5" style="left:300px;top:1180px"><span class="dot"></span><div>Kitchen screen pe<small>turant</small></div></div>` },
  // 05 QR 5.6-6.9
  { start: 5.6, end: 6.9, html: css + shotWord('QR order.') + `
    <div style="position:absolute;left:290px;top:560px;width:500px;height:860px;border-radius:70px;background:#0e1a14;padding:22px" data-a="up .4 0">
      <div style="width:100%;height:100%;border-radius:52px;background:#fff;display:grid;place-items:center;position:relative;overflow:hidden">
        <div style="width:300px;height:300px;color:#0e1a14">${ICON.qr.replace('<svg', '<svg style="width:300px;height:300px"')}</div>
        <div data-a="scan 1 .2" style="position:absolute;left:40px;right:40px;height:8px;background:#22c36b;box-shadow:0 0 30px #22c36b"></div></div></div>` },
  // 06 WHATSAPP 6.9-8.1
  { start: 6.9, end: 8.1, cls: 'green', html: css + shotWord('WhatsApp bill.', '#fff').replace('font-size:150px', 'font-size:120px') + `
    <div data-a="right .35 .05" style="position:absolute;right:120px;top:640px;width:700px;background:#fff;color:#0e1a14;border-radius:40px 40px 8px 40px;padding:40px;font-family:Poppins;box-shadow:0 30px 60px rgba(0,0,0,.2)">
      <div style="font-size:38px;font-weight:600">Shukriya! Aapka bill 🧾</div>
      <div style="margin-top:24px;display:flex;gap:24px;align-items:center;background:#e8f8ee;border-radius:24px;padding:24px"><div style="width:90px;height:110px;border-radius:14px;background:#ff4d3d;color:#fff;display:grid;place-items:center;font-weight:800;font-size:30px">PDF</div><div style="font-size:34px;font-weight:600">Bill_TBL4.pdf<br><small style="color:#5b6b63;font-weight:400">₹630 · Paid</small></div></div></div>
    <div data-a="left .35 .45" style="position:absolute;left:120px;top:1120px;background:#dcf8c6;color:#0e1a14;border-radius:40px 40px 40px 8px;padding:30px 40px;font-size:38px;font-weight:600">Rate us ★★★★★</div>` },
  // 07 HISAAB 8.1-10.8: bars rise, then 4 icons converge (match cut into the phone/logo)
  { start: 8.1, end: 10.8, html: css + shotWord('Poora hisaab.') .replace('font-size:150px', 'font-size:120px') + `
    <div style="position:absolute;left:140px;right:140px;top:620px;height:620px;display:flex;align-items:flex-end;gap:40px">
      ${[38, 62, 48, 86, 70, 100].map((h, i) => `<div data-a="bar .45 ${0.1 + i * .08}" style="flex:1;height:${h}%;border-radius:22px 22px 8px 8px;background:${i === 5 ? 'linear-gradient(#27c770,#0c8a45)' : '#cdeedb'};transform-origin:bottom"></div>`).join('')}</div>
    <div class="c" style="top:1330px;text-align:center"><div class="mid" data-a="up .4 1.0">Sab <span class="hl">ek jagah.</span></div></div>
    ${['rupee', 'chef', 'qr', 'chat'].map((ic, i) => `<div class="orb" data-a="pop .3 ${1.5 + i * .08}" style="width:170px;height:170px;left:${[90, 820, 90, 820][i]}px;top:${[480, 480, 1500, 1500][i]}px;--x:${[450, -280, 450, -280][i]}px;--y:${[460, 460, -560, -560][i]}px"><div data-a="conv .45 2.15" style="width:100%;height:100%;display:grid;place-items:center">${ICON[ic].replace("<svg", "<svg style=\"width:90px;height:90px\"")}</div></div>`).join('')}` },
  // 08 MILIYE 10.8-11.9: green square pulses on white, rings
  { start: 10.8, end: 11.9, html: css + `
    <div class="sq" data-a="grow .4 0" style="left:280px;top:620px;width:520px;height:520px;display:grid;place-items:center">${BIG_MARK(340)}</div>
    <div data-a="ring 1 .1" style="position:absolute;left:280px;top:620px;width:520px;height:520px;border-radius:50%;border:10px solid #22c36b"></div>
    <div class="c" style="top:1320px;text-align:center"><div class="mid" data-a="up .35 .2">Miliye...</div></div>` },
  // 09 LOGO 11.9-15.6: big reveal on green
  { start: 11.9, end: 15.6, cls: 'green', html: css + `
    <div data-a="ring 1.2 0" style="position:absolute;left:340px;top:440px;width:400px;height:400px;border-radius:50%;border:12px solid rgba(255,255,255,.7)"></div>
    <div data-a="slam .45 0" style="position:absolute;left:340px;top:440px;width:400px;height:400px;border-radius:100px;background:#fff;display:grid;place-items:center;box-shadow:0 40px 100px rgba(0,0,0,.2)">${BIG_MARK(270, '#13a557', '#fff')}</div>
    <div class="c" style="top:930px;text-align:center"><div data-a="wipe .5 .25" style="font-weight:800;font-size:190px;letter-spacing:-8px;line-height:1">BiteChez</div>
      <div class="mid" data-a="up .45 .9" style="margin-top:70px;font-size:70px">Restaurant chalao,</div>
      <div class="mid" data-a="up .45 1.25" style="margin-top:14px;font-size:70px"><span class="box">tension nahi.</span></div></div>` },
  // 10 CTA 15.6-end
  { start: 15.6, end: 99, cls: 'green', html: css + `
    <div style="position:absolute;left:440px;top:330px;width:200px;height:200px;border-radius:52px;background:#fff;display:grid;place-items:center" data-a="pop .35 0">${BIG_MARK(135, '#13a557', '#fff')}</div>
    <div class="c" style="top:640px;text-align:center"><div class="big" data-a="up .4 .05" style="font-size:150px">5 din</div>
      <div class="mid" data-a="up .4 .25" style="margin-top:20px"><span class="box">FREE trial</span></div>
      <div data-a="pop .45 .6" style="margin-top:110px"><span class="pill" style="font-size:60px;padding:36px 70px">bitechez.com</span></div>
      <div class="mid" data-a="up .4 1.1" style="margin-top:80px;font-size:60px">Link in bio <span data-a="float 1 1.3 infinite" style="display:inline-block">↑</span></div></div>` },
]};
