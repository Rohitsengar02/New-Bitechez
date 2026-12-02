import type { CapacitorConfig } from '@capacitor/cli'

// BiteChez Field Android app. Its own app id, so it installs next to the BiteChez POS app.
const config: CapacitorConfig = {
  appId: 'com.bitechez.field',
  appName: 'BiteChez Field',
  webDir: 'dist',
  android: { backgroundColor: '#ffffff' },
  plugins: {
    // API calls to bitechez.com go through the native HTTP stack (no CORS in the WebView).
    CapacitorHttp: { enabled: true }
  }
}

export default config
