import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Map as LeafletMap } from 'leaflet';
import { settledDrawerHeight } from '../components/Drawer';
import { APP, CATEGORY_MAP, DEFAULT_FILTERS, STATUS_MAP } from '../config';
import { useAuth } from '../hooks/useAuth';
import { renamedReport, useReports, type RenameScope } from '../hooks/useReports';
import { useActions } from '../hooks/useActions';
import { isUpcomingAction } from '../lib/counts';
import { isInServiceArea, isWithinBounds } from '../lib/geo';
import { distanceInMeters } from '../lib/geo';
import { withTimeout } from '../lib/timeout';
import { track, type ReportViewSource } from '../services/analytics';
import { AppError, toSerbianError } from '../services/errors';
import { isFirebaseConfigured } from '../services/firebase';
import { deleteActionRecord, syncActionOrganizerName } from '../services/actions';
import { droppedImages, removeImages } from '../services/images';
import {
  acceptEdit,
  approveReport as approveReportRecord,
  countEditedReports,
  countPendingReports,
  countPendingResolutions,
  deleteReportRecord,
  fetchMyReports,
  fetchReport,
  keepFlaggedReport as keepFlaggedReportRecord,
  rejectReport as rejectReportRecord,
  removeFlaggedReport as removeFlaggedReportRecord,
  rejectResolution,
  resolveDroppedImages,
  resolveKind,
  resolveReport,
  revertEdit,
  submitResolution,
  updateOwnReport,
  updateOwnModeratorName,
  updateOwnReportAuthorName,
  updateReportAsModerator,
  updateReportStatus,
  type RemovedReport,
  type ResolveKind,
} from '../services/reports';
import {
  AppContext,
  type AppContextValue,
  type ComposeKind,
  type MobileTab,
  type ModalState,
  type Toast,
  type ToastTone,
} from './app-context';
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

type PendingIntent = { kind: 'create' } | { kind: 'flag'; reportId: string };
type PositionFix = Coordinates & { accuracy: number };

/** Used when no drawer can be measured, roughly half of a phone drawer. */
const FALLBACK_DRAWER_SHIFT = 220;

/**
 * Phone: how many pixels the map center must move down so that a point at the
 * center ends up in the middle of the part of the map that is still visible:
 * below the location banner or the search bar, above the drawer.
 */
function visibleCenterShift(map: LeafletMap): number {
  const drawerHeight = settledDrawerHeight();
  if (drawerHeight === null) return FALLBACK_DRAWER_SHIFT;

  const rect = map.getContainer().getBoundingClientRect();
  let top = rect.top;
  for (const selector of ['.pick-banner', '.map-mobile-bar']) {
    const overlay = document.querySelector(selector);
    if (overlay) top = Math.max(top, overlay.getBoundingClientRect().bottom);
  }
  const bottom = Math.min(rect.bottom, window.innerHeight - drawerHeight);
  if (bottom - top < 40) return FALLBACK_DRAWER_SHIFT;

  return rect.top + rect.height / 2 - (top + bottom) / 2;
}

const RESOLVE_MESSAGES: Record<ResolveKind, { error: string; success: string }> = {
  'confirm-proof': {
    error: 'Sanaciju nije moguće potvrditi.',
    success: 'Sanacija je potvrđena. Prijava je rešena.',
  },
  'without-proof': {
    error: 'Prijavu nije moguće označiti kao rešenu.',
    success: 'Prijava je označena kao rešena.',
  },
  'status-only': {
    error: 'Status nije moguće sačuvati.',
    success: 'Status prijave je ažuriran.',
  },
};

function fold(value: string): string {
  return value
    .toLocaleLowerCase('sr-Latn')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function boundsOfMap(map: LeafletMap): Filters['bounds'] {
  const bounds = map.getBounds();
  return {
    south: bounds.getSouth(),
    west: bounds.getWest(),
    north: bounds.getNorth(),
    east: bounds.getEast(),
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const {
    reports: storedReports,
    phase: reportsPhase,
    error: reportsError,
    hasMore: hasMoreReports,
    loadingMore: loadingMoreReports,
    load: loadReports,
    loadMore: loadMoreReportsRaw,
    addReport,
    updateReport,
    upsertReport,
    removeReport,
    renamePerson,
  } = useReports();

  // The signed-in author's own reports, published or not. Kept apart from the
  // public pages so a reload of the map does not drop them.
  const [myReports, setMyReports] = useState<Report[]>([]);
  // A failed read must not look like "no reports" (#199); the panel offers a retry.
  const [myReportsError, setMyReportsError] = useState<string | null>(null);

  // The store also holds unpublished reports a moderator or author opened.
  // Everything public (map, list, counts) sees approved reports only.
  const reports = useMemo(
    () => storedReports.filter((report) => report.moderation === 'approved'),
    [storedReports],
  );
  const knownReports = useMemo(() => {
    const ids = new Set(storedReports.map((report) => report.id));
    return [...storedReports, ...myReports.filter((report) => !ids.has(report.id))];
  }, [myReports, storedReports]);
  const myUnpublishedReports = useMemo(
    () => myReports.filter((report) => report.moderation !== 'approved'),
    [myReports],
  );
  const {
    actions,
    phase: actionsPhase,
    error: actionsError,
    load: loadActions,
  } = useActions();

  const [layer, setLayerState] = useState<Layer>('reports');
  const [mobileTab, setMobileTabState] = useState<MobileTab>('map');
  // A detail opened from the mobile list goes back to the list when it closes (#156).
  const [detailFromList, setDetailFromList] = useState(false);
  const mobileTabRef = useRef<MobileTab>(mobileTab);
  mobileTabRef.current = mobileTab;
  const [actionScope, setActionScope] = useState<ActionScope>('upcoming');
  const [actionQuery, setActionQuery] = useState('');
  const [actionsNearest, setActionsNearestState] = useState(false);
  const [filters, setFilters] = useState<Filters>(() => ({
    ...DEFAULT_FILTERS,
    categories: [],
    statuses: [],
    sort: DEFAULT_FILTERS.sort,
  }));
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  // On phones "Prikaži na mapi" closes the detail so the sheet does not cover
  // the pin. This keeps that pin drawn even when the public layer would not
  // show it (a pending report, or one hidden by the filters).
  const [focusedReportId, setFocusedReportId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeLocation, setComposeLocationState] = useState<Coordinates | null>(null);
  const [composeEditing, setComposeEditing] = useState<Report | null>(null);
  // The same drawer and map picking serve a report and a cleanup action (#184).
  const [composeKind, setComposeKind] = useState<ComposeKind>('report');
  const [composeEditingAction, setComposeEditingAction] = useState<CleanupAction | null>(null);
  const [composeSubmitted, setComposeSubmitted] = useState(false);
  const composePicking = composeOpen && !composeSubmitted;
  const [modal, setModal] = useState<ModalState>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [userPosition, setUserPosition] = useState<PositionFix | null>(null);
  const [locating, setLocating] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [editCount, setEditCount] = useState(0);
  const [resolutionCount, setResolutionCount] = useState(0);

  const mapRef = useRef<LeafletMap | null>(null);
  // Incremented whenever the report form opens or closes, so a location reply
  // that arrives after closing cannot put a marker back on the map.
  const composeSessionRef = useRef(0);
  const myReportsGeneration = useRef(0);
  const composeOpenRef = useRef(false);
  const positionRequestRef = useRef<Promise<PositionFix | null> | null>(null);
  const pendingIntentRef = useRef<PendingIntent | null>(null);
  // The first-login name dialog is offered once per session; a person who
  // closes it is asked again on the next sign-in.
  const namePromptedRef = useRef(false);
  const toastTimers = useRef<Map<string, number>>(new Map());
  const toastCounter = useRef(0);
  const deepLinkRef = useRef<string | null>(
    new URLSearchParams(window.location.search).get('prijava'),
  );

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const notify = useCallback((tone: ToastTone, message: string) => {
    toastCounter.current += 1;
    const id = `toast-${toastCounter.current}`;
    setToasts((current) => [...current.slice(-2), { id, tone, message }]);
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      toastTimers.current.delete(id);
    }, 5500);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
  }, []);

  /**
   * Saves the public author name and rewrites the name snapshot on the
   * person's existing reports, moderation stamps and actions (#161), so an
   * older Google name does not stay visible next to their content.
   */
  const savePublicName = useCallback(
    async (value: string): Promise<void> => {
      const user = auth.user;
      if (!user) throw new AppError('unauthenticated', 'Uloguj se ponovo.');

      const previousNames = [auth.publicName, user.displayName].filter(
        (item): item is string => Boolean(item),
      );
      const firstName = !auth.publicName;
      const name = await auth.updatePublicName(value);
      // Signing in has no separate registration; choosing the first public name is it.
      if (firstName) track('sign_up', { method: 'google' });

      // Rename the local copies only after the database write succeeded, or
      // the UI would show a name that a reload takes away again.
      const renamed: RenameScope = { author: true, moderator: false };
      try {
        await updateOwnReportAuthorName(user.uid, name);
      } catch {
        renamed.author = false;
      }
      // Moderators also have "Odobrio/Pregledao" stamps on reports they
      // reviewed. Only moderators may query reports by moderatedBy.
      let stampsSynced = true;
      if (auth.isModerator) {
        try {
          await updateOwnModeratorName(user.uid, name);
          renamed.moderator = true;
        } catch {
          stampsSynced = false;
        }
      }
      if (renamed.author || renamed.moderator) {
        renamePerson(user.uid, name, renamed);
        setMyReports((current) =>
          current.map((report) => renamedReport(report, user.uid, name, renamed)),
        );
      }

      let actionsSynced = true;
      if (auth.isModerator) {
        try {
          const result = await syncActionOrganizerName(user.uid, previousNames, name);
          actionsSynced = result.failed === 0;
          if (result.updated > 0) await loadActions();
        } catch {
          actionsSynced = false;
        }
      }

      if (!renamed.author) {
        notify('error', 'Ime je sačuvano, ali starije prijave nisu ažurirane.');
      } else if (!stampsSynced) {
        notify('info', 'Ime je sačuvano. Ime uz ranije moderirane prijave možda nije ažurirano.');
      } else if (!actionsSynced) {
        notify('info', 'Ime je sačuvano. Starije akcije možda nisu ažurirane.');
      } else {
        notify('success', 'Lični podaci su sačuvani.');
      }
    },
    [auth, loadActions, notify, renamePerson],
  );

  // First sign-in: ask for the public name before the person creates anything.
  // While another dialog is open (for example a flag from the sign-in intent),
  // wait instead of replacing it.
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    if (!auth.user) {
      namePromptedRef.current = false;
      return;
    }
    if (modal !== null) return;
    if (!auth.profileReady || auth.publicName || namePromptedRef.current) return;
    namePromptedRef.current = true;
    setModal({ kind: 'profile', mode: 'first' });
  }, [auth.profileReady, auth.publicName, auth.user, modal]);

  const flyTo = useCallback(
    (
      coordinates: Coordinates,
      zoom: number = APP.focusZoom,
      options?: { accountForDrawer?: boolean },
    ) => {
      const map = mapRef.current;
      if (!map) return;

      const target: [number, number] = [coordinates.latitude, coordinates.longitude];

      // The detail/compose drawer overlays part of the map. Shift the target so
      // the pin stays in the area that is still visible: to the left on desktop,
      // between the banner and the drawer on mobile.
      if (options?.accountForDrawer && window.innerWidth <= 900) {
        // Wait a frame, so a drawer that is just opening or changing height is
        // measured where it comes to rest (#184).
        window.requestAnimationFrame(() => {
          const current = mapRef.current;
          if (!current) return;
          const projected = current.project(target, zoom).add([0, visibleCenterShift(current)]);
          current.flyTo(current.unproject(projected, zoom), zoom, { duration: 0.65 });
        });
        return;
      }

      let projected = map.project(target, zoom);
      if (options?.accountForDrawer) {
        const drawerWidth = window.innerWidth > 1150 ? 428 : 384;
        projected = projected.add([drawerWidth / 2, 0]);
      }

      map.flyTo(map.unproject(projected, zoom), zoom, { duration: 0.65 });
    },
    [],
  );

  /**
   * Phone: a form opening over the map would cover what was in the middle of
   * it. Move the map so that point is in the visible part instead.
   */
  const keepCenterVisible = useCallback(() => {
    if (window.innerWidth > 900) return;
    window.requestAnimationFrame(() => {
      const map = mapRef.current;
      if (!map) return;
      map.panBy([0, visibleCenterShift(map)], { duration: 0.4 });
    });
  }, []);

  const selectedReport = useMemo(
    () => knownReports.find((report) => report.id === selectedReportId) ?? null,
    [knownReports, selectedReportId],
  );
  const focusedReport = useMemo(
    () => knownReports.find((report) => report.id === focusedReportId) ?? null,
    [knownReports, focusedReportId],
  );
  const selectedAction = useMemo(
    () => actions.find((action) => action.id === selectedActionId) ?? null,
    [actions, selectedActionId],
  );

  // The action shown on the report: the nearest active one, else the latest
  // completed one. A cancelled action is never shown, so the report keeps its
  // progress steps instead.
  const relatedAction = useMemo(() => {
    if (!selectedReport) return null;
    const linked = actions.filter((action) => action.reportIds.includes(selectedReport.id));
    const active = linked
      .filter((action) => action.status === 'planned' || action.status === 'in_progress')
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    if (active.length) return active[0];
    const completed = linked
      .filter((action) => action.status === 'completed')
      .sort((a, b) => b.date.getTime() - a.date.getTime());
    return completed[0] ?? null;
  }, [actions, selectedReport]);

  const actionReports = useMemo(() => {
    if (!selectedAction) return [];
    return selectedAction.reportIds
      .map((id) => reports.find((report) => report.id === id))
      .filter((report): report is Report => Boolean(report));
  }, [reports, selectedAction]);

  const filteredReports = useMemo(() => {
    const query = fold(filters.query.trim());
    const list = reports.filter((report) => {
      if (filters.categories.length > 0 && !filters.categories.includes(report.category)) {
        return false;
      }
      if (filters.statuses.length > 0 && !filters.statuses.includes(report.status)) {
        return false;
      }
      if (filters.viewportOnly && filters.bounds) {
        if (!isWithinBounds(report, filters.bounds)) return false;
      }
      if (query) {
        const haystack = fold(
          [
            report.title,
            report.description,
            report.address ?? '',
            CATEGORY_MAP[report.category].label,
            STATUS_MAP[report.status].label,
          ].join(' '),
        );
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    switch (filters.sort) {
      case 'oldest':
        list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        break;
      case 'nearest':
        if (userPosition) {
          list.sort(
            (a, b) => distanceInMeters(userPosition, a) - distanceInMeters(userPosition, b),
          );
        } else {
          list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        }
        break;
      case 'status':
        list.sort((a, b) => {
          const difference = STATUS_MAP[a.status].weight - STATUS_MAP[b.status].weight;
          return difference !== 0
            ? difference
            : b.createdAt.getTime() - a.createdAt.getTime();
        });
        break;
      default:
        list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    return list;
  }, [reports, filters, userPosition]);

  // "Upcoming" depends on the clock, so it is recomputed every few minutes; an
  // app left open moves an action that started hours ago to the past.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const { upcomingActions, pastActions } = useMemo(() => {
    // The same "upcoming" rule as every count (src/lib/counts.ts).
    const now = clock;
    const query = fold(actionQuery.trim());
    const isUpcoming = (action: CleanupAction) => isUpcomingAction(action, now);
    const matching = query
      ? actions.filter((action) =>
          fold(
            [action.title, action.description, action.meetingPoint, action.organizerName].join(
              ' ',
            ),
          ).includes(query),
        )
      : actions;
    const byDistance =
      actionsNearest && userPosition
        ? (a: CleanupAction, b: CleanupAction) =>
            distanceInMeters(userPosition, a) - distanceInMeters(userPosition, b)
        : null;
    return {
      upcomingActions: matching
        .filter(isUpcoming)
        .sort(byDistance ?? ((a, b) => a.date.getTime() - b.date.getTime())),
      pastActions: matching
        .filter((action) => !isUpcoming(action))
        .sort(byDistance ?? ((a, b) => b.date.getTime() - a.date.getTime())),
    };
  }, [actions, actionQuery, actionsNearest, userPosition, clock]);
  const filteredActions = actionScope === 'upcoming' ? upcomingActions : pastActions;

  const updateFilters = useCallback((patch: Partial<Filters>) => {
    setFilters((current) => {
      const next: Filters = { ...current, ...patch };
      if (patch.viewportOnly === true && !next.bounds && mapRef.current) {
        next.bounds = boundsOfMap(mapRef.current);
      }
      if (patch.viewportOnly === false) {
        next.bounds = null;
      }
      return next;
    });
  }, []);

  const toggleCategory = useCallback((category: Category) => {
    setFilters((current) => ({
      ...current,
      categories: current.categories.includes(category)
        ? current.categories.filter((item) => item !== category)
        : [...current.categories, category],
    }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters({
      ...DEFAULT_FILTERS,
      categories: [],
      statuses: [],
      bounds: null,
    });
  }, []);

  // Switching layers keeps map-or-list as it is and drops the selection
  // that belongs to the other layer.
  const setLayer = useCallback((next: Layer) => {
    setLayerState(next);
    if (next === 'actions') setSelectedReportId(null);
    else setSelectedActionId(null);
  }, []);

  const setMobileTab = useCallback((tab: MobileTab) => {
    setMobileTabState(tab);
  }, []);

  // From the list: remember it. From anywhere else: forget it, unless a link
  // inside the open detail opens another one (a report from its action).
  const rememberWhereDetailOpened = useCallback((fromDetail?: boolean) => {
    if (mobileTabRef.current === 'list') setDetailFromList(true);
    else if (!fromDetail) setDetailFromList(false);
  }, []);

  const selectReport = useCallback(
    (
      report: Report,
      options?: { fly?: boolean; fromDetail?: boolean; source?: ReportViewSource },
    ) => {
      // Only views by visitors and members are counted; moderation queues pass no source.
      if (options?.source) {
        track('report_view', { category: report.category, source: options.source });
      }
      rememberWhereDetailOpened(options?.fromDetail);
      setSelectedReportId(report.id);
      setSelectedActionId(null);
      setFocusedReportId(null);
      // On mobile this makes the map the surface behind the detail sheet, and
      // it also makes sure report markers (not action markers) are rendered.
      setLayerState('reports');
      setMobileTabState('map');
      // Never zoom out to open a report: a pin clicked up close would merge
      // back into a group with its neighbours (#61).
      const zoom = Math.max(mapRef.current?.getZoom() ?? 0, APP.focusZoom);
      if (options?.fly !== false) flyTo(report, zoom, { accountForDrawer: true });
    },
    [flyTo, rememberWhereDetailOpened],
  );

  const selectAction = useCallback(
    (action: CleanupAction, options?: { fly?: boolean; fromDetail?: boolean }) => {
      track('action_view', { action_status: action.status });
      rememberWhereDetailOpened(options?.fromDetail);
      setSelectedActionId(action.id);
      setSelectedReportId(null);
      setFocusedReportId(null);
      setLayerState('actions');
      // Keep the map behind the mobile sheet so the meeting point is visible.
      setMobileTabState('map');
      if (options?.fly !== false) flyTo(action, APP.focusZoom, { accountForDrawer: true });
    },
    [flyTo, rememberWhereDetailOpened],
  );

  const clearSelection = useCallback(() => {
    setSelectedReportId(null);
    setSelectedActionId(null);
    setDetailFromList(false);
  }, []);

  // The close button, Escape and a swipe down: back to the list if the detail came from it.
  const closeSelection = useCallback(() => {
    if (detailFromList) setMobileTabState('list');
    clearSelection();
  }, [clearSelection, detailFromList]);

  /**
   * ova funkcija sluzi da bi se nakon zahtjeva da se prikaze gdje je prijava izvrsena, 
   * dok na telefonu gasi prijavu i (nadam se) prikaze na mapi gdje je prijava.
   */
  const showReportOnMap = useCallback(
    (report: Report) => {
      if (window.innerWidth > 900) {
        flyTo(report, APP.focusZoom, { accountForDrawer: true });
        return;
      }

      clearSelection();
      setFocusedReportId(report.id);
      window.requestAnimationFrame(() => flyTo(report, APP.focusZoom));
    },
    [clearSelection, flyTo],
  );

  /**
   * Same behaviour as "Prikaži na mapi" on a report: on phones the action
   * detail closes so the pin is not covered by the sheet.
   */
  const showActionOnMap = useCallback(
    (action: CleanupAction) => {
      if (window.innerWidth > 900) {
        flyTo(action, APP.focusZoom, { accountForDrawer: true });
        return;
      }

      clearSelection();
      window.requestAnimationFrame(() => flyTo(action, APP.focusZoom));
    },
    [clearSelection, flyTo],
  );

  const openCompose = useCallback(() => {
    composeSessionRef.current += 1;
    composeOpenRef.current = true;
    setSelectedReportId(null);
    setSelectedActionId(null);
    setFocusedReportId(null);
    setComposeOpen(true);
    setComposeSubmitted(false);
    setComposeKind('report');
    setComposeEditing(null);
    setComposeEditingAction(null);
    setComposeLocationState(null);
    setLayerState('reports');
    setMobileTabState('map');
    keepCenterVisible();
  }, [keepCenterVisible]);

  const startCompose = useCallback(() => {
    if (composeOpen) return;
    track('report_form_open', { logged_in: Boolean(auth.user) });
    if (isFirebaseConfigured && !auth.user) {
      pendingIntentRef.current = { kind: 'create' };
      setModal({ kind: 'auth', intent: 'create' });
      return;
    }
    openCompose();
  }, [auth.user, composeOpen, openCompose]);

  const cancelCompose = useCallback(() => {
    composeSessionRef.current += 1;
    composeOpenRef.current = false;
    setComposeOpen(false);
    setComposeEditing(null);
    setComposeEditingAction(null);
    setComposeLocationState(null);
    // An action is edited from its detail; closing the form goes back there.
    if (composeKind === 'action' && composeEditingAction) {
      setSelectedActionId(composeEditingAction.id);
    }
  }, [composeEditingAction, composeKind]);

  /** Opens the report form prefilled with an existing report. */
  const editReport = useCallback(
    (report: Report) => {
      composeSessionRef.current += 1;
      composeOpenRef.current = true;
      setSelectedReportId(null);
      setSelectedActionId(null);
      setModal(null);
      setComposeKind('report');
      setComposeEditing(report);
      setComposeEditingAction(null);
      setComposeLocationState({ latitude: report.latitude, longitude: report.longitude });
      setComposeOpen(true);
      setComposeSubmitted(false);
      setLayerState('reports');
      setMobileTabState('map');
      // The form is lower than the detail, so the pin moves to the new visible middle.
      const zoom = Math.max(mapRef.current?.getZoom() ?? 0, APP.focusZoom);
      flyTo(report, zoom, { accountForDrawer: true });
    },
    [flyTo],
  );

  /**
   * Opens the action form in the same drawer as a report, with the meeting
   * point picked on the big map (#184). The layer stays as it is, so the list
   * beside the map does not switch; the map shows reports while picking.
   */
  const startActionCompose = useCallback(
    (action?: CleanupAction) => {
      // Shows the "no access" message instead of the form.
      if (!auth.isModerator) {
        setModal({ kind: 'action-form', action });
        return;
      }
      // On a computer "Nova akcija" stays visible beside an open report form;
      // switching would silently drop what was typed there.
      if (composeOpenRef.current) {
        notify('info', 'Prvo pošalji ili zatvori formu koja je otvorena.');
        return;
      }
      composeSessionRef.current += 1;
      composeOpenRef.current = true;
      setSelectedReportId(null);
      setSelectedActionId(null);
      setFocusedReportId(null);
      setModal(null);
      setComposeKind('action');
      setComposeEditing(null);
      setComposeEditingAction(action ?? null);
      setComposeLocationState(
        action ? { latitude: action.latitude, longitude: action.longitude } : null,
      );
      setComposeOpen(true);
      setComposeSubmitted(false);
      setMobileTabState('map');
      if (action) {
        const zoom = Math.max(mapRef.current?.getZoom() ?? 0, APP.focusZoom);
        flyTo(action, zoom, { accountForDrawer: true });
      } else {
        keepCenterVisible();
      }
    },
    [auth.isModerator, flyTo, keepCenterVisible, notify],
  );

  const setComposeLocation = useCallback((coordinates: Coordinates) => {
    setComposeLocationState(coordinates);
  }, []);

  const closeModal = useCallback(() => {
    pendingIntentRef.current = null;
    setModal(null);
  }, []);

  const requestFlag = useCallback(
    (reportId: string) => {
      if (!isFirebaseConfigured) {
        notify('info', 'Označavanje spornog sadržaja je dostupno kada je Firebase baza povezana.');
        return;
      }
      if (!auth.user) {
        pendingIntentRef.current = { kind: 'flag', reportId };
        setModal({ kind: 'auth', intent: 'flag' });
        return;
      }
      setModal({ kind: 'flag', reportId });
    },
    [auth.user, notify],
  );

  const handleSignedIn = useCallback(() => {
    const pending = pendingIntentRef.current;
    pendingIntentRef.current = null;
    if (pending?.kind === 'flag') {
      setModal({ kind: 'flag', reportId: pending.reportId });
      return;
    }
    setModal(null);
    if (pending?.kind === 'create') openCompose();
  }, [openCompose]);

  const addCreatedReport = useCallback(
    (report: Report) => {
      addReport(report);
      resetFilters();
      composeSessionRef.current += 1;
      composeOpenRef.current = false;
      setComposeOpen(false);
      setComposeLocationState(null);
      setSelectedReportId(report.id);
      setSelectedActionId(null);
      setLayerState('reports');
      setMobileTabState('map');
      flyTo(report, APP.focusZoom, { accountForDrawer: true });
    },
    [addReport, flyTo, resetFilters],
  );

  const signedInUid = auth.user?.uid ?? null;

  /** Puts a changed report everywhere it is known: the store and "my reports". */
  const applyReport = useCallback(
    (report: Report) => {
      upsertReport(report);
      if (report.createdBy && report.createdBy === signedInUid) {
        setMyReports((current) =>
          current.some((item) => item.id === report.id)
            ? current.map((item) => (item.id === report.id ? report : item))
            : [report, ...current],
        );
      }
    },
    [signedInUid, upsertReport],
  );

  /**
   * Opens a report that may come from outside the loaded map pages, such as a
   * moderation queue. Without storing it first the selection points at nothing:
   * no detail opens, no pin is drawn, and the map still shifts for a drawer.
   */
  const openReport = useCallback(
    (report: Report) => {
      applyReport(report);
      selectReport(report);
    },
    [applyReport, selectReport],
  );

  const dropReport = useCallback(
    (reportId: string) => {
      removeReport(reportId);
      setMyReports((current) => current.filter((report) => report.id !== reportId));
      setSelectedReportId((current) => (current === reportId ? null : current));
    },
    [removeReport],
  );

  /** Keeps a just-created, still unpublished report and ends location picking (#113). */
  const storeCreatedReport = useCallback(
    (report: Report) => {
      applyReport(report);
      composeSessionRef.current += 1;
      composeOpenRef.current = false;
      setComposeLocationState(null);
      setComposeSubmitted(true);
    },
    [applyReport],
  );

  const reloadMyReports = useCallback(
    async ({ background = false }: { background?: boolean } = {}) => {
      // Reads overlap (sign-in, opening the panel, "Osveži"): only the newest may set the list or the error.
      const generation = ++myReportsGeneration.current;
      if (!isFirebaseConfigured || !signedInUid) {
        setMyReports([]);
        setMyReportsError(null);
        return;
      }
      setMyReportsError(null);
      try {
        const reports = await withTimeout(fetchMyReports(signedInUid));
        if (generation !== myReportsGeneration.current) return;
        setMyReports(reports);
      } catch (error) {
        if (generation !== myReportsGeneration.current) return;
        // Not fatal: the public map still works; "Moje prijave" shows its own error.
        // The background read is not reported: opening the panel reads again and reports that.
        setMyReportsError(
          toSerbianError(error, 'Tvoje prijave trenutno nisu dostupne.', { report: !background }),
        );
      }
    },
    [signedInUid],
  );

  useEffect(() => {
    void reloadMyReports({ background: true });
  }, [reloadMyReports]);

  const reloadReports = useCallback(async () => {
    await loadReports();
  }, [loadReports]);

  const loadMoreReports = useCallback(async () => {
    try {
      await loadMoreReportsRaw();
    } catch (error) {
      notify('error', toSerbianError(error, 'Dodatne prijave nije moguće učitati.'));
    }
  }, [loadMoreReportsRaw, notify]);

  const reloadActions = useCallback(async () => {
    await loadActions();
  }, [loadActions]);

  const deleteAction = useCallback(
    async (action: CleanupAction) => {
      try {
        await deleteActionRecord(action.id);
      } catch (error) {
        notify('error', toSerbianError(error, 'Akciju nije moguće obrisati.'));
        throw error;
      }
      setSelectedActionId((current) => (current === action.id ? null : current));
      void removeImages([
        ...new Set([
          ...(action.coverUrl ? [action.coverUrl] : []),
          ...(action.resultImageUrls ?? []),
        ]),
      ]);
      // Deleting also puts its reports back to their earlier status.
      await Promise.all([loadActions(), loadReports()]);
      notify('success', 'Akcija je obrisana.');
    },
    [loadActions, loadReports, notify],
  );

  const moderateReport = useCallback(
    async (reportId: string, status: ReportStatus) => {
      try {
        await updateReportStatus(reportId, status);
        updateReport(reportId, {
          status,
          moderatedAt: new Date(),
          moderatedBy: auth.user?.uid,
          moderatedByName: auth.publicName ?? 'Moderator',
        });
        notify('success', 'Status prijave je ažuriran.');
      } catch (error) {
        notify('error', toSerbianError(error, 'Status nije moguće sačuvati.'));
        throw error;
      }
    },
    [auth.publicName, auth.user, notify, updateReport],
  );

  const refreshModerationCounts = useCallback(async () => {
    if (!isFirebaseConfigured || !auth.isModerator) {
      setPendingCount(0);
      setEditCount(0);
      setResolutionCount(0);
      return;
    }
    try {
      const [pending, edits, resolutions] = await Promise.all([
        countPendingReports(),
        countEditedReports(),
        countPendingResolutions(),
      ]);
      setPendingCount(pending);
      setEditCount(edits);
      setResolutionCount(resolutions);
    } catch {
      // A badge is a hint only; the queue itself reports load errors.
    }
  }, [auth.isModerator]);

  useEffect(() => {
    void refreshModerationCounts();
  }, [refreshModerationCounts]);

  const approvePendingReport = useCallback(
    async (report: Report) => {
      try {
        await approveReportRecord(report.id);
      } catch (error) {
        notify('error', toSerbianError(error, 'Prijavu nije moguće odobriti.'));
        throw error;
      }
      applyReport({
        ...report,
        moderation: 'approved',
        rejectionReason: undefined,
        moderatedAt: new Date(),
        moderatedBy: auth.user?.uid,
        moderatedByName: auth.publicName ?? 'Moderator',
      });
      if (report.moderation === 'pending') {
        setPendingCount((count) => Math.max(0, count - 1));
      }
      notify('success', 'Prijava je odobrena i objavljena na mapi.');
    },
    [applyReport, auth.publicName, auth.user, notify],
  );

  const rejectPendingReport = useCallback(
    async (report: Report, reason: string) => {
      try {
        await rejectReportRecord(report.id, reason);
      } catch (error) {
        notify('error', toSerbianError(error, 'Prijavu nije moguće odbiti.'));
        throw error;
      }

      applyReport({
        ...report,
        moderation: 'rejected',
        rejectionReason: reason,
        moderatedAt: new Date(),
        moderatedBy: auth.user?.uid,
        moderatedByName: auth.publicName ?? 'Moderator',
      });
      if (report.moderation === 'pending') {
        setPendingCount((count) => Math.max(0, count - 1));
      }
      notify('success', 'Prijava je odbijena. Autor vidi razlog u aplikaciji.');
    },
    [applyReport, auth.publicName, auth.user, notify],
  );

  const moderatorStamp = useCallback(
    (): Partial<Report> => ({
      moderatedAt: new Date(),
      moderatedBy: auth.user?.uid,
      moderatedByName: auth.publicName ?? 'Moderator',
    }),
    [auth.publicName, auth.user],
  );

  const removeFlaggedReport = useCallback(
    async (reportId: string, reason: string) => {
      let removed: RemovedReport;
      try {
        removed = await removeFlaggedReportRecord(reportId, reason);
      } catch (error) {
        notify('error', toSerbianError(error, 'Prijavu nije moguće ukloniti sa mape.'));
        throw error;
      }

      if (!removed.found) {
        dropReport(reportId);
        notify('info', 'Prijava je već obrisana. Oznake su zatvorene.');
        return;
      }

      // A report outside the loaded pages has nothing to update here.
      const report = knownReports.find((item) => item.id === reportId);
      if (report) {
        applyReport({ ...report, ...removed.changes, ...moderatorStamp() });
      }
      void removeImages(removed.droppedImages);
      if (removed.editClosed) setEditCount((count) => Math.max(0, count - 1));
      if (removed.proofDropped) setResolutionCount((count) => Math.max(0, count - 1));
      notify('success', 'Prijava je uklonjena sa mape. Autor vidi razlog u aplikaciji.');
    },
    [applyReport, dropReport, knownReports, moderatorStamp, notify],
  );

  const keepFlaggedReport = useCallback(
    async (flagIds: string[]) => {
      try {
        await keepFlaggedReportRecord(flagIds);
      } catch (error) {
        notify('error', toSerbianError(error, 'Oznake nije moguće zatvoriti.'));
        throw error;
      }
      notify('success', 'Oznake su zatvorene. Prijava ostaje na mapi.');
    },
    [notify],
  );

  const submitReportEdit = useCallback(
    async (report: Report, content: ReportContent) => {
      let next: Report;
      let message: string;
      if (auth.isModerator) {
        await updateReportAsModerator(report.id, content);
        next = { ...report, ...content, ...moderatorStamp() };
        message = 'Izmene su sačuvane.';
      } else {
        const changes = await updateOwnReport(report, content);
        next = { ...report, ...changes };
        message =
          changes.moderation === 'approved'
            ? 'Izmena je sačuvana i vidljiva. Moderator će je pregledati.'
            : 'Prijava je ispravljena i ponovo poslata na pregled.';
      }

      applyReport(next);
      // Photos the edit dropped, unless the kept approved version still shows them.
      void removeImages(
        droppedImages(report.imageUrls, [
          ...content.imageUrls,
          ...(next.previousVersion?.imageUrls ?? []),
        ]),
      );
      composeSessionRef.current += 1;
      composeOpenRef.current = false;
      setComposeOpen(false);
      setComposeEditing(null);
      setComposeLocationState(null);
      setSelectedReportId(next.id);
      setSelectedActionId(null);
      setLayerState('reports');
      setMobileTabState('map');
      notify('success', message);
    },
    [applyReport, auth.isModerator, moderatorStamp, notify],
  );

  const deleteReport = useCallback(
    async (report: Report) => {
      try {
        await deleteReportRecord(report.id, auth.isModerator);
      } catch (error) {
        notify('error', toSerbianError(error, 'Prijavu nije moguće obrisati.'));
        throw error;
      }
      dropReport(report.id);
      void removeImages([
        ...new Set([
          ...report.imageUrls,
          ...(report.resolution?.imageUrls ?? []),
          ...(report.previousVersion?.imageUrls ?? []),
        ]),
      ]);
      if (auth.isModerator && report.moderation === 'pending') {
        setPendingCount((count) => Math.max(0, count - 1));
      }
      if (auth.isModerator && report.editReview === 'pending') {
        setEditCount((count) => Math.max(0, count - 1));
      }
      notify('success', 'Prijava je obrisana.');
    },
    [auth.isModerator, dropReport, notify],
  );

  const acceptReportEdit = useCallback(
    async (report: Report) => {
      try {
        await acceptEdit(report.id);
      } catch (error) {
        notify('error', toSerbianError(error, 'Izmenu nije moguće prihvatiti.'));
        throw error;
      }
      applyReport({
        ...report,
        editReview: undefined,
        previousVersion: undefined,
        ...moderatorStamp(),
      });
      // The approved version is gone, so are the photos only it used.
      void removeImages(
        droppedImages(report.previousVersion?.imageUrls ?? [], report.imageUrls),
      );
      setEditCount((count) => Math.max(0, count - 1));
      notify('success', 'Izmena je prihvaćena.');
    },
    [applyReport, moderatorStamp, notify],
  );

  const revertReportEdit = useCallback(
    async (report: Report) => {
      let restored: ReportContent;
      try {
        restored = await revertEdit(report.id);
      } catch (error) {
        notify('error', toSerbianError(error, 'Prethodnu verziju nije moguće vratiti.'));
        throw error;
      }
      applyReport({
        ...report,
        ...restored,
        editedAt: null,
        editReview: undefined,
        previousVersion: undefined,
        ...moderatorStamp(),
      });
      // Photos only the rolled-back edit used.
      void removeImages(droppedImages(report.imageUrls, restored.imageUrls));
      setEditCount((count) => Math.max(0, count - 1));
      notify('success', 'Vraćena je prethodna verzija prijave.');
    },
    [applyReport, moderatorStamp, notify],
  );

  const submitReportResolution = useCallback(
    async (report: Report, imageUrls: string[], note: string) => {
      const resolution = await submitResolution(report.id, imageUrls, note);
      applyReport({ ...report, resolution });
      // A new proof replaces a rejected one, with its photos.
      void removeImages(droppedImages(report.resolution?.imageUrls ?? [], imageUrls));
      notify('success', 'Hvala! Sanacija je poslata moderatoru na potvrdu.');
    },
    [applyReport, notify],
  );

  /** Resolves a report by the shared rule (resolveKind in services/reports). */
  const resolveReportAs = useCallback(
    async (report: Report, kind: ResolveKind) => {
      const messages = RESOLVE_MESSAGES[kind];
      try {
        await resolveReport(report.id, kind);
      } catch (error) {
        notify('error', toSerbianError(error, messages.error));
        throw error;
      }

      // Mirrors resolveChanges, so the drawer updates without a reload.
      const reviewed = { reviewedAt: new Date(), reviewedBy: auth.user?.uid };
      let resolution = report.resolution;
      if (kind === 'confirm-proof' && resolution) {
        resolution = { ...resolution, state: 'approved', rejectionReason: undefined, ...reviewed };
      } else if (kind === 'without-proof') {
        resolution = {
          state: 'approved',
          imageUrls: [],
          note: '',
          byModerator: true,
          submittedAt: null,
          ...reviewed,
        };
      }
      applyReport({ ...report, status: 'resolved', resolution, ...moderatorStamp() });

      if (kind === 'confirm-proof') {
        setResolutionCount((count) => Math.max(0, count - 1));
      }
      void removeImages(resolveDroppedImages(report, kind));
      notify('success', messages.success);
    },
    [applyReport, auth.user, moderatorStamp, notify],
  );

  const approveReportResolution = useCallback(
    (report: Report) => resolveReportAs(report, 'confirm-proof'),
    [resolveReportAs],
  );

  const rejectReportResolution = useCallback(
    async (report: Report, reason: string) => {
      try {
        await rejectResolution(report.id, reason);
      } catch (error) {
        notify('error', toSerbianError(error, 'Sanaciju nije moguće odbiti.'));
        throw error;
      }
      applyReport({
        ...report,
        resolution: report.resolution
          ? {
              ...report.resolution,
              state: 'rejected',
              rejectionReason: reason,
              reviewedAt: new Date(),
              reviewedBy: auth.user?.uid,
            }
          : undefined,
        ...moderatorStamp(),
      });
      setResolutionCount((count) => Math.max(0, count - 1));
      notify('success', 'Sanacija nije potvrđena. Autor vidi razlog u aplikaciji.');
    },
    [applyReport, auth.user, moderatorStamp, notify],
  );

  const setReportStatus = useCallback(
    async (report: Report, status: ReportStatus) => {
      if (status === 'resolved' && report.status !== 'resolved') {
        await resolveReportAs(report, resolveKind(report));
      } else {
        await moderateReport(report.id, status);
      }
    },
    [moderateReport, resolveReportAs],
  );

  // Deep link (?prijava=<id>) from shared links. Waits for auth so
  // authors and moderators can open reports that are not public yet.
  useEffect(() => {
    const reportId = deepLinkRef.current;
    if (!reportId || reportsPhase === 'loading' || !auth.ready) return;
    deepLinkRef.current = null;

    const clearLink = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('prijava');
      window.history.replaceState(null, '', url);
    };

    const known = knownReports.find((report) => report.id === reportId);
    if (known) {
      selectReport(known, { source: 'link' });
      return;
    }
    if (!isFirebaseConfigured) {
      clearLink();
      return;
    }

    fetchReport(reportId)
      .then((report) => {
        if (!report) {
          clearLink();
          notify('info', 'Prijava nije pronađena. Možda je obrisana.');
          return;
        }
        applyReport(report);
        selectReport(report, { source: 'link' });
      })
      .catch(() => {
        clearLink();
        notify(
          'info',
          auth.user
            ? 'Ova prijava još nije javna.'
            : 'Ova prijava još nije javna. Uloguj se ako si njen autor.',
        );
      });
  }, [applyReport, auth.ready, auth.user, knownReports, notify, reportsPhase, selectReport]);

  // Keep the address bar pointing at the open report so it can be shared.
  useEffect(() => {
    if (deepLinkRef.current) return;
    const url = new URL(window.location.href);
    if (selectedReportId) url.searchParams.set('prijava', selectedReportId);
    else url.searchParams.delete('prijava');
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [selectedReportId]);

  // One browser lookup shared by the map control, the form button and sorting,
  // so `locating` always describes the request that is actually running.
  const requestPosition = useCallback(
    (failureMessage: string, options: PositionOptions): Promise<PositionFix | null> => {
      const pending = positionRequestRef.current;
      if (pending) return pending;

      const request = new Promise<PositionFix | null>((resolve) => {
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
          (position) => {
            setLocating(false);
            const coordinates = {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracy: position.coords.accuracy,
            };
            setUserPosition(coordinates);
            resolve(coordinates);
          },
          (error) => {
            setLocating(false);
            notify(
              'error',
              error.code === error.PERMISSION_DENIED
                ? 'Pristup lokaciji je odbijen. Možeš ga uključiti u podešavanjima pregledača.'
                : failureMessage,
            );
            resolve(null);
          },
          options,
        );
      });

      positionRequestRef.current = request;
      void request.then(() => {
        if (positionRequestRef.current === request) positionRequestRef.current = null;
      });
      return request;
    },
    [notify],
  );

  // The map's "my location" button flies there; sorting by distance only needs
  // the position, so it passes fly: false and the map stays where it is.
  const locateUser = useCallback(
    ({ fly = true }: { fly?: boolean } = {}) => {
      if (!('geolocation' in navigator)) {
        notify('error', 'Tvoj pregledač ne podržava određivanje lokacije.');
        return Promise.resolve(false);
      }

      return requestPosition('Lokaciju trenutno nije moguće odrediti.', {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 60_000,
      }).then((coordinates) => {
        if (!coordinates) return false;
        if (fly) flyTo(coordinates, 15);
        return true;
      });
    },
    [flyTo, notify, requestPosition],
  );

  /**
   * The map control and the form's "use my location" button both place the
   * report marker. A reply that arrives after the form is closed is ignored.
   */
  const locateForCompose = useCallback(async () => {
    if (!composeOpenRef.current) return false;
    if (!('geolocation' in navigator)) {
      notify('error', 'Tvoj pregledač ne podržava određivanje lokacije.');
      return false;
    }

    // Opening or closing the form starts a new session. Never apply a reply
    // from the previous one, even if the form has been reopened meanwhile.
    const session = composeSessionRef.current;
    const coordinates =
      userPosition ??
      (await requestPosition('Lokaciju nije moguće odrediti. Izaberi tačku na mapi.', {
        enableHighAccuracy: true,
        timeout: 12_000,
      }));

    if (!coordinates || !composeOpenRef.current || composeSessionRef.current !== session) {
      return false;
    }

    const point = {
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
    };
    setComposeLocationState(point);
    flyTo(point, 17, { accountForDrawer: true });
    if (!isInServiceArea(point)) {
      notify('error', 'Tvoja lokacija je izvan Novog Sada.');
    }
    return true;
  }, [flyTo, notify, requestPosition, userPosition]);

  // "Nearest" without a known position asks for it; if that fails the order
  // goes back, so the list never claims "nearest" while it is not. A sort the
  // user picked while waiting for the position is kept.
  const setSort = useCallback(
    (sort: SortMode) => {
      updateFilters({ sort });
      if (sort !== 'nearest' || userPosition) return;
      void locateUser({ fly: false }).then((found) => {
        if (found) return;
        setFilters((current) =>
          current.sort === 'nearest' ? { ...current, sort: DEFAULT_FILTERS.sort } : current,
        );
      });
    },
    [locateUser, updateFilters, userPosition],
  );

  const setActionsNearest = useCallback(
    (on: boolean) => {
      setActionsNearestState(on);
      if (!on || userPosition) return;
      void locateUser({ fly: false }).then((found) => {
        if (!found) setActionsNearestState(false);
      });
    },
    [locateUser, userPosition],
  );

  const value: AppContextValue = useMemo(
    () => ({
      auth,
      reports,
      filteredReports,
      reportsPhase,
      reportsError,
      hasMoreReports,
      loadingMoreReports,
      reloadReports,
      loadMoreReports,
      actions,
      actionsPhase,
      actionsError,
      reloadActions,
      deleteAction,
      upcomingActions,
      pastActions,
      filteredActions,
      actionScope,
      setActionScope,
      actionQuery,
      setActionQuery,
      actionsNearest,
      setActionsNearest,
      filters,
      updateFilters,
      setSort,
      toggleCategory,
      resetFilters,
      selectedReport,
      focusedReport,
      selectedAction,
      relatedAction,
      actionReports,
      selectReport,
      openReport,
      showReportOnMap,
      selectAction,
      showActionOnMap,
      clearSelection,
      closeSelection,
      detailFromList,
      layer,
      setLayer,
      mobileTab,
      setMobileTab,
      composeOpen,
      composePicking,
      composeLocation,
      composeEditing,
      composeKind,
      composeEditingAction,
      startCompose,
      startActionCompose,
      cancelCompose,
      setComposeLocation,
      editReport,
      submitReportEdit,
      deleteReport,
      savePublicName,
      myReports,
      myReportsError,
      myUnpublishedReports,
      reloadMyReports,
      modal,
      openModal: setModal,
      closeModal,
      requestFlag,
      onSignedIn: handleSignedIn,
      toasts,
      notify,
      dismissToast,
      addCreatedReport,
      storeCreatedReport,
      moderateReport,
      pendingCount,
      editCount,
      refreshModerationCounts,
      approvePendingReport,
      rejectPendingReport,
      acceptReportEdit,
      revertReportEdit,
      removeFlaggedReport,
      keepFlaggedReport,
      resolutionCount,
      submitReportResolution,
      approveReportResolution,
      rejectReportResolution,
      setReportStatus,
      mapRef,
      flyTo,
      userPosition,
      locating,
      locateUser,
      locateForCompose,
    }),
    [
      auth,
      reports,
      filteredReports,
      reportsPhase,
      reportsError,
      hasMoreReports,
      loadingMoreReports,
      reloadReports,
      loadMoreReports,
      actions,
      actionsPhase,
      actionsError,
      reloadActions,
      deleteAction,
      upcomingActions,
      pastActions,
      filteredActions,
      actionScope,
      actionQuery,
      actionsNearest,
      setActionsNearest,
      filters,
      updateFilters,
      setSort,
      toggleCategory,
      resetFilters,
      selectedReport,
      focusedReport,
      selectedAction,
      relatedAction,
      actionReports,
      selectReport,
      openReport,
      showReportOnMap,
      selectAction,
      showActionOnMap,
      clearSelection,
      closeSelection,
      detailFromList,
      layer,
      setLayer,
      mobileTab,
      setMobileTab,
      composeOpen,
      composePicking,
      composeLocation,
      composeEditing,
      composeKind,
      composeEditingAction,
      startCompose,
      startActionCompose,
      cancelCompose,
      setComposeLocation,
      editReport,
      submitReportEdit,
      deleteReport,
      savePublicName,
      myReports,
      myReportsError,
      myUnpublishedReports,
      reloadMyReports,
      modal,
      closeModal,
      requestFlag,
      handleSignedIn,
      toasts,
      notify,
      dismissToast,
      addCreatedReport,
      storeCreatedReport,
      moderateReport,
      pendingCount,
      editCount,
      refreshModerationCounts,
      approvePendingReport,
      rejectPendingReport,
      acceptReportEdit,
      revertReportEdit,
      removeFlaggedReport,
      keepFlaggedReport,
      resolutionCount,
      submitReportResolution,
      approveReportResolution,
      rejectReportResolution,
      setReportStatus,
      flyTo,
      userPosition,
      locating,
      locateUser,
      locateForCompose,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
