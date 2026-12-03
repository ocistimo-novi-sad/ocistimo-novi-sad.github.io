/**
 * UserJot feedback widget.
 *
 * Nothing from UserJot loads on a normal visit: the SDK also sends its own
 * analytics (collect.jotlens.com), so it is loaded only when the visitor
 * clicks "Pošalji predlog" in the header. Until then the signed-in user is
 * only remembered here, and sent to UserJot once the widget is loaded.
 *
 * Which board the widget writes to:
 * - Published site: VITE_USERJOT_PROJECT, which only deploy.yml sets. It is
 *   ignored in demo mode, on the dev server and on localhost.
 * - Testing (dev server, localhost, staging site): the separate test board
 *   kukaimotikatest.userjot.com, used only after `?userjot=1` in the address.
 *   That choice lasts for the tab; `?userjot=0` turns it off. Without it, the
 *   widget stays off.
 */

import { USERJOT_LIVE } from '../config';
import { isFirebaseConfigured } from './firebase';

const SDK_URL = 'https://cdn.userjot.com/sdk/v3/uj.js';
const TEST_PARAM = 'userjot';
const TEST_KEY = 'kim-userjot-test';

const liveProjectId = (import.meta.env.VITE_USERJOT_PROJECT ?? '').trim();
/** Test board (kukaimotikatest.userjot.com). Public, like every widget project id. */
const testProjectId = 'cmx6ev4h702850kod9vnkrehx';

const liveEnabled = USERJOT_LIVE && isFirebaseConfigured;

/** `?userjot=1` turns test mode on for this tab, `?userjot=0` turns it off. */
function testRequested(): boolean {
  const param = new URLSearchParams(window.location.search).get(TEST_PARAM);
  try {
    if (param === '1') window.sessionStorage.setItem(TEST_KEY, '1');
    if (param === '0') window.sessionStorage.removeItem(TEST_KEY);
    return window.sessionStorage.getItem(TEST_KEY) === '1';
  } catch {
    // Storage blocked: the parameter still works for this page load.
    return param === '1';
  }
}

const PROJECT_ID = liveEnabled ? liveProjectId : testRequested() ? testProjectId : '';

/** Whether the feedback widget may load here; the header button is hidden otherwise. */
export const feedbackEnabled = Boolean(PROJECT_ID);

if (feedbackEnabled && !liveEnabled) {
  console.info('[UserJot] Test mode: the widget writes to kukaimotikatest.userjot.com.');
}

interface UserJotUser {
  id: string;
  email?: string;
  firstName?: string;
}

interface UserJot {
  init(projectId: string, options?: { widget?: { launcher?: boolean } }): unknown;
  identify(payload: { user: UserJotUser }): Promise<unknown> | undefined;
  logout(): Promise<unknown> | undefined;
  open(): Promise<unknown> | undefined;
}

declare global {
  interface Window {
    uj?: UserJot;
    $ujq?: unknown[][];
  }
}

type LoadState = 'idle' | 'loading' | 'ready' | 'failed';

let loadState: LoadState = 'idle';
/** The signed-in user, kept even before the widget loads. */
let currentUser: UserJotUser | null = null;
/** Whether UserJot has been told about a user, so logout runs only after that. */
let identified = false;
/** Called if the SDK cannot load (blocked by an ad blocker, offline). */
let onLoadFailed: (() => void) | null = null;

// The widget must never break the app: a failed call only leaves the visitor anonymous.
function call(fn: (uj: UserJot) => Promise<unknown> | undefined): void {
  const uj = window.uj;
  if (!uj) return;
  try {
    void fn(uj)?.catch?.(() => undefined);
  } catch {
    // Ignore: see above.
  }
}

/**
 * Installs UserJot's queueing stub and loads the SDK, once. Calls made before
 * the SDK is ready are queued by the stub (same stub as UserJot's install
 * snippet) and run when it loads.
 */
function load(): void {
  if (!feedbackEnabled) return;
  if (loadState === 'loading' || loadState === 'ready') return;
  loadState = 'loading';

  window.uj = new Proxy(
    {},
    {
      get: (_, p) =>
        p === 'then'
          ? undefined
          : (...a: unknown[]) => {
              (window.$ujq ||= []).push([p, ...a]);
            },
    },
  ) as UserJot;

  // No default launcher: the header has its own Serbian button.
  window.uj.init(PROJECT_ID, { widget: { launcher: false } });
  if (currentUser) {
    const user = currentUser;
    call((uj) => uj.identify({ user }));
    identified = true;
  }

  const script = document.createElement('script');
  script.type = 'module';
  script.async = true;
  script.src = SDK_URL;
  script.onload = () => {
    loadState = 'ready';
  };
  script.onerror = () => {
    // Start from scratch on the next click.
    loadState = 'failed';
    script.remove();
    delete window.uj;
    delete window.$ujq;
    identified = false;
    onLoadFailed?.();
    onLoadFailed = null;
  };
  document.body.appendChild(script);
}

/**
 * Opens the widget, loading UserJot first if this is the first click.
 * `onUnavailable` runs if the SDK cannot be loaded.
 */
export function openFeedback(onUnavailable?: () => void): void {
  onLoadFailed = onUnavailable ?? null;
  load();
  call((uj) => uj.open());
}

/**
 * Remembers the signed-in user and, if the widget is already loaded, tells
 * UserJot. Sends the public name the person chose in the app, not their Google
 * name or photo, because feedback posted in the widget can be public.
 */
export function identifyFeedbackUser(user: {
  uid: string;
  email: string | null;
  publicName: string | null;
}): void {
  currentUser = {
    id: user.uid,
    ...(user.email ? { email: user.email } : {}),
    ...(user.publicName ? { firstName: user.publicName } : {}),
  };
  if (loadState !== 'loading' && loadState !== 'ready') return;
  const payload = { user: currentUser };
  call((uj) => uj.identify(payload));
  identified = true;
}

/** Forgets the user after sign-out, and clears the widget's identity if it was set. */
export function logoutFeedbackUser(): void {
  currentUser = null;
  if (!identified) return;
  identified = false;
  call((uj) => uj.logout());
}
