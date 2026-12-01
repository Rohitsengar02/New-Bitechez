// Full menu export and import round trips. Run: npm run test:menu
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categories, menu } from '../src/renderer/src/data/seed'
import { buildMenuFile, parseMenuFile, planMenuFile, menuSheetRows, detectColumns, buildDrafts, planImport, photosToCopy, templateCsv, parseDelimited } from '../src/renderer/src/lib/menuImport'

const BASE = 'https://bitechez.com'
const withPhotos = menu.map((m, i) => ({ ...m, image: i === 0 ? '/api/media/abc' : i === 1 ? 'https://cdn.example.com/p.jpg' : m.image, gstRate: i === 2 ? 18 : m.gstRate, hsn: i === 2 ? '996332' : m.hsn, available: i === 3 ? false : m.available }))

test('complete menu file imports into an empty outlet with every field', () => {
  const file = buildMenuFile(categories, withPhotos, { outlet: 'Spice Hub', base: BASE })
  const parsed = parseMenuFile(JSON.stringify(file))!
  assert.ok(parsed)
  const plan = planMenuFile(parsed, [], [], true)
  assert.equal(plan.newCats.length, categories.length)
  assert.deepEqual(plan.newCats.map((c) => c.name), [...categories].sort((a, b) => a.sort! - b.sort!).map((c) => c.name))
  assert.deepEqual(plan.newCats.map((c) => c.emoji), [...categories].sort((a, b) => a.sort! - b.sort!).map((c) => c.emoji))
  assert.equal(plan.adds.length, menu.length)
  const catName = (id: string, list: { id: string; name: string }[]) => list.find((c) => c.id === id)?.name
  for (const src of withPhotos) {
    const got = plan.adds.find((a) => a.name === src.name)!
    assert.ok(got, src.name)
    assert.equal(got.price, src.price)
    assert.equal(got.veg, src.veg)
    assert.equal(got.code, src.code)
    assert.equal(catName(got.category, plan.newCats), catName(src.category, categories))
    assert.deepEqual(got.variants?.map((v) => [v.name, v.price]), src.variants?.map((v) => [v.name, v.price]))
    assert.deepEqual(got.addOns?.map((v) => [v.name, v.price]), src.addOns?.map((v) => [v.name, v.price]))
    assert.equal(got.available, src.available)
    assert.equal(got.gstRate, src.gstRate)
  }
  assert.equal(plan.adds.find((a) => a.name === withPhotos[0].name)!.image, 'https://bitechez.com/api/media/abc')
  assert.equal(plan.adds.find((a) => a.name === withPhotos[2].name)!.hsn, '996332')
})

test('importing the file again updates instead of duplicating', () => {
  const file = buildMenuFile(categories, withPhotos, { base: BASE })
  const plan = planMenuFile(file, categories, withPhotos, true)
  assert.equal(plan.adds.length, 0)
  assert.equal(plan.newCats.length, 0)
  assert.equal(plan.updates.length, menu.length)
  const skip = planMenuFile(file, categories, withPhotos, false)
  assert.equal(skip.updates.length, 0)
  assert.equal(skip.skipped, menu.length)
})

test('Excel export reads back through the normal importer', () => {
  const rows = menuSheetRows(categories, withPhotos, BASE).map((r) => r.map((c) => (c == null ? '' : String(c))))
  const { headerRow, map } = detectColumns(rows)
  assert.equal(headerRow, 0)
  for (const f of ['name', 'category', 'price', 'variants', 'addOns', 'veg', 'code', 'description', 'tag', 'prepMins', 'stock', 'available', 'image', 'station', 'gstRate', 'hsn']) assert.ok(map[f as keyof typeof map] !== undefined, `column ${f}`)
  const drafts = buildDrafts({ name: 'Menu', rows }, headerRow, map, { useSheetAsCategory: false, defaultCategory: 'Other' }, [])
  assert.equal(drafts.filter((d) => !d.problem).length, menu.length)
  const plan = planImport(drafts, [], [], true)
  assert.equal(plan.adds.length, menu.length)
  for (const src of withPhotos) {
    const got = plan.adds.find((a) => a.name === src.name)!
    assert.equal(got.veg, src.veg, src.name)
    assert.deepEqual(got.variants?.map((v) => v.price), src.variants?.map((v) => v.price))
    assert.equal(got.addOns?.length, src.addOns?.length)
    assert.equal(got.available, src.available !== false)
  }
  assert.equal(plan.adds.find((a) => a.name === withPhotos[2].name)!.gstRate, 18)
  assert.equal(plan.adds.find((a) => a.name === withPhotos[1].name)!.image, 'https://cdn.example.com/p.jpg')
})

test('template headings are all recognised', () => {
  const rows = parseDelimited(templateCsv())
  const { map } = detectColumns(rows)
  assert.ok(map.veg !== undefined && map.prepMins !== undefined && map.half !== undefined)
})

test('only photos from other sites are copied', () => {
  const file = buildMenuFile(categories, withPhotos, { base: BASE })
  const plan = planMenuFile(file, [], [], true)
  const list = photosToCopy(plan.adds, plan.updates, ['bitechez.com'])
  assert.deepEqual(list.map((x) => x.url), ['https://cdn.example.com/p.jpg'])
})

test('other JSON is not mistaken for a menu file', () => {
  assert.equal(parseMenuFile('{"items":[{"name":"Tea","price":10}]}'), null)
  assert.throws(() => parseMenuFile('{"kind":"bitechez-menu","version":9,"items":[],"categories":[]}'))
})
