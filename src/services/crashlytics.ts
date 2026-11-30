import type { Crashlytics } from 'firebase/crashlytics';
import { app } from './firebase';

/**
 * Firebase Crashlytics for web (#197). It sends errors visitors hit to the
 * Crashlytics dashboard, with the stack trace mapped back to the source.
 *
 * It runs only in the production site build: deploy.yml sets
 * VITE_CRASHLYTICS_ENABLED. Local dev, a local `npm run build` and demo mode
 * (no Firebase app) send nothing. The SDK is a separate chunk loaded right
 * after start, so it does not slow down the first render.
 */
const enabled =
  import.meta.env.PROD && import.meta.env.VITE_CRASHLYTICS_ENABLED === 'true' && app !== null;

type CrashlyticsModule = typeof import('firebase/crashlytics');
type Attributes = Record<string, string | number | boolean>;

let sdk: { mod: CrashlyticsModule; instance: Crashlytics } | null = null;

// Errors reported while the SDK is still loading. Capped, so a failed load
// cannot grow it forever.
const MAX_PENDING = 20;
const pending: Array<{ error: unknown; attributes?: Attributes }> = [];

export function startCrashlytics(): void {
  if (!enabled || !app) return;
  const firebaseApp = app;
  import('firebase/crashlytics')
    .then((mod) => {
      const instance = mod.getCrashlytics(firebaseApp, {
        appVersion: import.meta.env.VITE_APP_VERSION || undefined,
      });
      sdk = { mod, instance };
      for (const item of pending.splice(0)) {
        mod.recordError(instance, item.error, item.attributes);
      }
    })
    .catch((error) => {
      console.error('[Kuka i Motika] Crashlytics failed to load', error);
    });
}

/**
 * Sends a caught error to Crashlytics. Attributes show up in the issue's Keys
 * tab: never put personal data in them (e-mail, name, exact location).
 */
export function reportError(error: unknown, attributes?: Attributes): void {
  if (!enabled) return;
  if (sdk) {
    sdk.mod.recordError(sdk.instance, error, attributes);
  } else if (pending.length < MAX_PENDING) {
    pending.push({ error, attributes });
  }
}

/**
 * Crashlytics batches errors in memory. Call this before reloading the page,
 * or the last errors are lost. Never waits longer than a second.
 */
export async function flushCrashlytics(): Promise<void> {
  if (!sdk) return;
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1000));
  await Promise.race([sdk.mod.flush(sdk.instance).catch(() => undefined), timeout]);
}
