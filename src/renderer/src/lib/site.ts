import { isApp } from './platform'

export const SITE = 'https://bitechez.com'

/** A page of the website (help, policies): same site on the web, bitechez.com from the desktop and mobile apps. */
export const sitePage = (path: string) => (isApp || location.protocol === 'file:' || location.protocol === 'capacitor:' ? SITE : location.origin) + path
