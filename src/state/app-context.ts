import { createContext, useContext } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { useAuth } from '../hooks/useAuth';
import type { DataPhase } from '../hooks/useReports';
import type { ReportViewSource } from '../services/analytics';
import type {
  ActionScope,
  Category,
  CleanupAction,
  Coordinates,
  Filters,
  Layer,
  Report,
  ReportContent,
  ReportStatus,
  SortMode,
} from '../types';

export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: string;
  tone: ToastTone;
  message: string;
}

export type ModalState =
  | { kind: 'auth'; intent: 'create' | 'flag' | 'generic' }
  | { kind: 'flag'; reportId: string }
  | { kind: 'info' }
  | { kind: 'admin'; editActionId?: string }
  | { kind: 'action-form'; action?: CleanupAction }
  | { kind: 'moderation' }
  | { kind: 'profile'; mode: 'first' | 'edit' }
  | { kind: 'my-reports' }
  | { kind: 'resolve'; reportId: string }
  | { kind: 'lightbox'; images: string[]; index: number }
  | null;

export type MobileTab = 'map' | 'list';

/** What the compose drawer is creating or editing. */
export type ComposeKind = 'report' | 'action';

export interface AppContextValue {
  auth: ReturnType<typeof useAuth>;

  reports: Report[];
  filteredReports: Report[];
  reportsPhase: DataPhase;
  reportsError: string | null;
  hasMoreReports: boolean;
  loadingMoreReports: boolean;
  reloadReports: () => Promise<void>;
  loadMoreReports: () => Promise<void>;

  actions: CleanupAction[];
  actionsPhase: DataPhase;
  actionsError: string | null;
  reloadActions: () => Promise<void>;
  /** Admins: deletes the action and its photos; throws so the button can reset. */
  deleteAction: (action: CleanupAction) => Promise<void>;
  /** Actions matching the search, split by period; the map and the list share them. */
  upcomingActions: CleanupAction[];
  pastActions: CleanupAction[];
  /** The period the list and the map show. */
  filteredActions: CleanupAction[];
  actionScope: ActionScope;
  setActionScope: (scope: ActionScope) => void;
  actionQuery: string;
  setActionQuery: (query: string) => void;
  /** Upcoming and past actions ordered by distance from the user. */
  actionsNearest: boolean;
  setActionsNearest: (on: boolean) => void;

  filters: Filters;
  updateFilters: (patch: Partial<Filters>) => void;
  /** Like updateFilters({ sort }), but "nearest" first asks for the user's location. */
  setSort: (sort: SortMode) => void;
  toggleCategory: (category: Category) => void;
  resetFilters: () => void;

  selectedReport: Report | null;
  /** Phones: the report "Prikaži na mapi" closed, still drawn as a highlighted pin. */
  focusedReport: Report | null;
  selectedAction: CleanupAction | null;
  relatedAction: CleanupAction | null;
  actionReports: Report[];

  /** `source` counts the view in analytics; leave it out for moderation views. */
  selectReport: (
    report: Report,
    options?: { fly?: boolean; fromDetail?: boolean; source?: ReportViewSource },
  ) => void;
  showReportOnMap: (report: Report) => void;
  selectAction: (action: CleanupAction, options?: { fly?: boolean; fromDetail?: boolean }) => void;
  clearSelection: () => void;
  openReport: (report: Report) => void;
  showActionOnMap: (action: CleanupAction) => void;
  
  closeSelection: () => void;
  /** The open detail was opened from the mobile list and closing it goes back there. */
  detailFromList: boolean;

  layer: Layer;
  setLayer: (layer: Layer) => void;
  mobileTab: MobileTab;
  setMobileTab: (tab: MobileTab) => void;

  composeOpen: boolean;
  /** The form is open and the map picks its location (false on "Hvala!"). */
  composePicking: boolean;
  /** The report location, or the action meeting point. */
  composeLocation: Coordinates | null;
  /** The report being edited in the compose drawer, or null for a new one. */
  composeEditing: Report | null;
  composeKind: ComposeKind;
  /** The action being edited in the compose drawer, or null for a new one. */
  composeEditingAction: CleanupAction | null;
  startCompose: () => void;
  /** Moderators: the action form over the map; others see why they cannot. */
  startActionCompose: (action?: CleanupAction) => void;
  cancelCompose: () => void;
  setComposeLocation: (coordinates: Coordinates) => void;
  editReport: (report: Report) => void;
  /** Saves an edit; throws so the form can show the error. */
  submitReportEdit: (report: Report, content: ReportContent) => Promise<void>;
  deleteReport: (report: Report) => Promise<void>;

  /** Saves the public author name and renames the person's existing entries. */
  savePublicName: (name: string) => Promise<void>;

  /** The signed-in author's reports, published or not. */
  myReports: Report[];
  /** Why the own reports could not be read; null when the last read succeeded. */
  myReportsError: string | null;
  /** Own reports that are not public yet, drawn as draft pins for the author. */
  myUnpublishedReports: Report[];
  /** `background`: the automatic read at sign-in; its failure is shown but not sent to Crashlytics. */
  reloadMyReports: (options?: { background?: boolean }) => Promise<void>;

  modal: ModalState;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  requestFlag: (reportId: string) => void;
  onSignedIn: () => void;

  toasts: Toast[];
  notify: (tone: ToastTone, message: string) => void;
  dismissToast: (id: string) => void;

  addCreatedReport: (report: Report) => void;
  storeCreatedReport: (report: Report) => void;
  moderateReport: (reportId: string, status: ReportStatus) => Promise<void>;

  /** Reports waiting for review (moderators only, otherwise 0). */
  pendingCount: number;
  /** Published reports whose author edits wait for a look (moderators only). */
  editCount: number;
  refreshModerationCounts: () => Promise<void>;
  approvePendingReport: (report: Report) => Promise<void>;
  rejectPendingReport: (report: Report, reason: string) => Promise<void>;
  acceptReportEdit: (report: Report) => Promise<void>;
  revertReportEdit: (report: Report) => Promise<void>;
  /** Flags were right: the report leaves the map with a reason, its flags close. */
  removeFlaggedReport: (reportId: string, reason: string) => Promise<void>;
  /** Flags were wrong: the report stays published, the flags shown close. */
  keepFlaggedReport: (flagIds: string[]) => Promise<void>;

  /** Proofs of a fix waiting for confirmation (moderators only). */
  resolutionCount: number;
  /** Author sends "after" photos; throws so the dialog can show the error. */
  submitReportResolution: (report: Report, imageUrls: string[], note: string) => Promise<void>;
  approveReportResolution: (report: Report) => Promise<void>;
  rejectReportResolution: (report: Report, reason: string) => Promise<void>;
  /**
   * Moderator sets a published report's status. "Rešeno" resolves the report
   * by the shared rule: it confirms a pending proof, or resolves without one.
   */
  setReportStatus: (report: Report, status: ReportStatus) => Promise<void>;

  mapRef: React.RefObject<LeafletMap | null>;
  flyTo: (
    coordinates: Coordinates,
    zoom?: number,
    options?: { accountForDrawer?: boolean },
  ) => void;
  userPosition: (Coordinates & { accuracy: number }) | null;
  locating: boolean;
  /** Resolves to false when the location could not be read (the user is told why). */
  locateUser: (options?: { fly?: boolean }) => Promise<boolean>;
  /**
   * Places the open report form's marker at the user's position. Does nothing
   * if the form was closed before the browser answered.
   */
  locateForCompose: () => Promise<boolean>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used inside <AppProvider>.');
  }
  return context;
}
