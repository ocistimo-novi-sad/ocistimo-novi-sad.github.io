import { CirclePlay, CircleQuestionMark, Compass, Map, MessageSquarePlus } from 'lucide-react';
import { APP, HELP } from '../../config';
import { FeedbackLinks } from '../FeedbackLinks';
import { useAnalyticsConsent } from '../../hooks/useAnalyticsConsent';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { consentUiEnabled } from '../../services/analytics';
import { useApp } from '../../state/app-context';
import { GUIDE_EVENT } from '../FirstVisitGuide';
import { Modal } from './Modal';

export function InfoDialog() {
  const { closeModal } = useApp();
  const isMobile = useIsMobile();
  const [consent, setConsent] = useAnalyticsConsent();

  return (
    <Modal
      title="O projektu Kuka i Motika"
      description="Prijavi problem u svom kraju. Zajedno ga rešavamo."
      size="lg"
      onClose={closeModal}
      footer={
        <div className="modal-actions">
          <span className="modal-foot-note">Projekat je otvoren za poboljšanja.</span>
          <button type="button" className="btn btn--quiet btn--sm" onClick={closeModal}>
            Zatvori
          </button>
        </div>
      }
    >
      <div className="info-hero">
        <span className="eyebrow">Zajednica</span>
        <h3>Mapa problema, ne mapa žalbi.</h3>
        <p>
          Kuka i Motika je mapa problema u javnom prostoru. Svako može da prijavi problem.
          Moderatori zajednice zatim organizuju akcije čišćenja, a svako može da im se pridruži.
        </p>
        <p>
          Prijavi se kao koordinator svoje zajednice{' '}
          <a href="https://forms.gle/4FX2ay68hkhgYbrm6" target="_blank" rel="noreferrer">
            ovde
          </a>
          .
        </p>
      </div>

      <ol className="info-steps">
        <li>
          <span className="info-steps__num">01</span>
          <div>
            <strong>Prijavi problem</strong>
            <p>
              Klupa, deponija, grafit ili zarasla staza. Označi mesto na mapi i dodaj opis.
              Fotografija pomaže, ali nije obavezna.
            </p>
          </div>
        </li>
        <li>
          <span className="info-steps__num">02</span>
          <div>
            <strong>Moderatori organizuju akciju</strong>
            <p>
              Moderatori zajednice spajaju prijave sa iste lokacije i objavljuju akciju sa terminom
              i mestom okupljanja.
            </p>
          </div>
        </li>
      </ol>

      <div className="info-block info-help">
        <h4>Treba ti pomoć?</h4>
        <ul className="info-help__list">
          <li>
            <a href={HELP.video} target="_blank" rel="noreferrer" className="link-btn">
              <CirclePlay size={14} aria-hidden="true" />
              Pogledaj video uputstvo
            </a>
          </li>
          <li>
            <a href={HELP.center} target="_blank" rel="noreferrer" className="link-btn">
              <CircleQuestionMark size={14} aria-hidden="true" />
              Pomoć
            </a>
          </li>
          {isMobile ? (
            <li>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  closeModal();
                  window.dispatchEvent(new Event(GUIDE_EVENT));
                }}
              >
                <Compass size={14} aria-hidden="true" />
                Pokreni kratak vodič kroz aplikaciju
              </button>
            </li>
          ) : null}
        </ul>
      </div>

      <div className="info-block">
        <h4>Podaci i privatnost</h4>
        <p>
          Prijave su javne. Uz prijavu se prikazuje javno ime koje sam izabereš, ali ne i mejl
          adresa.
        </p>
        <p>
          Kad se na sajtu desi greška, automatski šaljemo tehnički izveštaj (Firebase
          Crashlytics): opis greške, stranicu i vrstu pregledača, da bismo je ispravili. Ne
          šaljemo ime, mejl ni sadržaj prijava.
        </p>
        {consentUiEnabled ? (
          <p>
            Uz tvoju dozvolu pratimo anonimnu statistiku poseta (Google Analytics): koliko
            ljudi koristi sajt i šta najčešće radi. Ne beležimo ime, mejl, sadržaj prijava ni
            lokaciju. Statistika je trenutno{' '}
            <strong>{consent === 'granted' ? 'uključena' : 'isključena'}</strong>.{' '}
            <button
              type="button"
              className="link-btn"
              onClick={() => setConsent(consent === 'granted' ? 'denied' : 'granted')}
            >
              {consent === 'granted' ? 'Isključi statistiku' : 'Uključi statistiku'}
            </button>
          </p>
        ) : null}
      </div>

      <p className="info-links">
        <Map size={13} aria-hidden="true" />
        Mapa i podaci:{' '}
        <a href={APP.openStreetMap} target="_blank" rel="noreferrer">
          OpenStreetMap
        </a>{' '}
        ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          autorska prava
        </a>
      </p>

      <nav className="info-links info-links--feedback" aria-label="Predlozi i razvoj sajta">
        <MessageSquarePlus size={13} aria-hidden="true" />
        Predlozi i razvoj: <FeedbackLinks />
      </nav>
    </Modal>
  );
}
