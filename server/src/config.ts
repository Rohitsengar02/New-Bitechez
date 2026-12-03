// All settings come from environment variables. The server refuses to start in production
// when a required secret is missing, so a half-configured deploy never goes live.

const env = process.env

function required(name: string, devDefault?: string): string {
  const v = env[name]
  if (v && v.trim()) return v.trim()
  if (env.NODE_ENV !== 'production' && devDefault !== undefined) return devDefault
  throw new Error(`Missing required environment variable ${name}`)
}

const withScheme = (v: string) => (v && !/^https?:\/\//.test(v) ? `http://${v}` : v)

const num = (name: string, d: number) => {
  const v = Number(env[name])
  return Number.isFinite(v) && env[name] !== '' && env[name] !== undefined ? v : d
}

export const config = {
  production: env.NODE_ENV === 'production',
  port: num('PORT', 8080),
  host: env.HOST ?? '0.0.0.0',
  /** Public URL of this API, used for webhooks from OpenWA and Cashfree. */
  publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || 'http://localhost:8080').replace(/\/$/, ''),
  /** Comma separated list of web origins allowed to call the API (the site, the admin panel). */
  corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  databaseUrl: required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/bitechez'),
  databaseSsl: env.DATABASE_SSL === 'true',
  redisUrl: required('REDIS_URL', 'redis://localhost:6379'),
  /** Secret used to sign OTP tokens and pepper password hashes. 32+ random characters. */
  appSecret: required('APP_SECRET', 'dev-secret-change-me-dev-secret-change-me'),
  sessionDays: num('SESSION_DAYS', 30),
  adminSessionHours: num('ADMIN_SESSION_HOURS', 12),
  /** First boot creates this admin when there is none. */
  adminEmail: env.ADMIN_EMAIL ?? '',
  adminPassword: env.ADMIN_PASSWORD ?? '',
  openwa: {
    // Render hands over a private service as host:port, so add http:// when the scheme is missing.
    url: withScheme(env.OPENWA_URL ?? '').replace(/\/$/, ''),
    apiKey: env.OPENWA_API_KEY ?? '',
    webhookSecret: env.OPENWA_WEBHOOK_SECRET ?? '',
    /** URL OpenWA uses to reach this API (inside Docker this is the service name). */
    callbackUrl: (env.OPENWA_CALLBACK_URL || env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || 'http://localhost:8080').replace(/\/$/, '')
  },
  /** Cashfree Payment Gateway (Developers > API keys). Webhooks are signed with the same secret key. */
  cashfree: {
    appId: env.CASHFREE_APP_ID ?? '',
    secretKey: env.CASHFREE_SECRET_KEY ?? '',
    /** 'production' for real money, 'sandbox' for test keys. */
    env: (env.CASHFREE_ENV === 'sandbox' ? 'sandbox' : 'production') as 'sandbox' | 'production',
    /** Only for tests: point the API at a mock server. */
    apiUrl: env.CASHFREE_API_URL ?? ''
  },
  /** Folder with the built web app (landing, POS, guest QR, admin). Served on the same domain. */
  webDir: env.WEB_DIR ?? '',
  fieldWebDir: env.FIELD_WEB_DIR ?? '',
  /** Only for local development: return OTP codes in the API response when no WhatsApp number is linked. */
  otpDevEcho: env.OTP_DEV_ECHO === 'true' && env.NODE_ENV !== 'production'
}

if (config.production && config.appSecret.length < 32) throw new Error('APP_SECRET must be at least 32 characters')

export type Config = typeof config
