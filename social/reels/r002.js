// Reel 002: "POV: Saturday 8 PM rush" -> QR order, KOT screen, 1-tap bill. VO 35.4 s (Yugandhar, v3)
window.REEL = { dur: 36.8, segs: [
  { start: 0, end: 3.6, cls: 'dark', html: `
    <div class="c" style="top:300px;text-align:center"><div class="badge" data-a="pop .4 0">SATURDAY · 8:00 PM</div>
      <div class="mega" data-a="slam .5 .6" style="margin-top:90px">Raat<br><span style="color:#3ee08a">8 baje.</span></div>
      <div class="mega" data-a="slam .45 2.5" style="margin-top:60px;color:#ff4d3d;font-size:240px">FULL!</div></div>`, cap: '' },
  { start: 3.6, end: 9.2, html: `
    <div class="c" style="top:220px"><div class="badge" data-a="left .4 0">RUSH HOUR</div></div>
    <div class="bubble" data-a="pop .35 .5" style="left:80px;top:500px">Table 5: "MENU DO!"</div>
    <div class="bubble" data-a="pop .35 2.3" style="right:70px;top:760px;transform:rotate(4deg)">Table 2: "BILL!!"</div>
    <div class="bubble" data-a="pop .35 3.9" style="left:120px;top:1030px;transform:rotate(-3deg);background:#fff3dc">Kitchen: "Yeh kiska order?"</div>`,
    cap: 'Sab ek saath <b>chilla rahe hain.</b>' },
  { start: 9.2, end: 11.6, cls: 'dark', html: `
    <div class="paper" data-a="pop .5 0" style="left:250px;top:560px;width:580px;font-size:52px"><div data-a="shake .4 .3 3">Parchi #??<br>2 x ......<br>Table ?</div></div>
    <div class="c" style="top:1180px;text-align:center"><div class="big" data-a="up .4 .3">Yeh parchi<br><span style="color:#ff6b5d">kiski hai?</span></div></div>`, cap: '' },
  { start: 11.6, end: 14.4, cls: 'green', html: `
    <div class="c" style="top:560px;text-align:center"><div data-a="slam .5 0" style="display:inline-grid;place-items:center;width:280px;height:280px;border-radius:76px;background:#fff">${MARK('#13a557', '#fff').replace('<svg', '<svg style="width:190px;height:190px"')}</div>
      <div class="big" data-a="up .45 .9" style="margin-top:70px">Par BiteChez wale<br>restaurant mein?</div></div>`, cap: '' },
  { start: 14.4, end: 19.45, html: `
    <div class="c" style="top:200px"><div class="badge g" data-a="left .35 0">01 · QR ORDER</div><div class="big" data-a="up .45 .2" style="margin-top:36px">Customer<br><span class="hl">khud order</span> karta hai.</div></div>
    ${phone('n-qr-order-m.jpg', 'left:300px;top:760px;width:520px')}`.replace('class="phone"', 'class="phone" data-a="right .45 .3"'), cap: '' },
  { start: 19.45, end: 21.9, html: `
    <div class="c" style="top:200px"><div class="badge g" data-a="left .35 0">02 · KOT</div><div class="big" data-a="up .45 .15" style="margin-top:36px">Seedha<br><span class="hl">kitchen screen.</span></div></div>
    ${phone('m-kitchen.jpg', 'left:300px;top:760px;width:520px')}`.replace('class="phone"', 'class="phone" data-a="right .45 .2"'), cap: '' },
  { start: 21.9, end: 26.3, html: `
    <div class="c" style="top:200px"><div class="badge g" data-a="left .35 0">03 · BILL</div><div class="big" data-a="up .45 .15" style="margin-top:36px">Bill 1 tap.<br><span class="hl">UPI se pay.</span></div></div>
    ${phone('m-pos-cart.jpg', 'left:300px;top:760px;width:520px')}`.replace('class="phone"', 'class="phone" data-a="right .45 .2"')
    + `<div class="chip" data-a="pop .4 2.5" style="left:70px;top:1340px"><span class="dot"></span><div>UPI · Paid<small>bill settle apne aap</small></div></div>`, cap: '' },
  { start: 26.3, end: 29.9, cls: 'green', html: `
    <div class="c" style="top:600px;text-align:center"><div class="big" data-a="up .45 0" style="font-size:150px">Rush wahi.</div>
      <div class="mega" data-a="slam .5 1.8" style="margin-top:50px;font-size:170px"><span class="box">Tension 0.</span></div></div>`, cap: '' },
  { start: 29.9, end: 99, cls: 'green', html: `
    <div class="c" style="top:360px;text-align:center"><div class="big" data-a="slam .5 0" style="font-size:150px">5 din</div>
      <div class="mid" data-a="up .5 .3" style="margin-top:20px"><span class="box">FREE trial</span></div>
      <div data-a="pop .5 1.8" style="margin-top:120px"><span class="pill" style="font-size:58px;padding:34px 64px">bitechez.com</span></div>
      <div class="mid" data-a="up .5 3.0" style="margin-top:90px;font-size:64px">Link in bio <span data-a="float 1 3.2 infinite" style="display:inline-block">&#8593;</span></div></div>`, cap: '' },
]};
