/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
  readonly VITE_BASE_PATH?: string;
  /** "true" only in the production site build (deploy.yml), see services/crashlytics.ts. */
  readonly VITE_CRASHLYTICS_ENABLED?: string;
  /** Build identifier sent to Crashlytics; deploy.yml sets it to the commit SHA. */
  readonly VITE_APP_VERSION?: string;
  /** UserJot project id; deploy.yml sets it for the published site only, see services/userjot.ts. */
  readonly VITE_USERJOT_PROJECT?: string;}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
