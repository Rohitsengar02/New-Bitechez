# BiteChez Instagram + YouTube Shorts playbook (Dec 4 – Dec 24, 2026)

Goal: grow @bitechez with 1 Hindi reel + 3 grid posts a day for Indian restaurant, cafe, dhaba and cloud-kitchen owners.

## Rules
- Brand name is **BiteChez** only. Site: bitechez.com. CTA: "5 din free trial · bitechez.com · link in bio".
- Prices if ever shown: Starter ₹599, Growth ₹1,199, Pro ₹1,999 per month, billed yearly (12+ months). Prefer not to show prices.
- Do **not** claim Swiggy/Zomato integration. No fake testimonials, no made-up customer numbers or stats.
- Hinglish (Roman script) on graphics and captions; Hindi (Devanagari) for the voiceover script.
- Look: white + dotted grid or full green gradient slides, Poppins ExtraBold headlines with one green highlight, `01 / 05` counters, Swipe pill, big green orb, phone/app screenshots from `social/assets/`. Alternate white and green so the grid stays checkered.

## How to make things
- Post: write `social/posts/pNNN.js` (copy p001/p002/p003), `node social/kit/render.cjs pNNN social/media`, look at the JPGs, commit + push, use `https://raw.githubusercontent.com/Rohitsengar02/New-Bitechez/<sha>/social/media/pNNN-K.jpg` in Buffer.
- Reel: one ElevenLabs take (`creative_generate_speech`, model `eleven_v3`, voice `jTY1PtbtZ1Tq4CAuXjpt` Yugandhar, generations_count 1, ~30–35 s, brand spelled बाइटचेज़). Download the mp3 to `social/audio/rNNN.mp3` (elevenlabsusercontent.com is allowed). Use the returned word timings to write `social/reels/rNNN.js` (copy r001), then `node social/kit/render-reel.cjs rNNN` and `social/kit/mux.sh rNNN` -> `social/media/bitechez-rNNN.mp4`. Check stills with `--stills`.
- Buffer org "My Organization" 6895acf6d047d19b10f7c8ec. Instagram 6b12432b8541f09ecb3ccbab, YouTube 6b1243478541f09ecb3ccc70. Reel: `instagram.type=reel, shouldShareToFeed=false` (Reels tab only). Short: `youtube.type=short, categoryId 22`.
- Buffer free plan allows only 10 scheduled posts at a time, so schedule one day at a time.
- Times (IST): posts 1:00 PM, 7:30 PM, 9:30 PM; reel + Short 4:00 PM.

## 20-day calendar (reel / 3 posts)
| Day | Reel hook | Posts |
|---|---|---|
| Dec 4 | 3 galtiyan (done) | Paisa leak carousel, KOT single, (Dec 5) Galla carousel |
| Dec 5 | POV: Saturday 8 PM rush | Galla carousel (scheduled), Offline billing single, QR order carousel |
| Dec 6 | Waiter vs QR menu | WhatsApp bill single, Table map carousel, Quiz: guess the leak |
| Dec 7 | Raat ka hisaab 2 min | GST returns carousel, Myth vs fact, Day-close single |
| Dec 8 | Stock chori kaise pakdo | Inventory alerts carousel, Recipe costing single, Checklist post |
| Dec 9 | Discount ka khel | Staff PIN carousel, Roles single, "Owner vs cashier" meme-style post |
| Dec 10 | Customer wapas kaise laaye | Loyalty carousel, Birthday offer single, Gift card post |
| Dec 11 | Mithai/bakery: kilo billing | Sell-by-weight carousel, Coupons single, Save-this tips |
| Dec 12 | Apni website, apne orders | Website carousel, Online order popup single, Before/after |
| Dec 13 | Kitchen bell | Incoming orders carousel, Kitchen display single, Poll-style post |
| Dec 14 | Staff attendance drama | Attendance + payroll carousel, Shifts single, Weekend rush tips |
| Dec 15 | Printer ka jhanjhat | Universal printing carousel, KOT print single, FAQ post |
| Dec 16 | Ghar baithe restaurant chalao | Phone app carousel, Owner reports single, 5 numbers to check daily |
| Dec 17 | Naya restaurant khol rahe ho? | Opening checklist carousel, Menu import single, Setup in 1 day |
| Dec 18 | 2 outlets, 1 app | Multi-outlet carousel, Central menu single, Growth story template |
| Dec 19 | Festive rush ready? | Christmas/New Year prep carousel, Combo offers single, Coupons |
| Dec 20 | Free trial walkthrough | 5-day trial carousel, Plans single, FAQ |
| Dec 21 | Paper vs BiteChez | Comparison carousel, Mistakes single, Save-this checklist |
| Dec 22 | WhatsApp automation | Campaigns carousel, Feedback request single, Hi bot |
| Dec 23 | New Year party orders | NYE rush carousel, Table booking single, Recap of best tips |
| Dec 24 | Recap: 20 din, 20 tips | Best-of carousel, Thank-you single, CTA post |

Adapt using Buffer analytics: repeat formats with higher reach/saves, drop the weakest.

## Reels cut from the 6-min story demo video (Rohit, Dec 4)
Rohit wants the story demo (/mnt/project-files/bitechez/video/demo-story/BiteChez-Story-Demo-1920x1080-HQ.mp4, scene times in source/data.js `TIMES`) cut into reels, keeping its animation, SFX, music and voice. Alternate days: new ElevenLabs reel / demo cut.
Method: `node social/kit/frame.cjs bg.png "<tag>" '<headline with <span class="hl">>' '<sub>'` makes a 1080x1920 frame with a 1080x608 window at y=660; overlay the scaled clip there with ffmpeg, join 2 clips with xfade/acrossfade 0.4 s (see d001: scenes 2 + 4, 11.5-27.5 s and 43.9-69.6 s).
Used so far: d001 = rush hour + QR ordering. Do not use the plans scene (it says yearly prices ₹7k/11k/29k).
