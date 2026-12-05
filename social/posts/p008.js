// Clay mascot carousel: QR order rush
const N = 3;
const clay = (src, h, pos = 'center 30%') => `<div style="position:absolute;left:72px;right:72px;bottom:190px;height:${h}px;border-radius:44px;overflow:hidden;box-shadow:0 40px 80px rgba(14,26,20,.22);z-index:3"><img src="../assets/clay/${src}" style="width:100%;height:100%;object-fit:cover;object-position:${pos}"></div>`;
window.POST = { id: 'p008', slides: [
  { cls: 'dots', html: `${header(1, N)}
    <div class="body" style="top:170px"><span class="tag">Sunday rush</span>
      <div class="h2" style="margin-top:30px;font-size:76px">Har table:<br>"Bhaiya,<br><span class="hl">menu dena!</span>"</div></div>
    ${clay('q1.jpg', 600, 'center 35%')}${chip("4 table, 1 waiter", "Sunday ka haal", "right:100px;bottom:230px", "warn")}${swipe()}` },
  { cls: 'dots', html: `${header(2, N)}
    <div class="body" style="top:170px"><div class="idx">BITECHEZ SE</div>
      <div class="h2" style="font-size:76px">Table pe QR,<br><span class="hl">order khud.</span></div></div>
    ${clay('q4.jpg', 690, 'center 30%')}${chip("QR order · Table 5", "Accept dabao, KOT gaya", "left:100px;bottom:230px")}${swipe()}` },
  { cls: 'green dots', html: `${headerG(3, N)}
    <div class="body" style="top:220px"><div class="h1" style="font-size:100px">Rush mein bhi<br>sab calm.</div>
      <div class="rows" style="margin-top:60px">${row("qr","Table QR menu","Photo aur price ke saath")}${row("bell","Counter pe popup","Accept ya reject")}${row("chef","Seedha kitchen KOT","Bina daude")}</div></div>
    <div class="ft"><span class="pill">5 din free try karo</span><span class="url">bitechez.com · link in bio</span></div>` },
]};
