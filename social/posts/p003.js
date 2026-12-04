// Carousel: night-time cash counting -> live payment split, phone reports, WhatsApp day report
const N = 4;
window.POST = { id: 'p003', slides: [
  { html: `${header(1, N)}
    <div class="body" style="top:250px"><span class="tag">Restaurant owners</span>
      <div class="h1" style="margin-top:44px">Raat 11 baje<br><span class="hl">galla</span> gin<br>rahe ho?</div>
      <p class="sub" style="margin-top:40px">Cash, UPI, card, sab alag.<br>Hisaab phir bhi nahi milta. <b>Ab nahi.</b></p></div>
    ${orb(ICON.moon, 480, 'right:-150px;bottom:40px')}${swipe()}` },
  { html: `${header(2, N)}
    <div class="body"><div class="idx">01</div><div class="h2">Har payment<br><span class="hl">apne aap</span> alag.</div>
      <p class="sub" style="margin-top:26px">Cash, UPI, card. <b>Din bhar ka total, live.</b></p></div>
    ${phone('m-reports.jpg', 'right:60px;top:640px')}
    ${chip('Payment modes', 'Bill ke saath hi update', 'left:72px;top:900px')}
    ${chip('GST report ready', 'Excel + PDF', 'left:72px;top:1060px')}${swipe()}` },
  { html: `${header(3, N)}
    <div class="body"><div class="idx">02</div><div class="h2">Ghar baithe<br><span class="hl">sale dekho.</span></div>
      <p class="sub" style="margin-top:26px">Restaurant mein na ho, phir bhi<br><b>har bill, har order phone pe.</b></p></div>
    ${phone('m-dashboard.jpg', 'right:60px;top:660px')}
    ${chip('Day close report', 'WhatsApp pe, har raat', 'left:72px;top:960px')}${swipe()}` },
  { cls: 'green dots', html: `${headerG(4, N)}
    <div class="body" style="top:260px"><div class="h1" style="font-size:104px">Hisaab<br>2 minute mein.</div>
      <div class="h3" style="margin-top:30px"><span class="box">Neend poori.</span></div>
      <p class="sub" style="margin-top:40px;max-width:820px">Shift close karo, report WhatsApp pe. Billing, KOT, stock aur GST, <b>sab ek app mein.</b></p></div>
    ${orb(ICON.chart, 460, 'right:-120px;bottom:220px')}
    <div class="ft"><span class="pill">5 din free try karo</span><span class="url">bitechez.com · link in bio</span></div>` },
]};
