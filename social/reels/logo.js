// BiteChez logo animation, 7 s, 9:16, SFX only. Shots: blueprint build -> menu click -> food wireframes fill -> bill prints -> logo end card.
const BM = (px, fill = '#fff', cut = '#13a557') => MARK(fill, cut).replace('<svg', `<svg style="width:${px}px;height:${px}px"`);
const CUR = `<svg viewBox="0 0 24 24" style="width:70px;height:70px;filter:drop-shadow(0 8px 12px rgba(0,0,0,.45))"><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#0e1a14" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
const S = `<style>
.bp{background:#0a120e} .bp .g{position:absolute;inset:0;background-image:linear-gradient(rgba(62,224,138,.09) 2px,transparent 2px),linear-gradient(90deg,rgba(62,224,138,.09) 2px,transparent 2px);background-size:90px 90px}
.bp .g2{position:absolute;inset:0;background-image:linear-gradient(rgba(62,224,138,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(62,224,138,.035) 1px,transparent 1px);background-size:30px 30px}
.lb{position:absolute;font:600 24px/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:3px;color:#3ee08a}
.fr{position:absolute;border:3px solid #3ee08a} .fr i{position:absolute;width:20px;height:20px;background:#0a120e;border:3px solid #3ee08a}
.sq{position:absolute;border-radius:110px;background:linear-gradient(150deg,#2bd075,#0c8a45);box-shadow:0 50px 130px rgba(34,195,107,.5)}
@keyframes drag{from{transform:scale(0)}to{transform:scale(1)}}
@keyframes c1{0%{transform:translate(0,0)}100%{transform:translate(500px,500px)}}
@keyframes c2{0%{transform:translate(500px,500px)}100%{transform:translate(300px,330px)}}
@keyframes c3{0%{transform:translate(-200px,300px)}60%{transform:translate(120px,160px)}100%{transform:translate(120px,160px)}}
@keyframes fillin{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:none}}
@keyframes dash{from{stroke-dashoffset:900}to{stroke-dashoffset:0}}
@keyframes hi{0%,100%{background:transparent;color:#cfe9db}1%,99%{background:#22c36b;color:#fff}}
@keyframes print{from{transform:translateY(-100%)}to{transform:none}}
@keyframes wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes ring{from{transform:scale(.4);opacity:.9}to{transform:scale(3);opacity:0}}
@keyframes sh{from{transform:translateX(-120%) skewX(-20deg)}to{transform:translateX(220%) skewX(-20deg)}}
@keyframes rise{from{transform:translateY(60px);opacity:0}to{transform:none;opacity:1}}
@keyframes zoomout{from{transform:scale(1.35)}to{transform:scale(1)}}
</style>`;
const handles = `<i style="left:-13px;top:-13px"></i><i style="right:-13px;top:-13px"></i><i style="left:-13px;bottom:-13px"></i><i style="right:-13px;bottom:-13px"></i>`;
const food = (k, label, svg, x) => `<div class="fr" data-a="fillin .25 ${0.05 + k * .12}" style="left:${x}px;top:760px;width:270px;height:270px">${handles}
  <div class="lb" style="top:-44px;left:0">0${k + 1} ${label}</div>
  <svg viewBox="0 0 100 100" style="position:absolute;inset:30px;width:210px;height:210px">${svg}</svg></div>`;
const thali = `<circle cx="50" cy="50" r="44" fill="none" stroke="#3ee08a" stroke-width="2.5" stroke-dasharray="900" data-a="dash .5 .1"/><g data-a="fillin .3 .55"><circle cx="50" cy="50" r="44" fill="#e9eef0"/><circle cx="50" cy="50" r="36" fill="#f7f9fa"/><circle cx="34" cy="38" r="10" fill="#f2a516"/><circle cx="62" cy="36" r="10" fill="#c0392b"/><circle cx="66" cy="62" r="10" fill="#27ae60"/><ellipse cx="38" cy="64" rx="14" ry="9" fill="#fff" stroke="#ddd"/></g>`;
const dosa = `<path d="M10 70 L90 30 L90 70 Z" fill="none" stroke="#3ee08a" stroke-width="2.5" stroke-dasharray="900" data-a="dash .5 .22"/><g data-a="fillin .3 .67"><path d="M10 70 Q50 18 90 30 L90 70 Z" fill="#e8a33d"/><path d="M18 66 Q50 30 86 36" stroke="#c97f1f" stroke-width="3" fill="none"/><circle cx="25" cy="82" r="8" fill="#f5f5f5"/><circle cx="45" cy="84" r="7" fill="#d35400"/></g>`;
const chai = `<rect x="22" y="30" width="46" height="50" rx="6" fill="none" stroke="#3ee08a" stroke-width="2.5" stroke-dasharray="900" data-a="dash .5 .34"/><g data-a="fillin .3 .79"><path d="M22 30 H68 L64 80 H26 Z" fill="#f4e3c8"/><path d="M24 40 H66 L63 78 H27 Z" fill="#b5742f"/><path d="M68 42 q16 2 10 18 q-4 8 -12 6" stroke="#f4e3c8" stroke-width="6" fill="none"/><path d="M38 20 q4-8 0-14 M50 20 q4-8 0-14" stroke="#cfe9db" stroke-width="3" fill="none"/></g>`;
window.REEL = { dur: 7.0, segs: [
  // 01 BLUEPRINT 0-1.4
  { start: 0, end: 1.4, cls: 'bp', html: S + `<div class="g2"></div><div class="g"></div>
    <div class="lb" style="left:70px;top:100px">BITECHEZ / LOGO.FIG</div><div class="lb" style="right:70px;top:100px;color:#ffb02e">● REC</div>
    <div class="fr" data-a="drag .7 .15" style="left:290px;top:700px;width:500px;height:500px;transform-origin:0 0">${handles}</div>
    <div class="sq" data-a="fillin .25 .95" style="left:290px;top:700px;width:500px;height:500px"></div>
    <div class="lb" data-a="fillin .2 .7" style="left:290px;top:1240px">500 × 500 · R110</div><div class="lb" data-a="fillin .2 .8" style="right:290px;top:1240px;color:#ffb02e">#13A557</div>
    <div data-a="c1 .7 .15" style="position:absolute;left:300px;top:710px;z-index:9">${CUR}</div>` },
  // 02 MARK 1.4-2.4: B-fork drops in, cursor opens a menu, items light up
  { start: 1.4, end: 2.4, cls: 'bp', html: S + `<div class="g"></div>
    <div class="sq" style="left:290px;top:700px;width:500px;height:500px;display:grid;place-items:center;overflow:hidden">
      <div data-a="fillin .25 0">${BM(320)}</div><div data-a="sh .5 .3" style="position:absolute;top:0;bottom:0;width:120px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.45),transparent)"></div></div>
    <div data-a="fillin .15 .35" style="position:absolute;left:640px;top:1030px;width:300px;background:#13201a;border:2px solid #24362c;border-radius:20px;padding:14px;font:600 30px Poppins;box-shadow:0 30px 60px rgba(0,0,0,.5)">
      ${['Bill', 'KOT', 'QR order'].map((t, i) => `<div data-a="hi .18 ${0.45 + i * .17}" style="padding:14px 20px;border-radius:12px;color:#cfe9db">${t}</div>`).join('')}</div>
    <div data-a="c2 .35 0" style="position:absolute;left:300px;top:710px;z-index:9">${CUR}</div>` },
  // 03 FOOD 2.4-3.6: wireframes stroke then fill
  { start: 2.4, end: 3.6, cls: 'bp', html: S + `<div class="g2"></div><div class="g"></div>
    <div class="lb" style="left:70px;top:100px">MENU / BUILD</div>
    ${food(0, 'THALI', thali, 75)}${food(1, 'DOSA', dosa, 405)}${food(2, 'CHAI', chai, 735)}
    <div class="lb" data-a="fillin .2 .8" style="left:75px;top:1080px;color:#ffb02e">₹180</div><div class="lb" data-a="fillin .2 .9" style="left:405px;top:1080px;color:#ffb02e">₹120</div><div class="lb" data-a="fillin .2 1.0" style="left:735px;top:1080px;color:#ffb02e">₹30</div>` },
  // 04 BILL 3.6-4.6: receipt prints from a slot
  { start: 3.6, end: 4.6, cls: 'bp', html: S + `<div class="g"></div>
    <div style="position:absolute;left:220px;top:560px;width:640px;height:40px;border-radius:20px;background:#22c36b;z-index:3"></div>
    <div style="position:absolute;left:260px;top:580px;width:560px;height:760px;overflow:hidden;z-index:2">
      <div data-a="print .6 0" style="background:#fff;border-radius:0 0 24px 24px;padding:56px 44px;font:500 36px/1.9 Poppins;color:#0e1a14">
        <div style="text-align:center;font-weight:800;font-size:42px">BiteChez</div>
        <div style="display:flex;justify-content:space-between"><span>Thali</span><b>₹180</b></div><div style="display:flex;justify-content:space-between"><span>Dosa</span><b>₹120</b></div><div style="display:flex;justify-content:space-between"><span>Chai</span><b>₹30</b></div>
        <div style="display:flex;justify-content:space-between;border-top:4px dashed #d7dedb;margin-top:16px;padding-top:16px;font-weight:800"><span>Total</span><span style="color:#0f9a4f">₹330</span></div>
        <div data-a="fillin .2 .65" style="margin:26px auto 0;width:110px;height:110px;border-radius:50%;background:#22c36b;display:grid;place-items:center;color:#fff">${ICON.check.replace('<svg', '<svg style="width:64px;height:64px"')}</div></div></div>` },
  // 05 END CARD 4.6-7.0
  { start: 4.6, end: 99, cls: 'green', html: S + `
    <div data-a="ring 1.1 0" style="position:absolute;left:340px;top:560px;width:400px;height:400px;border-radius:50%;border:14px solid rgba(255,255,255,.7)"></div>
    <div data-a="zoomout .6 0" style="position:absolute;left:340px;top:560px;width:400px;height:400px;border-radius:100px;background:#fff;display:grid;place-items:center;box-shadow:0 50px 120px rgba(0,0,0,.22);overflow:hidden">${BM(270, '#13a557', '#fff')}
      <div data-a="sh .7 .9" style="position:absolute;top:0;bottom:0;width:140px;background:linear-gradient(90deg,transparent,rgba(19,165,87,.18),transparent)"></div></div>
    <div class="c" style="top:1050px;text-align:center"><div data-a="wipe .45 .3" style="font-weight:800;font-size:200px;letter-spacing:-8px;line-height:1">BiteChez</div>
      <div data-a="rise .4 .8" style="margin-top:50px;font:600 44px Poppins;letter-spacing:8px;opacity:.9">RESTAURANT POS</div>
      <div data-a="rise .4 1.1" style="margin-top:60px"><span class="pill" style="font-size:40px">bitechez.com</span></div></div>` },
]};
