// Reel 001: "3 galtiyan" (hand bills, shouting orders, night cash count) -> BiteChez. VO: ElevenLabs v3, Yugandhar, 34.1 s
const A = (src) => `../assets/${src}`;
window.REEL = { dur: 35.6, segs: [
  { start: 0, end: 5.8, html: `
    <div class="c" style="top:300px;text-align:center"><div class="mega" data-a="slam .5 0" style="color:#ff4d3d">RUKO!</div></div>
    <div class="paper" data-a="up .5 1.6" style="left:110px;top:720px;width:420px"><div data-a="shake .5 1.9 4">Parchi #42<br>2 x Paneer<br>1 x Naan<br>₹ ??</div></div>
    <div class="paper" data-a="up .5 2.3" style="right:110px;top:780px;width:400px;transform:rotate(5deg);background:#f3efe2">Register<br>━━━━━━<br>Udhaar: ???<br>Cash: ???</div>
    <div class="c" style="top:1240px;text-align:center"><div class="badge" data-a="pop .5 4.0">YE VIDEO AAPKE LIYE HAI</div></div>`,
    cap: 'Restaurant abhi bhi <b>parchi + register</b> pe?' },
  { start: 5.8, end: 11.45, html: `
    <div class="c" style="top:260px"><div class="badge" data-a="left .4 0">GALTI #1</div><div class="big" data-a="up .5 .3" style="margin-top:40px">Haath se<br><span class="hl">bill.</span></div></div>
    <div class="paper" data-a="up .5 1.2" style="left:120px;top:860px;width:840px;font-size:48px;white-space:nowrap"><div>Butter Chicken ....... ₹340<br>Naan x3 ................ ₹120<br>Total ................. <b>₹410</b></div><div class="strike" data-a="draw .4 3.2" style="top:84%"></div></div>
    <div class="c" style="top:1330px;text-align:center"><div class="mid" data-a="slam .5 4.2" style="color:#ff4d3d">₹50 gaya.</div></div>`,
    cap: 'Ek chhoti si galti, aur <b>paisa gaya.</b>' },
  { start: 11.45, end: 16.5, cls: '', html: `
    <div class="c" style="top:260px"><div class="badge" data-a="left .4 0">GALTI #2</div><div class="big" data-a="up .5 .3" style="margin-top:40px">Kitchen mein<br><span class="hl">chillana.</span></div></div>
    <div class="bubble" data-a="pop .4 1.4" style="left:90px;top:860px">"2 PANEER TIKKA!"</div>
    <div class="bubble" data-a="pop .4 1.9" style="right:80px;top:1020px;transform:rotate(4deg)">"TABLE 5 KA KYA HUA?"</div>
    <div class="bubble" data-a="pop .4 2.6" style="left:170px;top:1190px;transform:rotate(-3deg);background:#ffe9e6">"Bhool gaye!!"</div>`,
    cap: 'Order bhoole, <b>customer naraaz.</b>' },
  { start: 16.5, end: 21.8, cls: 'dark', html: `
    <div class="c" style="top:260px"><div class="badge" data-a="left .4 0">GALTI #3</div><div class="big" data-a="up .5 .3" style="margin-top:40px">Raat 11 baje<br><span style="color:#3ee08a">galla</span> ginna.</div></div>
    <div data-a="pop .6 1.2" style="position:absolute;left:290px;top:830px;width:500px;height:500px;border-radius:50%;border:16px solid #fff;">
      <div style="position:absolute;left:50%;top:50%;width:14px;height:170px;background:#fff;border-radius:8px;transform-origin:50% 0;transform:translateX(-50%) rotate(150deg)"></div>
      <div data-a="spin 2.5 1.2 infinite" style="position:absolute;inset:0"><div style="position:absolute;left:50%;top:50%;width:10px;height:210px;background:#3ee08a;border-radius:8px;transform-origin:50% 0;transform:translateX(-50%) rotate(180deg)"></div></div>
      <div style="position:absolute;left:50%;top:50%;width:40px;height:40px;margin:-20px;border-radius:50%;background:#fff"></div></div>
    <div class="c" style="top:1380px;text-align:center"><div class="mid" data-a="up .5 3.3">Hisaab phir bhi <span style="color:#ff6b5d">nahi milta.</span></div></div>`,
    cap: '' },
  { start: 21.8, end: 23.2, cls: 'green', html: `
    <div class="c" style="top:640px;text-align:center"><div data-a="slam .5 0" style="display:inline-grid;place-items:center;width:300px;height:300px;border-radius:80px;background:#fff">${MARK('#13a557', '#fff').replace('<svg', '<svg style="width:200px;height:200px"')}</div>
    <div class="mega" data-a="up .5 .3" style="margin-top:60px;font-size:170px">BiteChez</div></div>`, cap: '' },
  { start: 23.2, end: 24.55, html: `
    <div class="c" style="top:220px"><div class="big" data-a="left .4 0">Bill <span class="hl">1 tap</span><br>mein.</div></div>
    ${phone('m-pos-cart.jpg', 'left:300px;top:640px;width:540px')}`.replace('class="phone"', 'class="phone" data-a="right .45 .1"'), cap: '' },
  { start: 24.55, end: 26.6, html: `
    <div class="c" style="top:220px"><div class="big" data-a="left .4 0">KOT seedha<br><span class="hl">kitchen screen.</span></div></div>
    ${phone('m-kitchen.jpg', 'left:300px;top:640px;width:540px')}`.replace('class="phone"', 'class="phone" data-a="right .45 .1"'), cap: '' },
  { start: 26.6, end: 29.85, html: `
    <div class="c" style="top:220px"><div class="big" data-a="left .4 0">Hisaab aapke<br><span class="hl">phone pe. Live.</span></div></div>
    ${phone('m-dashboard.jpg', 'left:300px;top:640px;width:540px')}`.replace('class="phone"', 'class="phone" data-a="right .45 .1"')
    + `<div class="chip" data-a="pop .4 1.2" style="left:70px;top:1300px"><span class="dot"></span><div>Day close report<small>WhatsApp pe, har raat</small></div></div>`, cap: '' },
  { start: 29.85, end: 99, cls: 'green', html: `
    <div class="c" style="top:360px;text-align:center"><div class="big" data-a="slam .5 0" style="font-size:150px">5 din</div>
      <div class="mid" data-a="up .5 .3" style="margin-top:20px"><span class="box">FREE trial</span></div>
      <div data-a="pop .5 1.8" style="margin-top:120px"><span class="pill" style="font-size:58px;padding:34px 64px">bitechez.com</span></div>
      <div class="mid" data-a="up .5 3.0" style="margin-top:90px;font-size:64px">Link in bio <span data-a="float 1 3.2 infinite" style="display:inline-block">&#8593;</span></div></div>`, cap: '' },
]};
