import type { CapacitorConfig } from '@capacitor/cli'

// Android app: the same POS as the web build, bundled so it opens offline, talking to bitechez.com.
const config: CapacitorConfig = {
  appId: 'com.bitechez.pos',
  appName: 'BiteChez POS',
  webDir: 'out/web',
  android: { backgroundColor: '#ffffff' },
  plugins: {
    // Route fetch through the native HTTP stack so API calls to bitechez.com are not blocked by CORS.
    CapacitorHttp: { enabled: true },
    SplashScreen: { launchAutoHide: true, backgroundColor: '#ffffff' }
  }
}

export default config
