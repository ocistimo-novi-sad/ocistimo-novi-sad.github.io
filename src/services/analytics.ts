import type { Analytics } from 'firebase/analytics';
import type { InAppBrowserApp } from '../lib/inAppBrowser';
import { app, firebaseConfig } from './firebase';

/**
 * Google Analytics (GA4) through Firebase Analytics (#193).
 *
 * Runs only in a production build that has a measurement id, i.e. the site on
 * GitHub Pages. Staging, the local dev server (also `npm run dev:prod`, where
 * Vite still reports a development build) and demo mode never load it.
 *
 * Nothing is loaded before the visitor accepts: the SDK is imported only after
 * "Prihvatam", so no request reaches Google before that.
 */
export const analyticsEnabled = Boolean(
  import.meta.env.PROD && firebaseConfig.measurementId && app,
);

/**
 * The consent banner and the switch in "O projektu" also show on the local
 * dev server, so they can be checked there; events are then only logged to
 * the console.
 */
export const consentUiEnabled = analyticsEnabled || import.meta.env.DEV;

export type AnalyticsConsent = 'granted' | 'denied';

const CONSENT_KEY = 'kim-analytics-consent';
/** Dispatched on window when the choice changes, so every view stays in sync. */
export const CONSENT_EVENT = 'kim:analytics-consent';

/** The choice made in this visit, for when storage is blocked. */
let sessionChoice: AnalyticsConsent | null = null;

export function readConsent(): AnalyticsConsent | null {
  try {
    const value = window.localStorage.getItem(CONSENT_KEY);
    if (value === 'granted' || value === 'denied') return value;
  } catch {
    // Storage blocked: fall back to the choice made in this visit.
  }
  return sessionChoice;
}

export function saveConsent(value: AnalyticsConsent): void {
  sessionChoice = value;
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // Private mode or blocked storage: the choice holds for this visit only.
  }
  if (value === 'granted') void start();
  else void stop();
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

interface Loaded {
  sdk: typeof import('firebase/analytics');
  analytics: Analytics;
}

let loading: Promise<Loaded | null> | null = null;

/** Loads and initializes the SDK once; later calls return the same promise. */
function load(): Promise<Loaded | null> {
  if (!analyticsEnabled || !app) return Promise.resolve(null);
  const firebaseApp = app;
  loading ??= (async () => {
    const sdk = await import('firebase/analytics');
    if (!(await sdk.isSupported())) return null;
    // Statistics only: nothing for ads, no Google signals.
    sdk.setConsent({
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    const analytics = sdk.initializeAnalytics(firebaseApp, {
      config: { allow_google_signals: false, allow_ad_personalization_signals: false },
    });
    return { sdk, analytics };
  })().catch((error: unknown) => {
    console.warn('[Kuka i Motika] Analytics did not start', error);
    return null;
  });
  return loading;
}

/**
 * Called when the visitor accepts. Collection is on right after the first
 * load; turning it back on is only needed after "Isključi" in the same visit.
 */
async function start(): Promise<void> {
  const loaded = await load();
  if (!loaded) return;
  loaded.sdk.setConsent({ analytics_storage: 'granted' });
  loaded.sdk.setAnalyticsCollectionEnabled(loaded.analytics, true);
}

async function stop(): Promise<void> {
  const loaded = await loading;
  if (!loaded) return;
  loaded.sdk.setConsent({ analytics_storage: 'denied' });
  loaded.sdk.setAnalyticsCollectionEnabled(loaded.analytics, false);
}

/** Starts analytics on page load for a visitor who already accepted. */
export function startAnalyticsIfConsented(): void {
  if (readConsent() === 'granted') void load();
}

/**
 * Events agreed in #193. Never pass personal data: no names, e-mail
 * addresses, report text, search text or coordinates.
 */
export interface AnalyticsEvents {
  report_form_open: { logged_in: boolean };
  login: { method: 'google' };
  sign_up: { method: 'google' };
  report_submit: { category: string; photo_count: number };
  report_view: { category: string; source: ReportViewSource };
  action_view: { action_status: string };
  resolution_submit: Record<string, never>;
  flag_submit: Record<string, never>;
  guide_finish: Record<string, never>;
  guide_skip: { step: number };
  /** Sign-in was opened inside an app's own browser, where it cannot work (#202). */
  in_app_login_notice: { app: InAppBrowserApp };
  /** The visitor took a way out of that browser. */
  in_app_login_exit: { app: InAppBrowserApp; method: 'chrome' | 'copy_link' };
}

/** Where a report detail was opened from. */
export type ReportViewSource = 'map' | 'list' | 'link' | 'action' | 'my_reports';

export function track<Name extends keyof AnalyticsEvents>(
  name: Name,
  ...[params]: AnalyticsEvents[Name] extends Record<string, never>
    ? []
    : [AnalyticsEvents[Name]]
): void {
  if (readConsent() !== 'granted') return;
  if (!analyticsEnabled) {
    if (import.meta.env.DEV) console.debug('[analytics]', name, params ?? {});
    return;
  }
  void load().then((loaded) => {
    if (loaded) loaded.sdk.logEvent(loaded.analytics, name as string, params);
  });
}
