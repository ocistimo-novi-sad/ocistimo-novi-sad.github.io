import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type WriteBatch,
} from 'firebase/firestore';
import { requireAuth, requireDb } from './firebase';
import { AppError } from './errors';
import { currentPublicName } from './profile';
import type {
  Category,
  ModerationState,
  NewReportInput,
  Report,
  ReportContent,
  ReportStatus,
  Resolution,
} from '../types';

/** Fields an author writes, in the order an edit is reviewed. */
export const CONTENT_KEYS = [
  'title',
  'category',
  'description',
  'communityCan',
  'helpNeeded',
  'address',
  'latitude',
  'longitude',
  'imageUrls',
] as const satisfies readonly (keyof ReportContent)[];

const CATEGORY_VALUES: Category[] = [
  'unwanted_graffiti',
  'fan_graffiti',
  'stickers_posters',
  'illegal_dump',
  'damaged_infrastructure',
  'other',
];

/** Category ids used before the category list was revised. */
const LEGACY_CATEGORIES: Record<string, Category> = {
  graffiti: 'unwanted_graffiti',
  waste: 'illegal_dump',
  neglected_area: 'other',
};

const MODERATION_VALUES: ModerationState[] = ['pending', 'approved', 'rejected'];

const STATUS_VALUES: ReportStatus[] = [
  'new',
  'planned',
  'in_progress',
  'resolved',
  'not_suitable',
];

/** Statuses that are no longer offered in the UI but may still be stored. */
const LEGACY_STATUSES: Record<string, ReportStatus> = {
  verified: 'new',
};

export interface ReportsPage {
  reports: Report[];
  cursor: QueryDocumentSnapshot | null;
  hasMore: boolean;
}

function asDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item: unknown): item is string => typeof item === 'string')
    : [];
}

function mapContent(data: DocumentData): ReportContent | null {
  const latitude = Number(data.latitude);
  const longitude = Number(data.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const category = CATEGORY_VALUES.includes(data.category as Category)
    ? (data.category as Category)
    : (LEGACY_CATEGORIES[data.category as string] ?? 'other');

  return {
    title: asString(data.title) || 'Bez naslova',
    description: asString(data.description),
    category,
    latitude,
    longitude,
    imageUrls: Array.isArray(data.imageUrls)
      ? data.imageUrls.filter((url: unknown): url is string => typeof url === 'string')
      : [],
    address: asString(data.address) || undefined,
    communityCan: asString(data.communityCan) || undefined,
    helpNeeded: asString(data.helpNeeded) || undefined,
  };
}

function mapResolution(value: unknown): Resolution | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const data = value as DocumentData;
  if (data.state !== 'pending' && data.state !== 'approved' && data.state !== 'rejected') {
    return undefined;
  }
  return {
    state: data.state,
    imageUrls: Array.isArray(data.imageUrls)
      ? data.imageUrls.filter((url: unknown): url is string => typeof url === 'string')
      : [],
    note: asString(data.note),
    submittedAt: asDate(data.submittedAt),
    submittedBy: asString(data.submittedBy) || undefined,
    reviewedAt: asDate(data.reviewedAt),
    reviewedBy: asString(data.reviewedBy) || undefined,
    rejectionReason: asString(data.rejectionReason) || undefined,
    byModerator: data.byModerator === true,
  };
}

export function mapReport(id: string, data: DocumentData): Report | null {
  const createdAt = asDate(data.createdAt);
  const content = mapContent(data);
  if (!createdAt || !content) return null;

  const status = STATUS_VALUES.includes(data.status as ReportStatus)
    ? (data.status as ReportStatus)
    : (LEGACY_STATUSES[data.status as string] ?? 'new');
  // Reports created before pre-moderation have no state and were public.
  const moderation = MODERATION_VALUES.includes(data.moderation as ModerationState)
    ? (data.moderation as ModerationState)
    : 'approved';

  const previous =
    data.previousVersion && typeof data.previousVersion === 'object'
      ? mapContent(data.previousVersion as DocumentData)
      : null;

  return {
    id,
    ...content,
    status,
    createdAt,
    createdBy: asString(data.createdBy),
    createdByName: asString(data.createdByName) || undefined,
    editedAt: asDate(data.editedAt),
    editReview: data.editReview === 'pending' ? 'pending' : undefined,
    previousVersion: previous ?? undefined,
    resolution: mapResolution(data.resolution),
    moderation,
    rejectionReason: asString(data.rejectionReason) || undefined,
    moderatedBy: asString(data.moderatedBy) || undefined,
    moderatedByName: asString(data.moderatedByName) || undefined,
    moderatedAt: asDate(data.moderatedAt),
    source: 'firestore',
  };
}

function mapSnapshots(docs: QueryDocumentSnapshot[]): Report[] {
  return docs
    .map((document) => mapReport(document.id, document.data()))
    .filter((report): report is Report => report !== null);
}

function currentUser() {
  const user = requireAuth().currentUser;
  if (!user) {
    throw new AppError('unauthenticated', 'Uloguj se ponovo.');
  }
  return user;
}

export async function fetchReportsPage(
  pageSize: number,
  cursor: QueryDocumentSnapshot | null = null,
): Promise<ReportsPage> {
  const db = requireDb();
  // Security Rules are not filters: the public query must ask for approved
  // reports only, or it is rejected as a whole.
  const base = query(collection(db, 'reports'), where('moderation', '==', 'approved'));
  const pageQuery = cursor
    ? query(base, orderBy('createdAt', 'desc'), startAfter(cursor), limit(pageSize))
    : query(base, orderBy('createdAt', 'desc'), limit(pageSize));

  // Read from the server, not the cache: with an empty memory cache an offline
  // read would otherwise return an empty page and look like "no reports" (#199).
  const snapshot = await getDocsFromServer(pageQuery);
  const reports = mapSnapshots(snapshot.docs);

  return {
    reports,
    cursor: snapshot.docs.at(-1) ?? null,
    hasMore: snapshot.size === pageSize,
  };
}

export async function createReportRecord(
  input: NewReportInput,
  imageUrls: string[],
): Promise<Report> {
  const db = requireDb();
  const user = requireAuth().currentUser;
  if (!user) {
    throw new AppError('unauthenticated', 'Uloguj se da pošalješ prijavu.');
  }

  const payload: Record<string, unknown> = {
    title: input.title,
    description: input.description,
    // Optional since #38: an empty plan field is left out, not saved as ''.
    ...(input.communityCan ? { communityCan: input.communityCan } : {}),
    ...(input.helpNeeded ? { helpNeeded: input.helpNeeded } : {}),
    category: input.category,
    status: 'new',
    moderation: 'pending',
    latitude: input.latitude,
    longitude: input.longitude,
    imageUrls,
    createdAt: serverTimestamp(),
    createdBy: user.uid,
  };

  if (input.address) payload.address = input.address;
  if (input.createdByName) payload.createdByName = input.createdByName;

  const reference = await addDoc(collection(db, 'reports'), payload);

  return {
    id: reference.id,
    title: input.title,
    description: input.description,
    communityCan: input.communityCan,
    helpNeeded: input.helpNeeded,
    category: input.category,
    status: 'new',
    moderation: 'pending',
    latitude: input.latitude,
    longitude: input.longitude,
    address: input.address,
    createdByName: input.createdByName,
    createdAt: new Date(),
    createdBy: user.uid,
    imageUrls,
    source: 'firestore',
  };
}

export async function updateReportStatus(
  reportId: string,
  status: ReportStatus,
): Promise<void> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    status,
    // A status set by hand is the moderator's, not an action's to undo.
    statusActionId: deleteField(),
    ...moderationStamp(user),
  });
}

/** A single report, for deep links. Rules decide whether the viewer may see it. */
export async function fetchReport(reportId: string): Promise<Report | null> {
  const snapshot = await getDoc(doc(requireDb(), 'reports', reportId));
  return snapshot.exists() ? mapReport(snapshot.id, snapshot.data()) : null;
}

/** Every report of the signed-in author, including unpublished ones. */
export async function fetchMyReports(uid: string): Promise<Report[]> {
  const snapshot = await getDocsFromServer(
    query(
      collection(requireDb(), 'reports'),
      where('createdBy', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100),
    ),
  );
  return mapSnapshots(snapshot.docs);
}

const RENAME_PAGE = 200;

/**
 * Every document of a collection whose `field` is the person's uid, read page
 * by page, so a rename after a public name change (#161) reaches all of them
 * and not only the first page.
 */
export async function fetchAllOwnedBy(
  collectionName: string,
  field: string,
  uid: string,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const base = query(
    collection(requireDb(), collectionName),
    where(field, '==', uid),
    orderBy(documentId()),
    limit(RENAME_PAGE),
  );
  const all: QueryDocumentSnapshot<DocumentData>[] = [];
  let last: QueryDocumentSnapshot<DocumentData> | null = null;
  for (;;) {
    const page: QuerySnapshot<DocumentData> = await getDocsFromServer(
      last ? query(base, startAfter(last)) : base,
    );
    all.push(...page.docs);
    if (page.size < RENAME_PAGE) return all;
    last = page.docs[page.docs.length - 1];
  }
}

/**
 * Writes one field on many reports. Each write costs a profile lookup in the
 * rules, and a failed rule may also evaluate the moderator rule's two
 * existence checks. Five writes per batch stay below Firestore's limit of
 * twenty access calls for a batched write.
 */
async function renameInChunks(
  documents: QueryDocumentSnapshot<DocumentData>[],
  field: 'createdByName' | 'moderatedByName',
  publicName: string,
): Promise<void> {
  const db = requireDb();
  const CHUNK = 5;
  for (let start = 0; start < documents.length; start += CHUNK) {
    const batch = writeBatch(db);
    for (const document of documents.slice(start, start + CHUNK)) {
      batch.update(document.ref, { [field]: publicName });
    }
    await batch.commit();
  }
}

/**
 * Rewrites the stored author snapshot after a public name change (#161), so
 * older reports show the new name too. Firestore rules allow an author to
 * change only createdByName; content and moderation state stay untouched.
 */
export async function updateOwnReportAuthorName(
  uid: string,
  publicName: string,
): Promise<void> {
  const documents = await fetchAllOwnedBy('reports', 'createdBy', uid);
  const changed = documents.filter(
    (document) => document.get('createdByName') !== publicName,
  );
  await renameInChunks(changed, 'createdByName', publicName);
}

/**
 * Rewrites the "Odobrio/Pregledao" stamp on reports the person moderated, so
 * an older Google name or the "Moderator" fallback does not stay visible
 * (#161). Who decided and when stay as they were. Reports without a stamp
 * name are left alone.
 */
export async function updateOwnModeratorName(
  uid: string,
  publicName: string,
): Promise<void> {
  const documents = await fetchAllOwnedBy('reports', 'moderatedBy', uid);
  const changed = documents.filter((document) => {
    const current: unknown = document.get('moderatedByName');
    return typeof current === 'string' && current !== publicName;
  });
  await renameInChunks(changed, 'moderatedByName', publicName);
}

const QUEUE_LIMIT = 50;

function pendingQuery() {
  return query(collection(requireDb(), 'reports'), where('moderation', '==', 'pending'));
}

/** Moderators: reports waiting for review, oldest first. */
export async function fetchPendingReports(): Promise<Report[]> {
  const snapshot = await getDocsFromServer(
    query(pendingQuery(), orderBy('createdAt', 'asc'), limit(QUEUE_LIMIT)),
  );
  return mapSnapshots(snapshot.docs);
}

export async function countPendingReports(): Promise<number> {
  const snapshot = await getCountFromServer(pendingQuery());
  return snapshot.data().count;
}

function moderationStamp(user: { uid: string }) {
  return {
    moderatedAt: serverTimestamp(),
    moderatedBy: user.uid,
    moderatedByName: (currentPublicName() ?? 'Moderator').slice(0, 80),
  };
}

export async function approveReport(reportId: string): Promise<void> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    moderation: 'approved',
    rejectionReason: deleteField(),
    ...moderationStamp(user),
  });
}

export async function rejectReport(reportId: string, reason: string): Promise<void> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    moderation: 'rejected',
    rejectionReason: reason,
    ...moderationStamp(user),
  });
}

/** Writes edited content; optional fields left empty are removed. */
function contentWrite(content: ReportContent): Record<string, unknown> {
  return {
    title: content.title,
    description: content.description,
    category: content.category,
    latitude: content.latitude,
    longitude: content.longitude,
    imageUrls: content.imageUrls,
    address: content.address || deleteField(),
    communityCan: content.communityCan || deleteField(),
    helpNeeded: content.helpNeeded || deleteField(),
  };
}

/** The stored content fields exactly as they are, for previousVersion. */
function pickStoredContent(data: DocumentData): Record<string, unknown> {
  return Object.fromEntries(
    CONTENT_KEYS.filter((key) => key in data).map((key) => [key, data[key]]),
  );
}

/**
 * Author edit. Before publication it goes back to the review queue. After
 * publication it stays live and waits for a moderator's look, keeping the
 * last approved version so a moderator can restore it.
 *
 * The rules pick the case from the stored report, and a moderator may have
 * approved it or closed an edit review since this page loaded it, so the
 * report is read from the server first.
 */
export async function updateOwnReport(
  report: Report,
  content: ReportContent,
): Promise<Partial<Report>> {
  const reference = doc(requireDb(), 'reports', report.id);
  const snapshot = await getDoc(reference);
  const data = snapshot.data();
  if (!data) throw new AppError('not-found', 'Prijava više ne postoji.');

  // Same defaults as the rules: no moderation state means approved.
  if ((data.moderation ?? 'approved') !== 'approved') {
    await updateDoc(reference, {
      ...contentWrite(content),
      moderation: 'pending',
      rejectionReason: deleteField(),
      editedAt: serverTimestamp(),
    });
    return { ...content, moderation: 'pending', rejectionReason: undefined, editedAt: new Date() };
  }

  const changes: Record<string, unknown> = {
    ...contentWrite(content),
    editedAt: serverTimestamp(),
    editReview: 'pending',
  };
  let previousVersion: ReportContent | undefined;

  // While an edit waits, the rules keep its previousVersion untouched.
  // Otherwise it must match the stored content exactly, so it is taken as
  // stored rather than from the (normalised) mapped copy.
  if (data.editReview === 'pending') {
    const kept = data.previousVersion;
    previousVersion = kept && typeof kept === 'object' ? (mapContent(kept) ?? undefined) : undefined;
  } else {
    const stored = pickStoredContent(data);
    changes.previousVersion = stored;
    previousVersion = mapContent(stored) ?? undefined;
  }

  await updateDoc(reference, changes);
  return {
    ...content,
    moderation: 'approved',
    editedAt: new Date(),
    editReview: 'pending',
    previousVersion,
  };
}

/** Moderator edit: applied directly and attributed, no further review. */
export async function updateReportAsModerator(
  reportId: string,
  content: ReportContent,
): Promise<void> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    ...contentWrite(content),
    ...moderationStamp(user),
  });
}

/**
 * Deletes a report. A moderator also closes the open content flags that point
 * at it, in the same batch, so the flags queue does not keep orphans.
 */
export async function deleteReportRecord(reportId: string, asModerator: boolean): Promise<void> {
  const db = requireDb();
  const reference = doc(db, 'reports', reportId);
  if (!asModerator) {
    await deleteDoc(reference);
    return;
  }

  const user = currentUser();
  const batch = writeBatch(db);
  batch.delete(reference);
  await closeOpenFlags(batch, reportId, 'resolved', user.uid);
  await batch.commit();
}

/** Adds the closing of every open content flag on a report to a batch. */
async function closeOpenFlags(
  batch: WriteBatch,
  reportId: string,
  status: 'dismissed' | 'resolved',
  uid: string,
): Promise<number> {
  // Server-only: an offline empty answer would leave this report's flags open.
  const flags = await getDocsFromServer(
    query(
      collection(requireDb(), 'flags'),
      where('reportId', '==', reportId),
      where('status', '==', 'open'),
    ),
  );
  for (const flag of flags.docs) {
    batch.update(flag.ref, {
      status,
      reviewedAt: serverTimestamp(),
      reviewedBy: uid,
    });
  }
  return flags.size;
}

export interface RemovedReport {
  /** False when the report was already deleted; only its flags were closed. */
  found: boolean;
  /** The author's edit that waited for review was kept as the current content. */
  editClosed: boolean;
  /** The author's pending proof of a fix was dropped. */
  proofDropped: boolean;
  /** The local fields the write changed, for the copy on the map. */
  changes: Partial<Report>;
  /** Photos nothing points at any more; the caller removes them. */
  droppedImages: string[];
}

/**
 * Moderator agrees with the flags: the report leaves the map as rejected, with
 * a reason the author sees, and all its open flags close as resolved. The
 * author can fix it and send it for review again.
 *
 * A rejected report must not linger in other queues or actions, so the same
 * batch closes them: a waiting edit stays as the content (no rollback mail),
 * a pending proof is dropped, and a status an action gave goes back to "new"
 * (actions skip reports that are not published).
 */
export async function removeFlaggedReport(
  reportId: string,
  reason: string,
): Promise<RemovedReport> {
  const db = requireDb();
  const user = currentUser();
  const reference = doc(db, 'reports', reportId);
  const data = (await getDoc(reference)).data();
  const batch = writeBatch(db);
  await closeOpenFlags(batch, reportId, 'resolved', user.uid);

  if (!data) {
    await batch.commit();
    return { found: false, editClosed: false, proofDropped: false, changes: {}, droppedImages: [] };
  }

  const write: Record<string, unknown> = {
    moderation: 'rejected',
    rejectionReason: reason,
    ...moderationStamp(user),
  };
  const changes: Partial<Report> = { moderation: 'rejected', rejectionReason: reason };
  const dropped: string[] = [];
  const current = stringList(data.imageUrls);

  const editClosed = data.editReview === 'pending';
  if (editClosed) {
    write.editReview = deleteField();
    write.previousVersion = deleteField();
    changes.editReview = undefined;
    changes.previousVersion = undefined;
    const previous = data.previousVersion as DocumentData | undefined;
    dropped.push(...stringList(previous?.imageUrls).filter((url) => !current.includes(url)));
  }

  const resolution = data.resolution as DocumentData | undefined;
  const proofDropped = resolution?.state === 'pending';
  if (proofDropped) {
    write.resolution = deleteField();
    changes.resolution = undefined;
    dropped.push(...stringList(resolution?.imageUrls).filter((url) => !current.includes(url)));
  }

  if (data.status === 'planned' || data.status === 'in_progress') {
    write.status = 'new';
    write.statusActionId = deleteField();
    changes.status = 'new';
  }

  batch.update(reference, write);
  await batch.commit();
  return { found: true, editClosed, proofDropped, changes, droppedImages: [...new Set(dropped)] };
}

/**
 * Moderator finds the report fine: the flags they were shown close as
 * dismissed. A flag that came in meanwhile stays open for its own look.
 */
export async function keepFlaggedReport(flagIds: string[]): Promise<void> {
  const db = requireDb();
  const user = currentUser();
  if (flagIds.length === 0) return;
  const batch = writeBatch(db);
  for (const flagId of flagIds) {
    batch.update(doc(db, 'flags', flagId), {
      status: 'dismissed',
      reviewedAt: serverTimestamp(),
      reviewedBy: user.uid,
    });
  }
  await batch.commit();
}

function editsQuery() {
  return query(collection(requireDb(), 'reports'), where('editReview', '==', 'pending'));
}

/** Moderators: published reports whose author edits wait for a look. */
export async function fetchEditedReports(): Promise<Report[]> {
  const snapshot = await getDocsFromServer(
    query(editsQuery(), orderBy('editedAt', 'asc'), limit(QUEUE_LIMIT)),
  );
  return mapSnapshots(snapshot.docs);
}

export async function countEditedReports(): Promise<number> {
  const snapshot = await getCountFromServer(editsQuery());
  return snapshot.data().count;
}

export async function acceptEdit(reportId: string): Promise<void> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    editReview: deleteField(),
    previousVersion: deleteField(),
    ...moderationStamp(user),
  });
}

/** Restores the last approved content and closes the edit review. */
export async function revertEdit(reportId: string): Promise<ReportContent> {
  const user = currentUser();
  const reference = doc(requireDb(), 'reports', reportId);
  const snapshot = await getDoc(reference);
  const stored = snapshot.data()?.previousVersion as DocumentData | undefined;
  const restored = stored ? mapContent(stored) : null;
  if (!stored || !restored) {
    throw new AppError('not-found', 'Prethodna verzija nije sačuvana.');
  }

  const changes: Record<string, unknown> = {
    editReview: deleteField(),
    previousVersion: deleteField(),
    editedAt: deleteField(),
    ...moderationStamp(user),
  };
  for (const key of CONTENT_KEYS) {
    changes[key] = key in stored ? stored[key] : deleteField();
  }
  await updateDoc(reference, changes);
  return restored;
}

/** Author: proof that the problem was fixed, waiting for a moderator. */
export async function submitResolution(
  reportId: string,
  imageUrls: string[],
  note: string,
): Promise<Resolution> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    resolution: {
      state: 'pending',
      imageUrls,
      note,
      submittedAt: serverTimestamp(),
      submittedBy: user.uid,
    },
  });
  return {
    state: 'pending',
    imageUrls,
    note,
    submittedAt: new Date(),
    submittedBy: user.uid,
    reviewedAt: null,
  };
}

function resolutionsQuery() {
  return query(collection(requireDb(), 'reports'), where('resolution.state', '==', 'pending'));
}

/** Moderators: proofs of a fix waiting for confirmation, oldest first. */
export async function fetchPendingResolutions(): Promise<Report[]> {
  const snapshot = await getDocsFromServer(
    query(resolutionsQuery(), orderBy('resolution.submittedAt', 'asc'), limit(QUEUE_LIMIT)),
  );
  return mapSnapshots(snapshot.docs);
}

export async function countPendingResolutions(): Promise<number> {
  const snapshot = await getCountFromServer(resolutionsQuery());
  return snapshot.data().count;
}

/**
 * How a report that is not resolved yet becomes resolved, judged by its proof:
 * a pending proof is confirmed; without a proof, or with a rejected one, the
 * report is resolved without proof; a report that was resolved before and got
 * another status keeps its resolution and photos, so only the status changes.
 * Every place that resolves a report follows this rule, so they all record the
 * same thing and the author gets the same email ("Problem je rešen", except for
 * "status-only").
 */
export type ResolveKind = 'confirm-proof' | 'without-proof' | 'status-only';

interface ResolvableReport {
  resolution?: { state: string; imageUrls: string[] } | null;
}

export function resolveKind(report: ResolvableReport): ResolveKind {
  switch (report.resolution?.state) {
    case 'pending':
      return 'confirm-proof';
    case 'approved':
      return 'status-only';
    default:
      return 'without-proof';
  }
}

/** Photos that resolving drops: a rejected proof is not proof, so it goes. */
export function resolveDroppedImages(report: ResolvableReport, kind: ResolveKind): string[] {
  return kind === 'without-proof' ? (report.resolution?.imageUrls ?? []) : [];
}

/**
 * The fields that resolve a report, for an update or a batch. Resolving by hand
 * clears statusActionId, so cancelling an action later leaves the report alone.
 */
export function resolveChanges(
  kind: ResolveKind,
  user: { uid: string },
): Record<string, unknown> {
  const proof =
    kind === 'confirm-proof'
      ? {
          'resolution.state': 'approved',
          'resolution.rejectionReason': deleteField(),
          'resolution.reviewedAt': serverTimestamp(),
          'resolution.reviewedBy': user.uid,
        }
      : kind === 'without-proof'
        ? {
            resolution: {
              state: 'approved',
              imageUrls: [],
              note: '',
              byModerator: true,
              reviewedAt: serverTimestamp(),
              reviewedBy: user.uid,
            },
          }
        : {};
  return {
    status: 'resolved',
    statusActionId: deleteField(),
    ...proof,
    ...moderationStamp(user),
  };
}

export async function resolveReport(reportId: string, kind: ResolveKind): Promise<void> {
  await updateDoc(doc(requireDb(), 'reports', reportId), resolveChanges(kind, currentUser()));
}

export async function rejectResolution(reportId: string, reason: string): Promise<void> {
  const user = currentUser();
  await updateDoc(doc(requireDb(), 'reports', reportId), {
    'resolution.state': 'rejected',
    'resolution.rejectionReason': reason,
    'resolution.reviewedAt': serverTimestamp(),
    'resolution.reviewedBy': user.uid,
    ...moderationStamp(user),
  });
}
