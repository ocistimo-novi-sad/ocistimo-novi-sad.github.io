import {
  CirclePlay,
  CircleQuestionMark,
  Compass,
  Map,
  MessageSquarePlus,
  Milestone,
  Newspaper,
  type LucideIcon,
} from 'lucide-react';
import { APP, FEEDBACK_LINKS, HELP, type FeedbackLinkId } from '../../config';
import { useAnalyticsConsent } from '../../hooks/useAnalyticsConsent';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { consentUiEnabled } from '../../services/analytics';
import { useApp } from '../../state/app-context';
import { GUIDE_EVENT } from '../FirstVisitGuide';
import { Modal } from './Modal';

/** Icon per feedback link; a new link in FEEDBACK_LINKS must get one here. */
const FEEDBACK_ICONS: Record<FeedbackLinkId, LucideIcon> = {
  feedback: MessageSquarePlus,
  roadmap: Milestone,
  updates: Newspaper,
};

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

      <div className="info-block info-help">
        <h4>Imaš ideju ili pitanje?</h4>
        <p>
          Predloge i prijave grešaka (bugs) na sajtu ostavi na{' '}
          <a href={FEEDBACK_LINKS[0].href} target="_blank" rel="noreferrer">
            tabli predloga
          </a>
          , gde možeš da glasaš i za tuđe predloge. Za pitanja, ili ako ti je tako lakše, piši
          na <a href="mailto:kukaimotika.kontakt@gmail.com">kukaimotika.kontakt@gmail.com</a>.
        </p>

        {/* Phones only: on desktop these links are under the list panel. */}
        {isMobile ? (
          <nav aria-label="Predlozi i razvoj sajta">
            <ul className="info-help__list">
              {FEEDBACK_LINKS.map((link) => {
                const Icon = FEEDBACK_ICONS[link.id];
                return (
                  <li key={link.href}>
                    <a href={link.href} target="_blank" rel="noreferrer" className="link-btn">
                      <Icon size={14} aria-hidden="true" />
                      {link.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
      </div>

      <div className="info-block">
        <h4>Podaci i privatnost</h4>
        <p>
          Prijave su javne. Uz prijavu se prikazuje javno ime koje izabereš, ali ne i email
          adresa.
        </p>
        <p>
          Kad se na sajtu desi greška, automatski šaljemo tehnički izveštaj (Firebase
          Crashlytics): opis greške, stranicu i vrstu pregledača, da bismo je ispravili. Ne
          šaljemo ime, email ni sadržaj prijava.
        </p>
        <p>
          Predlozi, plan razvoja i novosti rade preko servisa UserJot. Ništa se od njih ne
          učitava dok ne klikneš dugme za predloge u zaglavlju. Tada UserJot dobija tvoje javno
          ime i email adresu, ako koristiš nalog, da bi predlozi i glasovi bili vezani za njega,
          i beleži osnovne podatke o poseti: otvaranje widgeta, jezik, vremensku zonu i veličinu
          ekrana. Linkovi ka tabli predloga, planu razvoja i novostima vode na UserJot sajt, gde
          važe njihova pravila privatnosti.
        </p>
        {consentUiEnabled ? (
          <p>
            Uz tvoju dozvolu pratimo anonimnu statistiku poseta (Google Analytics): koliko
            ljudi koristi sajt i šta najčešće radi. Ne beležimo ime, email, sadržaj prijava ni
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
        <p>
          Ako želiš da obrišemo tvoje podatke ili imaš pitanje o privatnosti, piši na{' '}
          <a href="mailto:kukaimotika.kontakt@gmail.com">kukaimotika.kontakt@gmail.com</a>.
        </p>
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
    </Modal>
  );
}
