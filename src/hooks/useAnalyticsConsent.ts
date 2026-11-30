import { useEffect, useState } from 'react';
import {
  CONSENT_EVENT,
  readConsent,
  saveConsent,
  type AnalyticsConsent,
} from '../services/analytics';

/** The visitor's analytics choice, kept in sync between the banner and "O projektu". */
export function useAnalyticsConsent(): [
  AnalyticsConsent | null,
  (value: AnalyticsConsent) => void,
] {
  const [consent, setConsent] = useState(readConsent);

  useEffect(() => {
    const sync = () => setConsent(readConsent());
    window.addEventListener(CONSENT_EVENT, sync);
    return () => window.removeEventListener(CONSENT_EVENT, sync);
  }, []);

  return [consent, saveConsent];
}
