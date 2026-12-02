// Mock Google OAuth + Sheets v4 for test/field.test.mjs. Run: node test/gsmock.mjs (port 2786)
// and start the server with GOOGLE_TOKEN_URL=http://localhost:2786/token GSHEET_API_URL=http://localhost:2786
import http from 'node:http'
const sheets = new Map() // tab -> rows (arrays)
const tabs = new Set(['Sheet1'])
const j = (res, code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)) }
http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/_rows') return j(res, 200, Object.fromEntries(sheets))
  if (u.pathname === '/token') return new URLSearchParams(b).get('assertion')?.split('.').length === 3 ? j(res, 200, { access_token: 'tok', expires_in: 3600 }) : j(res, 400, { error_description: 'bad jwt' })
  if (req.headers.authorization !== 'Bearer tok') return j(res, 401, { error: { message: 'no auth' } })
  let m
  if ((m = u.pathname.match(/^\/v4\/spreadsheets\/([\w-]+)$/))) return j(res, 200, { properties: { title: 'Leads' }, sheets: [...tabs].map((t) => ({ properties: { title: t } })) })
  if ((m = u.pathname.match(/^\/v4\/spreadsheets\/([\w-]+):batchUpdate$/))) { const t = JSON.parse(b).requests[0].addSheet.properties.title; tabs.add(t); sheets.set(t, []); return j(res, 200, {}) }
  if ((m = u.pathname.match(/^\/v4\/spreadsheets\/([\w-]+)\/values\/(.+?)(:append)?$/))) {
    const rng = decodeURIComponent(m[2]); const tab = rng.match(/^'(.+)'!/)[1]; const rows = sheets.get(tab) ?? []; sheets.set(tab, rows)
    if (m[3]) { const row = JSON.parse(b).values[0]; rows.push(row); const n = rows.length; return j(res, 200, { updates: { updatedRange: `'${tab}'!A${n}:AE${n}` } }) }
    if (req.method === 'GET') return j(res, 200, { values: rows.map((r) => [r[0] ?? '']) })
    const n = Number(rng.match(/!A(\d+)/)[1]); rows[n - 1] = JSON.parse(b).values[0]; return j(res, 200, {})
  }
  j(res, 404, { error: { message: 'nf ' + u.pathname } })
}).listen(2786, () => console.log('mock google on 2786'))
