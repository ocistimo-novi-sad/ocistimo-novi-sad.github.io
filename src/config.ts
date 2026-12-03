import type {
  ActionStatus,
  Category,
  Coordinates,
  FlagReason,
  ModerationState,
  ReportStatus,
  SortMode,
  UserRole,
} from './types';

export const APP = {
  name: 'Kuka i Motika',
  wordmark: 'KUKA I MOTIKA',
  city: 'Novi Sad',
  tagline: 'Mapa problema i akcija čišćenja u Novom Sadu',
  center: { latitude: 45.2671, longitude: 19.8335 } satisfies Coordinates,
  initialZoom: 13,
  focusZoom: 16,
  bounds: { south: 45.05, west: 19.55, north: 45.45, east: 20.05 },
  openStreetMap: 'https://www.openstreetmap.org',
} as const;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * True only on the published site: deploy.yml sets VITE_USERJOT_PROJECT, and
 * the dev server and localhost never count. Everywhere else (local work, the
 * staging site) UserJot means the test board, see services/userjot.ts.
 */
export const USERJOT_LIVE = Boolean(
  (import.meta.env.VITE_USERJOT_PROJECT ?? '').trim() &&
    !import.meta.env.DEV &&
    !LOCAL_HOSTS.includes(window.location.hostname),
);

const USERJOT_LIVE_BOARD = 'https://kukaimotika.userjot.com';
const USERJOT_TEST_BOARD = 'https://kukaimotikatest.userjot.com';
const USERJOT_BOARD = USERJOT_LIVE ? USERJOT_LIVE_BOARD : USERJOT_TEST_BOARD;

/** Help for visitors: the UserJot help center and a short video tutorial. */
export const HELP = {
  // Always the real help center: it is read-only, and the test board has none.
  center: `${USERJOT_LIVE_BOARD}/help`,
  video: 'https://youtube.com/shorts/rx3ETk6yLMQ',
} as const;

export type FeedbackLinkId = 'feedback' | 'roadmap' | 'updates';

/** Public UserJot pages: feedback board, roadmap and changelog (test board outside production). */
export const FEEDBACK_LINKS: readonly { id: FeedbackLinkId; label: string; href: string }[] = [
  { id: 'feedback', label: 'Predlozi', href: `${USERJOT_BOARD}/feedback` },
  { id: 'roadmap', label: 'Plan razvoja', href: `${USERJOT_BOARD}/roadmap` },
  { id: 'updates', label: 'Novosti', href: `${USERJOT_BOARD}/updates` },
];

export interface CategoryMeta {
  id: Category;
  label: string;
  hint: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'unwanted_graffiti',
    label: 'Nepoželjni grafiti',
    hint: 'Šaranje, tagovi i uvredljive poruke na fasadama',
  },
  {
    id: 'fan_graffiti',
    label: 'Navijački grafiti',
    hint: 'Navijački natpisi, simboli i poruke',
  },
  {
    id: 'stickers_posters',
    label: 'Nalepnice i posteri',
    hint: 'Nalepnice, plakati i oglasi na javnim površinama',
  },
  {
    id: 'illegal_dump',
    label: 'Divlja deponija',
    hint: 'Nelegalno odložen otpad, šut i krupno smeće',
  },
  {
    id: 'damaged_infrastructure',
    label: 'Oštećena infrastruktura',
    hint: 'Klupe, staze, igrališta, oprema',
  },
  {
    id: 'other',
    label: 'Ostalo',
    hint: 'Drugi vidljivi problemi u javnom prostoru',
  },
];

export const DEFAULT_CATEGORY: Category = 'unwanted_graffiti';

export const CATEGORY_MAP: Record<Category, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category]),
) as Record<Category, CategoryMeta>;

export interface StatusMeta {
  id: ReportStatus;
  label: string;
  description: string;
  weight: number;
}

export const REPORT_STATUSES: StatusMeta[] = [
  {
    id: 'new',
    label: 'Nova prijava',
    description: 'Objavljena, još bez plana akcije.',
    weight: 1,
  },
  {
    id: 'planned',
    label: 'Akcija planirana',
    description: 'Prijava je uključena u planirano čišćenje.',
    weight: 2,
  },
  {
    id: 'in_progress',
    label: 'Akcija u toku',
    description: 'Radovi ili akcija su počeli.',
    weight: 3,
  },
  {
    id: 'resolved',
    label: 'Rešeno',
    description: 'Problem je uklonjen.',
    weight: 4,
  },
  {
    id: 'not_suitable',
    label: 'Nije za akciju',
    description: 'Problem nije pogodan za volontersko čišćenje.',
    weight: 5,
  },
];

export const STATUS_MAP: Record<ReportStatus, StatusMeta> = Object.fromEntries(
  REPORT_STATUSES.map((status) => [status.id, status]),
) as Record<ReportStatus, StatusMeta>;

export const ACTION_STATUSES: { id: ActionStatus; label: string }[] = [
  { id: 'planned', label: 'Planirano' },
  { id: 'in_progress', label: 'U toku' },
  { id: 'completed', label: 'Završeno' },
  { id: 'cancelled', label: 'Otkazano' },
];

export const ACTION_STATUS_MAP: Record<ActionStatus, string> = Object.fromEntries(
  ACTION_STATUSES.map((status) => [status.id, status.label]),
) as Record<ActionStatus, string>;

/**
 * Report status applied to every report linked to an action when the action is
 * saved. Reports have no "completed" status, so a completed action resolves
 * its reports. Cancelling has no status of its own: it releases the reports,
 * as deleting the action does (see stageReportRelease in services/actions.ts).
 */
export const ACTION_REPORT_STATUS: Record<ActionStatus, ReportStatus | null> = {
  planned: 'planned',
  in_progress: 'in_progress',
  completed: 'resolved',
  cancelled: null,
};

export const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: 'newest', label: 'Najnovije' },
  { id: 'oldest', label: 'Najstarije' },
  { id: 'nearest', label: 'Najbliže' },
  { id: 'status', label: 'Po statusu' },
];

export const FLAG_REASONS: { id: string; label: string }[] = [
  { id: 'spam', label: 'Spam ili reklama' },
  { id: 'duplicate', label: 'Dupla prijava' },
  { id: 'misleading', label: 'Netačna ili obmanjujuća prijava' },
  { id: 'inappropriate', label: 'Neprimeren sadržaj' },
  { id: 'other', label: 'Drugo' },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  user: 'Član zajednice',
  moderator: 'Moderator',
  admin: 'Administrator',
};

export const MODERATION_LABELS: Record<ModerationState, { label: string; description: string }> = {
  pending: {
    label: 'Na pregledu',
    description: 'Moderator još nije pregledao prijavu. Vidiš je samo ti i moderatori.',
  },
  approved: { label: 'Objavljena', description: 'Prijava je javna i vidljiva na mapi.' },
  rejected: {
    label: 'Odbijena',
    description: 'Moderator je odbio prijavu. Razlog je naveden uz prijavu.',
  },
};

/** Quick picks appended to the "what can we do / what do we need" fields. */
export const COMMUNITY_CAN_PRESETS = [
  'Čišćenje i sakupljanje otpada',
  'Krečenje i farbanje',
  'Skidanje nalepnica i plakata',
  'Ništa, potrebna je stručna pomoć',
];

export const HELP_NEEDED_PRESETS = [
  'Odvoz krupnog otpada',
  'Alat i materijal (džakovi, rukavice, boja, merdevine)',
  'Nadležna služba ili JKP',
  'Više volontera',
];

export const REJECT_REASONS = [
  'Fotografija ne prikazuje problem.',
  'Dupla prijava, problem je već prijavljen.',
  'Lokacija nije tačna.',
  'Prijava sadrži lične podatke.',
  'Problem nije u javnom prostoru.',
];

/** Reason offered when a flagged report is removed, matched to the flag reason. */
export const REMOVE_REASON_BY_FLAG: Record<Exclude<FlagReason, 'other'>, string> = {
  spam: 'Prijava je spam ili reklama.',
  duplicate: 'Dupla prijava, problem je već prijavljen.',
  misleading: 'Prijava je netačna ili obmanjujuća.',
  inappropriate: 'Prijava sadrži neprimeren sadržaj.',
};

export const REMOVE_REASONS = [
  ...Object.values(REMOVE_REASON_BY_FLAG),
  'Prijava sadrži lične podatke.',
];

export const RESOLUTION_REJECT_REASONS = [
  'Fotografija ne prikazuje isto mesto.',
  'Problem se na fotografiji još vidi.',
  'Fotografija nije dovoljno jasna.',
  'Rešen je samo deo problema.',
];

/**
 * Public names nobody may pick, compared case-insensitively (#161). They match
 * the fallback moderation stamps ("Odobrio: Moderator") and staff titles, so a
 * member cannot pass as staff. Mirrored in firestore.rules (validPublicName).
 */
export const RESERVED_PUBLIC_NAMES = [
  'admin',
  'administrator',
  'administratorka',
  'administracija',
  'moderator',
  'moderatorka',
  'moderacija',
  'kuka i motika',
];

export const LIMITS = {
  titleMin: 5,
  titleMax: 90,
  descriptionMin: 20,
  descriptionMax: 1200,
  communityMin: 10,
  communityMax: 600,
  rejectReasonMin: 10,
  rejectReasonMax: 500,
  resolutionNoteMax: 500,
  addressMax: 160,
  publicNameMin: 2,
  publicNameMax: 40,
  imagesMax: 3,
  /** Largest original accepted; photos are shrunk in the browser before upload. */
  imageMaxBytes: 20 * 1024 * 1024,
  imageTypes: ['image/jpeg', 'image/png', 'image/webp'],
  /** Longer side of the stored full image and of its thumbnail, in pixels. */
  imageFullPx: 1600,
  imageThumbPx: 480,
  actionCoverMax: 1,
  actionResultsMax: 6,
  reportsPageSize: 80,
  actionsPageSize: 60,
} as const;

export const DEFAULT_FILTERS = {
  query: '',
  categories: [] as Category[],
  statuses: [] as ReportStatus[],
  sort: 'newest' as SortMode,
  viewportOnly: false,
  bounds: null,
};
