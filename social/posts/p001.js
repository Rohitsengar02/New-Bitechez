// Carousel: 3 leaks (stock, discounts, lost customers) -> BiteChez fix
const N = 5;
const leak = (i, title, sub, fix, visual) => ({ html: `${header(i, N)}
  <div class="body"><div class="idx">LEAK 0${i - 1}</div><div class="h2">${title}</div><p class="sub" style="margin-top:26px;max-width:900px">${sub}</p></div>
  <div style="position:absolute;left:72px;top:820px;width:430px;z-index:5">
    <div class="tag" style="margin-bottom:22px">BiteChez fix</div>
    <p style="font-size:38px;font-weight:700;line-height:1.3">${fix}</p>
  </div>${visual}${swipe()}` });
window.POST = { id: 'p001', slides: [
  { html: `${header(1, N)}
    <div class="body" style="top:250px"><span class="tag">Restaurant owners</span>
      <div class="h1" style="margin-top:44px">Paisa kahan<br><span class="hl">leak</span> ho<br>raha hai?</div>
      <p class="sub" style="margin-top:40px">3 jagah jahan restaurant chupke se<br>nuksaan karta hai. <b>Aapka kaunsa hai?</b></p></div>
    ${orb('<span class="num">3</span>', 480, 'right:-150px;bottom:40px')}${swipe()}` },
  leak(2, 'Stock gayab,<br><span class="hl">hisaab nahi.</span>', 'Paneer 2 kg kam hai. Kisne use kiya? <b>Kisi ko nahi pata.</b>',
    'Recipe-wise stock. Kam hote hi alert.',
    phone('m-inventory.jpg', 'right:60px;top:610px') + chip('Paneer · 2.14 kg', 'Low stock alert', 'right:400px;top:1010px', 'warn')),
  leak(3, 'Discount kisne<br><span class="hl">diya?</span>', 'Counter pe 20% off de diya. <b>Owner ko pata bhi nahi.</b>',
    'Har staff ka apna PIN. Discount limit aap set karo.',
    crop('n-access.jpg', { x: 690, y: 40, w: 880, h: 760, W: 520, sw: 1600, style: 'right:40px;top:640px;transform:rotate(2deg)' }) + chip('Cashier', 'Discount up to 10% only', 'right:380px;top:1130px')),
  leak(4, 'Customer aaya,<br><span class="hl">wapas nahi aaya.</span>', 'Na number, na offer, na yaad. <b>Woh kahin aur chala gaya.</b>',
    'Loyalty points + WhatsApp offers, apne aap.',
    phone('m-marketing-cards.jpg', 'right:60px;top:610px') + chip('Birthday offer bheja', 'WhatsApp · automatic', 'right:400px;top:1000px')),
  { cls: 'green dots', html: `${headerG(5, N)}
    <div class="body" style="top:220px"><div class="h1" style="font-size:104px">Teeno leak.</div><div class="h3" style="margin-top:26px"><span class="box">Ek app se band.</span></div>
      <div class="rows" style="margin-top:70px">
        ${row('box', 'Stock + low-stock alerts', 'Recipe-wise, kg aur litre mein')}
        ${row('shield', 'Staff PIN + permissions', 'Kaun kya kar sakta hai, aap decide karo')}
        ${row('heart', 'Loyalty + WhatsApp offers', 'Customer wapas aata hai')}
      </div></div>
    <div class="ft"><span class="pill">5 din free try karo</span><span class="url">bitechez.com · link in bio</span></div>` },
]};
