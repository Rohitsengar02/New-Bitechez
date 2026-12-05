// Clay mascot carousel: KOT seedha kitchen
const N = 3;
const clay = (src, h, pos = 'center 30%') => `<div style="position:absolute;left:72px;right:72px;bottom:190px;height:${h}px;border-radius:44px;overflow:hidden;box-shadow:0 40px 80px rgba(14,26,20,.22);z-index:3"><img src="../assets/clay/${src}" style="width:100%;height:100%;object-fit:cover;object-position:${pos}"></div>`;
window.POST = { id: 'p007', slides: [
  { cls: 'dots', html: `${header(1, N)}
    <div class="body" style="top:170px"><span class="tag">Kitchen</span>
      <div class="h2" style="margin-top:30px;font-size:76px">Parchi <span class="hl">kho gayi,</span><br>order late?</div></div>
    ${clay('k1.jpg', 600, 'center 35%')}${chip("Table 6 ka order?", "Kitchen ko pata hi nahi", "right:100px;bottom:230px", "warn")}${swipe()}` },
  { cls: 'dots', html: `${header(2, N)}
    <div class="body" style="top:170px"><div class="idx">BITECHEZ SE</div>
      <div class="h2" style="font-size:76px">Order lete hi<br><span class="hl">KOT kitchen mein.</span></div></div>
    ${clay('k3.jpg', 690, 'center 35%')}${chip("KOT #31 printed", "Kitchen screen + ghanti", "left:100px;bottom:230px")}${swipe()}` },
  { cls: 'green dots', html: `${headerG(3, N)}
    <div class="body" style="top:220px"><div class="h1" style="font-size:100px">Parchi nahi,<br>seedha KOT.</div>
      <div class="rows" style="margin-top:60px">${row("chef","Har station ka alag KOT","Tandoor, chinese, bar")}${row("bell","Naye order pe ghanti","Koi order miss nahi")}${row("check","Ready hote hi update","Waiter ko turant pata")}</div></div>
    <div class="ft"><span class="pill">5 din free try karo</span><span class="url">bitechez.com · link in bio</span></div>` },
]};
