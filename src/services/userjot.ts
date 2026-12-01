/**
 * UserJot feedback widget. index.html loads the SDK and calls `uj.init` on
 * every page; this module only tells the widget who is signed in.
 *
 * Calls made before the SDK finishes loading are queued by the stub in
 * index.html, so they are safe at any time.
 */

interface UserJotUser {
  id: string;
  email?: string;
  firstName?: string;
}

interface UserJot {
  identify(payload: { user: UserJotUser }): Promise<unknown> | undefined;
  logout(): Promise<unknown> | undefined;
  open(): Promise<unknown> | undefined;
}

declare global {
  interface Window {
    uj?: UserJot;
  }
}

/** Id of the user last sent to the widget, so logout runs only after a sign-in. */
let identifiedId: string | null = null;

// The widget must never break the app: a failed call only leaves the visitor anonymous.
function settle(result: Promise<unknown> | undefined): void {
  void result?.catch?.(() => undefined);
}

/**
 * Identifies the signed-in user to the widget. Sends the public name the
 * person chose in the app, not their Google name or photo, because feedback
 * posted in the widget can be public.
 */
export function identifyFeedbackUser(user: {
  uid: string;
  email: string | null;
  publicName: string | null;
}): void {
  const uj = window.uj;
  if (!uj) return;
  identifiedId = user.uid;
  try {
    settle(
      uj.identify({
        user: {
          id: user.uid,
          ...(user.email ? { email: user.email } : {}),
          ...(user.publicName ? { firstName: user.publicName } : {}),
        },
      }),
    );
  } catch {
    // Ignore: see settle.
  }
}

/** Opens the widget from the header button (the default launcher is off). */
export function openFeedback(): void {
  try {
    settle(window.uj?.open());
  } catch {
    // Ignore: see settle.
  }
}

/** Clears the widget's identity after the user signs out. */
export function logoutFeedbackUser(): void {
  const uj = window.uj;
  if (!uj || identifiedId === null) return;
  identifiedId = null;
  try {
    settle(uj.logout());
  } catch {
    // Ignore: see settle.
  }
}
