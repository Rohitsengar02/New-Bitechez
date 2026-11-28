import { EventEmitter } from 'node:events'
import { redis } from '../redis.js'

// Live updates for guests' browsers (website order tracking). A change anywhere is published on the cache's
// pub/sub, so every API process tells the browsers it holds open. Without the cache it still works in one process.

const CHANNEL = 'bz:live'
const local = new EventEmitter()
local.setMaxListeners(0)

let sub: ReturnType<typeof redis.duplicate> | null = null
let subOk = false
function ensureSub() {
  if (sub) return
  try {
    sub = redis.duplicate()
    sub.on('error', () => (subOk = false))
    sub.on('ready', () => (subOk = true))
    sub.on('message', (_ch: string, msg: string) => local.emit(msg))
    void sub.subscribe(CHANNEL).then(() => (subOk = true)).catch(() => (subOk = false))
  } catch {
    sub = null
  }
}

/** Something about `key` changed (for example `siteorder:<id>`). */
export async function publishLive(key: string) {
  ensureSub()
  if (subOk) {
    try {
      await redis.publish(CHANNEL, key)
      return
    } catch {
      /* fall through */
    }
  }
  local.emit(key)
}

/** Calls `fn` whenever `key` changes. Returns the unsubscribe function. */
export function onLive(key: string, fn: () => void) {
  ensureSub()
  local.on(key, fn)
  return () => void local.off(key, fn)
}

const streams = new Set<() => void>()
/** Remembers an open browser stream so a shutdown can end it. Returns the forget function. */
export function trackStream(end: () => void) {
  streams.add(end)
  return () => void streams.delete(end)
}

export async function stopLive() {
  for (const end of [...streams]) end()
  streams.clear()
  try {
    await sub?.quit()
  } catch {
    /* ignore */
  }
  sub = null
}
