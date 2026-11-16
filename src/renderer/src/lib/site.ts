import { isDesktop } from './platform'

export const SITE = 'https://bitechez.com'

/** A page of the website (help, policies): same site on the web, bitechez.com from the desktop and mobile apps. */
export const sitePage = (path: string) => (isDesktop || location.protocol === 'file:' || location.protocol === 'capacitor:' ? SITE : location.origin) + path
