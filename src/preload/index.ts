import { contextBridge } from 'electron'

// Only whitelisted calls cross into the renderer. The local database API is added on Day 4.
contextBridge.exposeInMainWorld('bitechez', {
  platform: process.platform,
  isDesktop: true
})
