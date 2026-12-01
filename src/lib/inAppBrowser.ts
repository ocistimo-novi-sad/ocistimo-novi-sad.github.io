/**
 * In-app browsers (#202): a link opened from Messenger, Facebook, Instagram
 * and similar apps loads in the app's own web view, not in Chrome or Safari.
 *
 * Google sign-in does not work there. The pop-up is blocked, the redirect
 * fallback loses its state on the way back ("missing initial state"), and
 * Google refuses embedded web views anyway (403 disallowed_useragent). The
 * only fix is to send the visitor to a real browser.
 */

export type InAppBrowserApp =
  | 'messenger'
  | 'facebook'
  | 'instagram'
  | 'viber'
  | 'tiktok'
  | 'snapchat'
  | 'linkedin'
  | 'line'
  | 'other';

export type InAppPlatform = 'android' | 'ios' | 'other';

export interface InAppBrowser {
  app: InAppBrowserApp;
  platform: InAppPlatform;
}

/** Checked in order: Messenger also carries the Facebook markers. */
const APP_PATTERNS: ReadonlyArray<[InAppBrowserApp, RegExp]> = [
  ['messenger', /Orca-Android|MessengerForiOS|MessengerLiteForiOS|\bMessenger\b/i],
  ['facebook', /FBAN\/|FBAV\/|FB_IAB|FBIOS|FB4A/],
  ['instagram', /\bInstagram\b/i],
  ['viber', /\bViber\b/i],
  ['tiktok', /musical_ly|BytedanceWebview|TikTok/i],
  ['snapchat', /Snapchat/i],
  ['linkedin', /LinkedInApp/i],
  ['line', /\bLine\//],
];

function platformOf(userAgent: string): InAppPlatform {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  return 'other';
}

/**
 * Returns the in-app browser the page runs in, or null in a real browser.
 *
 * Besides the apps above, any Android web view (`; wv)` in the user agent)
 * counts, since Google blocks sign-in in all of them. A generic iOS web view
 * is not guessed: a site added to the home screen looks the same, and
 * sign-in works there.
 */
export function detectInAppBrowser(
  userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
): InAppBrowser | null {
  const platform = platformOf(userAgent);
  for (const [app, pattern] of APP_PATTERNS) {
    if (pattern.test(userAgent)) return { app, platform };
  }
  if (platform === 'android' && /;\s*wv\)/.test(userAgent)) {
    return { app: 'other', platform };
  }
  return null;
}

const APP_NAMES: Record<Exclude<InAppBrowserApp, 'other'>, string> = {
  messenger: 'Messenger',
  facebook: 'Facebook',
  instagram: 'Instagram',
  viber: 'Viber',
  tiktok: 'TikTok',
  snapchat: 'Snapchat',
  linkedin: 'LinkedIn',
  line: 'LINE',
};

/** The app's name for the notice, or null when it is not known. */
export function inAppBrowserName(app: InAppBrowserApp): string | null {
  return app === 'other' ? null : APP_NAMES[app];
}

/**
 * An Android intent link that opens the given page in Chrome. In-app
 * browsers hand intent links to the system instead of loading them.
 */
export function chromeIntentUrl(href: string): string {
  const url = new URL(href);
  // The intent's own parameters follow '#', so the page must not carry one.
  url.hash = '';
  const rest = url.href.slice(url.protocol.length + 2);
  const scheme = url.protocol.slice(0, -1);
  return `intent://${rest}#Intent;scheme=${scheme};package=com.android.chrome;end`;
}
