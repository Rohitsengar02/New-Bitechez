// Builds the website's static pages: help, contact, legal policies, account deletion, plus
// robots.txt, sitemap.xml and the web app manifest. Plain HTML so Google, Play Store and
// App Store reviewers and payment gateways can read them without JavaScript.
// Run: node scripts/site-pages.mjs   (web:build runs it first)

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// ---- Business details. Change these here and rebuild; every page picks them up. ----
const SITE = 'https://bitechez.com'
const BRAND = 'BiteChez'
const LEGAL_NAME = 'BiteChez' // registered business name, as on your GST certificate
const EMAIL = 'support@bitechez.com'
const PHONE = '' // e.g. +91 98xxx xxxxx (leave empty to hide)
const ADDRESS = 'India' // registered business address
const GRIEVANCE_OFFICER = 'Grievance Officer, BiteChez'
const UPDATED = '16 November 2026'
const REFUND_DAYS = 7

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../src/renderer/public')
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const nav = [
  ['Help centre', '/help/'],
  ['Contact', '/contact/'],
  ['About', '/about/']
]
const legal = [
  ['Privacy policy', '/privacy/'],
  ['Terms of service', '/terms/'],
  ['Refund policy', '/refund-policy/'],
  ['Cancellation policy', '/cancellation-policy/'],
  ['Delivery policy', '/shipping-policy/'],
  ['Security', '/security/'],
  ['Delete account', '/delete-account/']
]

const contactLine = () => `<a href="mailto:${EMAIL}">${EMAIL}</a>${PHONE ? ` or <a href="tel:${PHONE.replace(/\s/g, '')}">${PHONE}</a>` : ''}`

const css = `
:root{--ink:#141a18;--ink2:#3b4743;--mute:#66746f;--line:#e6ebe8;--bg:#fbfaf5;--g:#0fb866;--g6:#059652;--g9:#0b3d2a;--s:#ffb02e}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 'Plus Jakarta Sans',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
a{color:var(--g6);text-underline-offset:3px}a:hover{color:var(--g9)}
.wrap{max-width:860px;margin:0 auto;padding:0 16px}
header{position:sticky;top:0;z-index:5;background:rgb(251 250 245/.9);backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
header .wrap{max-width:1100px;display:flex;align-items:center;justify-content:space-between;height:64px;gap:12px}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink);font-weight:800;font-size:19px;letter-spacing:-.02em}
.logo i{position:relative;display:grid;place-items:center;width:34px;height:34px;border-radius:11px;background:linear-gradient(135deg,#31d17f,#059652)}
.logo i::after{content:'';position:absolute;top:-2px;right:-2px;width:9px;height:9px;border-radius:9px;background:var(--s);box-shadow:0 0 0 2px var(--bg)}
.logo b{color:var(--g6)}
header nav{display:flex;gap:4px;align-items:center}
header nav a{padding:8px 12px;border-radius:999px;color:var(--ink2);text-decoration:none;font-size:14px;font-weight:600}
header nav a:hover{background:#eef3f0;color:var(--ink)}
header nav a.cta{background:var(--ink);color:#fff}
@media(max-width:640px){header nav a.h{display:none}}
.hero{padding-top:56px;padding-bottom:28px}
.eyebrow{display:inline-flex;gap:8px;align-items:center;padding:4px 12px;border-radius:999px;background:#e7f8ee;color:var(--g6);font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}
h1{font-family:'Instrument Serif',Georgia,serif;font-weight:400;font-size:clamp(38px,6vw,58px);line-height:1.02;letter-spacing:-.01em;margin:16px 0 10px}
h1 em{color:var(--g6)}
.lead{font-size:18px;color:var(--mute);margin:0}
.meta{font-size:13px;color:var(--mute);margin-top:14px}
main{padding-bottom:64px}
.card{background:#fff;border:1px solid var(--line);border-radius:24px;padding:28px clamp(18px,4vw,40px);box-shadow:0 20px 50px -40px rgb(11 61 42/.35)}
h2{font-size:21px;line-height:1.3;margin:34px 0 8px;letter-spacing:-.01em}
h2:first-child{margin-top:0}
h3{font-size:17px;margin:22px 0 4px}
p,li{color:var(--ink2)}ul,ol{padding-left:22px}li{margin:4px 0}
table{width:100%;border-collapse:collapse;font-size:15px;margin:10px 0}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--ink);font-weight:700;background:#f6f8f7}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));margin:18px 0}
.tile{display:block;background:#fff;border:1px solid var(--line);border-radius:20px;padding:20px;text-decoration:none;color:var(--ink);transition:transform .2s,box-shadow .2s}
.tile:hover{transform:translateY(-2px);box-shadow:0 18px 40px -28px rgb(11 61 42/.45);color:var(--ink)}
.tile b{display:block;font-size:16px}.tile span{display:block;font-size:14px;color:var(--mute);margin-top:4px}
details{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px 18px;margin:10px 0}
summary{cursor:pointer;font-weight:700;color:var(--ink)}details p{margin:10px 0 2px}
.note{background:#fff8eb;border:1px solid #ffe2ad;border-radius:16px;padding:14px 18px;color:#6b4a0d}
.btn{display:inline-block;background:var(--g);color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px}
.btn:hover{background:var(--g6);color:#fff}
footer{background:var(--g9);color:#cfe9db;padding:44px 0 26px;font-size:14px}
footer .wrap{max-width:1100px}
footer .cols{display:grid;gap:28px;grid-template-columns:1.4fr 1fr 1fr}
@media(max-width:720px){footer .cols{grid-template-columns:1fr 1fr}footer .cols>div:first-child{grid-column:1/-1}}
footer h4{color:#fff;margin:0 0 10px;font-size:14px}
footer ul{list-style:none;padding:0;margin:0}footer li{margin:6px 0}
footer a{color:#cfe9db;text-decoration:none}footer a:hover{color:#fff}
footer .logo{color:#fff}footer .logo b{color:#7be3ac}footer .logo i::after{box-shadow:0 0 0 2px var(--g9)}
footer .base{border-top:1px solid rgb(255 255 255/.12);margin-top:30px;padding-top:18px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;color:#9cc7b1}
`

const logo = `<a class="logo" href="/" aria-label="${BRAND} home"><i aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M7 3v7a2 2 0 0 0 4 0V3"/><path d="M9 12v9"/><path d="M17 3c-1.7 1.2-2.5 3-2.5 6s1.1 3.6 2.5 3.6V21"/></svg></i><span>Bite<b>Chez</b></span></a>`

function page({ slug, title, h1, lead, description, body, schema = [], crumb }) {
  const url = `${SITE}${slug}`
  const ld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url, description, inLanguage: 'en-IN', isPartOf: { '@type': 'WebSite', name: BRAND, url: SITE }, dateModified: '2026-11-16' },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: crumb ?? title, item: url }] },
    ...schema
  ]
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | ${BRAND}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#fbfaf5">
<link rel="icon" href="/icon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:title" content="${esc(title)} | ${BRAND}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:locale" content="en_IN">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)} | ${BRAND}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}/og-image.png">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>${css.replace(/\n/g, '')}</style>
</head>
<body>
<header><div class="wrap">${logo}<nav aria-label="Main">${nav.map(([l, h]) => `<a class="h" href="${h}">${l}</a>`).join('')}<a class="cta" href="/#/register">Start free</a></nav></div></header>
<main>
<div class="wrap hero"><span class="eyebrow">${esc(crumb ?? title)}</span><h1>${h1}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${slug !== '/help/' && slug !== '/contact/' && slug !== '/about/' ? `<p class="meta">Last updated ${UPDATED}</p>` : ''}</div>
<div class="wrap"><div class="card">${body}</div></div>
</main>
<footer><div class="wrap"><div class="cols">
<div>${logo}<p style="max-width:300px;margin-top:12px">The restaurant POS for billing, kitchen tickets, tables, QR ordering and online payments. Made in India.</p></div>
<div><h4>${BRAND}</h4><ul><li><a href="/">Home</a></li><li><a href="/#/register">Create account</a></li><li><a href="/#/login">Log in</a></li>${nav.map(([l, h]) => `<li><a href="${h}">${l}</a></li>`).join('')}</ul></div>
<div><h4>Policies</h4><ul>${legal.map(([l, h]) => `<li><a href="${h}">${l}</a></li>`).join('')}</ul></div>
</div><div class="base"><span>© 2026 ${esc(LEGAL_NAME)}. All rights reserved.</span><span>Questions? ${contactLine()}</span></div></div></footer>
</body>
</html>
`
}

// ------------------------------------------------------------------ content

const pages = []

pages.push({
  slug: '/privacy/',
  title: 'Privacy policy',
  h1: 'Privacy <em>policy</em>',
  lead: `How ${BRAND} collects, uses and protects the data of restaurant owners, their staff and their guests.`,
  description: `${BRAND} privacy policy: what data the restaurant POS collects, why, how long it is kept, who it is shared with and your rights under India's DPDP Act 2023.`,
  body: `
<p>This policy explains how ${esc(LEGAL_NAME)} ("${BRAND}", "we", "us") handles personal data when you use the ${BRAND} website at ${SITE}, the ${BRAND} web, Windows, Android and iOS apps, and the guest QR ordering pages (together, the "Service"). It is written to meet the Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000 and its rules.</p>
<h2>1. Who is responsible</h2>
<p>For the restaurant account (owner and manager logins, subscription and billing) ${BRAND} is the data fiduciary. For the restaurant's own business records, such as its menu, bills, customer list and staff list, the restaurant is the data fiduciary and ${BRAND} processes that data on its behalf, only to run the Service.</p>
<h2>2. Data we collect</h2>
<table><tr><th>Data</th><th>From whom</th><th>Why</th></tr>
<tr><td>Name, mobile number, email address, password (stored only as a salted hash)</td><td>Restaurant owners and managers</td><td>Create and secure the account, sign in, send login codes</td></tr>
<tr><td>Restaurant name, address, GSTIN, outlets, plan</td><td>Owners</td><td>Print GST bills, run outlets, manage the subscription</td></tr>
<tr><td>Menu, tables, orders, bills, payments, stock, staff names, roles and PINs (hashed)</td><td>The restaurant's devices</td><td>Run billing, kitchen tickets, reports and sync between counters</td></tr>
<tr><td>Guest name, mobile number, order and rating</td><td>Guests using QR ordering, or entered by the restaurant</td><td>Send the order to the kitchen, send the bill on WhatsApp if the restaurant uses it, loyalty points</td></tr>
<tr><td>Payment status and reference numbers</td><td>Cashfree or Razorpay</td><td>Confirm subscription and bill payments. We never see or store card numbers, UPI PINs or bank passwords.</td></tr>
<tr><td>IP address, device type, app version, sign-in times</td><td>Your device</td><td>Security, preventing abuse and fixing problems</td></tr>
</table>
<p>We do not sell personal data, show advertising or use it to build advertising profiles. The app does not track you across other apps or websites.</p>
<h2>3. Device permissions</h2>
<ul><li><b>Camera</b> (optional): to scan table QR codes or take menu photos. Photos are uploaded only when you choose to save them.</li><li><b>Local network and Bluetooth or USB</b> (optional): to reach receipt printers and other counters in the restaurant.</li><li><b>Notifications</b> (optional): for new orders and kitchen alerts.</li></ul>
<p>We do not access contacts, location, microphone, SMS or call logs.</p>
<h2>4. Who we share data with</h2>
<p>Only service providers we need to run the Service, under contracts that require them to protect the data:</p>
<ul><li>Our cloud server host in India, which stores the database and backups.</li><li>Cashfree Payments and Razorpay, which process payments.</li><li>WhatsApp, when a restaurant links its own number to send bills and messages to its guests.</li></ul>
<p>We may also disclose data when Indian law, a court order or a government authority lawfully requires it.</p>
<h2>5. How long we keep data</h2>
<ul><li>Account and restaurant data: while the account is active.</li><li>When an owner deletes the account, all restaurant data, outlets, menus, bills, customers, staff and photos are erased from our live systems at once, and from backups within 30 days.</li><li>Invoices for paid ${BRAND} subscriptions: kept for 8 years, as Indian tax law requires. Only the invoice details are kept, not the restaurant's business data.</li><li>Security logs: up to 180 days.</li></ul>
<h2>6. How we protect data</h2>
<p>All traffic uses HTTPS. Passwords and PINs are stored as salted hashes. Payment gateway secrets are encrypted with AES-256-GCM. Data on the Windows counter is kept in an encrypted database. Access is limited by role, every sensitive action is written to an audit log, and sign-in is rate limited. Read more on our <a href="/security/">security page</a>.</p>
<h2>7. Your rights</h2>
<p>You can ask to see, correct or erase your personal data, withdraw consent, and nominate someone to act for you. Owners can edit or export most data in the app and can <a href="/delete-account/">delete the account</a> themselves. Guests should first contact the restaurant they ordered from, and can also write to us. We reply within 30 days.</p>
<h2>8. Children</h2>
<p>The Service is for businesses and is not meant for anyone under 18. We do not knowingly collect children's data.</p>
<h2>9. Cookies and local storage</h2>
<p>We use only the storage the app needs to work: your sign-in, your device's settings and offline data. We do not use advertising or third-party tracking cookies.</p>
<h2>10. Changes</h2>
<p>If we make important changes we will tell owners in the app or by email before they take effect.</p>
<h2>11. Grievance officer</h2>
<p>${esc(GRIEVANCE_OFFICER)}<br>${esc(ADDRESS)}<br>Email: ${contactLine()}</p>
<p>We acknowledge complaints within 48 hours and resolve them within 30 days. If you are not satisfied, you may approach the Data Protection Board of India.</p>`
})

pages.push({
  slug: '/terms/',
  title: 'Terms of service',
  h1: 'Terms of <em>service</em>',
  lead: `The agreement between ${BRAND} and the restaurants that use it.`,
  description: `${BRAND} terms of service for the restaurant POS: accounts, subscriptions, free trial, acceptable use, data ownership, uptime and liability.`,
  body: `
<p>These terms are an agreement between ${esc(LEGAL_NAME)} ("${BRAND}") and the business that creates a ${BRAND} account ("you"). By creating an account or using the Service you accept them on behalf of your business.</p>
<h2>1. The Service</h2>
<p>${BRAND} is restaurant point-of-sale software: billing, kitchen tickets, tables, QR ordering, online payments, inventory, reports and related tools, available on the web, Windows, Android and iOS.</p>
<h2>2. Your account</h2>
<ul><li>You must be 18 or older and able to enter a contract for your business.</li><li>Give correct details, including GSTIN where you print GST bills. You are responsible for the bills and tax returns of your business.</li><li>Keep passwords and staff PINs secret. You are responsible for what happens under your logins. Tell us at once if you suspect misuse.</li></ul>
<h2>3. Plans, trial and payment</h2>
<ul><li>Plans, prices and limits are shown on our website and in the app. Prices are in Indian rupees and GST is added where it applies.</li><li>Plans start with a 5-day free trial. No payment is taken during the trial.</li><li>Subscriptions are prepaid for 12 months or longer (12, 24, 36 or 48 months). They do not renew automatically: you renew by paying again from the app.</li><li>If a plan ends without renewal the account becomes read-only after a short grace period. Your data is not deleted because of a lapsed plan.</li><li>Refunds follow our <a href="/refund-policy/">refund policy</a>. Cancelling follows our <a href="/cancellation-policy/">cancellation policy</a>.</li></ul>
<h2>4. Online payments from your guests</h2>
<p>When you connect your own Cashfree or Razorpay account, guest payments go straight to that account. ${BRAND} is not a party to those payments and does not hold the money. Refunds, chargebacks and disputes with your guests are between you, your guest and your payment provider.</p>
<h2>5. Your data</h2>
<p>Your menus, bills, customers and other business records belong to you. You give us permission to store and process them only to provide the Service. You can export them, and you can delete your account at any time. You are responsible for having the right to collect your guests' data and for sending them only messages they agreed to.</p>
<h2>6. Acceptable use</h2>
<p>Do not use the Service to break the law, evade tax, send spam or unwanted WhatsApp messages, upload harmful code, try to get into other accounts, overload or reverse-engineer the Service, or resell it without our written permission. We may suspend accounts that do.</p>
<h2>7. Availability and support</h2>
<p>We work to keep the Service available at all times and billing keeps working on the counter without internet. Planned maintenance is announced in the app. Support is available by email at ${contactLine()}.</p>
<h2>8. Changes</h2>
<p>We may improve or change features. If we change prices or these terms in a way that matters, we will tell you at least 30 days before, and the change applies from your next renewal.</p>
<h2>9. Suspension and termination</h2>
<p>You may stop using the Service and delete your account at any time. We may suspend or end an account for non-payment, a serious breach of these terms or when the law requires. Where possible we will warn you first and give you time to export your data.</p>
<h2>10. Liability</h2>
<p>The Service is provided with reasonable skill and care. To the extent the law allows, ${BRAND} is not liable for indirect or consequential losses such as lost profits, and our total liability for any claim is limited to the fees you paid us in the 12 months before it. Nothing here limits liability that cannot be limited under Indian law.</p>
<h2>11. Law and disputes</h2>
<p>These terms are governed by the laws of India. We will first try to resolve any dispute by talking to you. If that fails, the courts of India have jurisdiction.</p>
<h2>12. Contact</h2>
<p>${esc(LEGAL_NAME)}, ${esc(ADDRESS)}. Email: ${contactLine()}</p>`
})

pages.push({
  slug: '/refund-policy/',
  title: 'Refund policy',
  h1: 'Refund <em>policy</em>',
  lead: 'When and how we refund payments for BiteChez plans.',
  description: `${BRAND} refund policy for restaurant POS subscriptions: free trial, ${REFUND_DAYS}-day refund on your first payment, refund timelines and how to ask.`,
  body: `
<p>This policy covers payments made to ${BRAND} for subscription plans. Payments that your guests make to your restaurant through your own Cashfree or Razorpay account are refunded by your restaurant, not by ${BRAND}.</p>
<h2>1. Try before you pay</h2>
<p>Every paid plan starts with a free trial, so you can set up your menu, print bills and test the Service before paying anything.</p>
<h2>2. First payment: ${REFUND_DAYS}-day refund</h2>
<p>If you are not happy, ask for a refund within ${REFUND_DAYS} days of your first paid subscription payment and we will refund it in full.</p>
<h2>3. Renewals</h2>
<p>Renewal payments are not refundable once the new period has started. Because plans do not renew automatically, you are never charged without paying yourself.</p>
<h2>4. Payments taken by mistake</h2>
<p>If you were charged twice, charged the wrong amount, or paid but the plan was not activated, we refund the extra amount in full, whenever you tell us.</p>
<h2>5. Plan changes</h2>
<p>To move to a bigger plan, pay for it from More tools → Subscription and it starts at once. If you upgrade within a few days of paying for the current plan, write to us and we will adjust the difference. Moving to a smaller plan applies from your next renewal, and the current period is not refunded.</p>
<h2>6. How to ask for a refund</h2>
<p>Email ${contactLine()} from the email address or mobile number on the account, with your restaurant name and the payment reference shown in More tools → Subscription.</p>
<h2>7. When you get the money</h2>
<p>Approved refunds are started within 2 working days and go back to the original payment method. The bank or card usually shows it within 5 to 7 working days.</p>`
})

pages.push({
  slug: '/cancellation-policy/',
  title: 'Cancellation policy',
  h1: 'Cancellation <em>policy</em>',
  lead: 'How to stop or cancel your BiteChez plan.',
  description: `${BRAND} cancellation policy: subscriptions do not renew automatically, cancel any time, what happens to your data, and how to delete your account.`,
  body: `
<h2>1. No automatic renewal</h2>
<p>${BRAND} plans are prepaid for 12 months or longer and do not renew automatically. To cancel, simply do not renew. There is no cancellation fee and no notice period.</p>
<h2>2. What happens when a plan ends</h2>
<ul><li>You get a short grace period to renew.</li><li>After that, the account becomes read-only: you can still sign in, see reports and export data, but you cannot create new bills on paid features.</li><li>You can switch to the free Starter plan at any time, if it is available, from More tools → Subscription.</li></ul>
<h2>3. Cancelling during a trial</h2>
<p>Nothing is charged during a free trial, so there is nothing to cancel. If you do not choose a plan the trial simply ends.</p>
<h2>4. Cancelling and deleting everything</h2>
<p>If you want your account and all its data removed, follow the steps on our <a href="/delete-account/">delete account page</a>.</p>
<h2>5. Refunds</h2>
<p>Refunds for a cancelled plan follow our <a href="/refund-policy/">refund policy</a>.</p>
<h2>6. Guest orders</h2>
<p>Orders that guests place at a restaurant through ${BRAND} QR menus are cancelled by the restaurant. Please speak to the restaurant staff.</p>
<h2>Need help?</h2>
<p>Write to ${contactLine()}.</p>`
})

pages.push({
  slug: '/shipping-policy/',
  title: 'Delivery policy',
  crumb: 'Delivery policy',
  h1: 'Delivery <em>policy</em>',
  lead: 'How the BiteChez service is delivered after you pay.',
  description: `${BRAND} delivery and shipping policy: the restaurant POS is software delivered online, activated instantly after payment. No physical goods are shipped.`,
  body: `
<h2>1. Digital service, nothing shipped</h2>
<p>${BRAND} is software. We do not sell or ship physical goods, so there are no shipping charges and no delivery address is needed.</p>
<h2>2. When you get access</h2>
<ul><li>Your account works as soon as you sign up.</li><li>After a successful payment the plan is activated at once, usually within a minute. You will see the new plan and its end date in More tools → Subscription.</li><li>The Windows app can be downloaded from our website at any time. The Android and iOS apps are delivered by Google Play and the App Store.</li></ul>
<h2>3. If activation is delayed</h2>
<p>If you paid but the plan is not active within 30 minutes, write to ${contactLine()} with the payment reference. We will activate it or refund the payment.</p>
<h2>4. Hardware</h2>
<p>Receipt printers, cash drawers and computers are bought by the restaurant from any shop. ${BRAND} does not sell or deliver hardware.</p>`
})

pages.push({
  slug: '/delete-account/',
  title: 'Delete your account',
  crumb: 'Delete account',
  h1: 'Delete your <em>account</em>',
  lead: `How to delete your ${BRAND} account and data, and what we keep.`,
  description: `How to delete a ${BRAND} restaurant account and all of its data from the app or by email, and what is kept for tax law.`,
  body: `
<h2>Delete from the app</h2>
<ol><li>Sign in as the restaurant <b>owner</b>.</li><li>Open <b>More tools → Settings → Account</b>.</li><li>Tap <b>Delete account</b>, type <b>DELETE</b>, enter your password and confirm.</li></ol>
<p>You are signed out on every device straight away.</p>
<p><a class="btn" href="/#/app">Open ${BRAND}</a></p>
<h2>Delete by email</h2>
<p>If you cannot sign in, email ${contactLine()} from the email address or mobile number on the account with the subject "Delete my account". We confirm it is you and delete the account within 7 days.</p>
<h2>What is deleted</h2>
<ul><li>The restaurant, its outlets and owner and manager logins</li><li>Menus, photos, tables, orders, bills, payments records, stock and reports</li><li>Customers, guest orders, ratings and loyalty points</li><li>Staff, roles and PINs, WhatsApp link and payment gateway keys</li></ul>
<p>Data is erased from our live systems at once and from backups within 30 days.</p>
<h2>What we keep</h2>
<p>Invoices for ${BRAND} subscriptions you paid for (amount, date, plan and the restaurant name) are kept for 8 years because Indian tax law requires it. Nothing else is kept.</p>
<div class="note">Deleting the account also signs out every counter and removes the restaurant's data from it. Export anything you need from Settings → Data before deleting.</div>
<h2>Guests</h2>
<p>If you ordered at a restaurant that uses ${BRAND} and want your details removed, ask the restaurant, or write to us and we will pass it on.</p>`
})

pages.push({
  slug: '/security/',
  title: 'Security',
  h1: 'How we keep your data <em>safe</em>',
  lead: 'The protections built into BiteChez, from the counter to the cloud.',
  description: `${BRAND} security: encrypted data, HTTPS everywhere, hashed passwords and PINs, role-based access, audit logs, rate limiting and daily backups.`,
  body: `
<h2>In transit</h2><p>Every connection to ${BRAND} uses HTTPS with modern TLS and HSTS. The website sends a strict content security policy and refuses to be framed by other sites.</p>
<h2>At rest</h2><ul><li>Data on the Windows counter is stored in an encrypted SQLCipher database.</li><li>Payment gateway secrets are encrypted with AES-256-GCM before they are saved.</li><li>Passwords are hashed with scrypt and a unique salt. Staff PINs are hashed too.</li><li>The cloud database runs on a private network and is backed up every day.</li></ul>
<h2>Access</h2><ul><li>Owners decide what each role and each staff member can see and do.</li><li>Voids, discounts, refunds and other sensitive actions can need a manager's approval and are written to a tamper-evident audit log.</li><li>Sign-in, login codes and payments are rate limited, and sessions can be signed out from every device.</li><li>Only the owner can add outlets, connect payments or delete the account.</li></ul>
<h2>Payments</h2><p>Card and UPI details are entered on Cashfree or Razorpay pages and never touch our servers. Payment results are checked with the provider before a bill is marked paid.</p>
<h2>Reporting a problem</h2><p>If you think you found a security issue, email ${contactLine()} with the details. Please give us a fair chance to fix it before sharing it publicly. We reply within 2 working days.</p>`
})

const helpTopics = [
  ['Getting started', [
    ['How do I set up my restaurant?', 'Create an account, add your restaurant details and GSTIN, then add your menu in Item Menu and your tables in Tables. You can bill straight away from the POS screen.'],
    ['Which devices can I use?', 'Any Windows 10 or 11 PC, any modern browser, and Android or iPhone for captains and owners. Use one account on as many counters as your plan allows.'],
    ['Does it work without internet?', 'Yes. Billing, kitchen tickets, tables and printing keep working on the counter. Everything syncs as soon as the internet is back.']
  ]],
  ['Billing and printing', [
    ['How do I connect a receipt printer?', 'Open Printers, add a USB, network or Bluetooth thermal printer (58 or 80 mm), choose what it prints (bills, kitchen tickets or both) and print a test page.'],
    ['How do I add GST to bills?', 'Add your GSTIN and address in More tools → Settings, or for each outlet in More tools → Outlets. Bills then show the CGST and SGST split.'],
    ['How do I void or refund a bill?', 'Open Orders, choose the bill and pick Void or Refund. Depending on your settings a manager may need to approve it. Every void and refund is recorded in the audit log.']
  ]],
  ['QR ordering and payments', [
    ['How do guests order from the table?', 'Print the QR code for each table from Tables. Guests scan it, order from their phone and the order reaches your counter and kitchen.'],
    ['How do I take online payments?', 'Open More tools → Online payments and connect your own Cashfree or Razorpay account. Money goes straight to your bank account.'],
    ['Why is my QR menu closed?', 'QR ordering needs a plan that includes it, an active subscription and the outlet switched on. Check More tools → Subscription.']
  ]],
  ['Outlets, staff and account', [
    ['How do I add another outlet?', 'Open More tools → Outlets and choose Add an outlet. You can copy the menu, tables and team from an outlet you already run. Switch outlets from the top bar.'],
    ['How do I add staff?', 'Open More tools → Staff & roles, add each person with a role and a 4-digit PIN. Staff sign in on the counter with their PIN.'],
    ['I forgot my password', 'On the login page choose Forgot password. We send a code to your registered mobile number so you can set a new one.'],
    ['How do I delete my account?', 'See our delete account page for the steps and what is kept.']
  ]]
]

pages.push({
  slug: '/help/',
  title: 'Help centre',
  h1: 'How can we <em>help?</em>',
  lead: `Answers to common questions about setting up and running ${BRAND}.`,
  description: `${BRAND} help centre: set up your restaurant POS, connect printers, GST bills, QR ordering, online payments, outlets, staff and account help.`,
  schema: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: helpTopics.flatMap(([, qs]) => qs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))) }],
  body: `
<div class="grid" style="margin-top:0">
<a class="tile" href="/contact/"><b>Contact support</b><span>Email us and we reply within one working day.</span></a>
<a class="tile" href="/#/app"><b>Try the live demo</b><span>A full restaurant, no sign-up needed.</span></a>
<a class="tile" href="/delete-account/"><b>Delete your account</b><span>Steps and what we keep.</span></a>
</div>
${helpTopics.map(([h, qs]) => `<h2>${esc(h)}</h2>${qs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}${q.includes('delete') ? ' <a href="/delete-account/">Delete account</a>.' : ''}</p></details>`).join('')}`).join('')}
<h2>Still stuck?</h2><p>Write to ${contactLine()} with your restaurant name and a screenshot if you can.</p>`
})

pages.push({
  slug: '/contact/',
  title: 'Contact and support',
  crumb: 'Contact',
  h1: 'Talk to <em>us</em>',
  lead: 'Support for restaurant owners, staff and guests.',
  description: `Contact ${BRAND} support for help with the restaurant POS, billing, payments, account deletion or privacy questions.`,
  schema: [{ '@context': 'https://schema.org', '@type': 'Organization', name: BRAND, legalName: LEGAL_NAME, url: SITE, logo: `${SITE}/icon.png`, email: EMAIL, ...(PHONE ? { telephone: PHONE } : {}), address: { '@type': 'PostalAddress', addressCountry: 'IN', streetAddress: ADDRESS }, contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', email: EMAIL, ...(PHONE ? { telephone: PHONE } : {}), areaServed: 'IN', availableLanguage: ['English', 'Hindi'] }] }],
  body: `
<div class="grid" style="margin-top:0">
<div class="tile"><b>Email</b><span><a href="mailto:${EMAIL}">${EMAIL}</a></span></div>
${PHONE ? `<div class="tile"><b>Phone and WhatsApp</b><span><a href="tel:${PHONE.replace(/\s/g, '')}">${PHONE}</a></span></div>` : ''}
<div class="tile"><b>Hours</b><span>Monday to Saturday, 10 am to 7 pm IST. Urgent billing problems any day.</span></div>
</div>
<h2>Before you write</h2><p>Many answers are in the <a href="/help/">help centre</a>. When you write, include your restaurant name, the registered mobile number and a screenshot, so we can help faster.</p>
<h2>Guests</h2><p>For a problem with a food order or a payment at a restaurant, please speak to the restaurant first. They can see your order and refund it.</p>
<h2>Business address</h2><p>${esc(LEGAL_NAME)}<br>${esc(ADDRESS)}</p>
<h2>Grievance officer</h2><p>${esc(GRIEVANCE_OFFICER)}, ${contactLine()}. We acknowledge complaints within 48 hours and resolve them within 30 days.</p>`
})

pages.push({
  slug: '/about/',
  title: `About ${BRAND}`,
  crumb: 'About',
  h1: `About <em>${BRAND}</em>`,
  lead: 'Simple, fast tools for busy Indian restaurants.',
  description: `${BRAND} is an Indian restaurant POS for billing, kitchen tickets, tables, QR ordering, online payments and multiple outlets, built to work even without internet.`,
  body: `
<p>${BRAND} started with one idea: billing at a busy counter should never wait for the internet, a slow screen or a confusing menu. We build a point-of-sale system for cafés, quick-service counters, fine dining, cloud kitchens, bakeries, bars and restaurant chains across India.</p>
<h2>What ${BRAND} does</h2>
<ul><li>Fast billing with short codes, split bills, discounts and GST bills</li><li>Kitchen tickets on printers or a kitchen display</li><li>Table floor plans with live status</li><li>QR ordering and online payments straight to your bank account</li><li>Inventory, reports, staff roles, approvals and an audit log</li><li>Multiple outlets, switched in one click</li></ul>
<h2>How we work</h2>
<p>We keep pricing simple and published, never lock your data in, and build every screen for the rush hour. Billing keeps working offline and syncs later.</p>
<p><a class="btn" href="/#/register">Start your free trial</a></p>`
})

// ------------------------------------------------------------------ write

for (const p of pages) {
  const file = resolve(root, `.${p.slug}index.html`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, page(p))
}

const urls = [['/', '1.0', 'weekly'], ...pages.map((p) => [p.slug, ['/help/', '/about/', '/contact/'].includes(p.slug) ? '0.7' : '0.4', 'monthly'])]
writeFileSync(resolve(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, pr, f]) => `  <url><loc>${SITE}${u}</loc><lastmod>2026-11-16</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}
</urlset>
`)

writeFileSync(resolve(root, 'robots.txt'), `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${SITE}/sitemap.xml
`)

writeFileSync(resolve(root, 'manifest.webmanifest'), JSON.stringify({
  name: `${BRAND} POS`,
  short_name: BRAND,
  description: 'Restaurant POS for billing, kitchen tickets, tables, QR ordering and online payments.',
  start_url: '/#/app',
  scope: '/',
  display: 'standalone',
  orientation: 'any',
  background_color: '#fbfaf5',
  theme_color: '#0fb866',
  categories: ['business', 'food', 'productivity'],
  lang: 'en-IN',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
}, null, 2))

console.log(`site pages: ${pages.length} pages, sitemap, robots, manifest`)
