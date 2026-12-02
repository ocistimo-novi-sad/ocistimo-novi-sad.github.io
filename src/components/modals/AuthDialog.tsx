import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck, TriangleAlert } from 'lucide-react';
import {
  chromeIntentUrl,
  detectInAppBrowser,
  inAppBrowserName,
  type InAppBrowser,
} from '../../lib/inAppBrowser';
import { track } from '../../services/analytics';
import { toSerbianError } from '../../services/errors';
import { useApp } from '../../state/app-context';
import { Modal } from './Modal';
import { Spinner } from '../ui/EmptyState';

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.9-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.8c2.3-2.1 3.6-5.1 3.6-8.7Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.8-3c-1 .7-2.4 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.4v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.4a12 12 0 0 0 0 10.8l3.9-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l3.9 3.1c.9-2.9 3.6-4.9 6.7-4.9Z"
      />
    </svg>
  );
}

/** Copies text; false when neither the Clipboard API nor the old fallback works. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // In-app browsers often lack the Clipboard API or its permission.
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  field.remove();
  return copied;
}

/**
 * Shown instead of the Google button inside Messenger, Instagram and other
 * in-app browsers, where Google sign-in cannot work (#202).
 */
function InAppBrowserNotice({ inApp }: { inApp: InAppBrowser }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const href = window.location.href;
  const name = inAppBrowserName(inApp.app);

  useEffect(() => {
    track('in_app_login_notice', { app: inApp.app });
  }, [inApp.app]);

  const copyLink = async () => {
    const copied = await copyText(href);
    setCopy(copied ? 'copied' : 'failed');
    if (copied) track('in_app_login_exit', { app: inApp.app, method: 'copy_link' });
  };

  return (
    <div className="auth-inapp">
      <p className="auth-inapp__title">
        <TriangleAlert size={15} aria-hidden="true" />
        Ovde logovanje ne radi
      </p>
      <p className="auth-inapp__text">
        Sajt je otvoren unutar aplikacije{name ? ` ${name}` : ''}, a Google u njoj ne dozvoljava
        logovanje. Otvori sajt u{' '}
        {inApp.platform === 'ios' ? 'Safariju' : inApp.platform === 'android' ? 'Chrome-u' : 'pregledaču'}{' '}
        i tamo se uloguj.
      </p>

      {inApp.platform === 'android' ? (
        <a
          className="btn btn--google"
          href={chromeIntentUrl(href)}
          onClick={() => track('in_app_login_exit', { app: inApp.app, method: 'chrome' })}
        >
          <ExternalLink size={16} aria-hidden="true" />
          Otvori u Chrome-u
        </a>
      ) : null}

      <p className="auth-inapp__text">
        {inApp.platform === 'android' ? 'Ako dugme ne radi, tapni' : 'Tapni'} meni{' '}
        <strong>⋯</strong> u uglu ekrana i izaberi{' '}
        <strong>
          „Otvori u {inApp.platform === 'ios' ? 'Safariju' : 'pregledaču'}“
        </strong>{' '}
        (na engleskom „Open in {inApp.platform === 'ios' ? 'Safari' : 'browser'}“). Može i da
        kopiraš link i nalepiš ga u pregledač.
      </p>

      <button
        type="button"
        className={inApp.platform === 'android' ? 'btn btn--quiet btn--sm' : 'btn btn--google'}
        onClick={() => void copyLink()}
      >
        {copy === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copy === 'copied' ? 'Link je kopiran' : 'Kopiraj link'}
      </button>

      {copy === 'failed' ? (
        <label className="auth-inapp__manual">
          <span>Kopiranje nije uspelo. Zadrži prst na linku i kopiraj ga:</span>
          <input
            type="text"
            readOnly
            value={href}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      ) : null}
    </div>
  );
}

export function AuthDialog({
  intent,
}: {
  intent: 'create' | 'flag' | 'generic';
}) {
  const { auth, closeModal, onSignedIn } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inApp = useMemo(() => detectInAppBrowser(), []);

  useEffect(() => {
    if (auth.user) onSignedIn();
  }, [auth.user, onSignedIn]);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await auth.signIn();
    } catch (signInError) {
      setError(toSerbianError(signInError, 'Logovanje nije uspelo. Pokušaj ponovo.'));
    } finally {
      setBusy(false);
    }
  };

  const reason =
    intent === 'create'
      ? 'Prijava problema je vezana za nalog kako bi zajednica mogla da odgovori na pitanja i spreči zloupotrebu.'
      : intent === 'flag'
        ? 'Označavanje spornog sadržaja je vezano za nalog kako bi administratori mogli da provere slučaj.'
        : 'Uloguj se da objavljuješ prijave i označiš sporan sadržaj.';

  return (
    <Modal
      title="Uloguj se da nastaviš"
      description="Pregled prijava i akcija je javan, bez naloga."
      size="sm"
      onClose={closeModal}
      footer={
        <div className="auth-foot">
          <span>Registracija nije potrebna. Koristi se Google nalog.</span>
          <button type="button" className="btn btn--quiet btn--sm" onClick={closeModal}>
            Otkaži
          </button>
        </div>
      }
    >
      <div className="auth-card">
        <div className="auth-card__mark" aria-hidden="true">
          <ShieldCheck size={20} />
        </div>
        <p className="auth-card__text">{reason}</p>

        {auth.isModerator ? (
          <p className="auth-card__admin">
            <ShieldCheck size={13} aria-hidden="true" /> Tvoja uloga:{' '}
            {auth.isAdmin ? 'administrator' : 'moderator'}.
          </p>
        ) : null}

        {error ?? auth.signInError ? (
          <div className="form-alert" role="alert">
            <TriangleAlert size={15} aria-hidden="true" />
            <p>{error ?? auth.signInError}</p>
          </div>
        ) : null}

        {inApp && auth.configured ? (
          <InAppBrowserNotice inApp={inApp} />
        ) : (
          <button
            type="button"
            className="btn btn--google"
            onClick={() => void signIn()}
            disabled={busy || !auth.configured}
          >
            {busy ? <Spinner size={16} /> : <GoogleMark />}
            {busy ? 'Logovanje…' : 'Nastavi sa Google'}
          </button>
        )}

        {!auth.configured ? (
          <p className="auth-card__warning">
            Firebase nije povezan, pa logovanje trenutno nije moguće. Aplikacija radi u demo režimu.
          </p>
        ) : null}

        <p className="auth-card__privacy">
          Od Google naloga preuzimamo email, ime i profilnu sliku. Javno ime biraš sam i ono je
          jedino prikazano uz tvoje prijave i akcije. Detalji su u odeljku „O projektu”.
        </p>
      </div>
    </Modal>
  );
}
