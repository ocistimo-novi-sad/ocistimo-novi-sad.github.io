import { Info, MessageSquarePlus, Plus } from 'lucide-react';
import { APP } from '../config';
import { isFirebaseConfigured } from '../services/firebase';
import { feedbackEnabled, openFeedback } from '../services/userjot';
import { useApp } from '../state/app-context';
import { Brand } from './Brand';
import { AccountMenu } from './AccountMenu';

export function Header() {
  const { startCompose, openModal, notify } = useApp();

  return (
    <header className="app-header">
      <Brand />

      {/* No nav: reports vs. actions is the layer switch above the list and the map. */}
      <div className="app-header__actions">
        {!isFirebaseConfigured ? (
          <button
            type="button"
            className="env-badge"
            onClick={() => openModal({ kind: 'info' })}
            title="Podaci se ne čuvaju u bazi. Klikni za detalje."
          >
            Demo
          </button>
        ) : null}

        <button
          type="button"
          className="btn btn--icon btn--quiet"
          onClick={() => openModal({ kind: 'info' })}
          aria-label="O projektu i pomoć"
          title="O projektu i pomoć"
        >
          <Info size={16} aria-hidden="true" />
        </button>

        {/* Loads and opens the UserJot feedback widget on first click.
            Only on the published site, see services/userjot.ts. */}
        {feedbackEnabled ? (
          <button
            type="button"
            className="btn btn--icon btn--quiet"
            onClick={() =>
              openFeedback(() =>
                notify(
                  'error',
                  'Predlozi trenutno ne mogu da se otvore. Pokušaj ponovo ili piši na kukaimotika.kontakt@gmail.com.',
                ),
              )
            }
            aria-label="Pošalji predlog"
            title="Pošalji predlog"
          >
            <MessageSquarePlus size={16} aria-hidden="true" />
          </button>
        ) : null}

        {/* On mobile the report button lives in the tab bar. */}
        <button
          type="button"
          className="btn btn--accent btn--report"
          onClick={startCompose}
          aria-label="Prijavi problem"
        >
          <Plus size={15} aria-hidden="true" />
          <span className="btn__text">Prijavi problem</span>
        </button>

        <AccountMenu />
      </div>

      <span className="visually-hidden">{APP.tagline}</span>
    </header>
  );
}
