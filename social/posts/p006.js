// Clay mascot carousel: galla / day close
const N = 3;
const clay = (src, h, pos = 'center 30%') => `<div style="position:absolute;left:72px;right:72px;bottom:190px;height:${h}px;border-radius:44px;overflow:hidden;box-shadow:0 40px 80px rgba(14,26,20,.22);z-index:3"><img src="../assets/clay/${src}" style="width:100%;height:100%;object-fit:cover;object-position:${pos}"></div>`;
window.POST = { id: 'p006', slides: [
  { cls: 'dots', html: `${header(1, N)}
    <div class="body" style="top:170px"><span class="tag">Day close</span>
      <div class="h2" style="margin-top:30px;font-size:76px">Raat 11 baje<br>bhi <span class="hl">galla</span><br>match nahi?</div></div>
    ${clay('g2.jpg', 600, 'center 35%')}${chip("Cash + UPI + Card", "Teen jagah hisaab", "right:100px;bottom:230px", "warn")}${swipe()}` },
  { cls: 'dots', html: `${header(2, N)}
    <div class="body" style="top:170px"><div class="idx">BITECHEZ SE</div>
      <div class="h2" style="font-size:76px">Ek tap mein<br><span class="hl">aaj ka hisaab.</span></div></div>
    ${clay('g4.jpg', 690, 'center 30%')}${chip("Day close ✓", "Cash · UPI · Card alag-alag", "left:100px;bottom:230px")}${swipe()}` },
  { cls: 'green dots', html: `${headerG(3, N)}
    <div class="body" style="top:220px"><div class="h1" style="font-size:100px">Galla<br>2 minute mein.</div>
      <div class="rows" style="margin-top:60px">${row("rupee","Payment mode wise total","Cash, UPI, card alag")}${row("chart","Aaj ki sale, item wise","Kya bika, kitna bika")}${row("check","Ek tap day close","Report WhatsApp pe")}</div></div>
    <div class="ft"><span class="pill">5 din free try karo</span><span class="url">bitechez.com · link in bio</span></div>` },
]};
