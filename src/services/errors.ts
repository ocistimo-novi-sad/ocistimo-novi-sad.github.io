import { reportError } from './crashlytics';

export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export function errorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return 'unknown';
}

const MESSAGES: Record<string, string> = {
  'permission-denied': 'Nemaš dozvolu za ovu radnju. Osveži stranicu i pokušaj ponovo.',
  unauthenticated: 'Uloguj se da nastaviš.',
  'auth/requires-recent-login': 'Uloguj se ponovo da nastaviš.',
  unavailable: 'Veza sa bazom je spora ili prekinuta. Proveri internet vezu i pokušaj ponovo.',
  timeout: 'Veza sa bazom je spora ili prekinuta. Proveri internet vezu i pokušaj ponovo.',
  'failed-precondition': 'Došlo je do greške na sajtu. Pokušaj ponovo kasnije.',
  'invalid-argument': 'Poslati podaci nisu ispravni.',
  'resource-exhausted': 'Prekoračen je dozvoljeni broj zahteva. Pokušaj kasnije.',
  'deadline-exceeded': 'Zahtev je istekao. Pokušaj ponovo.',
  'not-found': 'Traženi zapis više ne postoji.',
  'already-exists': 'Ovaj zapis već postoji.',
  'auth/popup-closed-by-user': 'Logovanje je otkazano.',
  'auth/cancelled-popup-request': 'Logovanje je otkazano.',
  // A new click is a new user gesture, so the browser usually lets the window open.
  'auth/popup-blocked':
    'Pregledač je blokirao prozor za logovanje. Klikni ponovo na „Nastavi sa Google“. Ako se prozor opet ne otvori, dozvoli iskačuće prozore preko ikonice u adresnoj traci.',
  'auth/operation-not-allowed':
    'Logovanje Google nalogom trenutno nije dostupno. Pokušaj kasnije.',
  'auth/unauthorized-domain':
    'Logovanje trenutno nije dostupno na ovoj adresi sajta. Pokušaj kasnije.',
  'auth/network-request-failed': 'Logovanje nije uspelo zbog mreže. Pokušaj ponovo.',
  'auth/account-exists-with-different-credential':
    'Nalog sa ovom email adresom već koristi drugi način logovanja.',
  'auth/too-many-requests': 'Previše pokušaja logovanja. Pokušaj kasnije.',
  'storage/not-configured':
    'Otpremanje fotografija nije podešeno za ovaj sajt. Prijava može biti poslata bez fotografija.',
  'storage/type': 'Dozvoljene su JPG, PNG i WebP fotografije.',
  'storage/too-large': 'Fotografija je veća od dozvoljene veličine.',
  'storage/network': 'Otpremanje fotografije nije uspelo zbog mreže. Pokušaj ponovo.',
  'storage/upload-failed': 'Otpremanje fotografije nije uspelo. Pokušaj ponovo.',
  'storage/processing':
    'Fotografiju nije moguće obraditi. Probaj drugu fotografiju (JPG, PNG ili WebP).',
  'storage/unauthorized':
    'Otpremanje fotografije je odbijeno. Osveži stranicu i pokušaj ponovo.',
  'storage/unauthenticated': 'Uloguj se da dodaš fotografiju.',
  'storage/retry-limit-exceeded':
    'Otpremanje fotografije nije uspelo zbog mreže. Pokušaj ponovo.',
  'storage/quota-exceeded': 'Prostor za fotografije je trenutno pun. Javi se administratoru.',
  'storage/canceled': 'Otpremanje fotografije je prekinuto.',
};

/**
 * Codes caused by the visitor's own choice or input, not by a fault on the
 * site. They are expected, so they are not sent to Crashlytics.
 */
const EXPECTED_CODES = new Set([
  'unauthenticated',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/popup-blocked',
  'storage/type',
  'storage/too-large',
  'storage/canceled',
  'storage/unauthenticated',
]);

/** User-facing text for a Firestore request that never answered. */
export const TIMEOUT_MESSAGE = MESSAGES.timeout;

/**
 * Messages are written for the people using the site. The technical cause
 * (code and original error) goes to the console for developers.
 * `report: false` keeps a failure nobody was shown out of Crashlytics.
 */
export function toSerbianError(
  error: unknown,
  fallback: string,
  { report = true }: { report?: boolean } = {},
): string {
  const code = errorCode(error);
  console.error(`[Kuka i Motika] ${code}`, error);
  if (report && !EXPECTED_CODES.has(code)) reportError(error, { source: 'handled', code });
  if (error instanceof AppError) return error.message;
  if (MESSAGES[code]) return MESSAGES[code];

  if (code.startsWith('auth/')) {
    return 'Logovanje nije uspelo. Pokušaj ponovo.';
  }
  if (code.startsWith('storage/')) {
    return MESSAGES['storage/upload-failed'];
  }
  return fallback;
}
