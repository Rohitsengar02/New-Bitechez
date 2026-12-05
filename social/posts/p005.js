// Carousel: QR table ordering, end to end
const N = 5;
const step = (i, title, sub, img, chipHtml) => ({ html: `${header(i, N)}
  <div class="body"><div class="idx">STEP 0${i - 1}</div><div class="h2">${title}</div><p class="sub" style="margin-top:26px">${sub}</p></div>
  ${phone(img, 'right:60px;top:640px')}${chipHtml}${swipe()}` });
window.POST = { id: 'p005', slides: [
  { html: `${header(1, N)}
    <div class="body" style="top:250px"><span class="tag">Dine-in owners</span>
      <div class="h1" style="margin-top:44px">"Bhaiya,<br><span class="hl">menu</span> dena!"</div>
      <p class="sub" style="margin-top:40px">Rush mein har table yahi bolti hai.<br><b>QR ordering se yeh awaaz band.</b></p></div>
    ${orb(ICON.qr, 480, 'right:-150px;bottom:40px')}${swipe()}` },
  step(2, 'Table pe<br><span class="hl">QR scan.</span>', 'Photo ke saath poora menu. <b>Koi app download nahi.</b>', 'n-qr-order-m.jpg', chip('Table 4', 'Menu khula', 'left:72px;top:980px')),
  step(3, 'Order seedha<br><span class="hl">counter pe.</span>', 'Popup + ghanti. <b>Accept dabao, KOT kitchen mein.</b>', 'n-incoming-m.jpg', chip('Naya order', 'Table 4 · 3 items', 'left:72px;top:980px', 'warn')),
  step(4, 'Har order<br><span class="hl">track mein.</span>', 'Kya ban raha, kya serve hua, kya baaki. <b>Sab ek list mein.</b>', 'm-orders.jpg', chip('Ready to serve', 'Kitchen se update', 'left:72px;top:980px')),
  { cls: 'green dots', html: `${headerG(5, N)}
    <div class="body" style="top:240px"><div class="h1" style="font-size:104px">Waiter kam,<br>order zyada.</div>
      <div class="h3" style="margin-top:30px"><span class="box">QR se.</span></div>
      <div class="rows" style="margin-top:60px">
        ${row('qr', 'Table QR menu', 'Photo, price, notes ke saath')}
        ${row('bell', 'Counter pe popup + ghanti', 'Koi order miss nahi')}
        ${row('chef', 'Seedha kitchen KOT', 'Har station ko apna')}
      </div></div>
    <div class="ft"><span class="pill">5 din free try karo</span><span class="url">bitechez.com · link in bio</span></div>` },
]};
