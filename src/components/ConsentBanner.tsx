import { useAnalyticsConsent } from '../hooks/useAnalyticsConsent';
import { consentUiEnabled } from '../services/analytics';

/**
 * Asks once whether visit statistics may be collected (#193). Until the
 * visitor accepts, Google Analytics is not loaded at all.
 */
export function ConsentBanner() {
  const [consent, setConsent] = useAnalyticsConsent();
  if (!consentUiEnabled || consent !== null) return null;

  return (
    <section className="consent" role="region" aria-label="Statistika poseta">
      <p className="consent__text">
        Uz tvoju dozvolu pratimo anonimnu statistiku poseta (Google Analytics), da bismo
        videli kako da poboljšamo sajt. Ne beležimo ime, email ni sadržaj prijava.
      </p>
      <div className="consent__row">
        <button
          type="button"
          className="btn btn--quiet btn--sm"
          onClick={() => setConsent('denied')}
        >
          Odbijam
        </button>
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => setConsent('granted')}
        >
          Prihvatam
        </button>
      </div>
    </section>
  );
}
