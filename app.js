// PaydayFlow: everything the page does, except talking to the server, saves and the offline outbox (net.js, loaded
// just before this file, in the same scope). Loaded by index.html at the end of <body> (and put back inside the page
// for the copy Apps Script serves, by deploy-backend.ps1). Buttons and fields name what they do with data-action and the like
// (see ACTIONS near the end); nothing is written into the page as an on...= handler or an inline script.

// Backstop for the frame guard (guard.js, the same check): if that file didn't arrive, the app still stays blank and
// never starts inside another website's frame.
if (!window.PF_FRAMED && window.top !== window.self && !/\.googleusercontent\.com$/.test(location.hostname)) {
  window.PF_FRAMED = true;
  document.documentElement.style.display = 'none';
}
    // Also written in the Content-Security-Policy at the top of the page (the screen tests check they match).
    const APPS_SCRIPT_EXEC_URL = 'https://script.google.com/macros/s/AKfycbwiuLsruSCA-k2EeMn8bH6AZygi0ISA2WDTB_UJmetDOJdU6S4qLE21WmjyJK1ktCMrUA/exec';
    const GOOGLE_CLIENT_ID = '1074590107449-b3clq41r6un84qma18lomq7ip2f833pk.apps.googleusercontent.com';
const IS_GAS_ENV = (typeof google !== 'undefined' && google.script && google.script.run);

// ---- What this device saves: every key starts with pf_ (Sign out clears them all but SIGN_OUT_KEEP) ----
const TOKEN_STORAGE_KEY = 'pf_google_id_token';
const SESSION_STORAGE_KEY = 'pf_session';              // fingerprint sign-in session: { token, exp }
const PASSKEY_ID_KEY = 'pf_passkey_cid';               // this device's fingerprint credential id
const PASSKEY_OFFER_DISMISSED_KEY = 'pf_passkey_offer_dismissed';
const THEME_KEY = 'pf_theme_mode';
const LAST_MONTH_KEY = 'pf_last_month';                // the month last shown
const CACHE_PREFIX = 'pf_cache_';                      // + month name: that month's figures
// Edit times once kept here (pf_tx_ts_ + month) are no longer used: an edit keeps its row's time. Cleared on start-up.
const OLD_TX_TS_PREFIX = 'pf_tx_ts_';
const CONFIG_KEY = 'pf_config';                        // the names the backend last sent (see applyConfig)
const SPEND_OVERRIDES_KEY = 'pf_cat_overrides';        // your Spending category choices
const SPEND_VIEW_KEY = 'pf_spend_view';                // Spending shows "mine" (your share) or "total"
const BILL_OFFERED_KEY = 'pf_bill_offered';            // { month: [bills already offered "Tick paid?"] }, the newest 3 months
const OUTBOX_KEY = 'pf_outbox';                        // spends saved offline, still to send
const LAST_ACCT_KEY = 'pf_last_acct';                  // the card the last spend went on (the Add form starts there)
const SIGNED_OUT_FLAG = 'pf_signed_out';               // sessionStorage: this tab has just signed out
const SIGNED_OUT_NOTICE = 'pf_signed_out_at';           // set on sign-out, so the app's other open tabs lock too
// Storage can refuse (a private window, or a full or blocked store): a read then finds nothing and a write is
// skipped, rather than stopping the page.
function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (e) { return false; } }
function lsDel(key) { try { localStorage.removeItem(key); } catch (e) {} }
function lsJson(key) { try { return JSON.parse(lsGet(key) || 'null'); } catch (e) { return null; } }   // null if unreadable
function ssGet(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }   // the same, for this tab only
function ssSet(key, value) { try { sessionStorage.setItem(key, value); return true; } catch (e) { return false; } }
function ssDel(key) { try { sessionStorage.removeItem(key); } catch (e) {} }
function lsKeys() { try { return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(Boolean); } catch (e) { return []; } }
lsKeys().filter(k => k.indexOf(OLD_TX_TS_PREFIX) === 0).forEach(lsDel);   // the old edit times (see OLD_TX_TS_PREFIX)
const STORAGE_REFUSED_MSG = "This browser won't let PaydayFlow save anything (a private window, or storage full?), so it can't keep you signed in here.";

// ---- Line icons (replace emoji, which look different on every device) ----
const ICON_PATHS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h3"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 17v4M17 19h4"/>',
  'arrow-up-right': '<path d="M7 17 17 7M8 7h9v9"/>',
  'arrow-down-left': '<path d="M17 7 7 17M16 17H7V8"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
  eye_off: '<path d="M10.73 5.08a10.74 10.74 0 0 1 11.21 6.57 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49"/><path d="M14.08 14.16a3 3 0 0 1-4.24-4.24"/><path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14"/><path d="m2 2 20 20"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  sheet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
  calendar_plus: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  chevron_down: '<path d="m6 9 6 6 6-6"/>',
  chevron_up: '<path d="m6 15 6-6 6 6"/>',
  chart: '<path d="M4 20V11"/><path d="M10 20V4"/><path d="M16 20v-6"/><path d="M22 20H2"/>',
  pound: '<circle cx="12" cy="12" r="9"/><path d="M14.5 8.8a2.6 2.6 0 0 0-5 .9V16h5.5M8.5 12.5h4.5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  filter: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
  chevron_right: '<path d="m9 6 6 6-6 6"/>',
  // Spending categories
  cat_groceries: '<path d="M5 9h14l-1.6 10.5H6.6z"/><path d="M9 9l3-5 3 5"/>',
  cat_eating: '<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2 0-3.2 2-3.2 5v5H17"/>',
  cat_transport: '<path d="M5 16v-5l2-5h10l2 5v5"/><path d="M3 16h18v3H3z"/><path d="M7 12.5h.01M17 12.5h.01"/>',
  cat_bills: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  cat_shopping: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  cat_travel: '<path d="M2 16l20-8-6 12-3-5z"/><path d="M13 15l9-7"/>',
  cat_entertainment: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M15 6v12"/>',
  cat_health: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  cat_other: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>'
};
function icon(name, cls) {
  return '<svg class="' + (cls || 'w-4 h-4') + ' shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>';
}
// Static markup marks icon slots as <span data-icon="home" data-class="w-4 h-4"></span>; swap them for SVGs.
function hydrateIcons(root) {
  (root || document).querySelectorAll('[data-icon]').forEach(el => {
    el.insertAdjacentHTML('afterend', icon(el.getAttribute('data-icon'), el.getAttribute('data-class')));
    el.remove();
  });
}

// The middle part of a Google sign-in token, as an object (null if it isn't one).
function parseJwtPayload(token) {
  try {
    const part = String(token).split('.')[1];
    return part ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b64uToBytes(part))) : null;
  } catch (e) {
    return null;
  }
}

// A fingerprint sign-in session (from the server, 1 hour) or a Google sign-in token (about 1 hour) unlocks the app.
function getSession() {
  const s = lsJson(SESSION_STORAGE_KEY);
  return s && s.token && s.exp > Date.now() + 60000 ? s : null;
}
function saveSession(token, expiresAt) { return lsSet(SESSION_STORAGE_KEY, JSON.stringify({ token, exp: expiresAt })); }
function clearSession() { lsDel(SESSION_STORAGE_KEY); }

// A Google sign-in that hasn't run out. Whose account it is, is for the server to decide: the page doesn't hold the
// allowed address.
function hasValidGoogleToken() {
  const token = lsGet(TOKEN_STORAGE_KEY);
  const payload = token ? parseJwtPayload(token) : null;
  return !!payload && (payload.exp * 1000) > (Date.now() + 60000);
}

// After the server turns down a Google sign-in, Google must not pick that account again by itself, or the lock
// screen would sign it straight back in, over and over. Choosing an account on the button still works.
function stopGoogleAutoSignIn() {
  try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); } catch (e) {}
}

function hasValidToken() {
  if (IS_GAS_ENV) return true;
  return !!getSession() || hasValidGoogleToken();
}

// What to send with a request: the fingerprint session if there is one, otherwise the Google token.
function getAuthFields() {
  const s = getSession();
  return s ? { session: s.token } : { idToken: lsGet(TOKEN_STORAGE_KEY) };
}

let passkeyAutoTried = false;
let lockAllowsAuto = false;   // whether the lock screen now showing may ask for the fingerprint by itself
// Being away from the app: when it was last hidden (set by the "back in the app" check below, and by
// unlockWithPasskey, so that time in the fingerprint prompt doesn't count), and how long counts as a while.
const RETURN_REFRESH_MS = 60 * 1000;
let hiddenAt = 0;
const PASSKEY_FOCUS_WAIT_MS = 3000;   // how long the automatic fingerprint prompt waits for focus to be reported
const PASSKEY_RETRY_MS = 1500;        // gap before trying the fingerprint's first request again (once, inside one try)
// No connection after both of those: the lock screen asks again by itself after 2 s, 4 s, 8 s, then every 15 s (or as
// soon as the phone says it is back online), one try at a time, for as long as it is on screen and allowed to ask.
const PASSKEY_AGAIN_FIRST_MS = 2000;
const PASSKEY_AGAIN_MAX_MS = 15000;
let passkeyNoConnection = 0;          // tries in a row that found no connection
const PASSKEY_OFFLINE_MSG = 'Waiting for a connection…';
const PASSKEY_NO_CONNECTION_MSG = "No connection yet. Trying again as soon as it's back.";
const LOCK_IDLE_MSG = 'Unlock to continue.';
// The fingerprint's first request is small: give up on it sooner. Just after waking, a phone can send it down a Wi-Fi
// that hasn't got through yet, where it hangs; the next try goes down whatever works by then.
const PASSKEY_BEGIN_TIMEOUT_MS = 12000;
// The last request (finish) runs in about a second on the server, but just after waking its reply can fail to reach
// the phone. So it is given up after 10 s and the same signed answer sent again (the server hands back the same
// session for it, never a new one). The server's challenge lasts 120 s from begin (PASSKEY_CHALLENGE_TTL_MS in the
// backend), so the page stops sending 110 s after begin answered; after that a fresh fingerprint is needed.
const PASSKEY_FINISH_TIMEOUT_MS = 10000;
const PASSKEY_ANSWER_WINDOW_MS = 110000;  // from begin's reply; must stay under the backend's 120 s
const PASSKEY_FINISH_AGAIN_MS = 1000;     // gap before sending it again (or as soon as the phone is back online)
const PASSKEY_SLOW_MSG = 'Fingerprint accepted. The connection is slow, still trying…';
const PASSKEY_FINISH_LOST_MSG = 'Your fingerprint was accepted, but the reply didn\'t arrive. Tap "Unlock with fingerprint" to try again, or sign in with Google.';
const PASSKEY_PROMPT_GRACE_MS = 5000;     // how long past its own time limit a fingerprint prompt may run before it is dropped
const OFFLINE_RESYNC_MS = 5000;       // signed in without the figures: when to try fetching them again
// The line under "PaydayFlow Locked": red for a problem, grey for a plain note. `kind` (optional) names a line the
// fingerprint steps may clear again (see UNLOCK_STEPS): 'fail', 'offline', 'noConnection', 'slow', 'stuck'.
let lockLineKind = null;
function setLockMsg(text, isError, kind) {
  const el = document.getElementById('authLockMsg');
  if (!el) return;
  lockLineKind = kind || null;
  el.textContent = text;
  el.style.color = isError ? 'rgb(248 113 113)' : 'rgb(148 163 184)';   // (the lock screen is always dark: rose-400 / slate-400)
}
function showLockScreen(msg, opts) {
  if (IS_GAS_ENV) return;
  const lockEl = document.getElementById('authLockScreen');
  if (msg) setLockMsg(msg, msg.indexOf('Access denied') === 0 || msg.indexOf('Fingerprint') === 0);
  if (lockEl) lockEl.style.display = 'flex';
  dropToasts();   // no Undo may come back over the lock screen
  lockAllowsAuto = !(opts && opts.noAuto);
  initGoogleAuthButton();
  updateLockPasskeyUi();
  // If this device is set up for fingerprint sign-in, offer it straight away (once per page load).
  if (!passkeyAutoTried && passkeyEnrolledHere() && lockAllowsAuto && document.visibilityState === 'visible') {
    passkeyAutoTried = true;
    autoUnlockWithPasskey();
  }
}

// The fingerprint prompt needs the page to have focus (Chrome turns it down otherwise), and the request before it
// needs a connection. Straight after the app is reopened neither may be there yet, so wait a moment for them.
// `againInMs`: a try that found no connection asks again after that gap, or as soon as the phone says it is back
// online, whichever comes first.
let stopPasskeyWait = () => {};
function autoUnlockWithPasskey(againInMs) {
  stopPasskeyWait();   // only one wait at a time
  if (!againInMs) passkeyNoConnection = 0;   // a fresh start, not a try again
  const online = () => navigator.onLine !== false;
  // (Not over the "prompt is stuck" line: that try can only reload, which waits for a connection anyway.)
  const offlineNote = () => { if (!passkeyNeedsReload) setLockMsg(PASSKEY_OFFLINE_MSG, false, 'offline'); };
  let due = !againInMs;
  if (due && document.hasFocus() && online()) { unlockWithPasskey(true); return; }
  if (!online()) offlineNote();
  // Focus isn't always reported, so after 3 s (or the gap) it is enough for the app to be on screen and online.
  let waitedLong = false;
  const stop = stopPasskeyWait = () => {
    window.removeEventListener('focus', check);
    window.removeEventListener('online', check);
    window.removeEventListener('offline', check);
    document.removeEventListener('visibilitychange', check);
    clearTimeout(timer);
  };
  const check = e => {
    // Only while the lock screen is still up and still wants it (a Google sign-in may have happened meanwhile).
    if (!lockAllowsAuto || !lockScreenShowing()) return stop();
    if (e && e.type === 'online') due = waitedLong = true;   // the connection is back: no need to wait out the gap
    if (!online()) { offlineNote(); return; }
    if (due && (document.hasFocus() || (waitedLong && document.visibilityState === 'visible'))) { stop(); unlockWithPasskey(true); }
  };
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  window.addEventListener('offline', check);
  document.addEventListener('visibilitychange', check);
  const timer = setTimeout(() => { due = waitedLong = true; check(); }, againInMs || PASSKEY_FOCUS_WAIT_MS);
}

// Everything that happens once the user is in. Both ways open the app with the figures saved on this device and ask
// for the latest. A fingerprint sign-in was already accepted by the server (it issued the session), so the app shows
// at once and the latest figures follow behind, as when it opens already signed in: after a while away, Apps Script
// can take many seconds to answer that first read. A Google account waits on the lock screen until the server has
// checked it.
function startSignedIn() {
  lockAllowsAuto = false;   // a fingerprint prompt still waiting for focus must not pop up over this sign-in
  ssDel(SIGNED_OUT_FLAG);
  openApp();
  return apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: true });
}
// The first figures are in. If the session later runs out while the app is open, the lock screen may ask for the
// fingerprint by itself again. (Not before: a server that turned down the session it had just issued would otherwise
// be asked round and round.)
function firstFiguresIn(s) {
  passkeyAutoTried = false;
  applyServerState(s);
}
// A sign-in the server turned down: the lock screen says why (and which Google account), and doesn't ask by itself.
function signInRefused(err, email) {
  const reason = String((err && err.message) || 'Sign-in failed.').replace(/^[A-Z_]+: /, '');
  showLockScreen('Access denied: ' + reason + (email ? ' (' + email + ')' : ''), { noAuto: true });
}

function afterPasskeySignIn() {
  hideLockScreen();
  startSignedIn()
    .then(s => { firstFiguresIn(s); flushOutbox(); })
    .catch(err => {
      if (err && (err.auth || err.needsSignIn)) return signInRefused(err);
      // The app is open and signed in; only this refresh didn't work (the sync status shows it).
      passkeyAutoTried = false;
      if (isConnectionError(err)) {
        // No signal yet, or the server hiccuped: the figures saved here stay, and are fetched again shortly.
        showToast("Signed in, but couldn't reach the server. Showing the figures saved on this device.", { kind: 'info' });
        setTimeout(forceSyncSheet, OFFLINE_RESYNC_MS);
      } else console.error(err);
    });
}

let signInInFlight = false;   // a Google sign-in is waiting for the server's check (a second one meanwhile is ignored)
function afterGoogleSignIn(email) {
  cancelPasskeyAttempt();   // a fingerprint try still on its way must not land over this (its first request may answer late)
  setLockMsg('Signing in…', false);
  signInInFlight = true;
  startSignedIn()
    .then(s => {
      signInInFlight = false;
      hideLockScreen();
      firstFiguresIn(s);
      onGoogleSignedIn();
      flushOutbox();
    })
    .catch(err => {
      signInInFlight = false;
      if (isConnectionError(err)) {
        // No signal yet, or the server hiccuped: not a refusal, but the account hasn't been checked yet, so the token
        // isn't kept for a reload to use.
        lsDel(TOKEN_STORAGE_KEY);
        showLockScreen("Couldn't reach the server. Try again in a moment.", { noAuto: true });
        return;
      }
      signInRefused(err, email);
    });
}

function lockScreenShowing() {
  return document.getElementById('authLockScreen').style.display !== 'none';
}
function hideLockScreen() {
  const lockEl = document.getElementById('authLockScreen');
  if (lockEl) lockEl.style.display = 'none';
}

// Google's sign-in script is only needed on the lock screen, so it is fetched the first time that shows (an app that
// opens already signed in never downloads it). If it can't load (no signal), it is tried again while the lock screen
// is still up.
function loadGoogleSignInScript() {
  if (document.getElementById('gsiScript')) return;
  const s = document.createElement('script');
  s.id = 'gsiScript';
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.onerror = () => setTimeout(() => s.remove(), 5000);
  document.head.appendChild(s);
}

// Google's own sign-in is set up once per page load (Google asks for that); the button is drawn each time the lock
// screen shows. On a device with fingerprint sign-in, Google doesn't sign in by itself: its "Signing you in" sheet
// would cover the page, and Chrome then turns the fingerprint prompt down. The Google button stays as the fallback.
let gsiInitialised = false, gsiWaiting = false;
function initGoogleAuthButton() {
  if (IS_GAS_ENV) return;
  if (!window.google || !window.google.accounts || !window.google.accounts.id) {
    loadGoogleSignInScript();
    if (!gsiWaiting) {   // one wait at a time, however often the lock screen is shown meanwhile
      gsiWaiting = true;
      setTimeout(() => { gsiWaiting = false; if (lockScreenShowing()) initGoogleAuthButton(); }, 150);
    }
    return;
  }
  if (!gsiInitialised) {
    gsiInitialised = true;
    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => {
        // Already unlocked, or unlocking (say, by fingerprint): a late Google sign-in has nothing to do.
        if (signInInFlight || !lockScreenShowing()) return;
        if (response && response.credential) {
          // The server checks that this is the owner's account; a refusal comes back as an auth error (apiCallNow).
          const payload = parseJwtPayload(response.credential);
          // Nothing can be sent without the saved token, so say why plainly instead of "Authentication required".
          if (!lsSet(TOKEN_STORAGE_KEY, response.credential)) { setLockMsg(STORAGE_REFUSED_MSG, true); return; }
          clearSession();   // a fresh Google sign-in replaces any older fingerprint session
          afterGoogleSignIn(String((payload && payload.email) || ''));
        }
      },
      auto_select: true
    });
  }
  const btnContainer = document.getElementById('googleSignInBtn');
  if (btnContainer) {
    btnContainer.innerHTML = '';
    google.accounts.id.renderButton(btnContainer, {
      theme: 'filled_black',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      width: 260
    });
  }
  // Straight after signing out, Google must not sign the same account back in by itself.
  if (justSignedOut()) stopGoogleAutoSignIn();
  if (!passkeyEnrolledHere()) google.accounts.id.prompt();
}

// ================= FINGERPRINT (PASSKEY) SIGN-IN =================
// Your device keeps a private key behind its fingerprint / face / screen lock. To unlock, the server sends a
// random challenge, the device signs it after you verify yourself, and the server (which only holds the public
// key) swaps the signature for a 1-hour session. Google sign-in stays as the fallback and is needed to add a device.
function b64uToBytes(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64u(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function passkeySupported() {
  return !IS_GAS_ENV && window.isSecureContext && !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
}
function passkeyEnrolledHere() {
  return passkeySupported() && !!lsGet(PASSKEY_ID_KEY);
}
async function platformAuthenticatorAvailable() {
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { return false; }
}
function deviceLabel() {
  const ua = navigator.userAgent || '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return browser + (os ? ' on ' + os : '') + ' (' + new Date().toLocaleDateString('en-GB') + ')';
}

// A new device works only once its owner has tapped Approve in the email the server sent (security M1).
const PASSKEY_PENDING_MSG = 'This device\'s fingerprint isn\'t switched on yet. Tap "Approve" in the email, then try again.';
const PASSKEY_APPROVE_MSG = 'Nearly done: tap "Approve" in the email just sent to you, then fingerprint works on this device.';
// Words for the person, not the browser, for the ways a fingerprint step can fail.
function describePasskeyError(err, auto) {
  const code = err && err.code;
  if (code === 'AUTH_PASSKEY_UNKNOWN') return { text: 'Fingerprint sign-in was turned off for this device. Sign in with Google to set it up again.', error: true, forget: true };
  if (code === 'AUTH_PASSKEY_PENDING') return { text: PASSKEY_PENDING_MSG, error: false, wait: true };
  if (code === 'AUTH_THROTTLED') return { text: 'Fingerprint sign-in is paused for a few minutes after too many tries. You can still sign in with Google.', error: true };
  // (The lock screen words this itself, since its button reloads; this is for the fingerprint dialog's "Test it now".)
  if (err && err.promptBusy) return { text: 'The fingerprint prompt is stuck. Reload the page and try again.', error: false };
  // AbortError: a prompt that never answered was dropped (a try cancelled on purpose shows no message at all).
  if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) return auto ? { text: 'Tap "Unlock with fingerprint", or sign in with Google.', error: false } : { text: 'Fingerprint was cancelled or timed out. Try again, or sign in with Google.', error: true };
  if (err && err.name === 'InvalidStateError') return { text: 'This device already has a fingerprint sign-in for PaydayFlow. Remove it in your password manager (or turn it off below) and try again.', error: true };
  if (err && err.name === 'SecurityError') return { text: 'This page address does not match the fingerprint sign-in, so the browser blocked it.', error: true };
  if (err && err.finishLost) return { text: PASSKEY_FINISH_LOST_MSG, error: false };
  if (err && err.network) return { text: 'No connection yet. Try again in a moment.', error: false };
  if (isConnectionError(err)) return { text: 'The server didn\'t answer properly. Try again in a moment.', error: false };
  console.error(err);   // the detail stays here; the words say what to do
  return { text: "Fingerprint sign-in didn't work. You can sign in with Google instead.", error: true };
}

function updateLockPasskeyUi() {
  const show = passkeyEnrolledHere();
  const btn = document.getElementById('passkeyUnlockBtn');
  const or = document.getElementById('passkeyOr');
  if (btn) btn.style.display = show ? 'flex' : 'none';
  if (or) or.style.display = show ? 'block' : 'none';
}

// Settles like `promise`, except that it fails (AbortError) as soon as `signal` is aborted, even if `promise` never
// settles at all.
function unlessAborted(promise, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Cancelled', 'AbortError'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop);
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

// Begin -> the browser's fingerprint prompt -> finish. Resolves with { session, expiresAt }. `signal` (optional)
// cancels it at any step; `onPrompt` (optional) is called once the server has answered, just before the browser's
// prompt, `onAccepted` (optional) once the fingerprint was accepted, before the last request, and `onSlow` (optional)
// if that request's first try got no reply (it is sent again: see sendPasskeyFinish).
async function passkeyLoginRoundTrip(signal, { onPrompt, onAccepted, onSlow } = {}) {
  const cid = lsGet(PASSKEY_ID_KEY);
  const beginReq = { action: 'passkeyLoginBegin', payload: { credentialId: cid } };
  const beginOpts = { signal, timeoutMs: PASSKEY_BEGIN_TIMEOUT_MS };
  // Just after the phone wakes up, the first request often fails before the connection is back: try once more.
  const begin = await postToServer(beginReq, beginOpts).catch(err => {
    if (!err || !err.network || err.timedOut) throw err;   // not after a long wait: that is long enough
    return waitForOnlineOr(PASSKEY_RETRY_MS, signal).then(() => postToServer(beginReq, beginOpts));
  });
  if (!begin.ok) throw serverError(begin, 'Sign-in failed');
  const giveUpAt = Date.now() + PASSKEY_ANSWER_WINDOW_MS;
  if (onPrompt) onPrompt();
  // The prompt should end by itself after its time limit, but on a phone one that never appeared can leave the
  // request waiting for good, so it is dropped a little after that (or as soon as the caller cancels).
  const prompt = new AbortController();
  const unlink = chainAbort(signal, prompt);
  const timer = setTimeout(() => prompt.abort(), (begin.data.timeoutMs || 60000) + PASSKEY_PROMPT_GRACE_MS);
  let cred;
  try {
    cred = await unlessAborted(navigator.credentials.get({ signal: prompt.signal, publicKey: {
      challenge: b64uToBytes(begin.data.challenge),
      rpId: begin.data.rpId,
      userVerification: 'required',
      timeout: begin.data.timeoutMs,
      allowCredentials: [{ type: 'public-key', id: b64uToBytes(cid) }]
    } }), prompt.signal);
  } catch (err) {
    // The browser is still holding an earlier fingerprint request (e.g. one a phone dropped while the app was opening).
    // Chrome says so as an OperationError "A request is already pending."; others use InvalidStateError.
    if (err && (err.name === 'InvalidStateError' || /already pending/i.test(err.message || ''))) {
      throw Object.assign(new Error('The fingerprint prompt is still busy.'), { promptBusy: true });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    unlink();
  }
  if (onAccepted) onAccepted();
  const r = cred.response;
  return sendPasskeyFinish({ action: 'passkeyLoginFinish', payload: {
    credentialId: bytesToB64u(cred.rawId),
    clientDataJSON: bytesToB64u(r.clientDataJSON),
    authenticatorData: bytesToB64u(r.authenticatorData),
    signature: bytesToB64u(r.signature)
  } }, { signal, onSlow, giveUpAt });
}

// Sends the signed answer, and the very same one again while no reply gets through (see PASSKEY_FINISH_TIMEOUT_MS),
// or while the server is busy, until `giveUpAt`. Resolves with { session, expiresAt }. `onSlow` (optional) is called
// once, when the first try didn't get in. Running out of time throws an error marked `finishLost`, and so does a
// resend the server turns down: an earlier try used up the challenge, but its reply never came back.
async function sendPasskeyFinish(req, { signal, onSlow, giveUpAt }) {
  let resent = false, slowSaid = false;   // resent: an earlier try may have used up the challenge
  for (;;) {
    let reply = null, lost = null;
    try {
      reply = await postToServer(req, { signal, timeoutMs: Math.max(1000, Math.min(PASSKEY_FINISH_TIMEOUT_MS, giveUpAt - Date.now())) });
    } catch (err) {
      if (!err || !err.network || (signal && signal.aborted)) throw err;
      lost = err;
    }
    if (reply && reply.ok) return reply.data;
    if (reply && resent && reply.code === 'AUTH_FAILED') throw Object.assign(serverError(reply, 'Sign-in failed'), { finishLost: true });
    if (reply && reply.code !== 'BUSY') throw serverError(reply, 'Sign-in failed');
    if (Date.now() + PASSKEY_FINISH_AGAIN_MS >= giveUpAt) throw Object.assign(lost || serverError(reply, 'Sign-in failed'), { finishLost: true });
    if (!slowSaid && onSlow) { slowSaid = true; onSlow(); }
    await waitForOnlineOr(PASSKEY_FINISH_AGAIN_MS, signal);
    if (lost) resent = true;   // that try may have reached the server (a busy one didn't: the challenge is still unused)
  }
}

// Waits `ms`, or less if the phone says it is back online; fails (AbortError) as soon as `signal` (optional) aborts.
function waitForOnlineOr(ms, signal) {
  return new Promise((resolve, reject) => {
    const cleanUp = () => { clearTimeout(t); window.removeEventListener('online', done); if (signal) signal.removeEventListener('abort', stop); };
    const done = () => { cleanUp(); resolve(); };
    const stop = () => { cleanUp(); reject(new DOMException('Cancelled', 'AbortError')); };
    const t = setTimeout(done, ms);
    window.addEventListener('online', done);
    if (signal) { if (signal.aborted) return stop(); signal.addEventListener('abort', stop); }
  });
}

// A stuck fingerprint request belongs to the page, so only reloading it clears it. By itself the lock screen reloads
// only while it is showing, on screen, with no sheet open under it (so nothing typed can be lost; spends saved offline
// are kept on the device and survive it), and not again within PASSKEY_RELOAD_GAP_MS, so it can never loop; otherwise a
// tap on the button (`byTap`) reloads. (A phone can hold a fingerprint request from a prompt that never showed, say one
// asked for while the screen went off, until the page is reloaded; with the app left open overnight that is the norm.)
const sheetOpenUnderLock = () => !!document.querySelector('.kb-sheet:not(.hidden)');   // every sheet has kb-sheet (a test checks)
const PASSKEY_RELOAD_KEY = 'pf_pk_reloaded';   // sessionStorage: when this tab last reloaded for a stuck request
const PASSKEY_RELOAD_GAP_MS = 60 * 1000;
let passkeyNeedsReload = false;
const PASSKEY_STUCK_MSG = 'The fingerprint prompt is stuck. Tap "Unlock with fingerprint" to reload and try again, or sign in with Google.';
function reloadForStuckPrompt(byTap) {
  if (apiInflight > 0) return false;   // a save on its way finishes first
  if (!byTap && (!lockScreenShowing() || sheetOpenUnderLock() || document.visibilityState !== 'visible')) return false;
  if (!byTap && Date.now() - (Number(ssGet(PASSKEY_RELOAD_KEY)) || 0) < PASSKEY_RELOAD_GAP_MS) return false;
  if (!ssSet(PASSKEY_RELOAD_KEY, String(Date.now())) && !byTap) return false;   // no record means no guard against a loop: only a tap may reload then
  location.reload();
  return true;
}

// The fingerprint sign-in running now (its AbortController), or null.
let passkeyAttempt = null;
function setPasskeyFailMsg(text, isError) { setLockMsg(text, isError, 'fail'); }   // the next try clears it
// The lock screen's fingerprint button says which step the try is on, and the line above it never contradicts that.
// This is the only place that writes the button; each step also says what happens to the line (`line`: its own note;
// `clears`: lines of those kinds give way). A "trying again" note stays while connecting, since that is what happens.
const UNLOCK_STEPS = {
  idle: { label: 'Unlock with fingerprint', clears: ['slow'] },
  connecting: { label: 'Connecting…', clears: ['fail', 'slow'] },
  prompting: { label: 'Waiting for fingerprint…', clears: ['noConnection', 'offline'] },
  finishing: { label: 'Signing in…' },
  slow: { label: 'Still signing in…', line: PASSKEY_SLOW_MSG }
};
function showUnlockStep(step) {
  const s = UNLOCK_STEPS[step];
  const label = document.getElementById('passkeyUnlockLabel');
  if (label) label.textContent = s.label;
  if (s.line) setLockMsg(s.line, false, step);
  else if (s.clears && s.clears.includes(lockLineKind)) setLockMsg(LOCK_IDLE_MSG, false);
}
function cancelPasskeyAttempt() {
  if (passkeyAttempt) { passkeyAttempt.abort(); passkeyAttempt = null; }
}
async function unlockWithPasskey(auto) {
  if (!passkeyEnrolledHere()) return;
  // A Google sign-in is waiting for the server: a fingerprint now would be undone by the lock screen if that one fails.
  if (signInInFlight) { if (!auto) setLockMsg('Finishing your Google sign-in…', false); return; }
  // Asking again in this page can't work: reload instead.
  if (passkeyNeedsReload) {
    if (!reloadForStuckPrompt(!auto) && !auto) setLockMsg('Finishing a save first. Try again in a moment.', false);
    return;
  }
  if (passkeyAttempt) {
    // An automatic try never asks over one already running, and a tap mustn't throw away a fingerprint that was
    // already accepted. Otherwise a tap means no prompt is on screen (it would cover the button), so the running try
    // has stalled (a phone can drop the prompt while the app is still opening): cancel it and ask again.
    if (auto || passkeyAttempt.accepted) return;
    cancelPasskeyAttempt();
  }
  stopPasskeyWait();   // asked now, so a wait for focus must not ask a second time
  const attempt = passkeyAttempt = new AbortController();
  showUnlockStep('connecting');
  try {
    const s = await passkeyLoginRoundTrip(attempt.signal, {
      onPrompt: () => {
        passkeyNoConnection = 0;
        showUnlockStep('prompting');
      },
      onAccepted: () => {
        attempt.accepted = true;
        showUnlockStep('finishing');
      },
      onSlow: () => showUnlockStep('slow')
    });
    // Without the session saved nothing can be sent (and the lock screen would ask again and again): say so plainly.
    if (!saveSession(s.session, s.expiresAt)) { setPasskeyFailMsg(STORAGE_REFUSED_MSG, true); return; }
    passkeyAutoTried = true;   // tapped or not, no prompt by itself until the first figures are in (firstFiguresIn)
    afterPasskeySignIn();
  } catch (err) {
    // Cancelled (by a tap that asks again, or a Google sign-in): no message, whatever cancelled it has the screen.
    if (attempt.signal.aborted) return;
    if (err && err.promptBusy) {
      passkeyNeedsReload = true;
      if (!reloadForStuckPrompt(false)) setLockMsg(PASSKEY_STUCK_MSG, false, 'stuck');
      return;
    }
    // No connection yet (often just after waking): the lock screen asks again by itself once it's back. (Not once the
    // fingerprint was accepted: a second prompt popping up by itself would be a surprise; the button is there.)
    if (err && err.network && lockAllowsAuto && !attempt.accepted) {
      setLockMsg(PASSKEY_NO_CONNECTION_MSG, false, 'noConnection');
      autoUnlockWithPasskey(Math.min(PASSKEY_AGAIN_MAX_MS, PASSKEY_AGAIN_FIRST_MS * 2 ** passkeyNoConnection++));
      return;
    }
    const d = describePasskeyError(err, auto);
    if (d.forget) { lsDel(PASSKEY_ID_KEY); updateLockPasskeyUi(); }
    setPasskeyFailMsg(d.text, d.error);
  } finally {
    if (passkeyAttempt === attempt) passkeyAttempt = null;
    // The button and the timing belong to a newer try, if one has started meanwhile.
    if (!passkeyAttempt) {
      showUnlockStep('idle');
      // Time spent in the fingerprint prompt doesn't count as being away (Android may show it over the app): if the
      // app is still out of sight when the prompt ends, being away starts now.
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    }
  }
}

// Adding a device always needs a fresh Google sign-in: one made in the last few minutes, which the server checks
// (REAUTH). Returns false if it had to ask for one first; the set-up carries on once you have signed in.
let pendingPasskeySetup = false;
function askGoogleForPasskeySetup(msg) {
  pendingPasskeySetup = true;
  clearSession();
  closePasskeyModal();
  showLockScreen(msg, { noAuto: true });
  return false;
}
async function setUpPasskey() {
  if (!passkeySupported()) throw new Error("This browser can't use fingerprint sign-in.");
  if (!(await platformAuthenticatorAvailable())) throw new Error('This device has no fingerprint, face or screen lock set up.');
  if (!hasValidGoogleToken()) return askGoogleForPasskeySetup('Sign in with Google to set up fingerprint on this device.');
  let begin;
  try {
    begin = await apiCall('passkeyRegisterBegin', {}, { needGoogle: true });
  } catch (err) {
    if (!err || err.code !== 'REAUTH') throw err;
    lsDel(TOKEN_STORAGE_KEY);   // that Google sign-in is too old to add a device: ask for a new one
    return askGoogleForPasskeySetup('Sign in with Google again to set up fingerprint on this device.');
  }
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { id: begin.rpId, name: begin.rpName },
    user: { id: b64uToBytes(begin.userId), name: begin.userName, displayName: 'PaydayFlow' },
    challenge: b64uToBytes(begin.challenge),
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    excludeCredentials: (begin.excludeCredentialIds || []).map(id => ({ type: 'public-key', id: b64uToBytes(id) })),
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    attestation: 'none',
    timeout: begin.timeoutMs
  } });
  const out = await apiCall('passkeyRegisterFinish', {
    credentialId: bytesToB64u(cred.rawId),
    clientDataJSON: bytesToB64u(cred.response.clientDataJSON),
    attestationObject: bytesToB64u(cred.response.attestationObject),
    label: deviceLabel()
  }, { needGoogle: true });
  if (!lsSet(PASSKEY_ID_KEY, out.credentialId)) throw new Error(STORAGE_REFUSED_MSG);
  return true;
}

// After a Google sign-in: finish a set-up that was waiting for it, otherwise offer fingerprint once.
function onGoogleSignedIn() {
  if (pendingPasskeySetup) {
    pendingPasskeySetup = false;
    openPasskeyModal('Signed in. Tap "Set up on this device" to finish.');
    return;
  }
  maybeOfferPasskey();
}
async function maybeOfferPasskey() {
  if (!passkeySupported() || passkeyEnrolledHere() || lsGet(PASSKEY_OFFER_DISMISSED_KEY)) return;
  if (!(await platformAuthenticatorAvailable())) return;
  document.getElementById('passkeyOffer').classList.remove('hidden');
}
function dismissPasskeyOffer() {
  lsSet(PASSKEY_OFFER_DISMISSED_KEY, '1');
  document.getElementById('passkeyOffer').classList.add('hidden');
}

// ---- the "Fingerprint sign-in" dialog ----
let pkConfirmId = null, pkConfirmTimer = null;
const AMOUNT_HINT = 'Type an amount, like 12.50';   // the one wording for an empty or unreadable amount box
const ARMED = 'bg-rose-600 hover:bg-rose-500 text-white';   // the one look of a "tap again" button (Replace month, Remove)
// The looks every screen shares (the same strings sit in index.html where it draws a copy: the style-s3 test checks they match).
const CAREFUL_BOX = 'bg-amber-500/10 border border-amber-500/60';   // for a box whose words keep their own colours
const CAREFUL = CAREFUL_BOX + ' text-amber-700 dark:text-amber-300';   // the one amber "be careful" look (9.13)
const SECONDARY = 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold';
// The same on an inset panel (bg-slate-50 / dark:bg-slate-800), where SECONDARY's own fill would vanish: the inset box look (9.8).
const SECONDARY_INSET = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold';   // a secondary button's fill (11(c)); size classes go beside it
const PILL = 'hit h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap';
const PILL_GO = PILL + ' border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950';   // a pill that does the thing (All paid back, a filter chip)
const PILL_QUIET = PILL + ' bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200';   // a pill that is only an option (Undo, Details, Stop)
// A drop-down list, the look of the month box in the header. Wrap it in `relative` with SELECT_ARROW beside it.
const SELECT_BOX = 'appearance-none bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold rounded-xl pl-3 pr-7 py-2 min-h-[44px] border border-slate-200 dark:border-slate-700 truncate focus:outline-none focus:border-emerald-500 cursor-pointer';
const SELECT_ARROW = '<span class="pointer-events-none absolute right-2.5 text-slate-500 dark:text-slate-400 text-xs" aria-hidden="true">▼</span>';
const PENDING_LOOK = CAREFUL;   // waiting for approval in the email
const PK_MESSAGE_LOOKS = { error: 'bg-rose-500/10 text-rose-700 dark:text-rose-400', ok: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  wait: PENDING_LOOK, info: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300' };
function setPkMessage(text, kind) {
  const el = document.getElementById('pkMsg');
  if (!el) return;
  el.textContent = text || '';
  el.className = text ? 'text-xs rounded-xl px-3 py-2 ' + (PK_MESSAGE_LOOKS[kind] || PK_MESSAGE_LOOKS.info) : 'hidden';
}
function renderPasskeyModal() {
  const here = passkeyEnrolledHere();
  const supported = passkeySupported();
  const waiting = here && pkDevices && pkDevices.some(d => d.id === lsGet(PASSKEY_ID_KEY) && d.pending);
  document.getElementById('pkStatus').textContent = !supported ? "This browser can't use fingerprint sign-in."
    : waiting ? 'Fingerprint sign-in on this device is waiting for your approval in the email. No email? Tap "Turn off", then set it up again.'
    : here ? 'Fingerprint sign-in is on for this device.' : 'Fingerprint sign-in is off for this device.';
  document.getElementById('pkSetupBtn').classList.toggle('hidden', !supported || here);
  document.getElementById('pkTestBtn').classList.toggle('hidden', !here);
  const armedOff = pkConfirmId && pkConfirmId === lsGet(PASSKEY_ID_KEY), offBtn = document.getElementById('pkOffBtn');
  offBtn.className = (here ? '' : 'hidden ') + 'px-4 min-h-[44px] whitespace-nowrap rounded-xl text-sm font-bold ' + (armedOff ? ARMED : 'bg-rose-500/10 text-rose-700 dark:text-rose-400');
  offBtn.textContent = armedOff ? 'Tap again to turn off' : 'Turn off';
}
// The last device list from the server, so arming "Remove" redraws at once instead of waiting for a round trip.
let pkDevices = null;
function renderPasskeyDevices() {
  if (!pkDevices) return;
  const mine = lsGet(PASSKEY_ID_KEY);
  document.getElementById('pkDevices').innerHTML = pkDevices.length ? pkDevices.map(d => `
      <div class="py-2 flex items-center justify-between gap-2 text-xs">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0"><span class="font-medium text-slate-800 dark:text-slate-100 truncate min-w-0">${esc(d.label)}</span>${d.id === mine ? '<span class="text-xs px-1.5 py-0.5 rounded-full border border-transparent whitespace-nowrap bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">this device</span>' : ''}${d.pending ? `<span class="text-xs px-1.5 py-0.5 rounded-full whitespace-nowrap ${PENDING_LOOK}">waiting for approval</span>` : ''}</div>
          <div class="text-xs text-slate-500 dark:text-slate-400">Added ${esc(dayLabel(new Date(d.created).getTime(), null, true))}${d.lastUsed ? ' · last used ' + esc(relTime(new Date(d.lastUsed).getTime())) : ''}</div>
        </div>
        <button type="button" data-id="${esc(d.id)}" data-action="removePasskeyDevice" aria-label="${pkConfirmId === d.id ? 'Tap again to remove' : 'Remove'} ${esc(d.label)}" class="hit h-10 shrink-0 whitespace-nowrap px-3 rounded-lg text-xs font-semibold ${pkConfirmId === d.id ? ARMED : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}">${pkConfirmId === d.id ? 'Tap again' : 'Remove'}</button>
      </div>`).join('') : '<div class="py-3 text-xs text-slate-500 dark:text-slate-400">No devices yet.</div>';
}
async function refreshPasskeyDevices() {
  const list = document.getElementById('pkDevices');
  list.innerHTML = '<div class="py-3 text-xs text-slate-500 dark:text-slate-400">Loading…</div>';
  try {
    pkDevices = (await apiCall('passkeyList', {})).passkeys;
    renderPasskeyDevices();
    renderPasskeyModal();   // the status line says if this device still waits for approval
  } catch (err) {
    pkDevices = null;
    list.innerHTML = '<div class="py-3 text-xs text-slate-500 dark:text-slate-400">Couldn\'t load the device list. Sign in again to see it.</div>';
  }
}
function openPasskeyModal(note) {
  closeMenu();
  document.getElementById('passkeyModal').classList.remove('hidden');
  focusSheet('passkeyModal');
  setPkMessage(note || '', 'info');
  renderPasskeyModal();
  refreshPasskeyDevices();
}
function closePasskeyModal() {
  document.getElementById('passkeyModal').classList.add('hidden');
  pkConfirmId = null;
}
async function runPasskeySetup() {
  const btn = document.getElementById('pkSetupBtn');
  btn.disabled = true;
  setPkMessage('Follow your phone\'s prompt to confirm…', 'info');
  try {
    const done = await setUpPasskey();
    if (done) {
      document.getElementById('passkeyOffer').classList.add('hidden');
      setPkMessage(PASSKEY_APPROVE_MSG, 'wait');
      renderPasskeyModal();
      refreshPasskeyDevices();
    }
  } catch (err) {
    setPkMessage(describePasskeyError(err, false).text, 'error');
  } finally {
    btn.disabled = false;
  }
}
async function testPasskey() {
  const btn = document.getElementById('pkTestBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  setPkMessage('Follow your phone\'s prompt…', 'info');
  try {
    const s = await passkeyLoginRoundTrip(undefined, { onSlow: () => setPkMessage(PASSKEY_SLOW_MSG, 'info') });
    saveSession(s.session, s.expiresAt);
    setPkMessage('It works. Next time the app locks, just use your fingerprint.', 'ok');
    refreshPasskeyDevices();
  } catch (err) {
    // (Not the lock screen's words for it: this dialog has no "Unlock with fingerprint" button.)
    const d = err && err.finishLost ? { text: "Your fingerprint was accepted, but the reply didn't arrive. Try again in a moment." } : describePasskeyError(err, false);
    if (d.forget) { lsDel(PASSKEY_ID_KEY); renderPasskeyModal(); }
    setPkMessage(d.text, d.wait ? 'wait' : 'error');
  } finally {
    btn.disabled = false;
  }
}
// Two taps to remove: the first arms the button for a few seconds.
async function removePasskeyDevice(id) {
  if (!id) return;
  if (pkConfirmId !== id) {
    pkConfirmId = id;
    clearTimeout(pkConfirmTimer);
    pkConfirmTimer = setTimeout(() => { pkConfirmId = null; renderPasskeyModal(); renderPasskeyDevices(); }, 4000);
    renderPasskeyModal();
    renderPasskeyDevices();
    return;
  }
  clearTimeout(pkConfirmTimer);
  pkConfirmId = null;
  try {
    await apiCall('passkeyRemove', { credentialId: id });
    if (id === lsGet(PASSKEY_ID_KEY)) {
      // Removing this device ends its own session, so if no Google sign-in is still active we must sign in again.
      lsDel(PASSKEY_ID_KEY);
      clearSession();
      if (!hasValidGoogleToken()) {
        closePasskeyModal();
        showLockScreen('Fingerprint sign-in is off. Sign in with Google to continue.', { noAuto: true });
        return;
      }
    }
    setPkMessage('Removed.', 'ok');
  } catch (err) {
    setPkMessage("Couldn't remove it: " + err.message, 'error');
  }
  renderPasskeyModal();
  refreshPasskeyDevices();
}

// ---- Sign out: clears everything this device has saved and locks the app. The Google Sheet is never touched. ----
// "Forget this device" first turns off this device's fingerprint sign-in on the server. Then the page reloads, so
// nothing from the signed-in session stays in memory; a flag for this tab tells the fresh page to say so.
const SIGN_OUT_KEEP = [THEME_KEY, PASSKEY_OFFER_DISMISSED_KEY, SPEND_VIEW_KEY];   // preferences, not data
let soArmed = null, soArmTimer = null, soBusy = false;

function justSignedOut() {
  return ssGet(SIGNED_OUT_FLAG) === '1';
}
// A red line in a sheet (`id`), hidden when there is nothing to say.
function setSheetMessage(id, text) {
  const el = document.getElementById(id);
  el.textContent = text || '';
  el.className = text ? 'text-xs rounded-xl px-3 py-2 bg-rose-500/10 text-rose-700 dark:text-rose-400' : 'hidden';
}
const setSoMessage = text => setSheetMessage('soMsg', text);
// Once every request on its way has finished: a save that can't get through is kept to send later, and then counts
// as waiting. (The pause after lets that save's own handling put it in the outbox first.)
async function savesSettled() {
  await apiQueue;
  // New spends are sent by the outbox's round (sendOutboxRound), which may still have some to send after this request.
  while (outboxFlushing) { await outboxFlushing.catch(() => {}); await apiQueue; }
  await new Promise(r => setTimeout(r, 0));
}
// Tries spends set aside again (one, or all when `id` is left out) with a round of the outbox, then puts back any that
// the round did not get saved, so none is left to be sent later unseen (signed out, offline part-way, no reply, busy,
// a round already under way). One that went out with no reply is the "may already be in your sheet" kind; otherwise it
// was never sent, so it keeps the reason it had. Waits for any round already running first (so it can't be raced), and
// runs one call at a time. Returns { putBack: how many it put back, noReply: how many are now the no-reply kind,
// refused: how many the sheet turned down this time }.
let resendChain = Promise.resolve();
function resendSetAside(id) {
  // Claim the ids now, not when this call's turn comes, so Remove can't take one that is queued behind another call.
  // Counted per id, so one call finishing doesn't free an id another call still holds. Every matching spend is claimed,
  // set aside or not: one an earlier call is sending now has no setAside yet, and may be set aside again before this
  // call's turn (a claim on a spend that isn't set aside does nothing, as Remove only takes set-aside ones).
  const claimed = loadOutbox().filter(x => !id || x.id === id).map(x => x.id);
  claimed.forEach(i => sendingAgainIds.set(i, (sendingAgainIds.get(i) || 0) + 1));
  const release = () => claimed.forEach(i => { const n = (sendingAgainIds.get(i) || 1) - 1; if (n) sendingAgainIds.set(i, n); else sendingAgainIds.delete(i); });
  const run = resendChain.then(() => resendSetAsideNow(id)).finally(release);
  resendChain = run.catch(() => {});
  return run;
}
async function resendSetAsideNow(id) {
  const out = { putBack: 0, noReply: 0, refused: 0, offline: false };
  const offline = () => !IS_GAS_ENV && navigator.onLine === false;
  if (offline()) return { ...out, offline: true };   // went offline since the caller looked: nothing changed
  await savesSettled();
  if (offline()) return { ...out, offline: true };
  const list = loadOutbox();
  const before = new Map(list.filter(x => x.setAside && (!id || x.id === id)).map(x => [x.id, x]));
  // With no id, spends that were only waiting (not set aside) are sent by the round too; one it can't save is set aside
  // by the round itself, and counts below as refused or no reply.
  const waiting = new Set(id ? [] : list.filter(x => !x.setAside).map(x => x.id));
  const cleared = new Set([...before.keys()].filter(i => retrySetAside(i)));   // ones whose storage refused the change were not tried
  try { await flushOutbox(); } finally {
    loadOutbox().forEach(now => {
      const was = before.get(now.id);
      if (was && !cleared.has(now.id)) { out.putBack++; return; }
      if (!was && !(waiting.has(now.id) && now.setAside)) return;
      if (now.setAside) { if (isNoReply(now)) out.noReply++; else out.refused++; return; }
      if (now.sentAt) { updateOutboxItem(now.id, { setAside: REACH_ASIDE, asideKind: 'noReply', tries: undefined }); out.noReply++; }
      else updateOutboxItem(now.id, { setAside: was.setAside, asideKind: was.asideKind, tries: undefined });
      out.putBack++;
    });
    updateSyncUi();   // changing the stored list does not redraw the status by itself
  }
  return out;
}
// "Send now" for the spends waiting on this device (a tap, so ones set aside are tried again too). `say` shows what
// is still left; `loseWords` ends the line about a spend that is still here.
async function sendWaitingNow(btn, say, loseWords) {
  if (!IS_GAS_ENV && navigator.onLine === false) { say('Still offline. Try again when you have signal.'); return; }
  say('');
  btn.textContent = 'Sending…';
  let r;
  try { r = await resendSetAside(); } finally { btn.textContent = 'Send now'; }
  if (r.offline) { say('Still offline. Try again when you have signal.'); return; }
  if (!waitingSpends().length) return;
  if (r.refused || r.noReply) say([r.refused && "Your sheet didn't take one of them, so it is still here.", r.noReply && 'One got no reply: ' + REACH_ASIDE].filter(Boolean).join(' ') + ' ' + loseWords);
  else say("Couldn't send them yet. Try again in a moment.");
}
function renderSignOutModal() {
  const waiting = waitingSpends().length;
  document.getElementById('soWaiting').classList.toggle('hidden', !waiting);
  document.getElementById('soWaitingText').textContent = waiting === 1
    ? "1 spend saved offline hasn't been sent yet. Signing out would lose it."
    : waiting + " spends saved offline haven't been sent yet. Signing out would lose them.";
  // Without fingerprint sign-in on this device there is nothing more to forget.
  const here = passkeyEnrolledHere();
  document.getElementById('soKeepNote').classList.toggle('hidden', !here);
  document.getElementById('soForgetBlock').classList.toggle('hidden', !here);
  // Each button: its words and look, and the "tap again" words with the one ARMED look (the markup holds the unarmed class copy).
  [['soBtn', 'keep', 'Sign out', 'Tap again to sign out anyway', 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'],
    ['soForgetBtn', 'forget', 'Sign out and forget this device', 'Tap again to sign out anyway', 'bg-rose-500/10 text-rose-700 dark:text-rose-400'],
    ['soEverywhereBtn', 'everywhere', 'Sign out everywhere', 'Tap again to sign out everywhere', 'bg-rose-500/10 text-rose-700 dark:text-rose-400']].forEach(([id, key, words, armedWords, look]) => {
    const b = document.getElementById(id);
    b.textContent = soArmed === key ? armedWords : words;
    b.className = 'w-full min-h-[44px] rounded-xl text-sm font-bold disabled:opacity-50 ' + (soArmed === key ? ARMED : look);
  });
  ['soBtn', 'soForgetBtn', 'soEverywhereBtn', 'soSendBtn'].forEach(id => { document.getElementById(id).disabled = soBusy; });
}
// The first tap of a button that needs two: arms `which` for 4 s. True if it armed (so the caller stops there).
function armSignOut(which) {
  if (soArmed === which) return false;
  soArmed = which;
  clearTimeout(soArmTimer);
  soArmTimer = setTimeout(() => { soArmed = null; renderSignOutModal(); }, 4000);
  renderSignOutModal();
  return true;
}
function openSignOutModal() {
  closeMenu();
  soArmed = null;
  clearTimeout(soArmTimer);
  setSoMessage('');
  renderSignOutModal();
  document.getElementById('signOutModal').classList.remove('hidden');
  focusSheet('signOutModal');
}
function closeSignOutModal() {
  if (soBusy) return;
  document.getElementById('signOutModal').classList.add('hidden');
  soArmed = null;
  clearTimeout(soArmTimer);
}
async function sendWaitingBeforeSignOut() {
  if (soBusy) return;
  soBusy = true;
  soArmed = null;
  renderSignOutModal();
  try { await sendWaitingNow(document.getElementById('soSendBtn'), setSoMessage, 'Signing out would lose it.'); } finally { soBusy = false; }
  renderSignOutModal();
}
// ---- Not sent: the spends set aside, one card each, with Send again and Remove (two taps). It redraws whenever the sync
// status does (a send finishing, another tab changing the outbox). ----
// (Remove's tap-again is armed like Start new month's, nmArmed: first tap arms for a few seconds, the second acts.)
let nsArmed = null, nsArmTimer = 0;
const nsSending = new Set();   // ids being sent again: they stay in the list meanwhile
const notSentItems = () => waitingSpends().filter(x => x.setAside || nsSending.has(x.id));
const notSentShowing = () => !document.getElementById('notSentModal').classList.contains('hidden');
// The words kept with the spend, as a line of its own (REACH_ASIDE is worded for the toast).
function notSentReason(x) {
  if (nsSending.has(x.id)) return 'Trying again';
  if (isNoReply(x)) return 'No reply, may already be in your sheet';
  return capFirst(String(x.setAside || '').replace(/\.$/, ''));
}
function notSentCard(x) {
  const p = spendFields(x.payload), gross = Number(p.grossAmount || 0), sending = nsSending.has(x.id), armed = nsArmed === x.id;
  const name = esc(capFirst(onScreen(spendName(p)))), send = sending ? 'Sending…' : 'Send again';
  const btn = 'flex-1 min-w-0 h-11 rounded-xl text-sm font-bold whitespace-nowrap disabled:opacity-60';
  return '<div class="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">'
    + '<div class="flex items-center justify-between gap-3"><span class="font-semibold text-sm text-slate-900 dark:text-white truncate">' + name + '</span>'
    + '<span class="tabular-nums font-semibold text-sm whitespace-nowrap ' + moneyTone(p.isRefund ? gross : -gross) + '">' + fmtSigned(p.isRefund ? gross : -gross) + '</span></div>'
    + '<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">' + esc((p.iOwe ? 'I owe' : accountCard(p.account).name) + ' · ' + notSentReason(x)) + '</p>'
    + '<div class="flex gap-2 mt-3">'
    + '<button type="button" data-action="nsSend" data-id="' + esc(x.id) + '" aria-label="' + send + ', ' + name + '" class="' + btn + ' ' + SECONDARY_INSET + '"' + (sending ? ' disabled' : '') + '>' + send + '</button>'
    + '<button type="button" data-action="nsRemove" data-id="' + esc(x.id) + '" aria-label="' + (armed ? 'Tap again to remove ' : 'Remove ') + name + '" class="' + btn + (armed ? ' ' + ARMED : ' bg-rose-500/10 text-rose-700 dark:text-rose-400') + '"' + (sending ? ' disabled' : '') + '>' + (armed ? 'Tap again' : 'Remove') + '</button>'
    + '</div></div>';
}
function renderNotSent() {
  if (!notSentShowing()) return;
  const list = notSentItems();
  if (!list.length) { closeNotSentModal(); return; }
  const box = document.getElementById('nsList'), html = list.map(notSentCard).join('');
  if (box.innerHTML === html) return;   // nothing changed: left alone
  const on = document.activeElement, had = box.contains(on) ? [on.dataset.action, on.dataset.id] : null;
  box.innerHTML = html;
  // The button that had focus keeps it (the keyboard can tap it twice). If it is gone or disabled, the next button
  // that works takes it, or Close, so focus never falls out of the sheet.
  if (!had) return;
  const buttons = [...box.querySelectorAll('button')], same = buttons.find(b => b.dataset.action === had[0] && b.dataset.id === had[1]);
  const next = same && !same.disabled ? same : buttons.find(b => !b.disabled) || document.querySelector('#notSentModal [aria-label="Close"]');
  next.focus();
}
function disarmNotSent() { nsArmed = null; clearTimeout(nsArmTimer); }
function openNotSentModal() {
  if (!notSentItems().length) return;
  disarmNotSent();
  setSheetMessage('nsMsg', '');
  if (asideToastClose) asideToastClose();   // the sheet says it now
  asideToastClose = null;
  document.getElementById('notSentModal').classList.remove('hidden');
  focusSheet('notSentModal');
  renderNotSent();
}
function closeNotSentModal() {
  document.getElementById('notSentModal').classList.add('hidden');
  disarmNotSent();
}
async function sendSetAsideAgain(id) {
  const before = loadOutbox().find(x => x.id === id);
  if (nsSending.has(id) || !before || !before.setAside) return;
  disarmNotSent();
  setSheetMessage('nsMsg', '');
  if (!IS_GAS_ENV && navigator.onLine === false) { setSheetMessage('nsMsg', 'Still offline. Try again when you have signal.'); renderNotSent(); return; }
  nsSending.add(id);
  renderNotSent();
  let putBack = 0;
  let offline = false;
  // A throw (the round failed outright) leaves us unable to tell what happened, so it counts as one put back: still here.
  try { const r = await resendSetAside(id); putBack = r.putBack; offline = r.offline; } catch (e) { putBack = 1; console.error('sending a spend again:', e); } finally { nsSending.delete(id); }
  if (offline) setSheetMessage('nsMsg', 'Still offline. Try again when you have signal.');
  else if (putBack) setSheetMessage('nsMsg', "Couldn't send it just now. It's still here.");
  updateSyncUi();   // redraws the sheet: the spend is gone if it was saved, or back with its new reason
}
// The first tap arms Remove for 4 s (red, "Tap again"); the second removes it from this device.
function removeFromNotSent(id) {
  if (nsArmed !== id) {
    disarmNotSent();
    nsArmed = id;
    nsArmTimer = setTimeout(() => { nsArmed = null; renderNotSent(); }, 4000);
    renderNotSent();
    return;
  }
  disarmNotSent();
  removeSetAside(id);
  updateSyncUi();
}
window.addEventListener('online', () => setSheetMessage('nsMsg', ''));
// Every saved key of this app goes, except the preferences above and, for a plain sign-out, the fingerprint link.
function clearThisDevice(forget) {
  const keep = SIGN_OUT_KEEP.concat(forget ? [] : [PASSKEY_ID_KEY]);
  lsKeys().filter(k => k.indexOf('pf_') === 0 && keep.indexOf(k) === -1).forEach(lsDel);
}
// With spends still waiting to send, the first tap only warns; a second tap within a few seconds signs out anyway.
async function signOut(forget) {
  if (soBusy) return;
  if (apiInflight) {
    soBusy = true;
    renderSignOutModal();
    await savesSettled();
    soBusy = false;
    renderSignOutModal();
  }
  if (waitingSpends().length && armSignOut(forget ? 'forget' : 'keep')) return;
  clearTimeout(soArmTimer);
  soArmed = null;
  const cid = lsGet(PASSKEY_ID_KEY);
  if (forget && cid) {
    soBusy = true;
    setSoMessage('');
    renderSignOutModal();
    try {
      await apiCall('passkeyRemove', { credentialId: cid });
    } catch (err) {
      soBusy = false;
      renderSignOutModal();
      setSoMessage(err && (err.auth || err.needsSignIn)
        ? 'Sign in again, then tap "Sign out and forget this device" once more. Nothing has been cleared yet.'
        : "Couldn't turn off fingerprint sign-in (" + ((err && err.message) || 'unknown error') + '). Nothing has been cleared yet.');
      return;
    }
  }
  finishSignOut(forget);
}
// The sign-out itself, on this device: what it saved goes, the other tabs lock, and the page starts afresh.
function finishSignOut(forget) {
  clearThisDevice(forget);
  lsSet(SIGNED_OUT_NOTICE, String(Date.now()));   // tells this app's other open tabs (see below)
  ssSet(SIGNED_OUT_FLAG, '1');
  stopGoogleAutoSignIn();
  location.reload();
}
// Sign out everywhere: always two taps. The server then refuses every sign-in made before now, on every device (each
// one has to sign in again; fingerprint devices stay set up), and this device signs out as a plain sign-out would.
// Not while spends wait to be sent: afterwards nothing here could send them. If the server can't be told, nothing is
// cleared here and it says so.
async function signOutEverywhere() {
  if (soBusy) return;
  if (apiInflight) {
    soBusy = true;
    renderSignOutModal();
    await savesSettled();
    soBusy = false;
    renderSignOutModal();
  }
  if (waitingSpends().length) {
    soArmed = null;
    renderSignOutModal();
    setSoMessage('Send the spends waiting on this device first (Send now, above), then sign out everywhere.');
    return;
  }
  if (armSignOut('everywhere')) return;
  clearTimeout(soArmTimer);
  soArmed = null;
  soBusy = true;
  setSoMessage('');
  renderSignOutModal();
  try {
    await apiCall('signOutEverywhere', {});
  } catch (err) {
    soBusy = false;
    renderSignOutModal();
    setSoMessage(err && (err.auth || err.needsSignIn)
      ? 'Sign in again, then tap "Sign out everywhere" once more. Nothing has changed yet.'
      : "Couldn't sign out everywhere (" + ((err && err.message) || 'unknown error') + '). Nothing was cleared on this device. Try again.');
    return;
  }
  finishSignOut(false);
}
// Signed out in another tab: this one locks too, the same way, so it can't go on showing the figures or save them
// again.
window.addEventListener('storage', e => {
  if (e.key === OUTBOX_KEY) updateSyncUi();   // another tab changed what waits to send (redraws Not sent)
  if (e.key !== SIGNED_OUT_NOTICE || !e.newValue || IS_GAS_ENV) return;
  ssSet(SIGNED_OUT_FLAG, '1');
  location.reload();
});

    // Each account is a small card in its own colour with a short label: readable at a glance, no brand logos.
    const ACCOUNT_CARDS = {
      amex: { label: 'AX', name: 'Amex', from: '#3B82F6', to: '#1E3A8A' },
      barclays: { label: 'BC', name: 'Barclays', from: '#06B6D4', to: '#0E5A8A' },
      checking: { label: 'NW', name: 'Nationwide', from: '#8B5CF6', to: '#3B2A8C' },
      marcus: { label: 'MS', name: 'Marcus', from: '#F59E0B', to: '#9A4B0B' }
    };
    // The four accounts in the order the screen lists them.
    const ACCTS = ['amex', 'barclays', 'checking', 'marcus'];
    function accountCard(acct) { return ACCOUNT_CARDS[acct] || ACCOUNT_CARDS.marcus; }
    function getBankLogo(acct) {
      const c = accountCard(acct);
      return `<span class="inline-flex items-center justify-center shrink-0 text-white font-bold" title="${c.name}" style="width:30px;height:20px;border-radius:4px;font-size:9.5px;letter-spacing:.04em;background:linear-gradient(135deg,${c.from},${c.to})">${c.label}</span>`;
    }

    // What the screen shows before any figures have arrived.
    const SHEET_LINK = /^https:\/\/docs\.google\.com\/spreadsheets\//;
    function emptyState() {
      return {
        sheetUrl: '#', availableMonths: [], activeMonth,
        budgets: [], checking: [], amex: [], barclays: [], marcus: []
      };
    }

    let activeMonth = lsGet(LAST_MONTH_KEY) || '';
    // Nothing to show yet (no saved copy, first figures not here): the screen says so instead of showing £0.00.
    function loadingState() { return { ...emptyState(), loading: true }; }
    let state = loadingState();
    let skippedBudgetRows = new Set();
    let budFilter = 'all';

    // Budget Form State
    let budFormIsRecurring = false;
    let budFormSign = -1; // -1 for Expense (-), +1 for Carry-In (+)

    // Transaction Modal State
    let txDirection = 'spend'; // 'spend' (-) or 'refund' (+)
    let formAcct = 'amex';
    let formSplit = '100_me';
    let customSplitEntries = []; // [{ person: 'sam', amount: 3.33 }, ...]
    let autoEqualActive = false;

    // Edit Transaction Modal State
    let editTxNewAcct = 'amex';
    let editTxSign = -1;

    let splitPanelMode = 'pending';
    let txFilter = 'all';

    // The lists of rows in a month's figures.
    const MONTH_LISTS = ['budgets'].concat(ACCTS);
    // Whether a month's figures are ones the screen can draw (a damaged or cut-short saved copy isn't). The totals are
    // worked out from the rows (sheetFigures), so every list must be there and every row needs an amount that is a number.
    function usableMonth(s) {
      if (!s || typeof s !== 'object') return false;
      if (s.availableMonths !== undefined && !Array.isArray(s.availableMonths)) return false;
      return MONTH_LISTS.every(k => Array.isArray(s[k])
        && s[k].every(r => r && typeof r === 'object' && Number.isFinite(Number(r.amount || 0))));
    }
    // Every row number made a number: they go into the page's markup.
    function numberRows(s) {
      MONTH_LISTS.forEach(k => { if (Array.isArray(s[k])) s[k].forEach(r => { if (r && typeof r === 'object') r.row = Number(r.row); }); });
      return s;
    }
    // A month's figures saved on this device, or null if there are none it can use.
    function savedMonth(monthName) {
      const saved = lsJson(CACHE_PREFIX + monthName);
      return usableMonth(saved) && (!saved.activeMonth || saved.activeMonth === monthName) ? numberRows(saved) : null;
    }
    function loadPhoneCache(monthName) {
      const saved = savedMonth(monthName);
      if (saved) { state = { ...emptyState(), ...saved }; return true; }
      return false;
    }

    // A month's figures are only ever saved under that month's own name.
    function savePhoneCache(monthName, dataObj, remember = true) {
      if (!dataObj || dataObj.loading || (dataObj.activeMonth && dataObj.activeMonth !== monthName)) return;
      if (remember) lsSet(LAST_MONTH_KEY, monthName);
      lsSet(CACHE_PREFIX + monthName, JSON.stringify(dataObj));
    }

    const osDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    function applyThemeMode() {
      const pref = lsGet(THEME_KEY) || 'auto';
      const isDark = pref === 'auto' ? osDarkQuery.matches : (pref === 'dark');
      document.documentElement.classList.toggle('dark', isDark);

      const iconName = pref === 'auto' ? 'contrast' : (isDark ? 'moon' : 'sun');
      const label = pref === 'auto' ? 'Auto' : (isDark ? 'Dark' : 'Light');
      const d = document.getElementById('themeBtnDesktop');
      const mIcon = document.getElementById('themeMenuIcon');
      const mLbl = document.getElementById('themeMenuLabel');
      if (d) { d.innerHTML = icon(iconName, 'w-4 h-4'); d.setAttribute('aria-label', 'Theme: ' + label + '. Tap to change'); }
      if (mIcon) mIcon.innerHTML = icon(iconName, 'w-4 h-4');
      if (mLbl) mLbl.textContent = label;
    }

    // Segmented buttons: the chosen one gets the `on` classes, the rest `off`. `on` can be a function of the key, for
    // the buttons that colour their chosen state differently.
    // Small two-way switches inside a sheet or box (the Owed tabs, Mine | Total).
    // ONE "pick one" look everywhere: the options sit in a grey track (bg-slate-100 dark:bg-slate-800 p-1 rounded-xl, in
    // the markup), off options are bare text, the chosen one has a soft green tint, a green inset ring and green text.
    // Solid green is only for primary action buttons.
    const PICKED = 'bg-emerald-500/15 ring-1 ring-inset ring-emerald-500/70 text-emerald-800 dark:text-emerald-300';
    const UNPICKED = 'text-slate-600 dark:text-slate-400';
    const SEG_ON = 'hit whitespace-nowrap px-3 py-1 rounded-lg ' + PICKED;
    const SEG_OFF = 'hit whitespace-nowrap px-3 py-1 rounded-lg ' + UNPICKED;
    // The round tick that marks a bill paid (Bills) or a share paid back (Owed); .hit gives it a 44px tap area.
    const TICK_BTN = 'hit w-8 h-8 shrink-0 rounded-full border inline-flex items-center justify-center border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950';
    // The two switches on one row in the Spending sheet: the same, with less padding.
    const SEG_ON_TIGHT = 'hit whitespace-nowrap px-2 py-1 rounded-lg ' + PICKED;
    const SEG_OFF_TIGHT = 'hit whitespace-nowrap px-2 py-1 rounded-lg ' + UNPICKED;
    function markChoice(prefix, keys, chosen, on, off) {
      keys.forEach(k => {
        const el = document.getElementById(prefix + k);
        if (!el) return;
        el.className = k === chosen ? (typeof on === 'function' ? on(k) : on) : off;
        // For screen readers, which can't see the colour: a radio is checked, a toggle button pressed.
        el.setAttribute(el.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-pressed', String(k === chosen));
      });
    }
    // The sheets' buttons, 44px tall everywhere: two-way toggles and the card picker (the same look, in their own track).
    const TOGGLE_ON = 'min-h-[44px] rounded-lg ' + PICKED;
    const TOGGLE_OFF = 'min-h-[44px] rounded-lg ' + UNPICKED;
    const TOGGLE_ON_NW = TOGGLE_ON + ' whitespace-nowrap', TOGGLE_OFF_NW = TOGGLE_OFF + ' whitespace-nowrap';   // a track whose words must stay on one line
    // A chosen / not chosen option in the Pay off sheet: an outline, so its Pay button stays the one solid green thing.
    const PICK_ON = 'rounded-xl border border-emerald-500 bg-emerald-500/10 text-slate-900 dark:text-white';
    const PICK_OFF = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
    const markToggle = (prefix, keys, chosen) => markChoice(prefix, keys, chosen, TOGGLE_ON, TOGGLE_OFF);

    // ---- Overflow menu (phone header) ----
    // Its button has data-stop, so the tap that opens the menu doesn't reach the page's close-on-tap below.
    function toggleMenu() {
      const panel = document.getElementById('menuPanel');
      const open = !panel.classList.toggle('hidden');
      document.getElementById('menuBtn').setAttribute('aria-expanded', String(open));
    }
    function closeMenu() {
      const panel = document.getElementById('menuPanel');
      if (panel) panel.classList.add('hidden');
      const btn = document.getElementById('menuBtn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
    // ---- Pub mode: hides every £ figure on screen, for looking at the app with other people about ----
    // Only in memory: never saved, so a reload or a fresh open starts with it off, and it switches itself off if the page
    // has been hidden for over an hour (an installed app can be kept alive for hours). Every figure the page draws comes
    // through fmtGBP / fmtGBP0 (and Year's table, `whole`), which show PUB_MASK while it is on; toasts are masked as they
    // are drawn. Money boxes show dots unless you are typing in them (a class on <html>). Not hidden: the box in use and what the Send message carries.
    const PUB_AWAY_MS = 60 * 60 * 1000;
    let pubHiddenAt = 0;
    const maskMoney = text => String(text).replace(/£\s?\d[\d,]*(?:\.\d+)?/g, PUB_MASK);
    function renderPubMenu() {
      // The menu item (phone) and the sidebar button (desktop) say what a tap will do.
      const label = pubOn ? 'Show figures' : 'Hide figures', ic = icon(pubOn ? 'eye' : 'eye_off', 'w-4 h-4');
      [['pubMenuIcon', 'pubMenuLabel'], ['pubSideIcon', 'pubSideLabel']].forEach(([i, l]) => {
        const iEl = document.getElementById(i), lEl = document.getElementById(l);
        if (iEl) iEl.innerHTML = ic;
        if (lEl) lEl.textContent = label;
      });
    }
    // Everything drawn from state is drawn again, and every sheet that is open (a switch-off can come while one is). The
    // class on <html> hides the figures the app wrote into boxes (CSS in index.html; the box being typed in stays clear).
    function setPub(on) {
      if (pubOn === on) return;
      pubOn = on;
      pubHiddenAt = 0;
      document.documentElement.classList.toggle('pub', on);
      renderPubMenu();
      renderAll();
      if (sheetOpen('spendModal')) renderSpend();
      renderNotSent();
      document.querySelectorAll('p[id$="Err"]:not(.hidden)').forEach(p => { if (p.textContent.includes('£')) clearFieldError(p.id.slice(0, -3)); });   // a red line holding a figure goes (it would show it)
      if (sheetOpen('newMonthModal')) { renderRollover(); renderRolloverChecklist(rolloverTicks()); }   // (the bill ticks kept)
      if (sheetOpen('addModal') || sheetOpen('editTxModal')) updateSplitSummary();
      if (sheetOpen('whoListModal')) { if (document.getElementById('iOweStep').classList.contains('hidden')) showWhoStep(false); else renderIOweStep(); }
      if (sheetOpen('payModal')) renderAcctSheet();
      if (sheetOpen('owedPayModal')) renderOwedPay();
      if (sheetOpen('budgetModal')) drawBudFormTitle();
      if (sheetOpen('deleteAskModal')) drawDeleteAskTitle();
      // A plain note written while figures were hidden has no real figures to show again: it goes. One with an action
      // (Undo) or an error stays, still masked, so nothing the user can act on is lost by looking.
      if (toastShown && !on && toastShown.msg.includes(PUB_MASK) && toastShown.opts.kind === 'info' && !toastShown.opts.actionLabel) closeToast();
      else if (toastShown) drawToast(toastShown, Math.max(toastShown.ends - Date.now(), 3000));
    }
    function togglePub() { closeMenu(); setPub(!pubOn); }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { if (pubOn && !pubHiddenAt) pubHiddenAt = Date.now(); return; }
      const away = pubHiddenAt ? Date.now() - pubHiddenAt : 0;
      pubHiddenAt = 0;
      if (pubOn && away > PUB_AWAY_MS) setPub(false);
    });
    document.addEventListener('click', e => { if (!e.target.closest('#menuPanel')) closeMenu(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

    // ---- Spending summary: where the card money went this month ----
    // Cards only (Amex + Barclays). Categories are guessed from the merchant text; your own choices are kept on
    // all your devices (saved by the backend) and win over the guess. Card payments and balance adjustments are not spending.
    // <spending-core>
    const SPEND_CATEGORIES = ['Groceries', 'Eating out', 'Transport', 'Bills & subscriptions', 'Shopping', 'Travel', 'Entertainment', 'Health', 'Other'];
    // First matching rule wins, so the specific ones ("uber eats", "sains petrol") sit above the general ones.
    const SPEND_RULES = [
      ['Eating out', /uber ?eats|deliveroo|just ?eat|mcdo|mcdonald|burger|\bwolf\b|spoons|pretzel|cafe|café|kebab|wasabi|\btea\b|coffee|pizza|restaurant|takeaway|\bpub\b|greggs|chipotle|fish and chips|breakfast/],
      ['Travel', /airport|hotel|airbnb|flight|ryanair|easyjet|ferry|holiday/],
      ['Transport', /petrol|\btfl\b|taxi|\bbus\b|train|fuel|\buber\b|trainline|railcard|stagecoach|\bparking\b/],
      ['Groceries', /waitrose|sainsbur|sains|tesco|lidl|aldi|\bcoop\b|co-op|\bm&s\b|asda|morrisons|iceland|ocado|nespresso|grocer|asian shop|beer hawk/],
      ['Bills & subscriptions', /spotify|netflix|disney|\bsky\b|windscribe|curve|\bsub\b|subscription|premium|\byt\b|youtube|\bo2\b|\bee\b|broadband|phone|energy|water|insurance|monthly fee|claude|yearly fee|\bhp\b/],
      ['Entertainment', /comedy|cinema|theatre|\bgig\b|ticket|\bpsn\b|steam|\bgame|\bwow\b|warcraft|festival/],
      ['Health', /pharmacy|\bboots\b|dentist|dental|optician|vision express|vitality|doctor|\bgp\b|haircut|\bgym\b/],
      ['Shopping', /amazon|ebay|vinted|primark|home barg|the works|\bdhl\b|oxfam|argos|post office|savers|temu|\bwise\b|tk ?maxx|sostrene|\bsmiths\b|\bshelter\b/]
    ];
    // Your own extra words for a category (local places), which the backend sends once you're signed in, so they
    // aren't in this public page. Each counts as part of its category's rule above, in the same order.
    let SPEND_EXTRA = {};
    // A word list from the backend as a pattern: each word as plain text (no pattern characters).
    const escRe = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    function setSpendWords(words) {
      const out = {};
      Object.keys(words && typeof words === 'object' ? words : {}).forEach(cat => {
        const list = (Array.isArray(words[cat]) ? words[cat] : []).map(w => String(w).trim().toLowerCase()).filter(Boolean);
        if (SPEND_CATEGORIES.indexOf(cat) !== -1 && list.length) out[cat] = new RegExp(list.map(escRe).join('|'));
      });
      SPEND_EXTRA = out;
    }
    // The sheet's own rows that aren't spends: a card payment, the balance, the start and a "Bank correction" (My bank says). The sheet's real payment rows
    // are "Payment", "Amex payment", "Amex CC Payment" and "Barclays CC Payment" (the one the page writes, see
    // submitPayCard); the other card names and "card payment" / "credit card payment" are ones typed by hand. Any other
    // words that include "payment" are spends ("Holiday payment", "Parking payment").
    const BANK_FIX_KEY = 'bank correction';   // spendKey of the row My bank says adds (isBankFix, SPEND_SKIP)
    const CARD_PAYMENT = /^(?:(?:amex|barclays|barclaycard|virgin|nationwide|marcus|card|credit card)(?: cc)? |cc )?payment$/;
    const SPEND_SKIP = new RegExp(CARD_PAYMENT.source + '|^balance$|^start$|^' + BANK_FIX_KEY + '$');
    function spendKey(desc) { return String(desc || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60); }
    // The sheet's fixed rows: "start" holds the opening balances, "paycheck" the pay. (The backend trims descriptions, so
    // matching by spendKey, which trims and ignores case, is the same as the plain lower-case checks used before.)
    const isStartRow = r => spendKey(r.desc) === 'start';
    const isPayRow = r => spendKey(r.desc) === 'paycheck';
    // A "Bank correction" row (My bank says): neither spending nor money paid back, so Spending and Owed leave it out.
    const isBankFix = r => spendKey(r.desc) === BANK_FIX_KEY;
    function guessCategory(key) {
      for (const [cat, re] of SPEND_RULES) if (re.test(key) || (SPEND_EXTRA[cat] && SPEND_EXTRA[cat].test(key))) return cat;
      return 'Other';
    }
    function categoryFor(desc, overrides) {
      const key = spendKey(desc);
      const own = overrides && overrides[key];
      return own && SPEND_CATEGORIES.indexOf(own) !== -1 ? own : guessCategory(key);
    }
    // A part-paid owed row keeps its amount and carries what has arrived in its words: "amelia Waitrose (paid 20.00)"
    // (also typed by hand: "(paid 20)", "(paid £20.50)", any case). Returns the words without the marker and the amount paid
    // so far (0 for none). Only a marker at the very end counts, with words before it and more than £0: anything else is no
    // marker and the whole text is the words. The same rule as partPaid_ in Code.js (tests/page-logic.test.js and
    // tests/private/backend.test.js check one table of inputs against both).
    const PAID_MARKER = /^(.*\S)\s*\(paid\s*£?\s*(\d+(?:\.\d{1,2})?|\.\d{1,2})\)\s*$/i;
    function partPaid(desc) {
      const text = String(desc == null ? '' : desc).trim(), m = PAID_MARKER.exec(text), paid = m ? +Number(m[2]).toFixed(2) : 0;
      return paid > 0 ? { base: m[1].trim(), paid } : { base: text, paid: 0 };
    }
    // " extra" / " less": a top-up or reduction written after a payback ("amelia Waitrose extra"). Its own row, never a share.
    const EXTRA_LESS = /\s(extra|less)$/i;
    const extraLess = desc => { const m = EXTRA_LESS.exec(partPaid(desc).base); return m ? m[1].toLowerCase() : ''; };
    // What an Owed row's words (`what`: the words after the person) are for the spend called `desc`: 'share' (the spend's own
    // words), 'extra' / 'less' (a line after a payback: "<spend words> extra" / "... less"), 'refund' (a passed-on refund:
    // "Refund <spend words>"), or null for anything else. Whole words only: "Tesco Extra" is a spend of its own, not an extra
    // line of "Tesco", unless a spend called "Tesco" is what is asked about.
    function spendLineKind(what, desc) {
      const k = spendKey(desc), w = spendKey(partPaid(what).base);
      return w === k ? 'share' : w === k + ' extra' ? 'extra' : w === k + ' less' ? 'less' : w === spendKey('refund ' + k) ? 'refund' : null;
    }
    const SHARE_ROWS_MAX = 12;   // as many person shares as the server writes for one spend
    // The spend a timed row (a share) was saved with: the backend stamps the spend T and its shares just under it (SHARE_TS_BACK
    // in Code.js), within 2 + SHARE_ROWS_MAX ms, whatever either says now. `rows` are the month's rows with their `acct`
    // (Marcus's too: they are never a spend, but one just above a Nationwide row shows that row is a share). Of the rows
    // stamped just above `r`, a Nationwide row that has another row stamped just above it is itself a share, so it is no
    // parent (a sibling share must not be taken for it when the real spend has no time); of the rest the nearest wins.
    // The gap must also suit the row: 1 ms is a Marcus row, 2 ms a "savings ..." row, more a person's share (so three shares
    // with their spend gone find nothing). Card rows are never shares. Null when there is none (an older or untimed row).
    function parentSpendOf(rows, r) {
      if (!r.clientTs) return null;
      const reach = 2 + SHARE_ROWS_MAX, timed = rows.filter(x => x.clientTs && !x.pending);
      const justAbove = (x, y) => y.clientTs > x.clientTs && y.clientTs - x.clientTs <= reach;
      const savings = /^savings /i.test(String(r.desc).trim());
      const fits = gap => gap === 1 ? r.acct === 'marcus' : gap === 2 ? savings : r.acct === 'checking' && !savings;
      return timed.filter(s => s.acct !== 'marcus' && justAbove(r, s) && fits(s.clientTs - r.clientTs) && !(s.acct === 'checking' && timed.some(x => justAbove(s, x))))
        .reduce((best, s) => (!best || s.clientTs < best.clientTs ? s : best), null);
    }
    // What an Owed row (a Nationwide row of `st.checking`) is to the spend `desc`, as spendLineKind says, except that an
    // "extra" / "less" line is only one of the spend's when it is not another spend's share: "kim Tesco Extra" is the share of a
    // spend called "Tesco Extra" (stamped beside it, or with the same words when it has no time of its own: a real extra line is stamped when it is made), not an extra line of "Tesco".
    // A refund line is never another spend's share (it sits beside a "Refund ..." row), so it is kept as it is.
    function spendLineKindOf(st, r, desc) {
      const what = owedPerson(r.desc).what, kind = spendLineKind(what, desc);
      if (kind !== 'extra' && kind !== 'less') return kind;
      const rows = ['amex', 'barclays', 'checking', 'marcus'].flatMap(a => ((st && st[a]) || []).filter(x => !x.pending && !(a === 'checking' && x.row === r.row)).map(x => ({ ...x, acct: a })));
      if (parentSpendOf(rows, { ...r, acct: 'checking' })) return null;
      const whole = spendKey(partPaid(what).base);
      return !r.clientTs && rows.some(x => x.acct !== 'marcus' && spendKey(x.desc) === whole) ? null : kind;
    }
    // A card refund's shop: "Refund Tesco" (money in, from the Refund button or typed) is Tesco's, not a shop of its own; the shop's
    // words without the "Refund " (or '' for anything else).
    // The words a settled row starts with (a friend's name or savings): set from the config (applyConfig). With need, what makes a row an Owed line.
    let SETTLED_PREFIX = /^savings\b/i;
    // Words of money passed on: a "less" line, or "<person> Refund <shop>".
    const passedOnWords = desc => extraLess(desc) === 'less' || /^\S+ refund /i.test(partPaid(desc).base);
    // A spend at a shop that starts with a friend's name ("Jo Malone") is not a line of Owed: money out, not ticked, no words of
    // money passed on or part paid, and a capital letter, which the page's boxes give a shop. The app writes a person in small
    // letters ("jo Dinner"), so a row in small letters could be a settled "I owe" and counts as one. So does a name on its own ("Jo").
    function isFriendNamedShop(r) {
      const desc = String(r.desc).trim();
      return Number(r.amount) < 0 && /^\p{Lu}\S* +\S/u.test(desc) && !/^savings\b/i.test(desc) && !passedOnWords(desc) && !partPaid(desc).paid;
    }
    const isOwedLine = r => !!r.need || (SETTLED_PREFIX.test(String(r.desc).trim()) && !isFriendNamedShop(r));
    const REFUND_WORDS = /^refund\s+(?=\S)/i;
    const refundShopOf = desc => REFUND_WORDS.test(String(desc || '').trim()) ? String(desc).trim().replace(REFUND_WORDS, '') : '';
    // Money paid back for a card spend, by the shop: a Nationwide row with money in whose words end with that
    // shop's name ("kim waitrose" or "kim / lee waitrose" for "Waitrose"; "insurer dental care" for "Dental care";
    // "savings ..." when your savings paid a share), still owed or already paid. Nationwide's own spends compete too, so
    // "kim brighton taxi" belongs to a Nationwide "Brighton taxi", not to a card "Taxi"; the longest matching name wins
    // (only card shops are looked up afterwards). An owed row carried over from `prev` (last month, as Start New Month copies
    // unpaid ones: same words, same amount) was counted there, so it isn't counted again, even once it is paid back
    // here. Anything else is left alone. A row with a save time is matched to its spend by that time instead (the spend
    // saved just above it, see SHARE_TS_BACK in Code.js) and counts only for a card spend, plus or minus; the words are
    // used for rows with no time or no spend in reach. `counted` (a Map, if given) notes what this made of a row, for
    // nationwideMoney: 'card' (it is in the cards' figures, or was in last month's), or a share of a Nationwide row: 'out' of a
    // spend, 'in' of money that came in.
    function paybacksByShop(st, cardShops, prev, counted = new Map()) {
      const out = Object.create(null), onCard = new Set(cardShops);
      const checking = st && st.checking || [];
      // Words without a part-paid marker; shop matching also drops an " extra" / " less" ending (those rows top a payback up or down).
      const keyOf = r => spendKey(partPaid(r.desc).base), shopKey = r => keyOf(r).replace(EXTRA_LESS, '');
      // An " extra" / " less" ending is a line of a payback only on an Owed row (isOwedLine): "Tesco Extra" or "The Food Less" paid from Nationwide is a spend.
      const own = checking.filter(r => Number(r.amount || 0) < 0 && !(extraLess(r.desc) && isOwedLine(r)) && !isBankFix(r)).map(keyOf).filter(Boolean);
      const shops = [...new Set(cardShops.concat(own))].sort((a, b) => b.length - a.length);
      const carried = Object.create(null);   // "words|amount" -> how many owed rows last month
      // A card refund's shop, this month: only then is an untyped-time "<person> Refund <shop>" money-out its passed-on share.
      const refunded = new Set(['amex', 'barclays'].flatMap(a => (st && st[a] || []).filter(r => Number(r.amount) > 0).map(r => refundShopOf(r.desc)).filter(Boolean).map(spendKey)));
      const passed = Object.create(null);   // shop -> money passed on from its refunds (minus): never takes more off than was paid back
      (prev && prev.checking || []).filter(r => r.need).forEach(r => {
        const k = keyOf(r) + '|' + Number(r.amount || 0).toFixed(2);
        carried[k] = (carried[k] || 0) + 1;
      });
      const timed = ['amex', 'barclays', 'checking', 'marcus'].flatMap(a => (st && st[a] || []).filter(x => !x.pending && x.clientTs).map(x => ({ ...x, acct: a })));
      checking.forEach(r => {
        const amt = Number(r.amount || 0);
        if (!amt || isBankFix(r)) return;   // (a correction is no payback, whatever shop its words might match)
        const key = shopKey(r), less = extraLess(r.desc) === 'less' && isOwedLine(r);
        const ck = keyOf(r) + '|' + amt.toFixed(2);
        if (carried[ck]) { carried[ck]--; counted.set(r, 'card'); return; }   // owed or paid back since: counted last month either way (a passed-on refund line too)
        const parent = parentSpendOf(timed, { ...r, acct: 'checking' });
        if (parent) {
          // A found parent decides, whatever the words say. Only a card spend's shares count (either sign: a share of
          // a refund passed on is minus).
          counted.set(r, parent.acct !== 'checking' ? 'card' : Number(parent.amount) > 0 && !refundShopOf(parent.desc) ? 'in' : 'out');
          if (parent.acct !== 'checking') {
            const pk = spendKey(refundShopOf(parent.desc) && Number(parent.amount) > 0 ? refundShopOf(parent.desc) : parent.desc);   // (a passed-on refund reduces its shop's paybacks)
            if (pk !== spendKey(parent.desc)) passed[pk] = (passed[pk] || 0) + amt; else out[pk] = (out[pk] || 0) + amt;
          }
          return;
        }
        // No time, or no spend in reach (older rows, times trimmed): the words, as before.
        const whole0 = keyOf(r), passedOn = amt < 0 && !less ? shops.find(sh => refunded.has(sh) && whole0.endsWith(' refund ' + sh)) : '';   // "kim refund tesco" (no time): money passed on from Tesco's refund
        if (passedOn) { passed[passedOn] = (passed[passedOn] || 0) + amt; counted.set(r, 'card'); return; }
        if (!(amt > 0 || less)) return;   // a "less" line takes money off a payback
        if (amt > 0 && REFUND_WORDS.test(partPaid(r.desc).base.trim())) return;   // a "Refund <shop>" landing on Nationwide is money back to you, not a payback by someone
        // (a card spend really called "Tesco Extra" has its own share "kim Tesco Extra": a share of a shop is tried before an extra/less line of one)
        // The words may end with a shop's name ("kim Tesco": the shop is Tesco) or with its name and " extra" / " less". The match that
        // uses more of the words wins, and the whole words on a tie, so a shop called "Extra" does not take "kim Tesco extra" from "Tesco".
        const whole = keyOf(r), plain = shops.find(sh => whole.endsWith(' ' + sh)), topped = shops.find(sh => key.endsWith(' ' + sh));
        const shop = plain && topped && key !== whole && topped.length + whole.length - key.length > plain.length ? topped : plain || topped;
        if (shop) out[shop] = (out[shop] || 0) + amt;   // only card shops are ever read back
        if (shop) counted.set(r, onCard.has(shop) ? 'card' : 'out');
      });
      Object.keys(passed).forEach(k => { out[k] = (out[k] || 0) + Math.max(passed[k], -Math.max(out[k] || 0, 0)); });   // (a passed-on refund takes off at most what was paid back)
      return out;
    }
    // Amex and Barclays spending by category and shop, each with `charged` (as on the card) and `share` (yours: less
    // what was paid back for it, never below £0), and the month's `charged`, `share` and `paidBack`. Pass last month
    // as `prev` when there is one (see paybacksByShop). Categories and shops come largest first by `charged`.
    // `counted`: see paybacksByShop.
    function summariseSpend(st, overrides, prev, counted) {
      const cats = {};
      ['amex', 'barclays'].forEach(acct => (st && st[acct] || []).forEach(r => {
        const key0 = spendKey(r.desc);
        if (!key0 || SPEND_SKIP.test(key0)) return;
        const amt = -Number(r.amount || 0);   // spends are negative in the sheet; refunds positive
        if (!amt) return;
        const refundOf = amt < 0 ? refundShopOf(r.desc) : '', key = refundOf ? spendKey(refundOf) : key0;   // "Refund Tesco" takes off Tesco's charged (and sits in Tesco's category)
        const cat = categoryFor(key, overrides);
        const c = cats[cat] || (cats[cat] = { cat, merchants: Object.create(null) });   // shops are keyed by sheet text (spendKey)
        const m = c.merchants[key] || (c.merchants[key] = { key, name: refundOf || String(r.desc).trim(), charged: 0, count: 0 });
        m.charged += amt;
        if (!refundOf) m.count++;
      }));
      const back = paybacksByShop(st, Object.values(cats).flatMap(c => Object.keys(c.merchants)), prev, counted);
      const r2 = n => +n.toFixed(2);
      const sum = { charged: 0, share: 0, paidBack: 0 };
      const categories = Object.values(cats).map(c => {
        const merchants = Object.values(c.merchants).map(m => {
          const off = back[m.key] ? Math.min(back[m.key], Math.max(m.charged, 0)) : 0;
          return { key: m.key, name: m.name, count: m.count, charged: r2(m.charged), share: r2(m.charged - off), off };
        });
        const cc = merchants.reduce((t, m) => t + m.charged, 0), cs = merchants.reduce((t, m) => t + m.share, 0);
        sum.charged += cc;
        sum.share += cs;
        sum.paidBack += merchants.reduce((t, m) => t + m.off, 0);
        merchants.forEach(m => delete m.off);
        return { cat: c.cat, charged: r2(cc), share: r2(cs), merchants: merchants.sort((a, b) => b.charged - a.charged) };
      }).sort((a, b) => b.charged - a.charged);
      return { charged: r2(sum.charged), share: r2(sum.share), paidBack: r2(sum.paidBack), categories };
    }
    // A month's Nationwide money apart from the cards: `pay`, other money in (`moneyIn`) and what went out (`moneyOut`: the
    // mortgage, bills and anything else paid from there, bills still to pay included). Yours only, like the cards' share: what
    // someone (or your savings) paid back for a Nationwide spend comes off what went out, and a part of money in that you
    // passed on comes off money in. Left out: opening balances, card payments, corrections, your own payday savings
    // (`toSavings`: a test for those words) and the cards' paybacks. `counted` is what summariseSpend made of the rows (see
    // paybacksByShop; it goes by the row objects themselves, so both must be given the same `st`).
    function nationwideMoney(st, counted, toSavings, skipped = new Set()) {
      const t = { pay: 0, moneyIn: 0, moneyOut: 0 }, checking = st.checking || [];
      const skip = r => { const key = spendKey(r.desc); return !Number(r.amount) || counted.get(r) === 'card' || SPEND_SKIP.test(key) || (Number(r.amount) < 0 && toSavings.test(key)); };
      const comesIn = r => Number(r.amount) > 0 && !isOwedLine(r) && !refundShopOf(r.desc) && !counted.has(r);
      const inWords = checking.filter(r => comesIn(r) && !skip(r) && !isPayRow(r)).map(r => spendKey(r.desc));
      // "kim Cashback", minus (or its "less" line, plus): a part of money in passed on.
      const passedOn = r => (Number(r.amount) < 0 || extraLess(r.desc) === 'less') && isOwedLine(r)
        && inWords.some(w => spendKey(partPaid(r.desc).base).replace(EXTRA_LESS, '').endsWith(' ' + w));
      checking.filter(r => !skip(r)).forEach(r => {
        const share = counted.get(r);
        t[isPayRow(r) ? 'pay' : share ? (share === 'in' ? 'moneyIn' : 'moneyOut') : comesIn(r) || passedOn(r) ? 'moneyIn' : 'moneyOut'] += Number(r.amount);
      });
      t.moneyOut = -t.moneyOut;
      (st.budgets || []).forEach(b => {
        const amt = Number(b.amount || 0);
        if (!skipped.has(b.row)) t[amt < 0 ? 'moneyOut' : 'moneyIn'] += Math.abs(amt);
      });
      Object.keys(t).forEach(k => { t[k] = +t[k].toFixed(2); });
      return t;
    }
    // The savings moved on payday when this month was started (last month's money): the first of your own savings rows in
    // Marcus. One made days after the pay went in is this month's own saving instead; so is one with no save time (typed
    // in the sheet) that isn't the first thing in Marcus, other people's savings aside.
    const OPENING_DAYS = 3;
    function openingSavings(st, mySavings) {
      const rows = (st.marcus || []).filter(r => !isStartRow(r)).sort((a, b) => a.row - b.row);
      const row = rows.find(r => Number(r.amount) > 0 && mySavings.test(spendKey(r.desc)));
      const pay = (st.checking || []).find(isPayRow), timed = row && row.clientTs && pay && pay.clientTs;
      if (!row || (timed ? row.clientTs - pay.clientTs > OPENING_DAYS * 86400000 : rows.slice(0, rows.indexOf(row)).some(r => !(Number(r.amount) > 0 && /\bsavings\b/.test(spendKey(r.desc)))))) return 0;
      return +Number(row.amount).toFixed(2);
    }
    // Payday is the 30th (the last day in February), or the Friday before when that falls on a weekend.
    function paydayIn(year, month) {
      const d = new Date(year, month, Math.min(30, new Date(year, month + 1, 0).getDate()));
      const dow = d.getDay();
      if (dow === 6) d.setDate(d.getDate() - 1);
      if (dow === 0) d.setDate(d.getDate() - 2);
      return d;
    }
    // The next payday on or after `today` (local time), and the whole days until it (0 on payday itself).
    function nextPayday(today) {
      const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      let p = paydayIn(t.getFullYear(), t.getMonth());
      if (p < t) p = paydayIn(t.getFullYear(), t.getMonth() + 1);
      return { date: p, days: Math.round((p - t) / 86400000) };
    }
    // One category against last month: up or down by how much, the same (within 50p), or new this month.
    function compareSpend(now, before) {
      if (!(before > 0.005)) return { kind: 'new' };
      const diff = +(now - before).toFixed(2);
      if (Math.abs(diff) < 0.5) return { kind: 'same' };
      return { kind: diff > 0 ? 'up' : 'down', diff: Math.abs(diff) };
    }
    // </spending-core>

    let spendOpenCat = null;
    function loadSpendOverrides() {
      const o = lsJson(SPEND_OVERRIDES_KEY);
      return o && typeof o === 'object' ? o : {};
    }
    // The sheet's backend keeps your choices so every device agrees; this device keeps a copy so the view
    // still works offline. The server's copy wins whenever it is fetched.
    function storeSpendOverrides(map) { lsSet(SPEND_OVERRIDES_KEY, JSON.stringify(map || {})); }
    // Any reply carrying the whole map (a fetch, or the reply to a change made here) counts as fresh. The sheet is
    // only redrawn when the choices really changed, so an open Spending sheet doesn't flicker for nothing.
    const sameChoices = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]);
    function applyCategoryChoices(reply) {
      if (!reply || !reply.choices) return;
      categoriesFetchedAt = Date.now();
      if (sameChoices(reply.choices, loadSpendOverrides())) return;
      storeSpendOverrides(reply.choices);
      if (!document.getElementById('spendModal').classList.contains('hidden')) renderSpend();
    }
    // Requests go one at a time, so opening Spending asks the server for the choices made on other devices at most
    // once every CATEGORIES_FRESH_MS; in between it uses this device's copy (a change made here is sent at once).
    // A failed or empty reply leaves the next open to ask again.
    const CATEGORIES_FRESH_MS = 10 * 60 * 1000;
    let categoriesFetchedAt = 0;
    function refreshCategoryChoices() {
      if (Date.now() - categoriesFetchedAt < CATEGORIES_FRESH_MS) return;
      categoriesFetchedAt = Date.now();   // asked: a second open meanwhile doesn't ask again
      apiCall('getCategoryChoices')
        .then(reply => { if (!reply || !reply.choices) categoriesFetchedAt = 0; applyCategoryChoices(reply); })
        .catch(() => { categoriesFetchedAt = 0; });   // quiet: the saved copy is already showing
    }
    function setSpendCategory(key, cat) {
      const o = loadSpendOverrides();
      if (SPEND_CATEGORIES.indexOf(cat) === -1) { delete o[key]; cat = ''; } else o[key] = cat;
      storeSpendOverrides(o);
      renderSpend();
      apiCall('setCategoryChoice', { merchant: key, category: cat })
        .then(applyCategoryChoices)
        .catch(err => {
          console.error('category save error:', err);
          categoriesFetchedAt = 0;   // so the next open fetches the server's copy, as the message says
          showToast("Couldn't save that category change. It will revert when you next open Spending.", { kind: 'error' });
        });
    }
    function toggleSpendCat(cat) { spendOpenCat = spendOpenCat === cat ? null : cat; renderSpend(); }
    // Wide enough for six month bars with full amounts (the same 640px line as Tailwind's sm:, where the box stops
    // being a bottom sheet). Folding or unfolding with Spending open redraws it.
    const SPEND_WIDE_MQ = window.matchMedia('(min-width: 640px)');
    if (SPEND_WIDE_MQ.addEventListener) SPEND_WIDE_MQ.addEventListener('change', () => {
      if (!document.getElementById('spendModal').classList.contains('hidden')) renderSpend();
    });
    function openSpendModal() {
      closeMenu();
      spendOpenCat = null;
      if (spendTab === 'year') loadYear();   // first, so the view drawn says it is getting your months
      renderSpend();
      document.getElementById('spendModal').classList.remove('hidden');
      focusSheet('spendModal');
      refreshCategoryChoices();
    }
    function closeSpendModal() { document.getElementById('spendModal').classList.add('hidden'); }

    // Month tabs are named like "October Payday 2026".
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    // A month name -> a sortable number (year * 12 + month), or 0 if the name doesn't follow that pattern.
    function monthSortValue(name) {
      const i = MONTHS.findIndex(m => String(name).toLowerCase().startsWith(m.toLowerCase()));
      const y = String(name).match(/\b(20\d{2})\b/);
      return i === -1 || !y ? 0 : Number(y[1]) * 12 + i;
    }
    const newestFirst = (a, b) => monthSortValue(b) - monthSortValue(a);
    // "November" (or "Nov" when short) for a tab named "November Payday 2026"; another name as it is (its first word when short).
    function monthLabel(name, short) {
      const word = String(name).split(' ')[0];
      if (!monthSortValue(name)) return short ? word : String(name);
      return short ? word.slice(0, 3) : word;
    }
    // The newest month: by name, whatever order the sheet's tabs are in (without names that say, the first tab).
    const newestMonth = months => months.slice().sort(newestFirst)[0];
    // Totals for the month on screen and the months before it, newest first, as far back as there is a figure to show
    // (see spendFor): a gap ends the list, so the bars never skip a month. The one on screen is always shown.
    function spendMonthTotals(overrides, field) {
      const names = [...new Set((state.availableMonths || []).concat(activeMonth))].sort(newestFirst);
      const out = [];
      for (const name of names.slice(Math.max(0, names.indexOf(activeMonth)))) {
        const r = spendFor(name, overrides, { field, totalsOnly: true, guess: name === activeMonth });
        if (!r) break;
        out.push({ name, total: r.sum[field] });
      }
      return out;
    }

    // The month before the one on screen: by name when the names say so ("October Payday 2026"), otherwise the next
    // tab along (the sheet keeps the newest first).
    function monthBefore(name) {
      const months = state.availableMonths || [];
      const v = monthSortValue(name);
      const older = v ? months.filter(m => monthSortValue(m) && monthSortValue(m) < v).sort(newestFirst) : [];
      if (older.length) return older[0];
      // A month with a date and nothing older has no month before it: the tab order is no guide (the sheet's tabs
      // aren't always newest first), and would hand back a newer month.
      if (v) return null;
      const i = months.indexOf(name);
      return i > -1 && i + 1 < months.length ? months[i + 1] : null;
    }
    function previousMonthName() { return monthBefore(activeMonth); }
    // A month's figures from this device, quietly fetched (once a session) when they aren't here, and the Spending
    // details redrawn when they arrive. Kept in memory for the session too (fetchedMonths), so clearing old copies
    // from the device (pruneLocalMonths) can't leave a month just fetched unseen.
    const monthsAsked = new Set();
    const fetchedMonths = new Map();
    function askForMonth(name) {
      if (monthsAsked.has(name) || !hasValidToken()) return;   // not before sign-in, when it could only fail
      monthsAsked.add(name);
      apiCall('getCachedSheetState', { sheetName: name, forceRefresh: false })
        .then(s => {
          if (!usableMonth(s) || s.activeMonth !== name) return;   // the sheet sent another month (or none)
          fetchedMonths.set(name, numberRows(s));
          savePhoneCache(name, s, false);
          if (!document.getElementById('spendModal').classList.contains('hidden')) renderSpend();
          renderActSpend();   // its carried-over owed rows are now known there too
        })
        .catch(() => {});
    }
    // A finished month's saved Year summary as summariseSpend's reply. Only the totals are read from it: `merchants` is
    // always empty. Its `cats` ({ category: [charged, share] }) is the packing monthSummary makes: keep the two in step.
    function yearSum(s) {
      return {
        charged: s.charged, share: s.share, paidBack: s.paidBack,
        categories: Object.keys(s.cats).map(cat => ({ cat, charged: s.cats[cat][0], share: s.cats[cat][1], merchants: [] })).sort((a, b) => b.charged - a.charged),
      };
    }
    // A month's figures as this device has them (the one on screen, its saved copy, or one fetched this session), or null.
    const monthCopy = m => m === activeMonth ? state : savedMonth(m) || fetchedMonths.get(m) || null;
    // The one way to get a month's card spending: { sum, exact }, or null when there is nothing to show. A month's Mine
    // figure needs the month before it (owed rows carried over were counted there), so it is exact when that month is
    // known (the live month, this device's copy, or one fetched this session) or there is none. The Total figures
    // (field 'charged') never depend on it. Options:
    //   ask:        quietly fetch what is missing (the month on screen and the one before it);
    //   field:      the figure the caller reads ('charged' needs no month before);
    //   totalsOnly: the caller reads only totals, so a finished month's Year summary (made from fresh figures with its
    //               month before) may stand in. Never where categories are shown: its category choices are as of when it was sent;
    //   guess:      give the figure even when it is not exact (carried-over rows counted twice), with exact false.
    function spendFor(name, overrides, { ask, field, totalsOnly, guess } = {}) {
      const st = monthCopy(name), before = monthBefore(name), prev = before && monthCopy(before);
      const counted = new Map();   // (see nationwideMoney)
      if (st && (field === 'charged' || !before || prev)) return { sum: summariseSpend(st, overrides, prev, counted), exact: true, counted };
      const row = totalsOnly && name !== activeMonth && yearRows && yearRows.find(r => r.month === name);
      if (row) return { sum: yearSum(row.summary), exact: true };
      if (ask) askForMonth(st ? before : name);
      return st && guess ? { sum: summariseSpend(st, overrides, null), exact: false } : null;
    }

    // Against last month, in plain words (green is kept for the spending bars and what you've picked).
    function spendChangeHtml(now, before, monthLabel) {
      const c = compareSpend(now, before);
      if (c.kind === 'new') return ' · New';
      if (c.kind === 'same') return ' · Same as ' + esc(monthLabel);
      return ' · ' + (c.kind === 'up' ? '▲ ' : '▼ ') + fmtGBP(c.diff) + ' vs ' + esc(monthLabel);
    }

    // Mine (your share: each card spend less what others paid back for it) or Total (the cards as charged). One choice
    // for Spending and the Activity tab, kept on this device (a preference: Sign out keeps it).
    let spendView = lsGet(SPEND_VIEW_KEY) === 'total' ? 'total' : 'mine';
    function setSpendView(v) {
      spendView = v === 'total' ? 'total' : 'mine';
      lsSet(SPEND_VIEW_KEY, spendView);
      renderSpend();
      renderTransactions();   // the Activity tab's summary, and its list (a category chip may have gone)
    }
    // Which figure the summaries show: summariseSpend gives both.
    const spendField = () => spendView === 'mine' ? 'share' : 'charged';

    // ---- Month summaries for the Year view ----
    // A finished month in a few figures, kept by the backend (one row per month on a hidden "_Year" tab): card spending
    // as charged and your share by category, what was paid back, "Saved" (yours: your own savings rows in Marcus, from
    // the config's words, or null without them; total: the raw change in Marcus over the month, interest and money
    // taken out included) and Money Left at the end. `prev` is the month before (see paybacksByShop).
    // Then the Nationwide figures (see nationwideMoney) and `opened`, the payday savings that belong to the month before
    // (see openingSavings, savedFor); all null when the config's words aren't known.
    // `cats` is { category: [charged, share] }; yearSum (above) unpacks it: keep the two in step.
    let MY_SAVINGS = null, TO_SAVINGS = null;
    const knowsSavingsWords = () => !!(MY_SAVINGS && TO_SAVINGS);
    // Your own savings in a month's Marcus: all of it, and the part moved on the payday that started the month.
    const ownSavings = st => ({ savedMine: MY_SAVINGS ? sumAmounts((st.marcus || []).filter(r => Number(r.amount) > 0 && MY_SAVINGS.test(spendKey(r.desc)))) : null,
      opened: MY_SAVINGS ? openingSavings(st, MY_SAVINGS) : null });
    function monthSummary(st, prev, overrides) {
      const counted = new Map(), sum = summariseSpend(st, overrides, prev, counted);
      const cats = {};
      sum.categories.forEach(c => { cats[c.cat] = [c.charged, c.share]; });
      const marcus = (st.marcus || []).filter(r => !isStartRow(r));
      return {
        charged: sum.charged, share: sum.share, paidBack: sum.paidBack, cats,
        ...ownSavings(st),
        savedTotal: sumAmounts(marcus),
        left: sheetFigures(st, new Set()).eomSavingsJ,
        ...(knowsSavingsWords() ? nationwideMoney(st, counted, TO_SAVINGS) : NO_NATIONWIDE),
      };
    }
    // A month's figures: this device's copy, or (`fresh`, or none here) fetched from the sheet. A fetched month isn't
    // kept on the device: the Year view may fetch many old months, and only the newest few are kept (KEEP_MONTHS).
    function monthStateFor(name, fresh) {
      const st = !fresh && savedMonth(name);
      if (st) return Promise.resolve(st);
      return apiCall('getCachedSheetState', { sheetName: name, forceRefresh: false }).then(s => {
        if (!s || s.activeMonth !== name) throw new Error('The sheet sent another month.');   // that tab is gone or renamed
        return s;
      });
    }
    // Your category choices, fetched (the server's copy wins), or this device's copy if they can't be.
    const freshCategoryChoices = () => apiCall('getCategoryChoices').then(r => { applyCategoryChoices(r); return loadSpendOverrides(); }).catch(() => loadSpendOverrides());
    // Sends a finished month's summary, worked out from the sheet's own figures, not this device's copies (which may
    // hold spends not yet sent, or be out of date): the month and the month before it (for its carried-over owed rows),
    // fetched, and your category choices (fetched unless given). Quietly: if a month can't be had, nothing is sent, and
    // the Year view makes it when it finds it missing. Resolves to whether it was saved; a saved one is also put into
    // the Year view's copy, so a month just finished shows there at once.
    function sendMonthSummary(name, overrides) {
      const before = monthBefore(name);
      let summary;
      return Promise.all([monthStateFor(name, true), before ? monthStateFor(before, true) : null, overrides || freshCategoryChoices()])
        .then(([st, prev, ov]) => { summary = monthSummary(st, prev, ov); return apiCall('saveMonthSummary', { sheetName: name, summary }); })
        .then(() => { keepYearRow(name, summary); return true; })
        .catch(err => { console.error('month summary not sent:', err); return false; });
    }

    // ---- Year view (the Spending sheet's "Year" side): one bar per finished month, from the summaries the backend
    // keeps (see sendMonthSummary). Finished months without one are worked out and sent once; a finished month whose
    // fresh figures differ from its summary is sent again when it's opened (it was edited since).
    const YEAR_CACHE_KEY = 'pf_year';          // the summaries last fetched, so the Year view shows at once (and offline)
    const YEAR_FILL_MAX = 24;                  // at most this many missing months are worked out in one go
    const YEAR_FIGURES = ['charged', 'share', 'paidBack', 'savedMine', 'savedTotal', 'left'];
    const NO_NATIONWIDE = { pay: null, moneyIn: null, moneyOut: null, opened: null };   // as in a summary made before these were kept (it is made again: see fillYear)
    const YEAR_NEWER = Object.keys(NO_NATIONWIDE);
    const MUTED = 'text-slate-500 dark:text-slate-400', STRONG = 'text-slate-900 dark:text-white';
    const NARROW_MQ = window.matchMedia('(max-width: 379px)');   // single-letter month names under the bars
    let spendTab = 'month';                    // 'month' or 'year'
    let yearRows = null;                       // [{ month, summary }] from the backend (or this device's copy); null: none yet
    let yearAsked = false, yearLoading = false, yearLoaded = false, yearFilling = false, yearFailed = false;
    const yearSavedHere = new Map();           // month -> summary saved from this device this session (newer than any read on its way)
    const YEAR_RETRIES_MAX = 2;                // a month that failed is tried again on this many later opens of Year at most, so one that can never be filled isn't sent for on every open
    const yearFillTries = new Map();           // month -> how many times the fill has tried it this session
    let yearPeriod = 'last';                   // 'last' (the last 12 finished months) or a year, like '2026'
    let yearPickMonth = null, yearPickCat = null, yearTable = false;
    const yearResent = new Set();              // months sent again this session, so a mismatch can't repeat forever

    // One shared formatter each: building one per call (toLocaleString with options) was most of a big redraw's time.
    const NUM_WHOLE = new Intl.NumberFormat('en-GB');
    const NUM_PENCE = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // Pub mode (see togglePub): while it is on, every £ figure the page draws is this instead. Both formatters below are the
    // one place a £ figure is made for the screen (the sign stays, so a bill still reads as money going out).
    let pubOn = false;
    const PUB_MASK = '£•••';
    // A whole number for a table cell (no £ sign): dots in Pub mode.
    const fmtWhole = v => pubOn ? '•••' : NUM_WHOLE.format(Math.round(v) + 0);   // (+ 0: never "-0")
    const fmtGBP0 = n => { const v = Math.round(n); return (v < 0 ? '−' : '') + (pubOn ? PUB_MASK : '£' + NUM_WHOLE.format(Math.abs(v))); };
    const monthYear = name => monthSortValue(name) ? Math.floor(monthSortValue(name) / 12) : 0;
    // "November 2026" from "November Payday 2026" (or the name as it is).
    const monthTitle = name => monthYear(name) ? monthLabel(name) + ' ' + monthYear(name) : String(name);
    // A category's amount in a month's summary: yours (mine) or as charged.
    const catAmt = (r, c, mine) => r.summary.cats[c] ? r.summary.cats[c][mine ? 1 : 0] : 0;

    // A saved summary as the Year view uses it, or null if it isn't one (a damaged copy on this device, say).
    function cleanYearRow(r) {
      if (!r || typeof r.month !== 'string' || !r.summary || typeof r.summary !== 'object') return null;
      const s = r.summary, out = { cats: {} };
      for (const k of YEAR_FIGURES) {
        const v = s[k];
        if (v === null && k === 'savedMine') out[k] = null;
        else if (typeof v === 'number' && isFinite(v)) out[k] = v;
        else return null;
      }
      for (const k of YEAR_NEWER) out[k] = typeof s[k] === 'number' && isFinite(s[k]) ? s[k] : null;
      Object.keys(s.cats && typeof s.cats === 'object' ? s.cats : {}).forEach(c => {
        const p = s.cats[c];
        if (SPEND_CATEGORIES.indexOf(c) !== -1 && Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && isFinite(v))) out.cats[c] = [p[0], p[1]];
      });
      return { month: r.month, summary: out };
    }
    // null (nothing to show yet) stays null; anything else becomes the list of good rows.
    function setYearRows(rows, keep) {
      yearRows = rows == null ? null : (Array.isArray(rows) ? rows : []).map(cleanYearRow).filter(Boolean);
      if (keep && yearRows) lsSet(YEAR_CACHE_KEY, JSON.stringify(yearRows));
    }
    // A month's summary just saved: into the Year view's copy (replacing an older one), once the copy exists.
    function keepYearRow(name, summary) {
      yearSavedHere.set(name, summary);
      if (!yearRows) return;
      setYearRows(yearRows.filter(r => r.month !== name).concat([{ month: name, summary }]), true);
      if (spendTab === 'year') renderSpend();
    }
    // Two summaries are the same when every figure matches to the penny.
    function sameSummary(a, b) {
      if (!a || !b) return false;
      const same = (x, y) => (x === null || y === null) ? x === y : Math.abs(x - y) < 0.005;
      if (!YEAR_FIGURES.concat(YEAR_NEWER).every(k => same(a[k], b[k]))) return false;
      const ca = a.cats || {}, cb = b.cats || {};
      return [...new Set(Object.keys(ca).concat(Object.keys(cb)))].every(c => ca[c] && cb[c] && same(ca[c][0], cb[c][0]) && same(ca[c][1], cb[c][1]));
    }
    // Every month in the sheet but the newest (the one still going), newest first: only tabs named with a month and a
    // year ("November Payday 2026"), as only those can be put in order.
    function finishedMonths() {
      const months = (state.availableMonths || []).filter(m => monthSortValue(m)).sort(newestFirst);
      return months.slice(1);
    }
    function setSpendTab(t) {
      spendTab = t === 'year' ? 'year' : 'month';
      yearPickMonth = yearPickCat = null;
      if (spendTab === 'year') loadYear();   // first, so the view drawn says it is getting your months
      renderSpend();
    }
    // Asked once a session (this device's copy shows meanwhile), when Year is tapped or Spending opens on it: never
    // from a redraw, so a read that fails can't set off another. A failed one is tried again on the next open.
    function loadYear() {
      if (yearAsked) {
        // The read worked but a fill of a missing month failed: opening Year again is the promised retry.
        if (yearLoaded && !yearFilling) fillYear(true);
        return;
      }
      yearAsked = yearLoading = true;
      yearFailed = false;
      apiCall('getYearSummaries').then(r => {
        const rows = (r && Array.isArray(r.months) ? r.months : []).filter(x => !(x && yearSavedHere.has(x.month)));
        setYearRows(rows.concat([...yearSavedHere].map(([month, summary]) => ({ month, summary }))), true);
        yearLoading = false;
        yearLoaded = true;
        fillYear();
        checkMonthSummary();
        if (spendTab === 'year') renderSpend();
      }).catch(() => {
        yearAsked = yearLoading = false;
        yearFailed = true;
        if (spendTab === 'year' && !document.getElementById('spendModal').classList.contains('hidden')) renderSpend();
      });
    }
    // Finished months the backend has no summary for (from before summaries were kept, or one that didn't arrive), or only
    // one without the Nationwide figures (which need the config's words to be known):
    // worked out and sent one at a time, oldest first (each lands in the view as it is saved). Once the summaries have
    // been read; tried again when the month list changes (applyServerState), but each month once a session.
    // True if a fill was started. `retry` (opening Year again) also takes months that failed, up to YEAR_RETRIES_MAX more times each.
    function fillYear(retry = false) {
      if (yearFilling || !yearLoaded || !yearRows) return false;
      const have = new Set(yearRows.filter(r => r.summary.pay !== null || !knowsSavingsWords()).map(r => r.month));
      const missing = finishedMonths().filter(m => !have.has(m) && (yearFillTries.get(m) || 0) < (retry ? 1 + YEAR_RETRIES_MAX : 1)).slice(0, YEAR_FILL_MAX).reverse();
      missing.forEach(m => yearFillTries.set(m, (yearFillTries.get(m) || 0) + 1));
      if (!missing.length) return false;
      yearFilling = true;
      freshCategoryChoices()
        .then(ov => missing.reduce((p, m) => p.then(() => sendMonthSummary(m, ov)).catch(() => {}), Promise.resolve()))   // (one month failing doesn't stop the rest)
        .catch(() => {})   // (a failed month is tried again by a later open of Year, within the cap)
        .then(() => { yearFilling = false; if (spendTab === 'year') renderSpend(); });
      return true;
    }
    // A finished month opened with fresh figures: if its summary differs (it was edited since), send it again, once a
    // session. Needs last month on this device; without it the comparison isn't fair, so it waits.
    function checkMonthSummary() {
      if (!yearRows || state.loading || yearResent.has(activeMonth) || finishedMonths().indexOf(activeMonth) === -1) return;
      const stored = yearRows.find(r => r.month === activeMonth);
      if (!stored) return;   // a missing one is the Year view's to fill
      if (!MY_SAVINGS || (stored.summary.pay !== null && !TO_SAVINGS)) return;   // it would lose figures that need the config's words
      const before = monthBefore(activeMonth), prev = before ? savedMonth(before) : null;
      if (before && !prev) return;
      if (sameSummary(monthSummary(state, prev, loadSpendOverrides()), stored.summary)) return;
      const month = activeMonth;
      yearResent.add(month);
      sendMonthSummary(month);   // once a session, sent or not (a month the backend keeps refusing can't repeat)
    }

    // The summaries for the chosen period, oldest first, of months still in the sheet.
    function yearRowsInSheet() {
      const order = finishedMonths().reverse();
      return (yearRows || []).filter(r => order.indexOf(r.month) !== -1).sort((a, b) => order.indexOf(a.month) - order.indexOf(b.month));
    }
    // What you saved out of a month: your own savings during it, plus what you moved on the payday that ended it, which is
    // the first thing in the next month's tab. Null when that isn't known (the next month was deleted, say). The month
    // still going is asked for if this device hasn't it, once (askForMonth), and drawn when it comes; a finished one only
    // with `ask` (in the Year view fillYear makes its summary).
    function savedFor(month, { savedMine, opened }, ask) {
      const next = (state.availableMonths || []).find(m => monthSortValue(m) === monthSortValue(month) + 1);
      if (!next || savedMine === null || opened === null) return null;
      const row = next !== activeMonth && (yearRows || []).find(x => x.month === next && x.summary.opened !== null);
      let moved = row ? row.summary.opened : null;
      if (!row && MY_SAVINGS && !(next === activeMonth && state.loading)) {   // on screen, or the month still going (it has no summary)
        const st = monthCopy(next);
        if (st) moved = openingSavings(st, MY_SAVINGS); else if (ask || finishedMonths().indexOf(next) === -1) askForMonth(next);
      }
      return moved === null ? null : +(savedMine - opened + moved).toFixed(2);
    }
    // A month in the Year view's three parts (yours); all but the cards null while its Nationwide figures or what was
    // saved aren't known (part of a bar would look like the whole of it). `kept` is what is not explained by them: money
    // left in Nationwide, or (minus) money that was already there.
    function monthParts({ summary: s, saved }) {
      if (s.pay === null || saved === null) return { saved: null, cards: s.share, bills: null, pay: null, moneyIn: null, kept: 0 };
      return { saved, cards: s.share, bills: s.moneyOut, pay: s.pay, moneyIn: s.moneyIn, kept: +(s.pay + s.moneyIn - saved - s.share - s.moneyOut).toFixed(2) };
    }
    // The years to choose from (only when there are months in more than one).
    function yearPeriods(inSheet) {
      const years = [...new Set(inSheet.map(r => monthYear(r.month)).filter(Boolean).map(String))].sort().reverse();
      return years.length > 1 ? years : [];
    }
    function setYearPeriod(v) { yearPeriod = v === 'last' || /^\d{4}$/.test(v) ? v : 'last'; yearPickMonth = yearPickCat = null; renderSpend(); }
    function pickYearMonth(m) { yearPickMonth = yearPickMonth === m ? null : m; yearPickCat = null; renderSpend(); }
    function pickYearCat(c) {
      yearPickCat = yearPickCat === c ? null : c;
      yearPickMonth = null;
      renderSpend();
      if (yearPickCat) { const ch = document.getElementById('yearChart'); if (ch && ch.scrollIntoView) ch.scrollIntoView({ block: 'nearest', behavior: scrollMotion() }); }
    }
    function clearYearPick() { yearPickMonth = yearPickCat = null; renderSpend(); }
    function setYearTable(view) { yearTable = view === 'table'; renderSpend(); }
    // Chart | Table (a computer only), a small two-way switch like Mine | Total.
    const yearViewSwitch = () => '<div role="group" aria-label="Show as" class="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit text-xs font-semibold">'
      + [['chart', 'Chart'], ['table', 'Table']].map(([v, t]) => '<button type="button" data-action="setYearTable" data-arg="' + v + '" aria-pressed="' + (yearTable === (v === 'table')) + '" class="' + (yearTable === (v === 'table') ? SEG_ON : SEG_OFF) + '">' + t + '</button>').join('') + '</div>';

    // What stood out, worked out by rules from 3 months on (at most three, the first that apply): a category clearly up or
    // down lately (spent on in each of the last 3 months), a month far above a category's usual (a trip, say); then for
    // yours, the month you saved most, months nothing was saved, and the lowest month on cards; for the total, months
    // Marcus went down and the best month for money left. "Other" is left out: it is only what has no category yet.
    function yearNotes(rows, mine) {
      if (rows.length < 3) return [];
      const notes = [], named = SPEND_CATEGORIES.filter(c => c !== 'Other');
      const avg = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
      if (rows.length >= 5) {   // (at least two months to compare with)
        let best = null;
        named.forEach(c => {
          if (!rows.slice(-3).every(r => catAmt(r, c, mine) > 0)) return;
          const late = avg(rows.slice(-3).map(r => catAmt(r, c, mine))), early = avg(rows.slice(0, -3).map(r => catAmt(r, c, mine)));
          const diff = late - early;
          if (early > 0 && Math.abs(diff) >= 15 && Math.abs(diff) / early >= 0.2 && (!best || Math.abs(diff) > Math.abs(best.diff))) best = { c, late, early, diff };
        });
        if (best) notes.push([best.c + (best.diff > 0 ? ' is up' : ' is down'), 'Last 3 months ' + fmtGBP0(best.late) + ' a month, against ' + fmtGBP0(best.early) + ' before.']);
      }
      let big = null;
      named.forEach(c => {
        const list = rows.map(r => catAmt(r, c, mine)), median = list.slice().sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];
        list.forEach((v, i) => { if (v >= 150 && v >= 3 * Math.max(median, 1) && (!big || v > big.v)) big = { c, v, median, m: rows[i].month }; });
      });
      if (big) notes.push(['A big month for ' + big.c, monthTitle(big.m) + ': ' + fmtGBP0(big.v) + (big.median >= 1 ? ', against ' + fmtGBP0(big.median) + ' in a usual month.' : '. Most months have little or none.')]);
      const pick = (list, f, better) => list.reduce((a, r) => better(f(r), f(a)) ? r : a, list[0]);
      const monthsOf = (list, f) => [list.map(r => monthLabel(r.month)).join(' and '), list.map(r => monthLabel(r.month) + ' ' + fmtGBP0(f(r))).join(', ') + '.'];
      if (mine) {
        const known = rows.filter(r => r.saved !== null), savedOf = r => r.saved;
        if (known.length) {
          const most = pick(known, savedOf, (a, b) => a > b), v = most.saved, pay = most.summary.pay;
          if (v > 0 && known.some(r => r.saved < v)) notes.push(['Most saved: ' + monthLabel(most.month), fmtGBP0(v) + (pay > 0 ? ', ' + Math.round(v / pay * 100) + '% of your pay.' : '.')]);
          const none = known.filter(r => r.saved <= 0);
          if (none.length && none.length <= 2) { const [names, amounts] = monthsOf(none, savedOf); notes.push(['Nothing saved in ' + names, amounts]); }
        }
        const share = r => r.summary.share, low = pick(rows, share, (a, b) => a < b), under = avg(rows.map(share)) - share(low);
        if (under >= 15) notes.push(['Cards were lowest in ' + monthLabel(low.month), fmtGBP0(share(low)) + ', ' + fmtGBP0(under) + ' under your average.']);
      } else {
        const down = rows.filter(r => r.summary.savedTotal < 0), left = r => r.summary.left, best = pick(rows, left, (a, b) => a > b);
        if (down.length && down.length <= 2) { const [names, amounts] = monthsOf(down, r => r.summary.savedTotal); notes.push(['Marcus went down in ' + names, amounts]); }
        if (left(best) > 0) notes.push(['Best month: ' + monthLabel(best.month), fmtGBP0(left(best)) + ' left at payday.']);
      }
      return notes.slice(0, 3);
    }

    function renderYear(k) {
      const mine = k === 'share';
      const inSheet = yearRowsInSheet(), periods = yearPeriods(inSheet);
      if (yearPeriod !== 'last' && periods.indexOf(yearPeriod) === -1) yearPeriod = 'last';   // that year has gone
      const rows = (yearPeriod === 'last' ? inSheet.slice(-12) : inSheet.filter(r => String(monthYear(r.month)) === yearPeriod))
        .map(r => ({ ...r, saved: savedFor(r.month, r.summary) }));   // worked out once for the whole view
      const n = rows.length, wide = WIDE_SCREEN_MQ.matches;
      if (yearPickMonth && !rows.some(r => r.month === yearPickMonth)) yearPickMonth = null;
      const totals = SPEND_CATEGORIES.map(c => ({ c, v: rows.reduce((a, r) => a + catAmt(r, c, mine), 0), any: rows.some(r => r.summary.cats[c]) }))
        .filter(x => x.any).sort((a, b) => b.v - a.v);
      if (yearPickCat && !totals.some(x => x.c === yearPickCat)) yearPickCat = null;

      // The period (a choice once there is more than one year; plain words otherwise) and, on a wide screen, Chart | Table.
      let html = '<div class="flex items-center justify-between gap-2">';
      if (periods.length) {
        html += '<label class="relative flex items-center"><span class="sr-only">Period</span><select data-change="setYearPeriod" class="' + SELECT_BOX + ' text-xs">'
          + ['last'].concat(periods).map(p => '<option value="' + p + '"' + (p === yearPeriod ? ' selected' : '') + '>' + (p === 'last' ? 'Last 12 months' : p) + '</option>').join('') + '</select>' + SELECT_ARROW + '</label>';
      } else if (n) {
        html += '<div class="text-xs font-semibold ' + MUTED + '">' + (n < 12 ? 'Since ' + esc(monthTitle(rows[0].month)) : esc(monthTitle(rows[0].month)) + ' to ' + esc(monthTitle(rows[n - 1].month))) + '</div>';
      } else html += '<div></div>';
      html += (n && WIDE_SCREEN_MQ.matches ? yearViewSwitch() : '') + '</div>';
      if (!n) {
        const words = yearLoading || yearFilling ? 'Getting your months…'
          : yearFailed || (yearRows !== null && finishedMonths().length) ? "Couldn't get your months just now. Open Year again to try again."
          : yearRows === null ? 'Getting your months…' : 'Your year starts once a month has finished: each one joins when you start the next.';
        return html + '<p class="text-sm ' + MUTED + '">' + words + '</p>';
      }
      html += yearFiguresHtml(rows, mine);
      if (WIDE_SCREEN_MQ.matches && yearTable) return html + yearTableHtml(rows, totals, mine);
      html += yearChartHtml(rows, mine, wide);
      // Below the chart: what stood out and the categories (side by side on a wide screen).
      const notes = yearNotes(rows, mine);
      html += wide ? '<div class="grid grid-cols-2 gap-6 items-start">' : '';
      if (notes.length) {
        html += '<div><div class="text-sm font-semibold ' + MUTED + '">What stood out</div>' + notes.map(([t, b]) =>
          '<div class="my-1.5 pl-3 py-1 border-l-[3px] border-slate-300 dark:border-slate-600"><div class="text-sm font-semibold ' + STRONG + '">' + esc(t) + '</div><div class="text-xs ' + MUTED + '">' + esc(b) + '</div></div>').join('') + '</div>';
      } else if (n < 3) {
        html += '<p class="text-xs ' + MUTED + '">Each month joins when you start the next one. Notes start at 3 months.</p>';
      }
      html += yearCatsHtml(rows, totals);
      return html + (wide ? '</div>' : '');
    }
    // Yours: what you saved (of the months it is known for). The total: three figures (charged, Marcus, left at payday) and what was paid back.
    function yearFiguresHtml(rows, mine) {
      const n = rows.length, sum = (list, f) => list.reduce((a, r) => a + f(r), 0);
      if (mine) {
        const known = rows.filter(r => r.saved !== null), saved = sum(known, r => r.saved), pay = sum(known, r => r.summary.pay);
        const small = !known.length ? (yearLoading || yearFilling || state.loading ? 'Getting your months…' : 'Not worked out yet')
          : fmtGBP0(saved / known.length) + ' a month' + (pay > 0 ? ' · ' + Math.round(saved / pay * 100) + '% of your pay' : '');
        return bigFigure('You saved', known.length ? fmtGBP0(saved) : '£—', small);
      }
      const fig = (label, big, small) => '<div class="min-w-0 px-2"><div class="text-xs ' + MUTED + ' whitespace-nowrap">' + label + '</div>'
        + '<div class="text-lg font-semibold tabular-nums ' + STRONG + ' whitespace-nowrap">' + big + '</div><div class="text-xs ' + MUTED + ' tabular-nums whitespace-nowrap">' + small + '</div></div>';
      return '<div><div class="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-700 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl py-2.5 px-1">'
        + fig('Charged', fmtGBP0(sum(rows, r => r.summary.charged)), fmtGBP0(sum(rows, r => r.summary.charged) / n) + ' a month')
        + fig('Saved', fmtGBP0(sum(rows, r => r.summary.savedTotal)), 'Marcus in all')
        + fig('Left at payday', fmtGBP0(sum(rows, r => r.summary.left) / n), 'on average') + '</div>'
        + '<div class="mt-1.5 text-xs ' + MUTED + ' tabular-nums">Includes ' + fmtGBP0(sum(rows, r => r.summary.paidBack)) + ' paid back to you</div></div>';
    }
    // Yours, with no category picked: each month's money in one bar, split into its three parts, and the figures of the
    // month picked (the latest until one is) beside it on a wide screen, below it otherwise.
    function yearMoneyHtml(rows, wide) {
      const h = wide ? 180 : 146, parts = new Map(rows.map(r => [r, monthParts(r)]));
      const r = rows.find(x => x.month === yearPickMonth) || rows[rows.length - 1], p = parts.get(r);
      const up = v => Math.max(0, v || 0), max = Math.max(1, ...[...parts.values()].map(x => up(x.saved) + up(x.cards) + up(x.bills)));
      const words = v => v === null ? '—' : fmtGBP0(v);
      const bars = yearBarsHtml(rows, h, x => {
        const on = x === r, q = parts.get(x);
        return { on, label: 'saved ' + words(q.saved) + ', cards ' + words(q.cards) + ', mortgage and bills ' + words(q.bills),
          bar: '<span class="flex flex-col gap-0.5 w-[72%] max-w-[34px] rounded-t-md rounded-b-sm overflow-hidden' + (on ? '' : ' opacity-50') + '">'
            + ['bills', 'cards', 'saved'].filter(k => up(q[k]) > 0).map(k => '<span class="block ' + MONEY_PARTS[k][1] + '" style="height:' + Math.max(1, Math.round(up(q[k]) / max * (h - 4))) + 'px"></span>').join('') + '</span>' };
      });
      const line = (k, label, v) => '<div class="flex items-center justify-between gap-2 py-0.5"><span class="min-w-0 inline-flex items-center gap-1.5">' + (k ? partDot(k) : '') + '<span class="truncate">' + label + '</span></span>'
        + '<span class="shrink-0 whitespace-nowrap text-sm tabular-nums ' + (k ? 'font-semibold ' : '') + STRONG + '">' + words(v) + '</span></div>';
      // The payday that ended the month: December's tab runs from 30 November to 30 December, when January's is started.
      const at = monthSortValue(r.month), payday = paydayIn(Math.floor(at / 12), at % 12).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      const rule = '<div class="my-1 border-t border-slate-200 dark:border-slate-700"></div>';
      const card = '<div class="' + (wide ? '' : 'mt-2.5 ') + 'bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs ' + MUTED + '" id="yearMonthCard"><div class="text-sm font-semibold ' + STRONG + '">' + esc(monthTitle(r.month)) + '</div>'
        + line('', 'Pay', p.pay) + line('', 'Other money in', p.moneyIn) + (p.kept <= -1 ? line('', 'Already in Nationwide', -p.kept) : '') + rule
        + line('saved', p.saved === null || r.summary.savedMine - r.summary.opened > 0 ? 'Saved' : 'Saved on payday, ' + payday, p.saved) + line('cards', 'Cards, your share', p.cards) + line('bills', 'Mortgage and bills', p.bills)
        + (p.kept >= 1 ? line('', 'Kept in Nationwide', p.kept) : '') + '</div>';
      return '<div id="yearChart"' + (wide ? ' class="grid grid-cols-2 gap-6 items-end"' : '') + '><div class="min-w-0"><div class="text-sm font-semibold ' + MUTED + '">Where your money went</div>'
        + '<div class="mt-1.5 mb-2.5 flex items-center gap-3 text-xs ' + MUTED + '">' + ['saved', 'cards', 'bills'].map(k => '<span class="inline-flex items-center gap-1.5 whitespace-nowrap">' + partDot(k) + MONEY_PARTS[k][0] + '</span>').join('') + '</div>'
        + bars + '</div>' + card + '</div>';
    }
    // The row of bars both charts share: a button per month (`draw(row)` gives its { bar, label, on }), then in the first
    // year a flat slot for each month to come. Single-letter month names on a narrow phone.
    function yearBarsHtml(rows, h, draw) {
      const short = t => NARROW_MQ.matches ? t.charAt(0) : t;
      const first = monthSortValue(rows[0].month), last = monthSortValue(rows[rows.length - 1].month);
      const slots = yearPeriod === 'last' && last ? Math.max(0, 11 - (last - first)) : 0;   // (from the first month to the last: one deleted between them is no reason for a slot more)
      const area = '<span class="w-full flex items-end justify-center" style="height:' + h + 'px">';
      return '<div class="flex items-end gap-0.5">' + rows.map(r => {
        const { bar, label, on } = draw(r);
        return '<button type="button" data-action="pickYearMonth" data-arg="' + esc(r.month) + '" aria-pressed="' + on + '" aria-label="' + esc(monthTitle(r.month)) + ' ' + label + '" class="flex-1 min-w-0 flex flex-col items-center gap-1">'
          + area + bar + '</span><span class="text-[11px] ' + (on ? 'font-semibold ' + STRONG : MUTED) + '">' + esc(short(monthLabel(r.month, true))) + '</span></button>';
      }).join('') + Array.from({ length: slots }, (_, i) => '<div class="flex-1 min-w-0 flex flex-col items-center gap-1" aria-hidden="true">' + area + '<span class="block w-[72%] max-w-[34px] h-[3px] rounded-sm bg-slate-300 dark:bg-slate-700"></span></span>'
        + '<span class="text-[11px] ' + MUTED + ' opacity-60">' + short(MONTHS[(last + 1 + i) % 12].slice(0, 3)) + '</span></div>').join('') + '</div>';
    }
    // The chart: one bar per month (a picked category on its own scale; a picked month brighter, with its line below),
    // an average line, and in the first months flat slots for the months to come.
    function yearChartHtml(rows, mine, wide) {
      if (mine && !yearPickCat) return yearMoneyHtml(rows, wide);
      const n = rows.length, cat = yearPickCat, k = mine ? 'share' : 'charged';
      const amt = r => cat ? catAmt(r, cat, mine) : r.summary[k];
      const max = Math.max(1, ...rows.map(amt)) * 1.08, avg = rows.reduce((a, r) => a + amt(r), 0) / n;
      const h = wide ? 180 : 130;
      const clear = cat ? '<button type="button" data-action="clearYearPick" aria-label="Show every category" class="hit ml-2 font-semibold text-emerald-600 dark:text-emerald-400">' + esc(cat) + ' <span aria-hidden="true">✕</span></button>'
        : yearPickMonth ? '<button type="button" data-action="clearYearPick" aria-label="Show no month" class="hit ml-2 font-semibold text-emerald-600 dark:text-emerald-400">' + esc(monthLabel(yearPickMonth, true)) + ' <span aria-hidden="true">✕</span></button>' : '';
      let html = '<div id="yearChart"><div class="flex items-center justify-between gap-2 mb-2"><div class="text-sm font-semibold ' + MUTED + ' truncate">' + esc((cat || 'Charged') + ', month by month') + '</div>'
        + '<div class="text-xs ' + MUTED + ' whitespace-nowrap tabular-nums inline-flex items-center"><span class="inline-block w-3.5 border-t border-dashed border-slate-400 mr-1" aria-hidden="true"></span>avg ' + fmtGBP0(avg) + clear + '</div></div>'
        + '<div class="relative">' + yearBarsHtml(rows, h, r => {
          const v = amt(r), on = yearPickMonth === r.month, dim = yearPickMonth && !on;
          return { on, label: fmtGBP0(v), bar: '<span class="block w-[72%] max-w-[34px] rounded-t-md rounded-b-sm bg-emerald-500' + (dim ? ' opacity-30' : '') + '" style="height:' + Math.max(v > 0 ? 2 : 0, Math.round(Math.max(0, v) / max * h)) + 'px"></span>' };
        });
      html += (n >= 2 && avg > 0 ? '<div class="absolute inset-x-0 border-t border-dashed border-slate-400/70 pointer-events-none" style="top:' + Math.round(h - avg / max * h) + 'px"></div>' : '') + '</div>';
      // The total's picked month (yours has its own card, yearMoneyHtml: picking a month lets go of a category).
      const r = yearPickMonth && rows.find(x => x.month === yearPickMonth);
      if (r) {
        const most = Object.keys(r.summary.cats).filter(c => catAmt(r, c, mine) > 0).sort((a, b) => catAmt(r, b, mine) - catAmt(r, a, mine))[0];
        html += '<div class="mt-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs ' + MUTED + '">'
          + '<div class="flex justify-between gap-2"><span class="text-sm font-semibold ' + STRONG + '">' + esc(monthTitle(r.month)) + '</span><span class="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums ' + STRONG + '">' + fmtGBP0(r.summary[k]) + '</span></div>'
          + '<div class="tabular-nums truncate">Saved ' + fmtGBP0(r.summary.savedTotal) + ' · left ' + fmtGBP0(r.summary.left) + (most ? ' · most on ' + esc(most) + ' ' + fmtGBP0(catAmt(r, most, mine)) : '') + '</div></div>';
      }
      return html + '</div>';
    }
    // By category over the period, each with its share of the whole; tap one to see it in the chart.
    function yearCatsHtml(rows, totals) {
      const all = totals.reduce((a, x) => a + Math.max(0, x.v), 0);
      return '<div><div class="flex items-center justify-between gap-2"><div class="text-sm font-semibold ' + MUTED + '">Cards by category</div><div class="text-xs ' + MUTED + '">Tap one to see it in the chart</div></div><div class="divide-y divide-slate-100 dark:divide-slate-800/70">'
        + totals.map(x => {
          const on = yearPickCat === x.c, pct = all > 0 ? Math.round(Math.max(0, x.v) / all * 100) : 0;
          return '<button type="button" data-action="pickYearCat" data-cat="' + esc(x.c) + '" aria-pressed="' + on + '" class="w-full text-left py-2.5 flex items-center gap-3' + (on ? ' bg-emerald-500/10 rounded-xl px-2 -mx-2' : '') + '">'
            + '<span class="w-9 h-9 rounded-xl shrink-0 inline-flex items-center justify-center bg-slate-100 dark:bg-slate-800 ' + MUTED + '">' + icon(CAT_ICON_NAMES[x.c] || 'cat_other', 'w-[18px] h-[18px]') + '</span>'
            + '<span class="min-w-0 flex-1"><span class="flex items-center justify-between gap-2"><span class="text-sm font-semibold ' + STRONG + ' truncate">' + esc(x.c) + '</span><span class="shrink-0 whitespace-nowrap tabular-nums text-sm font-semibold ' + STRONG + '">' + fmtGBP0(x.v) + '</span></span>'
            + '<span class="block text-xs ' + MUTED + ' tabular-nums">' + fmtGBP0(x.v / rows.length) + ' a month · ' + pct + '%</span>' + shareBar(pct) + '</span>'
            + (on ? '<span class="text-emerald-600 dark:text-emerald-400 font-semibold" aria-hidden="true">✕</span>' : '') + '</button>';
        }).join('') + '</div></div>';
    }
    // The table (wide screens): categories by month, yours or as charged; a month well above a category's usual is
    // shaded. "Saved" counts only months where it is known.
    function yearTableHtml(rows, totals, mine) {
      const cell = 'text-right px-1.5 py-1 whitespace-nowrap tabular-nums text-xs';
      let html = '<div class="overflow-x-auto"><table class="w-full"><thead><tr><th></th>' + rows.map(r => '<th class="' + cell + ' font-medium ' + MUTED + '">' + esc(monthLabel(r.month, true)) + '</th>').join('')
        + '<th class="' + cell + ' font-medium ' + MUTED + '">In all</th><th class="' + cell + ' font-medium ' + MUTED + '">A month</th></tr></thead><tbody>';
      totals.forEach(x => {
        const avg = x.v / rows.length;
        html += '<tr><td class="text-xs font-semibold ' + STRONG + ' pr-2 py-1 whitespace-nowrap">' + esc(x.c) + '</td>'
          + rows.map(r => { const v = catAmt(r, x.c, mine); return '<td class="' + cell + ' ' + (v ? STRONG : MUTED) + (v > avg * 1.25 && v - avg >= 15 ? ' font-bold bg-slate-200/70 dark:bg-slate-700/60 rounded' : '') + '">' + (v ? fmtWhole(v) : '–') + '</td>'; }).join('')
          + '<td class="' + cell + ' font-semibold ' + STRONG + '">' + fmtGBP0(x.v) + '</td><td class="' + cell + ' ' + MUTED + '">' + fmtGBP0(avg) + '</td></tr>';
      });
      const line = (label, f, noTotal) => {
        const vals = rows.map(f), known = vals.filter(v => v !== null), total = known.reduce((a, b) => a + b, 0);
        return '<tr class="border-t border-slate-200 dark:border-slate-700"><td class="text-xs font-semibold ' + MUTED + ' pr-2 py-1 whitespace-nowrap">' + label + '</td>'
          + vals.map(v => '<td class="' + cell + ' font-semibold ' + STRONG + '">' + (v === null ? '—' : fmtWhole(v)) + '</td>').join('')
          + '<td class="' + cell + ' font-semibold ' + STRONG + '">' + (noTotal || !known.length ? '–' : fmtGBP0(total)) + '</td><td class="' + cell + ' ' + MUTED + '">' + (known.length ? fmtGBP0(total / known.length) : '—') + '</td></tr>';
      };
      const s = k => r => r.summary[k];
      html += mine ? line('Cards, your share', s('share')) + line('Mortgage and bills', s('moneyOut')) + line('Saved', r => r.saved)
          + line('Money in', r => r.summary.pay === null ? null : r.summary.pay + r.summary.moneyIn)
        : line('Charged', s('charged')) + line('Paid back to you', s('paidBack')) + line('Saved', s('savedTotal')) + line('Left at payday', s('left'), true);
      return html + '</tbody></table></div><p class="text-xs ' + MUTED + '">Shaded: well above that category\'s usual month.</p>';
    }
    // Only a copy that is a list is shown at first; without one the Year view says it is getting your months.
    const yearCopy = lsJson(YEAR_CACHE_KEY);
    if (Array.isArray(yearCopy)) setYearRows(yearCopy, false);
    const WIDE_SCREEN_MQ = window.matchMedia('(min-width: 1024px)');   // a computer: the table is offered
    [NARROW_MQ, WIDE_SCREEN_MQ].forEach(mq => { if (mq.addEventListener) mq.addEventListener('change', () => { if (!document.getElementById('spendModal').classList.contains('hidden')) renderSpend(); }); });
    // A thin bar: this share of the whole, in the one accent colour.
    const shareBar = pct => '<div class="mt-1.5 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div class="h-full rounded-full bg-emerald-500" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></div></div>';

    // The big figure at the top of Spending, with its label and a line under it (as in both views).
    const bigFigure = (label, big, small) => '<div id="spendHead"><div class="text-sm ' + MUTED + ' truncate">' + label + '</div>'
      + '<div class="text-3xl font-semibold tracking-tight tabular-nums ' + STRONG + '">' + big + '</div><div class="text-xs ' + MUTED + ' tabular-nums">' + small + '</div></div>';
    // The three parts of a month's money, in one look everywhere: [words, colour].
    const MONEY_PARTS = {
      saved: ['Saved', 'bg-emerald-500'],
      cards: ['Cards', 'bg-slate-500 dark:bg-slate-400'],
      bills: ['Mortgage and bills', 'bg-slate-300 dark:bg-slate-600'],
    };
    const partDot = k => '<span class="inline-block shrink-0 w-2.5 h-2.5 rounded-sm ' + MONEY_PARTS[k][1] + '" aria-hidden="true"></span>';
    // This month's money as one bar under the big figure (yours only). The month still going shows what is left so far:
    // the Home screen's Money Left, What if included. A finished one shows what was saved.
    function monthStripHtml(cards, counted) {
      if (state.loading || !knowsSavingsWords()) return '';
      const going = finishedMonths().indexOf(activeMonth) === -1, off = going ? skippedBudgetRows : new Set();
      const money = nationwideMoney(state, counted, TO_SAVINGS, off);
      const saved = going ? null : savedFor(activeMonth, ownSavings(state), true);
      const parts = [['saved', saved === null ? (going ? 'Left so far' : 'Left') : 'Saved', saved === null ? sheetFigures(state, off).eomSavingsJ : saved], ['cards', 'Cards', cards], ['bills', 'Mortgage and bills', money.moneyOut]];
      const all = parts.reduce((a, [, , v]) => a + Math.max(0, v), 0);
      if (!(all > 0)) return '';
      return '<div id="spendParts"><div class="flex gap-0.5 h-2 rounded-full overflow-hidden" aria-hidden="true">' + parts.filter(([, , v]) => v > 0).map(([k, , v]) => '<span class="' + MONEY_PARTS[k][1] + '" style="width:' + (v / all * 100).toFixed(2) + '%"></span>').join('') + '</div>'
        + '<div class="mt-2 flex justify-between gap-2">' + parts.map(([k, label, v]) => '<div class="min-w-0"><div class="flex items-center gap-1.5 text-xs whitespace-nowrap ' + MUTED + '">' + partDot(k) + label + '</div><div class="pl-4 text-sm font-semibold tabular-nums ' + STRONG + '">' + fmtGBP0(v) + '</div></div>').join('') + '</div></div>';
    }

    function renderSpend() {
      const overrides = loadSpendOverrides();
      const k = spendField(), mine = k === 'share';
      markChoice('sv_', ['mine', 'total'], spendView, SEG_ON_TIGHT, SEG_OFF_TIGHT);
      markChoice('stab_', ['month', 'year'], spendTab, SEG_ON_TIGHT, SEG_OFF_TIGHT);
      document.querySelector('#spendModal [role="dialog"]').classList.toggle('yr-wide', spendTab === 'year');
      if (spendTab === 'year') {
        document.getElementById('spendBody').innerHTML = renderYear(k);
        return;
      }
      const prevName = previousMonthName();
      const { sum, exact, counted } = spendFor(activeMonth, overrides, { ask: true, guess: true });   // always shown, as it arrives
      const prev = prevName && spendFor(prevName, overrides, { ask: true, field: k });   // not shown while it would be too low
      const prevSum = prev && prev.sum;
      const prevLabel = prevName && monthSortValue(prevName) ? monthLabel(prevName, true) : 'last month';
      // A category all paid back stays (at £0.00), so its shops can still be seen and moved.
      const catRows = sum.categories.filter(c => Math.abs(c.charged) >= 0.005).sort((a, b) => b[k] - a[k]);
      const opts = sel => ['<option value="">Automatic</option>'].concat(SPEND_CATEGORIES.map(c => '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>')).join('');
      const sub = [mine ? 'of ' + fmtGBP(sum.charged) + ' charged' : fmtGBP(sum.paidBack) + ' paid back to you'];
      if (prevSum) sub.push(esc(monthLabel(prevName)) + ': ' + fmtGBP(prevSum[k]));
      let html = bigFigure((mine ? 'Your spending' : 'Spent on cards') + ' · ' + esc(monthLabel(activeMonth)), fmtGBP(sum[k]), sub.join(' · '));
      if (mine && exact) html += monthStripHtml(sum.share, counted);
      if (!catRows.length) html += '<p class="text-sm text-slate-500 dark:text-slate-400">No card spending recorded in this month yet.</p>';
      html += '<div class="divide-y divide-slate-100 dark:divide-slate-800/70">';
      catRows.forEach(c => {
        const pct = sum[k] > 0 ? Math.round(c[k] / sum[k] * 100) : 0;
        const open = spendOpenCat === c.cat;
        const n = c.merchants.reduce((a, m) => a + m.count, 0);
        html += '<div>'
          + '<button type="button" data-cat="' + esc(c.cat) + '" data-action="toggleSpendCat" class="w-full text-left py-2.5 flex items-center gap-3" aria-expanded="' + open + '">'
          + '<span class="w-9 h-9 rounded-xl shrink-0 inline-flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">' + icon(CAT_ICON_NAMES[c.cat] || 'cat_other', 'w-[18px] h-[18px]') + '</span>'
          + '<span class="min-w-0 flex-1"><span class="flex items-center justify-between gap-2"><span class="text-sm font-semibold text-slate-900 dark:text-white truncate">' + esc(c.cat) + '</span>'
          + '<span class="shrink-0 whitespace-nowrap tabular-nums text-sm font-semibold text-slate-900 dark:text-white">' + fmtGBP(c[k]) + '</span></span>'
          + '<span class="block text-xs tabular-nums text-slate-500 dark:text-slate-400">' + n + (n === 1 ? ' purchase' : ' purchases') + ' · ' + pct + '%'
          + (prevSum ? spendChangeHtml(c[k], (prevSum.categories.find(x => x.cat === c.cat) || { [k]: 0 })[k], prevLabel) : '') + '</span>'
          + shareBar(pct) + '</span>'
          + '<span class="text-slate-400">' + icon(open ? 'chevron_up' : 'chevron_down', 'w-4 h-4') + '</span></button>';
        if (open) {
          html += '<div class="pl-12 pb-2 divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">';
          c.merchants.slice().sort((a, b) => b[k] - a[k]).forEach(m => {
            html += '<div class="py-2 flex items-center gap-2"><div class="min-w-0 flex-1"><div class="truncate text-slate-700 dark:text-slate-200">' + esc(onScreen(displayName(m.name))) + (m.count > 1 ? ' <span class="text-slate-500 dark:text-slate-400">×' + m.count + '</span>' : '') + '</div></div>'
              + '<span class="shrink-0 whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-200">' + fmtGBP(m[k]) + '</span>'
              + '<span class="relative flex items-center shrink-0 max-w-[8.5rem]"><select data-key="' + esc(m.key) + '" data-change="setSpendCategory" aria-label="Category for ' + esc(onScreen(m.name)) + '" class="w-full ' + SELECT_BOX + ' text-xs">' + opts(overrides[m.key]) + '</select>' + SELECT_ARROW + '</span></div>';
          });
          html += '</div>';
        }
        html += '</div>';
      });
      html += '</div>';
      // Month by month: the months this device has loaded, oldest on the left, this month highlighted.
      // Full amounts ("£1,234.56") fit four bars across on a folded phone, six in the wider box.
      const months = spendMonthTotals(overrides, k).slice(0, SPEND_WIDE_MQ.matches ? 6 : 4).reverse();
      if (months.length > 1) {
        const mtop = Math.max(1, ...months.map(m => m.total));
        html += '<div><div class="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-2">Month by month</div><div class="flex items-end gap-2 h-28">';
        months.forEach(m => {
          const on = m.name === activeMonth;
          html += '<div class="flex-1 h-full flex flex-col items-center justify-end gap-1.5">'
            + '<span class="text-xs tabular-nums text-slate-500 dark:text-slate-400">' + fmtGBP(m.total) + '</span>'
            + '<div class="w-full max-w-[44px] rounded-md ' + (on ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700') + '" style="height:' + Math.max(4, Math.round(Math.max(0, m.total) / mtop * 70)) + 'px"></div>'
            + '<span class="text-xs ' + (on ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400') + '">' + esc(monthLabel(m.name, true)) + '</span></div>';
        });
        html += '</div></div>';
      }
      html += '<p class="text-xs text-slate-500 dark:text-slate-400">' + (mine ? 'Mine: Amex and Barclays spends less what others (or your savings) paid back to Nationwide for them.' : 'Total: Amex and Barclays, as charged.')
        + ' Tap a category to see where it went; change a shop\'s category with its menu and it is remembered on all your devices.</p>';
      document.getElementById('spendBody').innerHTML = html;
    }

    // ---- Phone views: the bottom bar switches between Home (everything) and one focused section ----
    const PHONE_MQ = window.matchMedia('(max-width: 1023px)');   // must match the 1023px / 1024px lines in the CSS above (the one-row Money Left media query there uses 700-1023px)
    // The three main sections (each also a phone tab): the box, its body and its fold arrow.
    const SECTIONS = {
      budgets: { sec: 'sec_budgets', body: 'budgetsBody', chev: 'chevBudgets' },
      pending: { sec: 'sec_pending', body: 'pendingBody', chev: 'chevPending' },
      activity: { sec: 'sec_activity', body: 'activityBody', chev: 'chevActivity' }
    };
    // On a phone, showing tab v (budgets, pending or activity). On a desktop there are no tabs: everything shows.
    function onPhoneTab(v) { return document.body.dataset.view === v && PHONE_MQ.matches; }
    function setView(v) {
      document.body.dataset.view = v;
      document.querySelectorAll('[data-nav]').forEach(b => {
        const on = b.dataset.nav === v;
        ['text-emerald-600', 'dark:text-emerald-400'].forEach(c => b.classList.toggle(c, on));
        b.classList.toggle('font-semibold', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
      if (SECTIONS[v]) setSectionOpen(v, true);
      renderAll();   // the Bills and Activity tabs list everything; Home shows the first few
      window.scrollTo({ top: 0 });
      syncHistory();
    }

    // ---- Back (Android's Back gesture, or the browser's back button) ----
    // Each open sheet, and a phone tab other than Home, is one step in the browser's history, so Back closes the
    // sheet, then goes back to Home, before it leaves the app. history.state.pfDepth is how many steps an entry is.
    // Escape closes a sheet too. Sheets are watched (a MutationObserver), so every way of opening or closing one counts,
    // even a close that is turned down (Sign out while busy); tabs change only in setView, which calls syncHistory.
    // A new sheet goes in SHEETS (with its close function) and gets the kb-sheet class; a test checks the two match.
    // The Who's paying list opens over the Add or Edit sheet, so it comes first: Back closes it before them. Each open
    // sheet is a step of its own, so Back from the stacked pair closes the list and leaves the other step in place (a
    // step pushed from inside popstate, with no tap behind it, can be skipped by the browser).
    const SHEETS = [['whoListModal', closeWhoList], ['deleteAskModal', closeDeleteAsk], ['refundModal', closeRefundModal], ['spendModal', closeSpendModal], ['addModal', closeAddModal], ['editTxModal', closeEditTxModal],
      ['newMonthModal', closeNewMonthModal], ['passkeyModal', closePasskeyModal], ['signOutModal', closeSignOutModal], ['notSentModal', closeNotSentModal],
      ['budgetModal', closeBudgetForm], ['payModal', closePayModal], ['owedPayModal', closeOwedPay]];
    const sheetOpen = id => !document.getElementById(id).classList.contains('hidden');
    // A sheet that edits or reviews what exists (11(g)) opens with no box focused, so the keypad stays down: the sheet itself
    // takes focus (it has tabindex=-1), so a keyboard starts inside it and Tab goes on from there.
    function focusSheet(id) { document.querySelector('#' + id + ' [role="dialog"]').focus({ preventScroll: true }); }
    // Closes the first (topmost) open sheet in SHEETS. True if one was open, even if it stayed
    // open (Sign out while busy), so that Back doesn't go on to change the tab as well.
    function closeTopSheet() {
      const top = SHEETS.find(([id]) => sheetOpen(id));
      if (top) top[1]();
      return !!top;
    }
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeTopSheet(); });
    const historyDepth = () => (history.state && history.state.pfDepth) || 0;
    const wantedDepth = () => (document.body.dataset.view !== 'home' && PHONE_MQ.matches ? 1 : 0) + SHEETS.filter(([id]) => sheetOpen(id)).length;
    let historyMoving = false, historyMovingTimer = 0;   // a history.go() of ours is on its way (its popstate isn't a Back)
    function historyGo(steps) {
      historyMoving = true;
      clearTimeout(historyMovingTimer);
      historyMovingTimer = setTimeout(() => { historyMoving = false; }, 1000);   // should its popstate never come
      history.go(steps);
    }
    // Brings the history in line with what shows: a step added when a sheet or tab opens, taken off when it closes.
    function syncHistory() {
      if (IS_GAS_ENV || historyMoving) return;
      const want = wantedDepth();
      let have = historyDepth();
      while (have < want) history.pushState({ pfDepth: ++have }, '');
      if (have > want) historyGo(want - have);
    }
    if (!IS_GAS_ENV) {
      // Reloaded with a sheet or tab open (Sign out and "Reload" do that): nothing is open now, so go back down to the
      // app's bottom entry, or the first Back would do nothing.
      if (historyDepth()) historyGo(-historyDepth());
      window.addEventListener('popstate', () => {
        if (historyMoving) { historyMoving = false; clearTimeout(historyMovingTimer); syncHistory(); return; }
        // Back: take off what shows, one step for each step gone back (the top sheet first, then the tab).
        for (let i = wantedDepth() - historyDepth(); i > 0; i--) {
          if (!closeTopSheet() && document.body.dataset.view !== 'home') setView('home');
        }
        syncHistory();   // e.g. a sheet that wouldn't close (Sign out while it is busy) gets its step back
      });
      const watchSheets = new MutationObserver(syncHistory);
      SHEETS.forEach(([id]) => watchSheets.observe(document.getElementById(id), { attributes: true, attributeFilter: ['class'] }));
    }
    // ---- Desktop keyboard: Tab stays inside the open sheet, and closing it puts focus back where it came from (9.16, 11(e)) ----
    // Done once, from SHEETS, so a new sheet needs nothing, and in the Apps Script page too. Phones do neither. Stacked sheets
    // work as they stack: Tab is kept in the topmost one, and closing it returns focus to a control in the one below.
    const sheetTabStops = id => [...document.getElementById(id).querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
      .filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    document.addEventListener('keydown', e => {
      if (e.key !== 'Tab' || PHONE_MQ.matches || lockScreenShowing()) return;   // the lock screen covers any sheet: Tab must reach it
      const top = SHEETS.find(([id]) => sheetOpen(id));
      if (!top) return;
      const stops = sheetTabStops(top[0]), at = document.activeElement;
      if (!stops.length) { e.preventDefault(); return; }
      // Off the ends of the sheet (or on the sheet itself, which has no stop before it): wrap round instead of leaving.
      const away = !document.getElementById(top[0]).contains(at) || (e.shiftKey && at.getAttribute('role') === 'dialog');
      if (e.shiftKey ? away || at === stops[0] : away || at === stops[stops.length - 1]) {
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0].focus();
      }
    });
    // What had focus just before a sheet opened is where focus goes back to (null = nothing did, so nothing to go back to).
    let focusTrail = [];
    document.addEventListener('focusin', e => { focusTrail = [e.target, ...focusTrail.filter(x => x !== e.target)].slice(0, 5); });
    document.addEventListener('focusout', e => { if (!e.relatedTarget) focusTrail.unshift(null); });
    const sheetWasOpen = new Map(SHEETS.map(([id]) => [id, sheetOpen(id)])), sheetOpener = new Map();
    const watchSheetFocus = new MutationObserver(() => SHEETS.forEach(([id]) => {
      const open = sheetOpen(id);
      if (open === sheetWasOpen.get(id)) return;
      sheetWasOpen.set(id, open);
      const box = document.getElementById(id);
      if (open) { sheetOpener.set(id, focusTrail.find(x => x === null || !box.contains(x))); return; }
      const opener = sheetOpener.get(id);
      sheetOpener.delete(id);
      // Only if focus is still in the closing sheet (or nowhere): a close that already moved it elsewhere keeps that.
      // (a control hidden with a sheet closed at the same moment still holds focus until the next paint: that counts as nowhere)
      const at = document.activeElement, stranded = !at || at === document.body || box.contains(at) || !at.getClientRects().length;
      if (!PHONE_MQ.matches && opener && opener.isConnected && opener.getClientRects().length && stranded) opener.focus({ preventScroll: true });
    }));
    SHEETS.forEach(([id]) => watchSheetFocus.observe(document.getElementById(id), { attributes: true, attributeFilter: ['class'] }));
    // Folding or unfolding the phone (or resizing a window) across the phone/desktop line changes what the lists show.
    // A section folded on the desktop must open again if it becomes a phone tab, which has no ▾ to open it.
    if (PHONE_MQ.addEventListener) PHONE_MQ.addEventListener('change', () => {
      const v = document.body.dataset.view;
      if (SECTIONS[v] && PHONE_MQ.matches) setSectionOpen(v, true);
      renderAll();
      syncHistory();   // a tab is a Back step only on a phone
    });

    // ---- Long lists show a few rows with a "Show all" toggle instead of scrolling inside the page ----
    // (Home on a phone shows HOME_TX_PREVIEW spends and "See all", which opens the Activity tab.)
    const BILLS_PREVIEW = 6, TX_PREVIEW = 8, HOME_TX_PREVIEW = 4, SETTLED_PREVIEW = 5;
    const showAll = { bills: false, tx: false, settled: false };
    function toggleShowAll(key) { showAll[key] = !showAll[key]; renderAll(); }
    function showMoreBtn(key, total, limit) {
      if (total <= limit) return '';
      return `<button type="button" data-action="toggleShowAll" data-arg="${key}" class="w-full h-11 text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center gap-1">
        ${showAll[key] ? 'Show fewer ' + icon('chevron_up', 'w-3.5 h-3.5') : 'Show all ' + total + ' ' + icon('chevron_down', 'w-3.5 h-3.5')}
      </button>`;
    }

    function seeAllActivityBtn(total) {
      if (total <= HOME_TX_PREVIEW) return '';
      return `<button type="button" data-action="setView" data-arg="activity" class="w-full h-11 text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">See all</button>`;
    }

    function cycleTheme() {
      const cur = lsGet(THEME_KEY) || 'auto';
      lsSet(THEME_KEY, cur === 'auto' ? 'light' : (cur === 'light' ? 'dark' : 'auto'));
      applyThemeMode();
    }

    if (osDarkQuery.addEventListener) {
      osDarkQuery.addEventListener('change', () => {
        if ((lsGet(THEME_KEY) || 'auto') === 'auto') applyThemeMode();
      });
    }

    function setSectionOpen(key, open) {
      document.getElementById(SECTIONS[key].body).classList.toggle('hidden', !open);
      const chev = document.getElementById(SECTIONS[key].chev);
      chev.setAttribute('aria-expanded', String(open));
    }
    function toggleSection(key) {
      if (onPhoneTab(key)) return;   // a phone tab that is this one section can't fold it away (its ▾ is hidden there too)
      setSectionOpen(key, document.getElementById(SECTIONS[key].body).classList.contains('hidden'));
    }

    // Smooth scrolling, unless the phone or computer asks for less motion.
    const REDUCED_MOTION_MQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    function scrollMotion() { return REDUCED_MOTION_MQ.matches ? 'auto' : 'smooth'; }
    function jumpToSection(target) {
      if (target === 'top') return window.scrollTo({ top: 0, behavior: scrollMotion() });
      if (!SECTIONS[target]) return;
      setSectionOpen(target, true);
      document.getElementById(SECTIONS[target].sec).scrollIntoView({ behavior: scrollMotion(), block: 'start' });
    }

    // Escape text from the sheet before it goes into innerHTML.
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // Click handlers pass only an account and row number; the text is looked up from state, so awkward
    // characters in a description can never break the markup. Pending (unsaved) rows are skipped.
    function openEditTxForRow(acct, row) {
      const r = (state[acct] || []).find(x => x.row === row && !x.pending);
      if (r) openEditTxModal(acct, r.row, r.desc, r.amount);
    }
    function openBudgetFormForRow(row) {
      const b = state.budgets.find(x => x.row === row && !x.pending);
      if (b) openBudgetForm(b.row, b.name, b.amount, b.isRecurring, isPaidBill(b) ? b.originalBudget : 0);
    }
    // Paid: shown as 0, with the amount it goes back to on Undo remembered (originalBudget). A 0 with nothing
    // remembered is not paid: Undo then asks for an amount.
    function isPaidBill(b) {
      return Number(b.amount) === 0 && Number(b.originalBudget || 0) !== 0;
    }

    // Display only: a real minus sign (−), which lines up with + and digits better than a hyphen.
    // The real figure, for the one thing that leaves the screen: the message you send about what you are owed.
    function fmtGBPReal(val) {
      const n = Number(val || 0);
      return (n < 0 ? '−' : '') + '£' + NUM_PENCE.format(Math.abs(n));
    }
    // What the screen shows: the same, or the mask (with the sign) in Pub mode.
    const fmtGBP = val => pubOn ? (Number(val || 0) < 0 ? '−' : '') + PUB_MASK : fmtGBPReal(val);
    // With a + for money in: "+£12.00", "−£12.00".
    function fmtSigned(val) { return (val > 0 ? '+' : '') + fmtGBP(val); }
    // Colour of a bill or spend amount: plain when money goes out, green when it comes in (Owed uses amtTone instead).
    function moneyTone(val) { return val < 0 ? 'text-slate-900 dark:text-white' : 'text-emerald-600 dark:text-emerald-400'; }

    // Shown in place of a row's buttons until the server has saved it.
    const SAVING_TAG = '<span class="text-xs text-slate-500 dark:text-slate-400">saving…</span>';
    // A list with nothing left in it ("All clear", "Nothing owed").
    function emptyRow(text, pad) {
      if (state.loading) return `<div class="${pad} text-xs text-slate-500 dark:text-slate-400 text-center w-full">Loading…</div>`;
      return `<div class="${pad} text-xs text-slate-500 dark:text-slate-400 text-center inline-flex items-center justify-center gap-1.5 w-full">${icon('check', 'w-4 h-4 text-emerald-500')} ${text}</div>`;
    }

    // A list with nothing to show that is not "all done" (a search or filter that matches nothing, nothing paid back yet):
    // plain words with no tick, so it can't read as "All clear" (style guide 5.8). "Loading…" until the month is in.
    const quietRow = text => state.loading ? emptyRow('', 'py-3') : `<p class="py-3 text-sm text-slate-500 dark:text-slate-400 text-center">${text}</p>`;

    // Display only: "sam Groceries" shows as "Sam Groceries". The sheet keeps whatever was typed.
    function displayName(s) {
      const t = String(s == null ? '' : s).trim();
      return t.charAt(0).toUpperCase() + t.slice(1);
    }

    // While a month switch is in flight, replies for any other month (e.g. a slow save started before the
    // switch) are cached but not shown, so they can't flip the screen back.
    let pendingSwitchTarget = null;

    // `fresh`: skip the server's saved copy (after a month was just made or replaced).
    function switchMonth(monthName, fresh) {
      activeMonth = monthName;
      pendingSwitchTarget = monthName;
      skippedBudgetRows.clear();
      closeBudgetForm();   // it belongs to the month you were on
      // Nothing saved for that month yet: show it empty until it arrives, never the old month's rows (a tap on one of
      // those would be sent to the new month).
      if (!loadPhoneCache(monthName)) state = { ...loadingState(), availableMonths: state.availableMonths || [] };
      renderAll();

      const done = () => { if (pendingSwitchTarget === monthName) pendingSwitchTarget = null; };   // not a later switch's
      apiCall('getCachedSheetState', { sheetName: monthName, forceRefresh: !!fresh })
        .then(s => { done(); applyServerState(s); })
        .catch(err => {
          done();
          console.error(err);
          if (err && !err.auth && !err.needsSignIn && activeMonth === monthName) showToast("Couldn't load " + monthName + '. Try again in a moment.', { kind: 'error' });
        });
    }

    // The sync button (and the red caption): fetch the sheet afresh, then send anything saved on this device.
    function forceSyncSheet() {
      apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: true })
        .then(applyServerState)
        .catch(err => console.error(err))
        .then(flushOutbox);
    }

    function applyServerState(s) {
      if (!s) return;
      numberRows(s);
      if (s.config) applyConfig(s.config, true);   // older backends send none: the names this device has are kept
      if (pendingSwitchTarget && s.activeMonth !== pendingSwitchTarget) {
        savePhoneCache(s.activeMonth, s, false);
        return;
      }
      // What if switches belong to the rows of one month: a different month on screen (Start New Month, say) starts afresh.
      if (s.activeMonth !== activeMonth) skippedBudgetRows = new Set();
      activeMonth = s.activeMonth;
      state = s;
      savePhoneCache(activeMonth, s);
      checkMonthSummary();
      fillYear();
      pruneLocalMonths(s.availableMonths);
      const sel = document.getElementById('monthSelector');
      if (s.availableMonths && s.availableMonths.length) {
        // Newest first by name (the sheet's tabs can be in any order); names without a month and year go last, as listed.
        sel.innerHTML = s.availableMonths.slice().sort(newestFirst).map(m => `<option value="${esc(m)}" ${m === activeMonth ? 'selected' : ''}>${esc(m)}</option>`).join('');
      }
      if (SHEET_LINK.test(String(s.sheetUrl || ''))) {   // only ever a link to a Google Sheet
        document.getElementById('rawSheetBtn').href = s.sheetUrl;
        const menuLink = document.getElementById('rawSheetMenuBtn');
        if (menuLink) menuLink.href = s.sheetUrl;
      }
      renderAll();
      if (launchGo === 'add') applyLaunchShortcut();   // the shortcut was waiting for a month (replies only come once signed in)
    }

    // Saved copies of months that are no longer in the sheet are deleted from this device, and so are all but the newest
    // KEEP_MONTHS (enough for the Spending bars), so old figures don't sit on the phone for ever (security L4). The
    // month on screen is always kept.
    const KEEP_MONTHS = 6;
    function pruneLocalMonths(available) {
      if (!Array.isArray(available) || !available.length) return;
      const keep = new Set(available.slice().sort(newestFirst).slice(0, KEEP_MONTHS).concat(activeMonth));
      lsKeys().forEach(k => {
        if (k.indexOf(CACHE_PREFIX) === 0 && !keep.has(k.slice(CACHE_PREFIX.length))) lsDel(k);
      });
    }

    // For a save that targets a specific month: if you've since moved to another month, keep the reply in the
    // cache but leave the screen on the month you're viewing.
    function applyStateIfViewing(month) {
      return s => {
        if (s && month !== activeMonth && s.activeMonth !== activeMonth) savePhoneCache(s.activeMonth, s, false);
        else applyServerState(s);
      };
    }

    // opts: { kind: 'info' | 'error' (default), cut: [from, to] (the part of the message to cut short with an ellipsis), actionLabel, actionIcon (default 'undo'), onAction, duration, keep }
    // There is one toast on screen. A `keep` toast (an Undo) that a newer toast covers is put aside, with the time it
    // had left, and comes back once the newer one has gone, so an Undo is never lost unseen. Returns withdraw(): takes
    // this toast away, on screen or put aside (as when what it would undo didn't go through).
    let toastTimer = null, toastShown = null;
    const toastsAside = [];   // newest last
    function showToast(msg, opts = {}) {
      if (!document.getElementById('toast')) return () => {};
      if (toastShown && toastShown.opts.keep) {
        toastShown.left = toastShown.ends - Date.now();
        toastsAside.push(toastShown);
      }
      const t = { msg, opts };
      drawToast(t, opts.duration || 6000);
      return () => {
        const at = toastsAside.indexOf(t);
        if (at >= 0) toastsAside.splice(at, 1);
        if (toastShown === t) closeToast();
      };
    }
    // Every toast goes, those put aside too (the app has locked: nothing behind the lock screen can be undone).
    function dropToasts() {
      toastsAside.length = 0;
      if (toastShown) closeToast();
    }
    // The toast goes; the newest one put aside, if any, comes back (for at least 3 s).
    function closeToast() {
      clearTimeout(toastTimer);
      document.getElementById('toast').classList.add('hidden');
      toastShown = null;
      const next = toastsAside.pop();
      if (next) drawToast(next, Math.max(next.left, 3000));
    }
    function drawToast(t, ms) {
      const { msg, opts } = t;
      const el = document.getElementById('toast');
      // Set before the words change, so a screen reader reads them: a failure at once, anything else when it can.
      el.setAttribute('role', opts.kind === 'info' ? 'status' : 'alert');
      el.setAttribute('aria-live', opts.kind === 'info' ? 'polite' : 'assertive');
      el.className = 'fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 z-[100000] max-w-sm w-[90%] px-4 py-2.5 rounded-xl text-white text-xs font-medium shadow-lg flex items-center justify-between gap-3 '
        + (opts.kind === 'info' ? 'bg-slate-800 border border-slate-600' : 'bg-rose-600');
      el.innerHTML = '<span class="flex-1 text-left"></span>'
        + (opts.actionLabel ? '<button type="button" id="toastAction" class="hit shrink-0 whitespace-nowrap font-bold text-emerald-300 px-2.5 h-9 -my-1.5 -mr-2 rounded-lg inline-flex items-center gap-1">' + icon(opts.actionIcon || 'undo', 'w-3.5 h-3.5') + esc(opts.actionLabel) + '</button>' : '');
      if (opts.cut) {
        // opts.cut = [from, to] in the message: only that part (a name) is cut with an ellipsis, so the rest and the button stay on one line.
        const [from, to] = opts.cut, [before, mid, after] = [msg.slice(0, from), msg.slice(from, to), msg.slice(to)].map(onScreen), box = el.firstChild;   // (the spaces round the middle are in the outer parts)
        box.className = 'flex-1 min-w-0 flex text-left';
        box.innerHTML = '<span class="whitespace-pre"></span><span class="truncate min-w-0"></span><span class="whitespace-pre"></span>';
        [before, mid, after].forEach((x, i) => { box.children[i].textContent = x; });
      } else el.firstChild.textContent = onScreen(msg);   // (masked as a safety net: a figure written into a message by hand)
      clearTimeout(toastTimer);
      if (opts.actionLabel) {
        document.getElementById('toastAction').onclick = () => { closeToast(); opts.onAction(); };
      }
      toastShown = t;
      t.ends = Date.now() + ms;
      toastTimer = setTimeout(closeToast, ms);
    }

    // "Done / Undo" for a change shown at once. `done` (from mutate) settles true once the change is in the sheet,
    // false if it didn't go through: then the Undo is taken away, and one tapped before the reply does nothing (there
    // is nothing to undo, and undoing it would, say, add a second copy). Otherwise onUndo runs once it is in.
    function offerUndo(msg, done, onUndo) {
      const withdraw = showToast(msg, { kind: 'info', actionLabel: 'Undo', duration: 9000, keep: true,
        onAction: () => done.then(ok => { if (ok) onUndo(); }) });
      done.then(ok => { if (!ok) withdraw(); });
    }

    // ---- Sync status: the sync button's colour and label, and a red caption when a sync failed ----
    function relTime(t) {
      const s = Math.floor((Date.now() - t) / 1000);
      if (s < 45) return 'just now';
      if (s < 3600) return Math.round(s / 60) + ' min ago';
      return 'at ' + new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }
    // The red caption, the only words the sync status shows (short enough for one line on a 344px phone).
    const SYNC_FAILED = {
      reach: { text: "Couldn't reach your sheet. Tap ↻ to try again.", label: "Couldn't reach your sheet. Tap to try again" },
      refused: { text: 'Your sheet turned down the last change.', label: 'Your sheet turned down the last change. Tap to sync' },
      setAside: { label: "A spend saved on this device couldn't be sent. Tap to sync" }
    };
    // The sync button shows the status by its colour (green synced, amber syncing or something waiting to send, grey
    // offline, red failed). Its tooltip and screen-reader label say it in words, including when it last synced.
    // A spend set aside comes before others still waiting: it needs you.
    function updateSyncUi() {
      const btn = document.getElementById('syncBtn'), note = document.getElementById('syncStatus');
      if (!btn || !note) return;
      const list = waitingSpends(), setAside = list.filter(x => x.setAside).length, waiting = list.length - setAside;
      const offline = !IS_GAS_ENV && navigator.onLine === false;
      const failed = setAside && !offline ? 'setAside' : lastSyncFailed;
      let status, label;
      if (apiInflight > 0) { status = 'busy'; label = 'Syncing…'; }
      else if (failed === 'setAside') { status = 'failed'; label = SYNC_FAILED.setAside.label; }
      else if (waiting) {
        status = 'waiting';
        label = waiting + (waiting === 1 ? ' spend' : ' spends') + ' waiting to send. ' + (offline ? (waiting === 1 ? 'It sends' : 'They send') + " when you're back online" : 'Tap to send now');
      }
      else if (offline) { status = 'offline'; label = 'Offline, showing saved figures'; }
      else if (failed) { status = 'failed'; label = SYNC_FAILED[failed].label; }
      else if (lastSyncAt) { status = 'synced'; label = 'Synced ' + relTime(lastSyncAt) + '. Tap to sync now'; }
      else { status = 'saved'; label = 'Showing saved figures. Tap to sync'; }
      btn.dataset.sync = status;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      // Spends set aside always show their own caption (whatever else the sync status is), and it opens Not sent; the
      // other red captions sync.
      document.getElementById('syncText').textContent = setAside ? (setAside === 1 ? '1 spend' : setAside + ' spends') + ' not sent. Tap to review.'
        : status === 'failed' ? SYNC_FAILED[failed].text : '';
      note.dataset.opens = setAside ? 'notSent' : '';
      note.classList.toggle('hidden', !setAside && status !== 'failed');
      const spin = btn.querySelector('svg');
      if (spin) spin.classList.toggle('animate-spin', apiInflight > 0);
      // Sheets that warn about spends waiting to send follow along, e.g. when they go in the background.
      if (!document.getElementById('newMonthModal').classList.contains('hidden')) { renderRollover(); renderRolloverChecklist(rolloverTicks()); }
      if (!document.getElementById('signOutModal').classList.contains('hidden')) renderSignOutModal();
      renderNotSent();
    }
    setInterval(updateSyncUi, 20000);

    // The rows' amounts added up, to the penny.
    const sumAmounts = list => +(list || []).reduce((a, r) => a + Number(r.amount || 0), 0).toFixed(2);
    // Every figure on the screen, worked out from the month's rows: each account's balance is the sum of its rows (as
    // the server adds them up), bills left is the sum of the bills not switched off in the what-if view (`skipped`:
    // their rows), and Money Left is the current account after those bills, plus the two cards (which are negative).
    // This is the page's one source for them (audit 3.3), worked out wherever they are shown: the `summary` the server
    // sends isn't used, so a change shown before the sheet has it counts at once, and taking it back off the screen
    // takes it out of the totals too.
    function sheetFigures(s, skipped) {
      const nCA = sumAmounts(s.checking), amex = sumAmounts(s.amex), barclays = sumAmounts(s.barclays);
      const budgetRem = sumAmounts((s.budgets || []).filter(b => !skipped.has(b.row)));
      const checkingExpected = +(nCA + budgetRem).toFixed(2);
      return { nCA, mSAV: sumAmounts(s.marcus), amex, barclays, budgetRem, checkingExpected, eomSavingsJ: +(checkingExpected + amex + barclays).toFixed(2) };
    }

    // Money Left spread over the days until payday, shown only on the newest month (older months are history).
    function renderDailyStrip(left) {
      const strip = document.getElementById('dailyStrip');
      const months = state.availableMonths || [];
      if (!months.length || activeMonth !== newestMonth(months) || !isFinite(Number(left))) { strip.classList.add('hidden'); return; }
      const pay = nextPayday(new Date());
      const fig = (cls, amount, words) => '<span class="font-semibold tabular-nums ' + cls + '">' + fmtGBP(amount) + '</span> <span class="text-slate-500 dark:text-slate-400">' + words + '</span>';
      document.getElementById('dailyLeft').innerHTML = pay.days === 0
        ? '<span class="font-semibold text-emerald-700 dark:text-emerald-300">Payday today</span>'
        : Number(left) <= 0
          ? fig('text-rose-600 dark:text-rose-400', Math.abs(Number(left)), 'over')
          : fig('text-emerald-700 dark:text-emerald-300', Math.floor(Number(left) / pay.days * 100) / 100, 'a day');
      document.getElementById('dailyPayday').textContent = pay.days === 0 ? ''
        : 'Payday ' + pay.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
      strip.classList.remove('hidden');
    }

    function renderAll() {
      const s = sheetFigures(state, skippedBudgetRows);
      const money = n => state.loading ? '£—' : fmtGBP(n);
      document.getElementById('kpiAmex').textContent = money(s.amex);
      document.getElementById('kpiBarclays').textContent = money(s.barclays);
      // Every balance tile opens its sheet (once the figures are in). A card that owes something can be paid off there.
      document.querySelectorAll('.pay-tile').forEach(tile => {
        const acct = tile.dataset.arg, fig = { amex: s.amex, barclays: s.barclays, checking: s.nCA, marcus: s.mSAV }[acct];
        tile.disabled = state.loading;
        tile.setAttribute('aria-label', accountCard(acct).name + ' ' + money(fig) + (PAY_FROM[acct] && cardOwes(acct) > 0 ? ', pay it off or check it against your bank' : ', check it against your bank'));
      });
      renderAcctSheet();   // the account's sheet, if it is open
      renderOwedPay();    // and the "<name> paid…" sheet
      if (refundCtx) renderRefundSheet();   // and the Refund sheet (a sync can change what is left to refund)
      document.getElementById('kpiNCA').textContent = money(s.nCA);
      document.getElementById('kpiMarcus').textContent = money(s.mSAV);
      document.getElementById('kpiSurplus').textContent = money(s.eomSavingsJ);
      renderDailyStrip(state.loading ? NaN : s.eomSavingsJ);
      document.getElementById('simBadge').classList.toggle('hidden', skippedBudgetRows.size === 0);
      renderWhatIfHint(s);

      renderBudgets();
      renderSplits();
      renderTransactions();
    }

    // ================= BUDGETS & EVENTS LOGIC =================
    // The Bills chips' looks: chosen, not chosen, and the What if chip while it is on (amber, like the What-If badge).
    const BILL_CHIP = 'hit shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg ';
    const BILL_CHIP_ON = BILL_CHIP + PICKED;
    const BILL_CHIP_OFF = BILL_CHIP + UNPICKED;   // (All | Monthly | One-off sit in a grey track, like every pick-one)
    const WHAT_IF_OFF = BILL_CHIP + 'border border-transparent bg-slate-100 dark:bg-slate-800 ' + UNPICKED;   // (the border keeps its size when it turns amber)   // (What if is a separate chip beside it)
    const WHAT_IF_ON = BILL_CHIP + CAREFUL;
    // Phone Bills tab: the filter chips sit behind one button, like Activity's (renderTxFilterUi is the same for Activity: keep them alike). While they are folded away, any still on
    // shows as a pill (tap to clear). They start folded away each time you open the tab; Home and the desktop keep the chips.
    let bfOpen = false;
    function toggleBudFilters() {
      closeMenu();   // the header's buttons stop the page click that would close it
      bfOpen = !bfOpen;
      renderBudFilterUi();
    }
    function renderBudFilterUi() {
      if (!onPhoneTab('budgets')) bfOpen = false;
      document.getElementById('bfBtn').setAttribute('aria-expanded', String(bfOpen));
      document.getElementById('bfPanel').classList.toggle('hidden', !bfOpen);
      const pills = bfOpen ? [] : [
        budFilter === 'recurring' ? clearChip('Monthly only', 'setBudFilter', 'all') : budFilter === 'events' ? clearChip('One-off only', 'setBudFilter', 'all') : '',
        whatIfMode ? clearChip('What if on', 'toggleWhatIfMode') : ''
      ].filter(Boolean);
      const box = document.getElementById('bfActive');
      box.innerHTML = pills.join('');
      box.classList.toggle('hidden', !pills.length);
    }
    function setBudFilter(f) {
      budFilter = f;
      markChoice('bf_', ['all', 'recurring', 'events'], f, BILL_CHIP_ON, BILL_CHIP_OFF);
      renderBudgets();
    }

    function setBudFormType(isRec) {
      budFormIsRecurring = Boolean(isRec);
      markChoice('btype_', ['bill', 'event'], budFormIsRecurring ? 'bill' : 'event', TOGGLE_ON, TOGGLE_OFF);
    }

    function setBudFormSign(sign) {
      budFormSign = sign < 0 ? -1 : 1;
      markToggle('bsign_', ['neg', 'pos'], budFormSign < 0 ? 'neg' : 'pos');
    }

    // "What if": a chip in the Bills filter row. While it is on, each unpaid bill has a switch that leaves it out of
    // Money Left and the Bills total (on screen only: nothing is saved). Turning the chip off counts every bill again.
    // The bills left out are rows of the month on screen (skippedBudgetRows): moving to another month starts afresh
    // (switchMonth), with the chip left as it was on purpose.
    let whatIfMode = false;
    function setWhatIfMode(on) {
      whatIfMode = !!on;
      if (!whatIfMode) skippedBudgetRows.clear();
      markChoice('bf_', ['whatif'], whatIfMode ? 'whatif' : null, WHAT_IF_ON, WHAT_IF_OFF);
      renderAll();
    }
    // With What if on, the Bills box says what Money Left would be with the bills switched off (so the phone's Bills tab
    // shows the answer without going back to Home), and how to stop; before any is switched off, how it works.
    function renderWhatIfHint(s) {
      const box = document.getElementById('whatIfHint');
      box.classList.toggle('hidden', !whatIfMode);
      if (!whatIfMode) return;
      const off = skippedBudgetRows.size;
      if (!off || state.loading) {
        box.className = 'text-xs text-slate-500 dark:text-slate-400';
        box.textContent = 'Switch bills off to see Money Left without them.';
        return;
      }
      const diff = +(s.eomSavingsJ - sheetFigures(state, new Set()).eomSavingsJ).toFixed(2);
      box.className = 'rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 ' + CAREFUL_BOX;
      const html = '<div class="min-w-0"><div class="text-xs font-semibold text-amber-700 dark:text-amber-300">Money Left with ' + off + (off === 1 ? ' bill' : ' bills') + ' off</div>'
        + '<div class="text-lg font-semibold tabular-nums text-slate-900 dark:text-white">' + fmtGBP(s.eomSavingsJ)
        + ' <span class="text-xs font-medium text-slate-500 dark:text-slate-400">(' + (diff >= 0 ? '+' : '−') + fmtGBP(Math.abs(diff)) + ')</span></div>'
        + '<div class="text-xs text-slate-500 dark:text-slate-400">Nothing is saved.</div></div>'
        + '<button type="button" data-action="toggleWhatIfMode" aria-label="Stop What if" class="shrink-0 ' + PILL_QUIET + '">Stop</button>';
      // Only when it changed: a redraw on every refresh would re-announce it and take the Stop button from under a tap.
      if (box.innerHTML !== html) box.innerHTML = html;
    }
    function toggleWhatIf(row) {
      if (!whatIfMode) return;
      if (skippedBudgetRows.has(row)) skippedBudgetRows.delete(row);
      else skippedBudgetRows.add(row);
      renderAll();
    }

    // The Bills header: what the unpaid bills still come to. Bills can be money in as well as out, so the total can be
    // either way round; it never shows a minus sign.
    function billsLeftText(rem) {
      const n = Number(rem || 0);
      if (Math.abs(n) < 0.005) return 'Nothing to pay';
      return n < 0 ? fmtGBP(-n) + ' to pay' : '+' + fmtGBP(n) + ' to come in';
    }

    // The little icon that says a bill's kind, and its colour (Bills and Start new month): monthly grey, one-off amber.
    const billKindIcon = (b, cls) => icon(b.isRecurring ? 'repeat' : 'sparkle', cls);
    const billKindTone = b => b.isRecurring ? 'text-slate-500 dark:text-slate-400' : 'text-amber-600 dark:text-amber-400';

    function renderBudgets() {
      renderBudFilterUi();
      const allUpcoming = state.budgets.filter(b => Number(b.amount) !== 0);
      const upcoming = allUpcoming.filter(b => {
        if (budFilter === 'recurring') return b.isRecurring;
        if (budFilter === 'events') return !b.isRecurring;
        return true;
      });
      const cleared = state.budgets.filter(b => Number(b.amount) === 0);
      const totalCount = state.budgets.length, noBills = !state.loading && !totalCount;
      const pct = totalCount ? Math.round((cleared.length / totalCount) * 100) : 0;

      document.getElementById('budLeftVal').textContent = state.loading ? 'Loading…' : billsLeftText(sheetFigures(state, skippedBudgetRows).budgetRem);
      document.getElementById('budProgress').classList.toggle('hidden', noBills);   // (no bills: "0 of 0 paid" says nothing)
      document.getElementById('budClearedCount').textContent = state.loading ? '' : `${cleared.length} of ${totalCount} paid`;
      document.getElementById('budProgressBar').style.width = `${pct}%`;
      document.getElementById('clearedBudCount').textContent = cleared.length;
      document.getElementById('paidFold').classList.toggle('hidden', cleared.length === 0);

      // Tap a bill's name to edit it (Delete lives inside the edit form, with Undo, so it can't be hit by accident).
      // On the left, the bill's kind (monthly or one-off); in What if mode, a switch that counts it in Money Left or not,
      // with that icon in its knob (white in dark mode too, so the icon keeps its light-mode colour there). The round Paid tick is the only button on the right (none in What if: the switch is the control).
      const lead = (b, isSkipped) => !whatIfMode || b.pending
        ? `<span class="w-10 h-10 -ml-2 shrink-0 inline-flex items-center justify-center ${billKindTone(b)}" aria-hidden="true">${billKindIcon(b, 'w-4 h-4')}</span>`
        : `<button type="button" data-action="toggleWhatIf" data-row="${b.row}" role="switch" aria-checked="${!isSkipped}" aria-label="Count ${esc(onScreen(b.name))} in Money Left"
                   class="hit w-9 h-10 -ml-1 shrink-0 inline-flex items-center justify-end">
             <span class="w-8 h-5 rounded-full p-0.5 flex items-center transition-colors ${isSkipped ? 'bg-slate-300 dark:bg-slate-700' : 'bg-emerald-500 justify-end'}">
               <span class="w-4 h-4 rounded-full bg-white inline-flex items-center justify-center ${isSkipped ? 'text-slate-400' : b.isRecurring ? 'text-slate-600' : 'text-amber-600'}">${billKindIcon(b, 'w-2.5 h-2.5')}</span>
             </span>
           </button>`;
      // The figure a row button says aloud (7.8): what it is now, or for a paid bill what it was; none if there is none.
      const billFigure = b => { const v = Number(b.amount) || Number(b.originalBudget) || 0; return v ? ', ' + fmtSigned(v) : ''; };
      const nameBtn = (b, cls) => b.pending
        ? `<span class="min-w-0 truncate ${cls}">${esc(onScreen(b.name))}</span>`
        : `<button type="button" data-action="openBudgetFormForRow" data-row="${b.row}" aria-label="Edit ${esc(onScreen(b.name))}${billFigure(b)}" class="min-w-0 flex-1 truncate text-left py-3 -my-1 ${cls}">${esc(onScreen(b.name))}</button>`;
      const billsTab = onPhoneTab('budgets');   // the phone's Bills tab lists every unpaid bill; Home the first few
      const shown = showAll.bills || billsTab ? upcoming : upcoming.slice(0, BILLS_PREVIEW);
      document.getElementById('upcomingBudgetsList').innerHTML = upcoming.length ? shown.map(b => {
        const isSkipped = skippedBudgetRows.has(b.row);
        return `
          <div class="py-1 flex items-center justify-between gap-2 text-sm${b.pending ? ' opacity-60' : ''}">
            <div class="flex items-center gap-1 min-w-0 flex-1">
              ${lead(b, isSkipped)}
              ${nameBtn(b, 'font-medium ' + (isSkipped ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100'))}
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="tabular-nums font-semibold whitespace-nowrap ${isSkipped ? 'line-through text-slate-400 dark:text-slate-500' : moneyTone(b.amount)}">${fmtSigned(b.amount)}</span>
              ${b.pending ? SAVING_TAG : whatIfMode ? '' : `<button type="button" data-action="markBudgetPaid" data-row="${b.row}" aria-label="Mark ${esc(onScreen(b.name))} paid" class="${TICK_BTN}">${icon('check', 'w-3.5 h-3.5')}</button>`}
            </div>
          </div>
        `;
      }).join('') + (billsTab ? '' : showMoreBtn('bills', upcoming.length, BILLS_PREVIEW))
        : allUpcoming.length ? quietRow('No bills match') : noBills ? quietRow('No bills yet') : emptyRow('All clear', 'py-3');

      document.getElementById('clearedBudgetsList').innerHTML = cleared.map(b => `
        <div class="py-1 flex items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400${b.pending ? ' opacity-60' : ''}">
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            ${icon(b.isRecurring ? 'repeat' : 'sparkle', 'w-3.5 h-3.5')}
            ${nameBtn(b, '')}
            ${b.originalBudget ? `<span class="tabular-nums text-xs shrink-0">(${fmtGBP(b.originalBudget)})</span>` : ''}
          </div>
          ${b.pending ? SAVING_TAG : `<button type="button" data-action="restoreBudget" data-row="${b.row}" aria-label="Undo ${esc(onScreen(b.name))} paid"
                  class="${PILL_QUIET} inline-flex items-center gap-1 shrink-0">Undo</button>`}
        </div>
      `).join('');
    }

    // What the bill form showed when it opened: a save or delete from it is checked against this, not against whatever
    // the screen holds by the time you tap (the figures can refresh while the form is open).
    let budFormExpect = null;
    // A paid bill being edited (shown as 0, with its amount remembered): it is saved as still paid, so renaming it or
    // changing its monthly setting doesn't un-pay it. Undo on its row (restoreBudget) is what un-pays a bill.
    let budFormPaid = false;
    // The bill form is the sheet #budgetModal: "Add bill" or "Edit <name>" with Delete. The cursor goes to Amount when
    // it is empty (Add, or Undo on a paid bill whose amount wasn't remembered), like Add spend. A paid bill
    // (isPaidBill) is opened with `restoreAmount`, the amount it would go back to, which the form shows.
    // Before any form that saves to the sheet: with no month known yet (the first open on a new device, before the first
    // read) a save would have no sheet to go to.
    function needMonth() {
      if (activeMonth) return true;
      showToast('Still loading your sheet. Try again in a moment.', { kind: 'info' });
      return false;
    }
    // The bill form's title; budFormExpect holds the name only while a saved bill is open (setPub redraws it).
    const drawBudFormTitle = () => { document.getElementById('budFormTitle').textContent = budFormExpect ? 'Edit ' + onScreen(displayName(budFormExpect.name)) : 'Add bill'; };
    function openBudgetForm(row = '', name = '', amount = '', isRecurring = false, restoreAmount = 0) {
      if (!needMonth()) return;
      ['inpBudAmt', 'inpBudName'].forEach(clearFieldError);   // filled in code below, which clears no old message by itself
      budFormExpect = row ? { name, amount: Number(amount) } : null;
      budFormPaid = !!row && Number(restoreAmount) !== 0;
      document.getElementById('editBudRow').value = row;
      document.getElementById('inpBudName').value = name;
      const numAmt = budFormPaid ? Number(restoreAmount) : Number(amount || 0);
      document.getElementById('inpBudAmt').value = boxAmount(numAmt);
      setBudFormType(row ? isRecurring : false);
      setBudFormSign(numAmt > 0 ? 1 : -1);
      drawBudFormTitle();
      document.getElementById('budPaidTag').classList.toggle('hidden', !budFormPaid);
      document.getElementById('budSaveBtn').textContent = row ? 'Save changes' : 'Save bill';
      document.getElementById('budDeleteBtn').classList.toggle('hidden', !row);
      document.getElementById('budgetModal').classList.remove('hidden');
      if (!row) document.getElementById('inpBudAmt').focus();   // a new bill: the number pad comes straight up
      else focusSheet('budgetModal');   // an existing bill (even one at £0) is only looked at or changed: no box, so no keypad (11(g))
    }

    function deleteBudgetFromForm() {
      const row = Number(document.getElementById('editBudRow').value);
      const expect = budFormExpect;
      if (!row || !expect) return;
      closeBudgetForm();
      removeBudgetRow(row, expect);
    }

    function closeBudgetForm() {
      document.getElementById('budgetModal').classList.add('hidden');
      budFormExpect = null;
      budFormPaid = false;
    }

    // Shows a new bill straight away (marked pending until the server confirms it and gives it a real row). A `paid`
    // bill shows as paid, with signedAmt as the amount to restore.
    function addBudgetOptimistic(name, signedAmt, isRecurring, paid = false) {
      // The sheet keeps bills in rows 4-32 and 40-80 (BILL_BLOCKS in the backend): only 33-39 are not bill rows.
      const usedRows = new Set(state.budgets.map(b => Number(b.row)));
      let tempRow = 4;
      while (usedRows.has(tempRow) || (tempRow >= 33 && tempRow <= 39)) {
        tempRow++;
      }
      const bill = { row: tempRow, name, amount: paid ? 0 : signedAmt, originalBudget: signedAmt, isRecurring, pending: true };
      state.budgets.push(bill);
      return bill;
    }

    function submitBudgetForm() {
      const row = document.getElementById('editBudRow').value;
      const name = document.getElementById('inpBudName').value.trim();
      const rawAbs = checkedAmount('inpBudAmt', true);
      if (rawAbs === null) return;
      if (!name) return showFieldError('inpBudName', 'Add a name');

      const signedAmt = +(rawAbs * budFormSign).toFixed(2);

      const expect = row ? budFormExpect : null;
      if (row && !expect) return;
      const isRecurring = budFormIsRecurring;
      const paid = !!row && budFormPaid;
      const month = activeMonth;
      closeBudgetForm();
      mutate('the bill', () => {
        if (!row) return takeOut(state.budgets, addBudgetOptimistic(name, signedAmt, isRecurring));
        const existing = findBudget(Number(row), expect);
        if (!existing) return;
        const undo = keepFields(existing, ['name', 'amount', 'originalBudget', 'isRecurring']);
        Object.assign(existing, { name, amount: paid ? 0 : signedAmt, originalBudget: signedAmt, isRecurring });
        return undo;
      }, () => {
        const bill = { sheetName: month, row: row || null, name, amount: signedAmt, isRecurring, expect, paid };
        // An edit's own check (expect) already stops a repeat; a new bill needs saveNewBill.
        return row ? apiCall('saveBudgetItem', bill) : saveNewBill(bill);
      }, applyStateIfViewing(month));
    }

    // A new bill carries a clientId, so the server ignores a repeat of it, and is sent again once if the first try gets
    // no reply (a held request can still land): the two always go together.
    const saveNewBill = bill => apiCall('saveBudgetItem', { ...bill, clientId: newClientId() }, { resendOnNoReply: true });

    // The saved (not still-saving) bill in a row, and only if it is still the one expected.
    function findBudget(row, expect) {
      return state.budgets.find(b => b.row === row && !b.pending && (!expect || (b.name === expect.name && Number(b.amount) === Number(expect.amount))));
    }

    // `expect` is what the bill form showed; without it, the bill on screen now (a tap on its own button).
    function removeBudgetRow(row, expect) {
      const item = findBudget(row, expect);
      if (!item && !expect) return;
      const sent = expect || { name: item.name, amount: item.amount };
      const month = activeMonth;
      skippedBudgetRows.delete(row);
      const deleted = mutate('the bill deletion', () => {
        if (item) return removeItem(state.budgets, item);
      }, () => apiCall('deleteBudgetItem', { sheetName: month, row, expect: sent }));
      if (item) offerUndo('Deleted "' + item.name + '"', deleted, () => undoDeleteBudget(item, month));
    }

    // Undo waits for the delete, then re-adds the bill, paid again if it was paid. If it was deleted from a month you've
    // since left, only the sheet is updated.
    function undoDeleteBudget(item, month) {
      const paid = isPaidBill(item);
      const amount = paid ? item.originalBudget : item.amount;
      return mutate('the restored bill', () => {
        if (month === activeMonth) return takeOut(state.budgets, addBudgetOptimistic(item.name, amount, item.isRecurring, paid));
      }, () => saveNewBill({ sheetName: month, row: null, name: item.name, amount, isRecurring: item.isRecurring, paid }),
      applyStateIfViewing(month));
    }

    // Paid sets a bill to 0 and remembers its amount (originalBudget); Undo on its row puts that amount back. A paid bill
    // with no remembered amount opens its form instead, to ask for one rather than guess.
    function markBudgetPaid(row) {
      skippedBudgetRows.delete(row);   // a paid bill has nothing left to leave out (and comes back counted if restored)
      const item = findBudget(row);
      if (item) return setBudgetAmount(item, 0, Number(item.amount));
    }
    // ---- "Tick <bill> paid?": after a money-out spend is saved whose words are an unpaid bill's whole name ----
    // Case and extra spaces don't matter; a longer phrase ("Rent car" for a bill "Rent") or a part of one is no match.
    // Only a bill still to pay (money out, not ticked, not still saving) can be ticked. Two bills with the same name
    // (or one still saving) are ambiguous, so nothing is offered. Not in What if mode (the bills have no tick there).
    const billPhrase = text => String(text == null ? '' : text).trim().replace(/\s+/g, ' ').toLowerCase();
    const isTickableBill = b => !!b && !b.pending && Number(b.amount) < 0;   // "to pay", as the Bills header counts it
    function billToTick(words, budgets) {
      const phrase = billPhrase(words);
      const same = phrase ? (budgets || []).filter(b => billPhrase(b.name) === phrase) : [];
      const open = same.filter(isTickableBill);
      return open.length === 1 && !same.some(b => b.pending) ? open[0] : null;
    }
    // Each bill is offered once a month, even after a dismiss, and it is remembered across reloads (newest 3 months kept).
    const billOfferKey = bill => billPhrase(bill.name);
    const loadBillOffers = () => { const o = lsJson(BILL_OFFERED_KEY); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; };
    const offeredIn = (all, month) => Array.isArray(all[month]) ? all[month] : [];   // (a damaged entry counts as none)
    function markBillOffered(month, bill) {
      const all = loadBillOffers(), done = offeredIn(all, month).concat(billOfferKey(bill));
      delete all[month];
      all[month] = done;   // (newest last)
      Object.keys(all).slice(0, -3).forEach(m => delete all[m]);
      lsSet(BILL_OFFERED_KEY, JSON.stringify(all));
    }
    function forgetBillOffers(month) {   // a month made or replaced by Start new month begins with none offered
      const all = loadBillOffers();
      if (delete all[month]) lsSet(BILL_OFFERED_KEY, JSON.stringify(all));
    }
    function offerBillTick(month, words) {
      if (month !== activeMonth || whatIfMode) return;   // the screen has moved to another month meanwhile, or the bills have no tick
      const bill = billToTick(words, state.budgets);
      if (!bill || offeredIn(loadBillOffers(), month).includes(billOfferKey(bill))) return;
      markBillOffered(month, bill);
      showToast('Tick ' + bill.name + ' paid?', { kind: 'info', cut: [5, 5 + bill.name.length], actionLabel: 'Tick', actionIcon: 'check', duration: 9000, keep: true,
        onAction: () => tickOfferedBill(month, bill.row, bill.name) });
    }
    // The bill's own tick (markBudgetPaid), if it is still that bill and still to pay; Undo puts it back as the Undo on a paid bill's row does.
    function tickOfferedBill(month, row, name) {
      const item = findBudget(row);
      if (month !== activeMonth || whatIfMode || !isTickableBill(item) || item.name !== name) return;
      const done = markBudgetPaid(row);
      offerUndo('Ticked ' + name + ' paid', done, () => undoOfferedTick(month, row, name));
    }
    // Undo of that Tick: only if it is the same month and bill and the bill is still paid (it may have been changed since).
    function undoOfferedTick(month, row, name) {
      const item = findBudget(row);
      if (month !== activeMonth || whatIfMode || !item || item.name !== name || !isPaidBill(item)) return;
      restoreBudget(row);
    }
    function restoreBudget(row) {
      const item = findBudget(row);
      if (!item) return;
      // Nothing remembered to go back to: the form asks for the amount, so here the keypad does come up.
      if (!item.originalBudget) { openBudgetFormForRow(row); document.getElementById('inpBudAmt').focus(); return; }
      setBudgetAmount(item, Number(item.originalBudget), Number(item.originalBudget));
    }
    function setBudgetAmount(item, newAmt, origAmt) {
      const expect = { name: item.name, amount: item.amount };
      return mutate('the bill update', () => {
        const undo = keepFields(item, ['amount', 'originalBudget']);
        if (newAmt === 0 && item.amount !== 0) item.originalBudget = item.amount;
        item.amount = newAmt;
        return undo;
      }, () => apiCall('updateBudgetRow', { sheetName: activeMonth, row: item.row, newAmount: newAmt, originalBudget: origAmt, expect }));
    }

    // ================= OWED & SPLITS PANEL =================
    function setSplitPanel(mode) {
      splitPanelMode = mode;
      document.getElementById('panel_pending').classList.toggle('hidden', mode !== 'pending');
      document.getElementById('panel_settled').classList.toggle('hidden', mode !== 'settled');
      markChoice('pill_', ['pending', 'settled'], mode, SEG_ON, SEG_OFF);
      showSettleAll();
    }

    // Friends you split with: their quick-tap chips, the split rows and the "Paid back" list all use this list. The
    // names live in the private backend, not in this public page: every reply carries them (`config`), and this device
    // keeps the last ones it was sent, so they are there offline too. Until the first reply, there are none.
    let PEOPLE = [];
    let QUICK_SPLIT = '';   // the person on the "Half w/ ..." and "All ...'s" buttons
    let configShown = '';   // the names last applied: every reply carries them, but the chips are only rebuilt (which
                            // would interrupt typing in a split) when they have actually changed
    function applyConfig(cfg, remember) {
      if (!cfg || typeof cfg !== 'object' || JSON.stringify(cfg) === configShown) return;
      configShown = JSON.stringify(cfg);
      const names = (Array.isArray(cfg.people) ? cfg.people : []).map(p => String(p).trim().toLowerCase())
        .filter((p, i, all) => /^\S{1,30}$/.test(p) && p !== 'marcus' && p !== 'savings' && all.indexOf(p) === i);
      PEOPLE = names;
      QUICK_SPLIT = names.indexOf(String(cfg.quickSplit || '').trim().toLowerCase()) !== -1 ? String(cfg.quickSplit).trim().toLowerCase() : '';
      SETTLED_PREFIX = new RegExp('^(' + names.concat('savings').map(escRe).join('|') + ')\\b', 'i');
      setSpendWords(cfg.spendWords);
      const startsWithOneOf = list => {   // a test for a row's words (null with none)
        const words = (Array.isArray(list) ? list : []).map(spendKey).filter(Boolean);
        return words.length ? new RegExp('^(' + words.map(escRe).join('|') + ')(?=$| )') : null;
      };
      MY_SAVINGS = startsWithOneOf(cfg.mySavings);
      TO_SAVINGS = startsWithOneOf(cfg.toSavings);
      if (remember) lsSet(CONFIG_KEY, configShown);
      renderPersonChips();
      renderQuickSplit();
    }
    function loadSavedConfig() {
      applyConfig(lsJson(CONFIG_KEY), false);
    }
    // "Half with ..." and "All ...'s" in the Who's paying list are named after QUICK_SPLIT, and only offered with one.
    window.addEventListener('resize', () => fitWhoSeg());   // unfolding the phone, or a text-size change
    function renderQuickSplit() {
      if (!QUICK_SPLIT && (formSplit === 'half' || formSplit === 'all')) selectSplit('100_me');
      else updateSplitSummary();
    }
    // (the same border and weight on and off, so ticking a chip never moves its neighbours). The tap area is added where a
    // chip row is drawn: the Add sheet's split chips sit tight under Split equally (hit-28), Someone paid for me's do not (hit-32).
    const CHIP_ON = 'px-2.5 py-1 rounded-lg border border-transparent font-semibold ' + PICKED;
    const CHIP_OFF = 'px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold';
    const SPLIT_CHIP_HIT = 'hit hit-28';
    function renderPersonChips() {
      document.getElementById('personChips').innerHTML = PEOPLE.concat('marcus').map(p =>
        `<button type="button" data-person="${esc(p)}" data-action="togglePersonChip" id="chip_${esc(p)}" aria-pressed="false" class="${CHIP_OFF} ${SPLIT_CHIP_HIT}">＋ ${esc(displayName(p))}</button>`).join('')
        + '<button type="button" data-action="addBlankPersonRow" class="hit hit-28 px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 font-semibold">＋ Other</button>';
      renderDynamicSplitRows();
    }

    // Owed items are written "<person> <what>" in the sheet (e.g. "sam Groceries"), so they group by first word.
    const PERSON_COLOURS = ['#8B5CF6', '#EC4899', '#F59E0B', '#06B6D4', '#10B981', '#F97316'];
    function personColour(name) {
      let h = 0;
      for (const ch of String(name)) h += ch.charCodeAt(0);
      return PERSON_COLOURS[h % PERSON_COLOURS.length];
    }
    // A name typed for a share, as the sheet stores it: lower case, one word. Owed reads the first word of
    // "<person> <what>" as the person, so "Mary Jane" is kept as "mary-jane", not taken for Mary owing "Jane Tesco".
    function splitPersonKey(name) {
      return String(name || '').trim().toLowerCase().replace(/\s+/g, '-');
    }
    // A name a share can go under: one word, and not one the sheet uses for itself (the "savings" row of a Marcus share).
    const validSplitName = key => /^\S+$/.test(key) && key !== 'savings' && key !== 'marcus';
    function owedPerson(desc) {
      const parts = partPaid(desc).base.split(/\s+/);
      return { key: (parts[0] || '').toLowerCase(), name: displayName(parts[0] || '').replace(/-([a-z])/g, (m, c) => '-' + c.toUpperCase()), what: displayName(parts.slice(1).join(' ')) || displayName(desc) };
    }
    // ---- The Owed model: one place that turns the Nationwide rows still owed into people, lines and nets ----
    // Per person (largest net first): { key, name, lines, toYou (sum of the plus lines' owed), youOwe (sum of the minus lines,
    // as a positive number), net (toYou - youOwe, the usual 0.005 threshold: |net| < 0.005 is 0), side: 'owed' | 'owe' | 'square' }.
    // A line: { row, desc (the sheet's words), what (words without the person and any marker), ts (clientTs or 0), amount (the
    // sheet's), paid (part paid so far, plus lines only), owed (what is still owed on it, signed like amount: 0 when settled),
    // kind: 'extra' | 'less' | 'refund' (a share of a refund) | 'iowe' (any other minus) | 'share' (has a save time) | 'typed' }.
    // Only rows still ticked as owed count; the "start" and "paycheck" rows never do.
    const money2 = n => Math.round(Number(n) * 100) / 100;
    function owedLines(st) {
      const groups = Object.create(null);
      ((st && st.checking) || []).filter(r => r.need && !r.pending && !isStartRow(r) && !isPayRow(r)).forEach(r => {
        const amount = Number(r.amount || 0), p = owedPerson(r.desc), pp = partPaid(r.desc), plus = amount > 0;
        const paid = plus ? Math.min(pp.paid, amount) : 0, el = extraLess(r.desc);
        const kind = el || (!plus ? (/^refund /i.test(p.what) ? 'refund' : 'iowe') : r.clientTs ? 'share' : 'typed');
        const g = groups[p.key] || (groups[p.key] = { key: p.key, name: p.name, lines: [], toYou: 0, youOwe: 0, net: 0, side: 'square' });
        const owed = money2(amount - paid);
        g.lines.push({ row: r.row, desc: r.desc, what: p.what, ts: Number(r.clientTs) || 0, amount, paid, owed, kind });
        if (owed > 0) g.toYou = money2(g.toYou + owed); else g.youOwe = money2(g.youOwe - owed);
      });
      return Object.values(groups).map(g => {
        const net = money2(g.toYou - g.youOwe);
        return { ...g, net: Math.abs(net) < 0.005 ? 0 : net, side: net >= 0.005 ? 'owed' : net <= -0.005 ? 'owe' : 'square' };
      }).sort((a, b) => b.net - a.net);
    }
    // The header figures: what is owed to you (people whose net is positive) and what you owe (negative nets, as a positive number).
    function owedTotals(groups) {
      return {
        toYou: money2(groups.reduce((t, g) => t + Math.max(0, g.net), 0)),
        youOwe: money2(groups.reduce((t, g) => t - Math.min(0, g.net), 0)),
      };
    }
    // One person's lines in the order a payback clears them: what you owe them first, then oldest first (save time; rows with
    // no time after the timed ones, by row).
    function payOrder(lines) {
      const order = (a, b) => (a.ts && b.ts ? a.ts - b.ts : a.ts ? -1 : b.ts ? 1 : 0) || a.row - b.row;
      return lines.filter(l => l.owed < 0).sort(order).concat(lines.filter(l => l.owed > 0).sort(order));
    }
    // Plans a lump payback of `amount` from one person's lines (owedLines(st)[i].lines). Every minus line (you owe them) is
    // ticked first and its size joins the money to share out; plus lines are then ticked in payOrder while the money lasts, and
    // the next one takes the rest as a part-paid marker.
    // Refused (ok false, error 'amount' | 'over', message) for an amount that is not above zero or is more than the net owed.
    // Returns { ok, rows: [{ row, expect: { desc, amount, need }, set: { need, paid } }] (only lines that change), preview:
    // [{ row, state: 'cleared' | 'part' | 'untouched', left (still owed on it, plus lines), paid }] in the order they clear,
    // net (before) }. Pass the person's name to put it in the message.
    function planPayment(lines, amount, name) {
      const toP = n => Math.round(n * 100), net = lines.reduce((t, l) => t + toP(l.owed), 0), want = toP(Number(amount));
      if (!(want > 0)) return { ok: false, error: 'amount', message: AMOUNT_HINT, net: net / 100, rows: [], preview: [] };
      if (want > net) return { ok: false, error: 'over', net: net / 100, rows: [], preview: [],
        message: (name || 'They') + ' owe' + (name ? 's' : '') + ' ' + fmtGBPReal(net / 100) + ', so ' + fmtGBPReal(want / 100) + ' is more than that.' };
      let pool = want;
      const rows = [], preview = [], expectOf = l => ({ desc: l.desc, amount: l.amount, need: true });
      payOrder(lines).forEach(l => {
        const left = toP(l.owed);   // (below zero for what you owe them: always cleared, and it adds to the pool)
        if (pool >= left && pool > 0) {
          pool -= left;
          rows.push({ row: l.row, expect: expectOf(l), set: { need: false, paid: 0 } });
          preview.push({ row: l.row, state: 'cleared', left: 0, paid: 0 });
        } else if (pool > 0) {
          const paid = toP(l.paid) + pool;
          rows.push({ row: l.row, expect: expectOf(l), set: { need: true, paid: paid / 100 } });
          preview.push({ row: l.row, state: 'part', left: (left - pool) / 100, paid: paid / 100 });
          pool = 0;
        } else preview.push({ row: l.row, state: 'untouched', left: l.owed, paid: l.paid });
      });
      return { ok: true, rows, preview, net: net / 100 };
    }
    // The Owed model over what is on screen. Rows still saving join in too, under a text row id ("p0"), so they show
    // "saving…" but can never be ticked or planned for a payment (those use owedLines(state): saved rows only).
    // `saving`: a line of theirs is still saving, on screen or only in the queue. "All paid back" and "Everyone paid" leave them
    // until it is saved: half of what is between you is not to be cleared.
    function owedGroupsNow() {
      let n = 0;
      const queued = queuedOwedKeys();
      return owedLines({ checking: state.checking.map(r => r.pending ? { ...r, pending: false, row: 'p' + n++ } : r) })
        .map(g => ({ ...g, saving: g.lines.some(lineSaving) || queued.has(g.key) }));
    }
    const lineSaving = l => typeof l.row === 'string';
    // What is in the queue for the month on screen (waiting, being sent or set aside). A sync takes its "saving…" rows off the screen.
    const queuedHere = () => loadOutbox().filter(x => { const p = x.payload || {}; return !p.sheetName || p.sheetName === activeMonth; });
    // The people (owedPerson keys) whose Owed lines will change when the queue is sent: an I owe, a share or the savings share still
    // owed, or the Undo of a deleted line or spend. (queuedFor says which accounts change: a new kind of save goes in both.)
    function queuedOwedKeys() {
      const words = queuedHere().flatMap(({ payload: p = {} }) => p.restore
        ? (p.rows || []).filter(r => r.acct === 'checking' && r.need).map(r => r.desc).concat((p.untrim || []).map(t => t.back.desc))
        : [p.iOwe && p.person, p.need && p.merchant, p.markNeed && Number(p.marcusShare) > 0 && 'savings', ...(p.splits || []).map(s => s.need && s.person)]);
      return new Set(words.filter(Boolean).map(w => owedPerson(w).key));
    }
    // Only a person who owes you something (never the month's own "savings" share, which is money moved, not paid back by a person).
    const canPayBack = g => g.net > 0 && g.key !== 'savings';
    // ---- "Send them what they owe": a plain message for the phone's own share sheet (copied, on a computer) ----
    // One line per owed item with its date when known ("Tesco · Sat 5 Dec  £23.40"); a part-paid line says what is left
    // instead ("Waitrose · Sat 12 Dec · £12.30 left"); a line you owe them is negative. When they owe you overall (net above
    // zero): "here's what you owe me" and a Total, minus lines included. Otherwise it says where you stand, and the last line
    // says who owes whom. Real figures (fmtGBPReal): this is the text that leaves the app, Pub mode or not.
    function owedMessage(g, now) {
      const owing = g.net > 0;
      const lines = g.lines.map(l => {
        const day = dayLabel(l.ts, now, true), what = (l.what || 'Shared') + (day ? ' · ' + day : '');
        if (l.paid > 0 && l.owed > 0) return what + ' · ' + fmtGBPReal(l.owed) + ' left';
        return what + '  ' + (!owing && l.owed < 0 ? 'I owe you ' + fmtGBPReal(-l.owed) : fmtGBPReal(l.owed));
      });
      const net = g.net > 0 ? 'you owe me ' + fmtGBPReal(g.net) : g.net < 0 ? 'I owe you ' + fmtGBPReal(-g.net) : 'all square';
      return 'Hi ' + g.name + (owing ? ", here's what you owe me:" : ", here's where we stand:") + '\n\n' + lines.join('\n')
        + '\n\n' + (owing ? 'Total  ' + fmtGBPReal(g.net) : 'Net  ' + net) + '\n\nThanks!';
    }
    async function shareOwed(personKey) {
      const g = owedGroupsNow().find(x => x.key === personKey);
      if (!g) return;
      const text = owedMessage(g);
      if (navigator.share) {
        try { await navigator.share({ text }); return; }
        catch (e) { if (e && e.name === 'AbortError') return; }   // cancelled; any other refusal: copy it instead
      }
      try {
        await navigator.clipboard.writeText(text);
        showToast('Copied. Paste it into a message to ' + g.name + '.', { kind: 'info' });
      } catch (e) {
        showToast("Couldn't copy the message.", { kind: 'error' });
      }
    }
    const amtTone = n => n < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400';

    // A minus row listed under Paid back: your passing on a friend's (or savings') share of money in, which has been ticked
    // off. Any other minus row (a spend like "Jo Malone", the month's own savings row) is not one.
    // A settled "less" line (money taken off a payback) and a settled "<person> Refund ..." share are passed-on money too,
    // even with no spend to find them by.
    function isPassedOn(r, spends, marcus) {
      return SETTLED_PREFIX.test(r.desc.trim()) && (isShareOfRefund(spends, r, marcus)
        || (Number(r.amount) < 0 && passedOnWords(r.desc)));
    }
    function renderSplits() {
      const spends = ['amex', 'barclays', 'checking'].flatMap(acct => (state[acct] || []).filter(r => !r.pending).map(r => ({ ...r, acct })));
      const marcus = (state.marcus || []).filter(r => !r.pending).map(r => ({ ...r, acct: 'marcus' }));
      const reimb = state.checking.filter(r =>
        (r.need || r.amount > 0 || (r.amount < 0 && isPassedOn(r, spends, marcus))) && !isStartRow(r) && !isPayRow(r) && !isBankFix(r)
      );
      const settled = reimb.filter(r => !r.need && (r.amount > 0 || SETTLED_PREFIX.test(r.desc.trim())));
      // One net per person (a line you owe them takes off what they owe you): the header, Home, the groups and the message all read it.
      const groups = owedGroupsNow();
      const { toYou: owedToYou, youOwe } = owedTotals(groups);
      document.getElementById('sumPending').innerHTML = !(youOwe >= 0.005) ? esc(fmtGBP(owedToYou)) + ' owed to you'
        : (owedToYou >= 0.005 ? `<span class="block">${esc(fmtGBP(owedToYou))} owed to you</span>` : '')
          + `<span class="block text-rose-600 dark:text-rose-400">You owe ${esc(fmtGBP(youOwe))}</span>`;

      showSettleAll();
      const who = g => esc(onScreen(g.name));   // (a row typed into the sheet as "£50 taxi" has a figure for a name)
      const avatar = g => `<span class="w-8 h-8 rounded-full shrink-0 inline-flex items-center justify-center text-sm font-bold" style="background:${personColour(g.key)}26;color:${personColour(g.key)}">${esc(g.name.charAt(0) || '?')}</span>`;
      const now = new Date();
      // The faint lines under an item's name: the day it was saved (a row typed into the sheet has none: no made-up day), and,
      // for a part-paid one, what is left and what has arrived, on a line of its own; that one is not clipped, it may run on under the
      // amount (the amount sits beside the line above it) but stops short of the tick.
      const faint = t => '<span class="block text-xs text-slate-500 dark:text-slate-400 truncate">' + t + '</span>';
      const dateLine = r => { const d = dayLabel(r.clientTs, now, true); return d ? faint(d) : ''; };
      const lineNote = l => (dayLabel(l.ts, now, true) ? faint(dayLabel(l.ts, now, true)) : '')
        + (l.paid > 0 && l.owed > 0 ? '<span class="block text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">' + esc(fmtGBP(l.owed)) + ' left · ' + esc(fmtGBP(l.paid)) + ' paid</span>' : '');
      const count = g => g.lines.length + (g.lines.length === 1 ? ' item' : ' items');
      const link = 'min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300';

      // Phone Home: one line per person; each one opens the Owed tab.
      const summary = `<div class="owed-summary">${groups.map(g => `
          <button type="button" data-action="setView" data-arg="pending" class="w-full py-2 flex items-center gap-3 text-left">
            ${avatar(g)}
            <span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-slate-900 dark:text-white truncate">${who(g)}</span>
              <span class="block text-xs text-slate-600 dark:text-slate-300">${g.net <= -0.005 ? 'You owe ' + who(g) : count(g)}</span></span>
            <span class="shrink-0 whitespace-nowrap tabular-nums text-sm font-semibold ${amtTone(g.net)}">${fmtSigned(g.net)}</span>
            <span class="text-slate-400">${icon('chevron_right', 'w-4 h-4')}</span>
          </button>`).join('')}
        </div>`;

      // Owed tab (and desktop): every item, grouped by person.
      const full = `<div class="owed-groups divide-y divide-slate-100 dark:divide-slate-800/70">${groups.map(g => `
          <div class="py-2">
            <div class="flex items-center gap-3 py-1">
              ${avatar(g)}
              <span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-slate-900 dark:text-white truncate">${who(g)}</span>
                <span class="block text-xs text-slate-600 dark:text-slate-300 tabular-nums">${count(g)} · ${g.net <= -0.005
                  ? `<span class="text-rose-600 dark:text-rose-400">you owe ${who(g)} ${esc(fmtGBP(-g.net))}</span>` : fmtSigned(g.net)}</span></span>
              ${g.lines.length > 1 && !g.saving ? `<button type="button" data-person="${esc(g.key)}" data-action="handleSettlePerson" aria-label="All paid back, ${who(g)}" class="${PILL_GO}">All paid back</button>` : ''}
            </div>
            ${g.lines.map(l => `
              <div class="pl-11 py-1.5 flex items-center gap-2 text-sm">
                <span class="min-w-0 flex-1"><span class="block truncate text-slate-700 dark:text-slate-200">${esc(onScreen(l.what))}</span>${lineNote(l)}</span>
                <span class="shrink-0 whitespace-nowrap tabular-nums ${amtTone(l.owed)}">${fmtSigned(l.owed)}</span>
                ${lineSaving(l)
                  ? SAVING_TAG
                  : `<button type="button" data-action="markPaidBack" data-row="${l.row}" aria-label="Mark ${who(g)} ${esc(onScreen(l.what))} paid back" class="${TICK_BTN}">${icon('check', 'w-3.5 h-3.5')}</button>`}
              </div>`).join('')}
            ${g.net > 0 ? `<div class="pl-11 max-[399px]:pl-0 flex flex-wrap gap-x-4">
              ${canPayBack(g) && g.lines.some(l => !lineSaving(l)) ? `<button type="button" data-person="${esc(g.key)}" data-action="openOwedPay" aria-label="Record what ${who(g)} paid"
                      class="${link}">${icon('pound', 'w-3.5 h-3.5')}${who(g)} paid…</button>` : ''}
              <button type="button" data-person="${esc(g.key)}" data-action="shareOwed" aria-label="Send what they owe, ${who(g)}"
                      class="${link}">${icon('share', 'w-3.5 h-3.5')}Send what they owe</button>
            </div>` : ''}
          </div>`).join('')}</div>`;

      document.getElementById('panel_pending').innerHTML = groups.length ? summary + full
        : emptyRow('Nothing owed', 'py-4');

      const settledShown = showAll.settled ? settled : settled.slice(0, SETTLED_PREVIEW);
      document.getElementById('panel_settled').innerHTML = '<div class="divide-y divide-slate-100 dark:divide-slate-800/70">' + settledShown.map(r => `
          <div class="py-1.5 flex items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
            <span class="min-w-0 flex items-start gap-1.5">${icon('check', 'w-3.5 h-3.5 mt-0.5 text-emerald-500')} <span class="min-w-0"><span class="block truncate">${esc(onScreen(displayName(r.desc)))}</span>${dateLine(r)}</span></span>
            <div class="flex items-center gap-2 shrink-0">
              <span class="whitespace-nowrap tabular-nums ${amtTone(r.amount)}">${fmtSigned(r.amount)}</span>
              ${r.pending ? SAVING_TAG
                : `<button type="button" data-action="undoPaidBack" data-row="${r.row}" aria-label="Undo ${esc(onScreen(displayName(r.desc)))} paid back" class="${PILL_QUIET}">Undo</button>`}
            </div>
          </div>
        `).join('') + '</div>' + (settled.length ? '' : quietRow('Nothing paid back yet')) + showMoreBtn('settled', settled.length, SETTLED_PREVIEW);
    }

    // What a Nationwide row held when the screen showed it. The server refuses the change if it now holds something else.
    const expectOf = r => ({ desc: r.desc, amount: r.amount });
    const holds = (r, expect) => r.desc === expect.desc && r.amount === expect.amount;

    function toggleSplitNeed(row, setNeed) {
      const item = state.checking.find(r => r.row === row && !r.pending);
      if (!item) return;
      const expect = expectOf(item);
      mutate('the paid-back change', () => {
        const undo = keepFields(item, ['need']);
        item.need = setNeed;
        return undo;
      }, () => apiCall('toggleNeedFlag', { sheetName: activeMonth, row, setNeed, expect }));
    }

    // ---- "<Name> paid…": a lump payback shared out over one person's lines (planPayment decides which) ----
    // The sheet shows the plan as you type: what clears (struck through), what takes a part payment, and what is still owed.
    // Saved with one owedPayment (the rows are checked and written together by the server); Undo sends the same rows back
    // with the changes reversed and the amount negated. Only saved rows count (owedLines(state)); rows still saving wait.
    let owedPayKey = null;   // the person whose sheet is open (null when closed)
    const owedPayGroup = () => owedLines(state).find(g => g.key === owedPayKey);
    const withMarker = (desc, paid) => { const base = partPaid(desc).base; return paid > 0 ? base + ' (paid ' + paid.toFixed(2) + ')' : base; };
    // A refusal from planPayment carries real figures; on screen they follow Pub mode.
    const onScreen = text => pubOn ? maskMoney(text) : text;

    function openOwedPay(personKey) {
      const g = owedLines(state).find(x => x.key === personKey);
      if (!g || !canPayBack(g)) return;
      owedPayKey = personKey;
      document.getElementById('owedPayAmount').value = '';
      clearFieldError('owedPayAmount');
      renderOwedPay();
      document.getElementById('owedPayModal').classList.remove('hidden');
      document.getElementById('owedPayAmount').focus();
    }
    function closeOwedPay() {
      document.getElementById('owedPayModal').classList.add('hidden');
      owedPayKey = null;
    }

    // Brings the open sheet up to date: the plan for what is typed, the lines it touches and the Save button. (Runs on every
    // draw of the screen too, as the figures may change underneath it.)
    function renderOwedPay() {
      if (!owedPayKey) return;
      const g = owedPayGroup();
      if (!g || !canPayBack(g)) return closeOwedPay();   // nothing owed any more
      const typed = amountIn('owedPayAmount'), has = document.getElementById('owedPayAmount').value.trim() !== '';
      const unreadable = has && Number.isNaN(typed);   // e.g. "12,50": say so rather than only greying Save
      const plan = has && !unreadable ? planPayment(g.lines, typed, g.name) : null;
      const byRow = new Map(g.lines.map(l => [l.row, l]));
      const shown = plan && plan.ok ? plan.preview : payOrder(g.lines).map(l => ({ row: l.row, state: 'untouched', left: l.owed, paid: l.paid }));
      const now = new Date(), name = onScreen(g.name);
      document.getElementById('owedPayTitle').textContent = name + ' paid';
      document.getElementById('owedPayHint').textContent = 'Ticks off the oldest first.' + (g.lines.some(l => l.owed < 0) ? ' What you owe ' + name + ' comes off first.' : '');
      document.getElementById('owedPayList').innerHTML = shown.map(p => {
        const l = byRow.get(p.row), done = p.state === 'cleared', part = p.state === 'part';
        const day = dayLabel(l.ts, now, true), left = l.owed > 0 && (part || p.paid > 0) ? esc(fmtGBP(p.left)) + ' left' : '';
        const note = [day, left].filter(Boolean).join(' · ');
        const mark = done ? '<span class="w-6 h-6 shrink-0 rounded-full inline-flex items-center justify-center bg-emerald-500 text-slate-950">' + icon('check', 'w-3.5 h-3.5') + '</span>'
          : part ? '<span class="w-6 h-6 shrink-0 inline-flex items-center justify-center text-emerald-500">' + icon('contrast', 'w-6 h-6') + '</span>'
          : '<span class="w-6 h-6 shrink-0 rounded-full border border-slate-300 dark:border-slate-600"></span>';
        return `<div class="py-2 flex items-center gap-3 text-sm">
            <span class="min-w-0 flex-1"><span class="block truncate font-medium ${done ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'}">${esc(onScreen(l.what))}</span>${note ? '<span class="block text-xs truncate text-slate-500 dark:text-slate-400">' + note + '</span>' : ''}</span>
            <span class="tabular-nums ${done ? 'line-through ' : ''}${amtTone(l.amount)}">${esc(fmtGBP(l.amount))}</span>${mark}
          </div>`;
      }).join('');
      const msg = document.getElementById('owedPayMsg'), partLine = plan && plan.ok && shown.find(p => p.state === 'part');
      msg.textContent = unreadable ? AMOUNT_HINT : plan && !plan.ok ? onScreen(plan.message) : '';
      msg.classList.toggle('hidden', !(unreadable || (plan && !plan.ok)));
      const foot = document.getElementById('owedPayAfter');
      foot.classList.toggle('hidden', !(plan && plan.ok));
      if (plan && plan.ok) {
        const still = Math.round((plan.net - typed) * 100) / 100;
        document.getElementById('owedPayStill').textContent = still > 0.004 ? fmtGBP(still) + ' still owed' : 'Nothing left owed';
        document.getElementById('owedPayStays').textContent = partLine ? onScreen(byRow.get(partLine.row).what) + ' stays on the list' : '';
      }
      const btn = document.getElementById('btnOwedPay');
      btn.textContent = plan && plan.ok ? 'Save ' + fmtGBP(typed) + ' as paid back' : 'Save as paid back';
      btn.disabled = has && !(plan && plan.ok);   // dimmed only while the sheet says why; tapped with nothing typed, it asks for an amount
    }

    // The same rows changed on screen at once (forward, or the Undo's reversal): found by row and what they held, never by position.
    function applyOwedRows(rows) {
      const hit = rows.map(x => [state.checking.find(r => r.row === x.row && !r.pending && r.desc === x.expect.desc && r.amount === x.expect.amount), x]).filter(([it]) => it);
      const undos = hit.map(([it]) => keepFields(it, ['need', 'desc']));
      hit.forEach(([it, x]) => { it.need = x.set.need; it.desc = it.amount > 0 ? withMarker(it.desc, x.set.need ? x.set.paid : 0) : it.desc; });
      return () => undos.forEach(u => u());
    }
    // What undoes a payment: every row expects what the payment left and puts back what it found.
    const reverseOwedRows = rows => rows.map(x => ({ row: x.row,
      expect: { desc: x.expect.amount > 0 ? withMarker(x.expect.desc, x.set.need ? x.set.paid : 0) : x.expect.desc, amount: x.expect.amount, need: x.set.need },
      set: { need: x.expect.need, paid: partPaid(x.expect.desc).paid } }));

    function submitOwedPay() {
      if (!owedPayKey) return;
      const g = owedPayGroup();
      if (!g) return closeOwedPay();
      const amount = checkedAmount('owedPayAmount', true);
      if (amount === null) return;
      const plan = planPayment(g.lines, amount, g.name);
      if (!plan.ok) return showFieldError('owedPayAmount', onScreen(plan.message));
      closeOwedPay();
      const month = activeMonth, person = g.key, rows = plan.rows;
      const saved = mutate('the payback', () => applyOwedRows(rows),
        () => apiCall('owedPayment', { sheetName: month, clientId: newClientId(), person, amount, rows }));
      offerUndo('Saved ' + fmtGBP(amount) + ' as paid back from ' + g.name, saved, () => undoOwedPay(month, person, amount, rows));
    }
    // Undo of a payment (offerUndo waits for it to be in the sheet). Shown at once like any save; if the sheet has since
    // changed under one of the rows, the server refuses the whole Undo and the screen goes back to what the sheet holds.
    function undoOwedPay(month, person, amount, rows) {
      const back = reverseOwedRows(rows);
      return mutate('the Undo', () => { if (month === activeMonth) return applyOwedRows(back); },
        () => apiCall('owedPayment', { sheetName: month, clientId: newClientId(), person, amount: -amount, rows: back }),
        applyStateIfViewing(month));
    }

    // Who "Everyone paid" clears: everyone but the people you owe on balance (Jon, 2026-12-24: what he owes is left alone).
    // Someone who owes you on balance (or is all square) is cleared whole, the odd line you owe them included, as their own
    // "All paid back" does; so is the month's savings share. Someone with a line still saving waits (owedGroupsNow).
    function settleAllKeys() {
      return owedGroupsNow().filter(g => g.side !== 'owe' && !g.saving).map(g => g.key);
    }
    // Shown on the Still owed list only (it acts on that list), and only for two people or more: with one, their own
    // "All paid back" (or the item's tick) does the same job.
    function showSettleAll() {
      document.getElementById('btnSettleAll').classList.toggle('hidden', splitPanelMode !== 'pending' || settleAllKeys().length < 2);
    }

    // "All paid back" for one person: same save as the overall button, just their rows.
    function handleSettlePerson(personKey) {
      settleOwed(state.checking.filter(r => r.need && !r.pending && owedPerson(r.desc).key === personKey));
    }

    // Items still saving have no real row yet, so they are left as they are (they stay in the list as "saving…").
    function handleSettleAll() {
      const keys = settleAllKeys();
      settleOwed(state.checking.filter(r => r.need && keys.includes(owedPerson(r.desc).key)));
    }

    function settleOwed(items) {
      if (!items.length) return;
      const rows = items.map(r => r.row);
      const expect = items.map(expectOf);
      const month = activeMonth;
      const settled = mutate('the payback', () => {
        const undos = items.map(r => keepFields(r, ['need']));
        items.forEach(r => { r.need = false; });
        return () => undos.forEach(u => u());
      }, () => apiCall('settleAllNeeds', { sheetName: month, rows, expect }));
      offerUndo(rows.length === 1 ? 'Marked 1 item paid back' : 'Marked ' + rows.length + ' items paid back', settled,
        () => undoSettle(rows, expect, month));
    }

    // Undo of "All paid back" or "Everyone paid" (offerUndo waits for it to be in the sheet): one save ticks every row as owed again,
    // after the server has checked each still holds what it did; if any changed meanwhile, none is ticked, the screen
    // goes back and the sheet is fetched to show what it holds.
    // Shown at once like any save. If you've since left that month, only the sheet is updated.
    function undoSettle(rows, expects, month) {
      return mutate('the Undo', () => {
        if (month !== activeMonth) return;
        const items = rows.map((row, i) => state.checking.find(r => r.row === row && !r.pending && holds(r, expects[i]))).filter(Boolean);
        const undos = items.map(r => keepFields(r, ['need']));
        items.forEach(r => { r.need = true; });
        return () => undos.forEach(u => u());
      }, () => apiCall('settleAllNeeds', { sheetName: month, rows, expect: expects, setNeed: true }),
      applyStateIfViewing(month));
    }

    // ================= TRANSACTIONS & INTERLEAVED FEED =================
    function markTxFilter(flt) {
      txFilter = flt;
      markChoice('txf_', ['all'].concat(ACCTS), flt,
        'hit px-2.5 py-1 rounded-lg ' + PICKED, 'hit px-2.5 py-1 rounded-lg ' + UNPICKED);
    }
    function setTxFilter(flt) {
      markTxFilter(flt);
      renderTransactions();
    }
    // A filter that is still on while its panel is folded away: a pill, tap it to clear (Activity and Bills). `arg` goes in data-arg.
    const clearChip = (label, action, arg) => `<button type="button" data-action="${action}"${arg ? ` data-arg="${arg}"` : ''} aria-label="Clear filter: ${esc(label)}" class="${PILL_GO} inline-flex items-center gap-1.5">${esc(label)}<span aria-hidden="true">✕</span></button>`;
    // Phone Activity tab: the account filters and search sit behind one button (renderBudFilterUi does the same for Bills: keep them alike). While they are folded away, any
    // still on shows as a chip (tap to clear). They start folded away each time you open the tab.
    let txFiltersOpen = false;
    function toggleTxFilters() {
      closeMenu();   // the header's buttons stop the page click that would close it
      txFiltersOpen = !txFiltersOpen;
      renderTransactions();
    }
    function clearTxSearch() {
      document.getElementById('txSearch').value = '';
      renderTransactions();
    }
    function renderTxFilterUi(q) {
      const btn = document.getElementById('txFilterBtn');
      btn.setAttribute('aria-expanded', String(txFiltersOpen));
      document.getElementById('txFilterPanel').classList.toggle('hidden', !txFiltersOpen);
      const chips = txFiltersOpen ? [] : [
        txFilter !== 'all' ? clearChip(ACCOUNT_CARDS[txFilter].name + ' only', 'showAllAccounts') : '',
        q ? clearChip('"' + onScreen(q) + '"', 'clearTxSearch') : ''
      ].filter(Boolean);
      const box = document.getElementById('txActive');
      box.innerHTML = chips.join('');
      box.classList.toggle('hidden', !chips.length);
    }

    // The phone's Activity tab shows the whole list, with this month's card spending on top. Tapping a category
    // there filters the list to that category's card spends. That, the account filter and the search belong to the
    // tab: they are cleared when you leave it, and phone Home (which has none of them) shows the latest few spends.
    let actCat = null;
    function setActCat(cat) {
      actCat = actCat === cat ? null : cat;
      renderTransactions();
    }
    const CAT_ICON_NAMES = { 'Groceries': 'cat_groceries', 'Eating out': 'cat_eating', 'Transport': 'cat_transport', 'Bills & subscriptions': 'cat_bills', 'Shopping': 'cat_shopping', 'Travel': 'cat_travel', 'Entertainment': 'cat_entertainment', 'Health': 'cat_health', 'Other': 'cat_other' };

    function renderActSpend() {
      const box = document.getElementById('actSpend');
      if (!box) return;
      const k = spendField();
      const sum = spendFor(activeMonth, loadSpendOverrides(), { ask: true, guess: true }).sum;
      const cats = sum.categories.filter(c => c[k] > 0.005).sort((a, b) => b[k] - a[k]);
      if (actCat && !cats.some(c => c.cat === actCat)) actCat = null;
      const sel = actCat && cats.find(c => c.cat === actCat);
      // Redrawn on every tap: the row stays where it was scrolled to, so the chip you tapped stays in sight.
      const oldChips = box.querySelector('.chip-row'), along = oldChips ? oldChips.scrollLeft : 0;
      const what = k === 'share' ? (sel ? esc(sel.cat) + ', your share' : 'Your spending this month') : (sel ? esc(sel.cat) + ' on cards' : 'Spent on cards this month');
      box.innerHTML = `
        <div class="flex items-center gap-3.5 pb-3">
          <div class="min-w-0 flex-1">
            <div class="text-sm text-slate-500 dark:text-slate-400">${what}</div>
            <div class="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">${fmtGBP(sel ? sel[k] : sum[k])}</div>
          </div>
          <button type="button" data-action="openSpendModal" class="${PILL_QUIET}">Details</button>
        </div>
        ${cats.length ? `<div class="chip-row flex gap-2 overflow-x-auto">${cats.map(c => {
          const on = actCat === c.cat;
          return `<button type="button" data-cat="${esc(c.cat)}" data-action="setActCat" aria-pressed="${on}"
                    class="hit shrink-0 h-9 px-3 rounded-full border text-sm font-semibold inline-flex items-center gap-1.5 ${on ? 'border-emerald-500 bg-emerald-500/10 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}">
                    ${esc(c.cat)}<span class="tabular-nums font-medium text-slate-500 dark:text-slate-400">${fmtGBP(c[k])}</span></button>`;
        }).join('')}</div>` : '<p class="text-sm text-slate-500 dark:text-slate-400">' + (k === 'share' && sum.charged > 0.005 ? 'All of this month\'s card spending was paid back.' : 'No card spending recorded in this month yet.') + '</p>'}`;
      const chips = box.querySelector('.chip-row');
      if (chips) chips.scrollLeft = along;
    }

    // Activity shows a part-paid share (a Nationwide owed row whose words end "(paid X.XX)", the rows owedLines counts as
    // part paid) as its words without the marker, and says what has been paid back on the day line (never more than the
    // share; masked in Pub mode by fmtGBP). Any other row keeps its words as saved. The sheet keeps the marker: Owed,
    // My bank says and the server read it from there.
    function activityPaidNote(r) {
      const amount = Number(r.amount || 0), pp = partPaid(r.desc);
      return r.acct === 'checking' && r.need && amount > 0 && pp.paid > 0 ? { base: pp.base, paid: Math.min(pp.paid, amount) } : { base: r.desc, paid: 0 };
    }
    // The day a spend was saved, for the faint line under its name in Activity: "Today", "Yesterday", else "Wed 2 Dec" (and
    // the year when it is not this year). Names are written out (not the browser's), so September is always "Sep". In
    // the device's own time. No (or no usable) save time, as typed straight into the sheet: no label, never a made-up day.
    // `absolute`: always the date ("Fri 11 Dec"), never Today / Yesterday (Owed and the message you send keep their dates).
    function dayLabel(ts, now, absolute) {
      // A save time is a positive number of milliseconds (or digits of one); anything else shows no day.
      const ms = typeof ts === 'string' && /^\d+$/.test(ts) ? Number(ts) : ts;
      if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return '';
      const d = new Date(ms), n = now || new Date();
      if (isNaN(d.getTime())) return '';
      const days = Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
      if (!absolute && days === 0) return 'Today';
      if (!absolute && days === 1) return 'Yesterday';
      return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
        + (d.getFullYear() === n.getFullYear() ? '' : ' ' + d.getFullYear());
    }

    function renderTransactions() {
      const search = document.getElementById('txSearch');
      const onTab = onPhoneTab('activity');
      const phoneHome = PHONE_MQ.matches && !onTab;
      if (!onTab) { actCat = null; txFiltersOpen = false; }
      // Home on a phone has no filters, so none may be left on (this also clears them when a window narrows to phone size).
      if (phoneHome && (txFilter !== 'all' || search.value)) { markTxFilter('all'); search.value = ''; }
      if (onTab) renderActSpend();
      // Trimmed, so a phone keyboard's trailing space (or a search of only spaces) can't hide rows with no chip to say so.
      const q = search.value.trim().toLowerCase();
      renderTxFilterUi(search.value.trim());

      const tagRows = (arr, acct) => {
        const valid = (arr || []).filter(r => !isStartRow(r));
        const len = Math.max(valid.length, 1);
        return valid.map((r, i) => {
          const clientTs = r.clientTs || 0;
          const relOrder = typeof r.relOrder === 'number' ? r.relOrder : (i / len);
          return { ...r, acct, clientTs, sortScore: relOrder };
        });
      };

      let list = [];
      if (txFilter === 'all') {
        list = ACCTS.flatMap(acct => tagRows(state[acct], acct));
        list.sort((a, b) => {
          if (b.clientTs !== a.clientTs) return b.clientTs - a.clientTs;
          return a.sortScore - b.sortScore;
        });
      } else {
        list = tagRows(state[txFilter], txFilter);
      }

      let filtered = list.filter(r => r.desc.toLowerCase().includes(q));
      if (actCat) {
        const overrides = loadSpendOverrides();
        filtered = filtered.filter(r => (r.acct === 'amex' || r.acct === 'barclays') && !SPEND_SKIP.test(spendKey(r.desc)) && categoryFor(r.desc, overrides) === actCat);
      }
      // While searching, filtering by category or on the Activity tab, show every match; otherwise the latest few.
      // "Show all" (showAll.tx) is the desktop's: phone Home has "See all" instead, which opens the Activity tab.
      const showEvery = q || actCat || onTab || (showAll.tx && !PHONE_MQ.matches);
      const visible = showEvery ? filtered : filtered.slice(0, phoneHome ? HOME_TX_PREVIEW : TX_PREVIEW);
      // Like Bills: tap a row to edit it (no pencil). A row that is still saving can't be edited yet.
      const now = new Date();
      document.getElementById('txListContainer').innerHTML = visible.map(r => {
        const note = activityPaidNote(r), words = onScreen(displayName(note.base));
        const date = dayLabel(r.clientTs, now), paidBack = note.paid > 0 ? fmtGBP(note.paid) + ' paid back' : '';
        // The day line: the date can shorten at 344px, "£X paid back" never does (whitespace-pre keeps the space before the dot).
        const day = !date && !paidBack ? '' : '<span class="truncate">' + date + '</span>' + (paidBack ? '<span class="shrink-0 whitespace-pre">' + (date ? ' · ' : '') + paidBack + '</span>' : '');
        return `
        <${r.pending ? 'div' : 'button'} ${r.pending ? '' : `type="button" data-action="openEditTxForRow" data-acct="${esc(r.acct)}" data-row="${r.row}" aria-label="Edit ${esc(words)}, ${fmtSigned(r.amount)}${paidBack ? ', ' + paidBack : ''}, ${accountCard(r.acct).name}"`}
             class="tx-row w-[calc(100%+0.75rem)] text-left py-2.5 px-1.5 -mx-1.5 min-h-[48px] rounded-lg flex items-center justify-between gap-2 text-sm transition ${r.pending ? 'opacity-60' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer'}">
          <span class="flex items-center gap-3 min-w-0">
            ${getBankLogo(r.acct)}
            <span class="min-w-0 flex flex-col -my-px">
              <span class="font-medium text-slate-800 dark:text-slate-100 truncate">${esc(words)}</span>
              ${day ? `<span class="tx-day flex min-w-0 text-[11px] leading-[14px] font-medium text-slate-500 dark:text-slate-400">${day}</span>` : ''}
            </span>
          </span>
          <span class="flex items-center gap-2 shrink-0">
            <span class="tabular-nums font-semibold whitespace-nowrap ${moneyTone(r.amount)}">${fmtSigned(r.amount)}</span>
            ${r.pending ? SAVING_TAG : ''}
          </span>
        </${r.pending ? 'div' : 'button'}>
      `; }).join('') + (visible.length ? '' : actCat ? quietRow('Nothing in this category matches.') : q || txFilter !== 'all' ? quietRow('Nothing matches.')
          : state.loading ? emptyRow('', 'py-3') : '')
        + (q || actCat || onTab ? '' : phoneHome ? seeAllActivityBtn(filtered.length) : showMoreBtn('tx', filtered.length, TX_PREVIEW));
    }

    // What was typed in an amount box, as a number: "12.50", "£1,234.50" and " 7 " work; 0 when empty; NaN for anything
    // else ("12,50", "-4", "12.5e3"), so a typo is never saved as some other amount. Rounded to the penny, as the sheet
    // keeps it: "0.004" is 0 (no amount), so it can't pass the checks and save as £0.00. (Spend / Refund says which way
    // it goes. The boxes are text with a decimal keypad, so a mouse wheel can't change them by accident.)
    function parseAmount(raw) {
      let t = String(raw == null ? '' : raw).trim().replace(/^£\s*/, '');
      if (t === '') return 0;
      if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t)) t = t.replace(/,/g, '');   // thousands commas
      return /^(\d+\.?\d*|\.\d+)$/.test(t) ? +Number(t).toFixed(2) : NaN;
    }
    // A saved figure as it goes into an amount box: no sign, always with its pence ("14.20"); nothing for none.
    function boxAmount(n) { const v = Math.abs(Number(n) || 0).toFixed(2); return v === '0.00' ? '' : v; }
    function amountIn(id) { return parseAmount(document.getElementById(id).value); }
    // An amount box that must hold a real amount: its value, or null after saying what is wrong (`needed`: 0 won't do).
    function checkedAmount(id, needed) {
      const v = amountIn(id);
      if (Number.isNaN(v)) { showFieldError(id, AMOUNT_HINT); return null; }
      if (needed && !(v > 0)) { showFieldError(id, AMOUNT_HINT); return null; }
      return v;
    }

    // A short red line under a form box (id + 'Err'), until it is typed in.
    function showFieldError(id, msg) {
      const el = document.getElementById(id), note = document.getElementById(id + 'Err');
      note.textContent = msg;
      note.classList.remove('hidden');
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', id + 'Err');
      el.focus();
    }
    function clearFieldError(id) {
      const el = document.getElementById(id), note = document.getElementById(id + 'Err');
      if (!el || !note || note.classList.contains('hidden')) return;
      note.classList.add('hidden');
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    }
    document.addEventListener('input', e => { if (e.target.id) clearFieldError(e.target.id); });
    // Enter in a form box goes to the box named by its data-enter, or presses the button named there (saving the form).
    document.addEventListener('keydown', e => {
      // A held-down Enter repeats: only the first press counts, so it can't arm and then confirm a tap-again button.
      const to = e.key === 'Enter' && !e.repeat && !e.isComposing && e.target.dataset && e.target.dataset.enter;
      const next = to && document.getElementById(to);
      if (!next) return;
      e.preventDefault();
      if (next.tagName === 'BUTTON') next.click(); else next.focus();
    });

    // The phone keyboard slides over the page without moving anything fixed, so a sheet would sit under it. While it is
    // up, --kb is its height (and --kbtop how far the page was moved up), so the sheets fill just what is visible.
    (function followKeyboard() {
      const vv = window.visualViewport;
      if (!vv) return;
      const set = () => {
        const root = document.documentElement.style;
        root.setProperty('--kbtop', Math.max(0, Math.round(vv.offsetTop)) + 'px');   // the page scrolled up to show a box
        root.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px');
      };
      vv.addEventListener('resize', set);
      vv.addEventListener('scroll', set);
    })();

    // A form sheet's main button stays in sight on its strip (.sheet-foot in index.html). The line above the strip shows
    // only while part of the form is under it: a marker just after the strip is out of view exactly then. (The observer
    // speaks only when that changes, so a closed sheet keeps the line on: a tall one has it as soon as it opens.)
    (function lineAboveSheetButtons() {
      if (!('IntersectionObserver' in window)) return;
      document.querySelectorAll('.sheet-foot').forEach(foot => {
        const end = document.createElement('div');
        end.style.cssText = 'margin:0;height:0';   // not spaced like the sheet's other rows
        foot.after(end);
        // (2px to spare: scrolled to the end, the marker sits right on the sheet's bottom edge.)
        new IntersectionObserver(([e]) => foot.classList.toggle('stuck', !e.isIntersecting),
          { root: foot.parentElement, rootMargin: '0px 0px 2px 0px' }).observe(end);
      });
    })();

    // ================= ADD TRANSACTION & DYNAMIC GROUP SPLIT =================
    function openAddModal() {
      if (!needMonth()) return;
      startWho('add', null);
      setTxDirection('spend');
      const lastAcct = lsGet(LAST_ACCT_KEY);
      selectAcct(ACCTS.includes(lastAcct) ? lastAcct : 'amex');   // the card the last spend went on
      selectSplit('100_me');
      renderDynamicSplitRows();
      ['inpAmount', 'inpMerchant'].forEach(clearFieldError);
      document.getElementById('addModal').classList.remove('hidden');
      fitWhoSeg();   // (needs the sheet on screen to measure the name against its button)
      document.getElementById('inpAmount').focus();   // the number pad comes straight up
    }
    function closeAddModal() {
      closeWhoList();
      document.getElementById('addModal').classList.add('hidden');
    }

    function setTxDirection(dir) {
      txDirection = dir;
      markToggle('dir_', ['spend', 'refund'], dir);
      // "Someone paid for me" is for money out only: money in from a friend is just money in.
      if (dir === 'refund' && formSplit === 'iowe') selectSplit('100_me');
      else updateSplitSummary();
    }

    function selectAcct(a) {
      formAcct = a;
      markChoice('acct_', ACCTS, a, TOGGLE_ON_NW, TOGGLE_OFF_NW);
      dropMarcusSplitOnMarcus();
    }

    // ---- Who's paying: one row in the Add (or Edit) sheet; a tap opens the list of choices ----
    // formSplit: '100_me' (just me / all mine), 'half' / 'all' (with QUICK_SPLIT), 'custom' (the group box), 'marcus'
    // (savings pays / it goes to savings), 'iowe' (someone paid for me: Add only, money out only).
    let whoSheet = 'add';   // the sheet the block is in: 'add' or 'edit'
    let iOwe = { person: '', share: 'half', amount: 0 };   // "Someone paid for me": who, and your share ('half', 'all' or 'other' = amount)
    let editShares = null;  // the edited spend's shares (sharesOf), or null when the Edit sheet shows no Who's paying
    // Moves the Who's paying block into the sheet that opens (both use the same row, list and group box).
    function placeWho(where) {
      whoSheet = where;
      const block = document.getElementById('whoBlock');
      if (where === 'edit') document.getElementById('editWhoSlot').appendChild(block);
      else document.getElementById('addAcctBlock').after(block);
      // Add has the segmented control, its line and Personal items; Edit keeps the one row.
      document.getElementById('whoRow').classList.toggle('hidden', where === 'add');
      document.getElementById('whoSeg').classList.toggle('hidden', where !== 'add');
      document.getElementById('whoLine').classList.toggle('hidden', where === 'edit');   // (Add shows it, even if empty: see renderWhoAdd)
      if (where === 'edit') document.getElementById('personalBox').classList.add('hidden');
    }
    // Puts the Who's paying block in the sheet that is opening and clears everything it remembers from the last time:
    // the one place to reset it, so a new piece of this state only needs adding here. `shares` is the edited spend's
    // shares (sharesOf) for the Edit sheet, or null for Add. The choice goes back to Just me, with the group box shut; the
    // caller then picks the sheet's own starting choice with selectSplit, once its account and direction are in.
    function startWho(sheet, shares) {
      editShares = shares;
      placeWho(sheet);
      formSplit = '100_me';
      document.getElementById('customSplitBox').classList.add('hidden');
      customSplitEntries = shares && shares.kind === 'custom' ? shares.entries.map(e => ({ ...e })) : [];
      autoEqualActive = false;
      iOwe = { person: '', share: 'half', amount: 0 };
      // The two ticks and the Personal items boxes are page elements, not variables: without this they keep what the last
      // spend left in them (an unticked "Add to Owed" would stay off for the next split).
      document.getElementById('chkNeed').checked = true;
      document.getElementById('chkEqualIncludeMe').checked = true;
      clearPersonal();
    }
    // The open sheet's amount box and direction.
    const splitAmountId = () => whoSheet === 'edit' ? 'editTxAmt' : 'inpAmount';
    const splitIsRefund = () => whoSheet === 'edit' ? editTxSign > 0 : txDirection === 'refund';

    function selectSplit(s) {
      if ((s === 'half' || s === 'all') && !QUICK_SPLIT) s = '100_me';
      if (s === 'iowe' && (whoSheet !== 'add' || txDirection === 'refund')) s = '100_me';
      formSplit = s;
      if (s !== 'half') clearPersonal();   // Personal items belong to Half only: nothing is carried to another choice
      document.getElementById('customSplitBox').classList.toggle('hidden', s !== 'custom');
      // A group split shares the amount equally from the start, and again as people are added or taken off, until
      // you type someone's share yourself (÷ Split Equally goes back to equal shares).
      if (s === 'custom' && customSplitEntries.length === 0) {
        autoEqualActive = true;
        if (QUICK_SPLIT) togglePersonChip(QUICK_SPLIT);
      }
      updateSplitSummary();
    }

    // The amount with a choice's own figures (`gross`: the amount in the open sheet).
    const halfOf = gross => +(gross / 2).toFixed(2);
    // The other person's share, in pence, of a spend halved after "Only mine" (`mineP`) and "Only theirs" (`theirsP`) come
    // off: they owe half of what is left (halved by halfOf, as a plain half is, so an odd penny goes the same way) plus
    // all of what is theirs. Whole pence throughout, so nothing drifts; with neither typed it is exactly halfOf.
    const halfSharePence = (grossP, mineP, theirsP) => theirsP + Math.round(halfOf((grossP - mineP - theirsP) / 100) * 100);
    const nameOf = key => displayName(key).replace(/-([a-z])/g, (m, c) => '-' + c.toUpperCase());
    // Who a group split's shares go to ("Kim", "Kim, Lee"); empty while nobody has a share.
    const whoNames = (splits, marcusShare) => splits.map(sp => nameOf(sp.person)).concat(marcusShare > 0 ? ['Marcus'] : []).join(', ');
    // What a choice is called: `main` on the row and in the list, `sub` the row's short line, `more` the list's line.
    function whoWords(kind, isRefund, gross) {
      const q = nameOf(QUICK_SPLIT), half = fmtGBP(halfOf(gross)), all = fmtGBP(gross);
      if (kind === 'iowe') {
        const p = iOwe.person ? nameOf(iOwe.person) : 'Someone';
        return { main: iOwe.person ? p + ' paid' : 'Someone paid for me', sub: 'you owe ' + p + ' ' + fmtGBP(iOweShareOf(gross)), more: 'nothing goes on your cards' };
      }
      if (kind === 'custom') {
        const { splits, marcusShare } = buildSplitData();
        // One person is named; more are in the group box just below, so the row stays short enough for 344px.
        const total = fmtGBP(splits.reduce((a, b) => a + b.amount, 0) + marcusShare), names = whoNames(splits, marcusShare);
        const one = splits.length + (marcusShare > 0 ? 1 : 0) === 1;
        const sub = !names ? 'pick people below' : isRefund ? 'pay ' + (one ? names + ' ' : '') + total : one ? names + ' owes ' + total : total + ' owed';
        return { main: 'Split with others', sub, more: 'pick people and shares' };
      }
      const words = isRefund ? {
        '100_me': ['All mine', 'nothing to pass on', 'nothing to pass on'],
        half: ['Half to ' + q, 'you pay ' + q + ' ' + half, 'you pay ' + q + ' ' + half],
        all: ['All ' + q + "'s", 'you pay ' + q + ' ' + all, 'you pay ' + q + ' ' + all],
        marcus: ['To Marcus', 'goes to savings', 'it goes to your savings']
      } : {
        '100_me': ['Just me', 'nobody owes you', 'nobody owes you'],
        half: ['Half with ' + q, q + ' owes ' + half, q + ' owes you ' + half],
        all: ['All ' + q + "'s", q + ' owes ' + all, q + ' owes you ' + all],
        marcus: ['From Marcus', 'savings pays it', 'your savings pays it']
      };
      const [main, sub, more] = words[kind] || words['100_me'];
      return { main, sub, more };
    }
    // The account the open sheet puts the spend on. "From Marcus" isn't offered on Marcus's own account: it would take
    // the money from Marcus twice.
    const splitAcct = () => whoSheet === 'edit' ? editTxNewAcct : formAcct;
    // Marcus is only used for the end-of-month transfer, so a new spend on it has no Who's paying: choosing Marcus puts
    // the split back to all mine in the Add sheet and hides the controls. In the Edit sheet a spend that already has
    // shares keeps its controls (and split) when moved to Marcus, so its shares aren't deleted unseen and a split that
    // no longer adds up can be fixed; only "From Marcus" goes (not offered), as savings can't pay a spend on Marcus.
    // One with no shares behaves like Add.
    const onMarcus = () => splitAcct() === 'marcus';
    const editHasShares = () => !!editShares && (editShares.unknown || editShares.locked || editShares.olds.length > 0);
    function syncWhoVisibility() {
      const hide = whoSheet === 'edit' ? !editShares || (onMarcus() && !editHasShares()) : onMarcus();
      document.getElementById('whoBlock').classList.toggle('hidden', hide);
    }
    function dropMarcusSplitOnMarcus() {
      if (onMarcus() && (whoSheet === 'add' || !editHasShares() ? formSplit !== '100_me' : formSplit === 'marcus')) selectSplit('100_me');
      syncWhoVisibility();
    }
    // The choices the list offers in the open sheet.
    function whoChoices(isRefund) {
      return ['100_me'].concat(QUICK_SPLIT ? ['half', 'all'] : [], ['custom'], onMarcus() ? [] : ['marcus'],
        !isRefund && whoSheet === 'add' ? ['iowe'] : []);
    }

    // Redraws the row, and with it everything in the sheet that depends on the choice: the group box, the "Add to Owed"
    // tick, and for "Someone paid for me" the Add sheet's own look (no card, "Whole bill", "Save: I owe ...").
    function updateSplitSummary() {
      clearFieldError('dynamicSplitRows');
      const isRefund = splitIsRefund(), gross = amountIn(splitAmountId()) || 0;
      const locked = whoSheet === 'edit' && editShares && (editShares.locked || editShares.unknown);
      const w = whoWords(formSplit, isRefund, gross);
      const held = whoSheet === 'edit' ? heldShare() : null;   // the amount changed, the share stays (or has half of the change added)
      if (held) w.sub = nameOf(held.person) + ' owes ' + fmtGBP(held.amount);
      document.getElementById('lblWho').textContent = isRefund ? 'Whose money is it?' : "Who's paying?";
      // (the group box would show the old figure beside the half card, which is in charge until another choice is made)
      document.getElementById('customSplitBox').classList.toggle('hidden', formSplit !== 'custom' || !!locked || (whoSheet === 'edit' && !!halfCardState()));
      const row = document.getElementById('whoRow');
      row.disabled = !!locked;
      row.setAttribute('aria-label', (isRefund ? 'Whose money is it: ' : "Who's paying: ") + w.main + ', ' + w.sub + (locked ? '' : '. Change'));
      document.getElementById('whoMain').textContent = locked && editShares.unknown ? 'Not sure' : w.main;
      document.getElementById('whoSub').textContent = locked ? (editShares.unknown ? "its shares can't be matched" : '') : w.sub;
      // A share paid back is plain grey words ("Paid back" / "Part paid back"); only shares that can't be told apart show the lock.
      document.getElementById('whoRight').innerHTML = locked
        ? (editShares.unknown ? `<span class="inline-flex items-center gap-1 font-medium text-slate-500 dark:text-slate-400">${icon('lock', 'w-3.5 h-3.5')}Locked</span>`
          : `<span class="font-medium text-slate-500 dark:text-slate-400">${sharesPartPaid(editShares) ? 'Part paid back' : 'Paid back'}</span>`)
        : `<span class="inline-flex items-center text-emerald-600 dark:text-emerald-400">Change${icon('chevron_right', 'w-4 h-4')}</span>`;
      renderWhoNote(isRefund);
      renderHalfCard();
      if (whoSheet === 'add') { renderWhoAdd(isRefund, gross); renderIOweLook(gross); }
    }

    // ---- The Add sheet's Who's paying: Just me | Half with <name> | Other... ----
    // Other... opens the list; once something from it is chosen the third segment stays lit and a line under the control
    // says what (a tap on it opens the list again). Under Half the line carries Personal items instead.
    const WHO_SEG_ON = TOGGLE_ON + ' px-1.5 truncate';
    const WHO_SEG_OFF = TOGGLE_OFF + ' px-1.5 truncate';
    let personalOpen = false;   // Personal items box showing (its two amounts are in the boxes themselves)
    const personalActive = () => whoSheet === 'add' && formSplit === 'half' && !!QUICK_SPLIT && !splitIsRefund();
    // What the Personal items boxes hold: the pence, what is wrong ('' if nothing), and the other person's share in pence.
    function personalFigures(gross) {
      const grossP = Math.round(gross * 100), mine = amountIn('personalMine'), theirs = amountIn('personalTheirs');
      const plain = halfSharePence(grossP, 0, 0);
      if (Number.isNaN(mine) || Number.isNaN(theirs)) return { grossP, mineP: 0, theirsP: 0, problem: 'Type amounts like 12.50', shareP: plain };
      const mineP = Math.round(mine * 100), theirsP = Math.round(theirs * 100);
      if (mineP + theirsP > grossP) {
        return { grossP, mineP, theirsP, shareP: plain,
          problem: 'Only mine and only ' + nameOf(QUICK_SPLIT) + "'s come to " + fmtGBP((mineP + theirsP) / 100) + ', more than ' + fmtGBP(gross) };
      }
      return { grossP, mineP, theirsP, problem: '', shareP: halfSharePence(grossP, mineP, theirsP) };
    }
    // Only mine = the whole amount: nothing is left for them to pay, so the spend saves as Just me (no share, nothing owed).
    function personalNoShare() {
      if (!personalActive()) return false;
      const f = personalFigures(amountIn(splitAmountId()) || 0);
      return !f.problem && f.grossP > 0 && f.shareP === 0;
    }
    // Whether the "Add to Owed" tick is on screen: the one rule for drawing it and for reading it when saving.
    const needTickShown = () => whoSheet === 'add' && !['100_me', 'iowe', 'marcus'].includes(formSplit) && !personalNoShare();
    function clearPersonalAmounts() {
      ['personalMine', 'personalTheirs'].forEach(id => { document.getElementById(id).value = ''; });
    }
    function clearPersonal() {
      personalOpen = false;
      clearPersonalAmounts();
    }
    function togglePersonal() {
      personalOpen = !personalOpen;
      updateSplitSummary();
      if (personalOpen) document.getElementById('personalMine').focus();
    }
    function whoLeftTap() {
      if (personalActive()) togglePersonal();
      else openWhoList();
    }
    // Half's name must fit its button (the three are equal width, so a long name overflows its own button): "Half with
    // <name>", else "Half <name>", else "½ <name>". The text sits in an unpadded span, so scrollWidth vs clientWidth is the
    // real room (the button's own padding would hide a clip).
    function fitWhoSeg() {
      const btn = document.getElementById('whoSeg_half'), t = btn.firstElementChild;
      if (!QUICK_SPLIT || !btn.getClientRects().length) return;
      const clipped = () => t.scrollWidth > t.clientWidth + 1;
      t.textContent = whoWords('half', splitIsRefund(), 0).main;
      if (clipped()) t.textContent = 'Half ' + nameOf(QUICK_SPLIT);
      if (clipped()) t.textContent = '\u00BD ' + nameOf(QUICK_SPLIT);
    }
    function renderWhoAdd(isRefund, gross) {
      const seg = document.getElementById('whoSeg'), half = !!QUICK_SPLIT;
      seg.classList.toggle('grid-cols-3', half);   // three equal choices: the highlight never changes size
      seg.classList.toggle('grid-cols-2', !half);
      document.getElementById('whoSeg_me').textContent = whoWords('100_me', isRefund, 0).main;
      const on = formSplit === '100_me' ? 'me' : formSplit === 'half' ? 'half' : 'other';
      markChoice('whoSeg_', ['me', 'half', 'other'], on, WHO_SEG_ON, WHO_SEG_OFF);
      document.getElementById('whoSeg_half').classList.toggle('hidden', !half);   // (after markChoice, which sets the whole class)
      fitWhoSeg();

      // The line: the way back to the list, or Personal items; and the tick with what it adds.
      const w = whoWords(formSplit, isRefund, gross), data = buildSplitData();
      const owedTotal = data.splits.reduce((a, s) => a + s.amount, 0) + data.marcusShare;
      const tick = needTickShown();
      const personal = personalActive(), pf = personal ? personalFigures(gross) : null;
      document.getElementById('needToggleWrap').classList.toggle('hidden', !tick);
      // Figures that don't work (the amount was lowered below them): no figure on the tick, and the box opens to say why.
      document.getElementById('needText').textContent = owedTotal > 0 && !(pf && pf.problem) ? 'Add ' + fmtGBP(owedTotal) + ' to Owed' : 'Add to Owed';
      if (pf && pf.problem && !personalOpen) { personalOpen = true; }
      let left = '', leftIcon = '';
      if (personal) {
        // Shut, the line still says if amounts are in use (they count whether the box is open or not).
        const off = pf.mineP + pf.theirsP;
        left = 'Personal items' + (!personalOpen && off > 0 ? ' · ' + fmtGBP(off / 100) + ' off' : '');
        leftIcon = icon(personalOpen ? 'chevron_up' : 'chevron_down', 'w-4 h-4');
      }
      else if (on === 'other') {
        // One person is named; more are in the group box below, so the line stays short enough for 344px.
        const count = data.splits.length + (data.marcusShare > 0 ? 1 : 0);
        left = formSplit !== 'custom' ? w.main : count === 1 ? 'Split with ' + whoNames(data.splits, data.marcusShare) : count > 1 ? 'Split with ' + count + ' people' : 'Split with others';
        leftIcon = icon('chevron_right', 'w-4 h-4');
      }
      const lb = document.getElementById('whoLeft');
      lb.className = 'min-w-0 min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold ' + (personal && personalOpen ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200') + (left ? '' : ' hidden');
      if (personal) lb.setAttribute('aria-expanded', String(personalOpen)); else lb.removeAttribute('aria-expanded');
      const leftText = document.getElementById('whoLeftText');
      leftText.textContent = left;
      // The icon and the line go in first: they take room, and a hidden line can't be measured.
      document.getElementById('whoLeftIcon').innerHTML = leftIcon;
      // Empty, the line keeps its 44px (invisible, not hidden): the sheet is bottom-anchored, so a line that came and went
      // would make everything above it jump when switching Just me / Half / Other.
      document.getElementById('whoLine').classList.toggle('invisible', !left && !tick);
      // A big figure may not fit beside the tick on a narrow screen: "Personal · £X off", then just "£X off".
      if (left.includes(' · ')) {
        const tooWide = () => leftText.getClientRects().length && leftText.scrollWidth > leftText.clientWidth + 1;
        if (tooWide()) leftText.textContent = left.replace('Personal items', 'Personal');
        if (tooWide()) leftText.textContent = left.split(' · ')[1];
      }
      renderPersonal(gross);
    }
    function renderPersonal(gross) {
      const open = personalOpen && personalActive();
      document.getElementById('personalBox').classList.toggle('hidden', !open);
      if (!open) return;
      const q = nameOf(QUICK_SPLIT), f = personalFigures(gross), err = document.getElementById('personalErr');
      document.getElementById('personalTheirsLbl').textContent = 'Only ' + q + "'s";
      err.textContent = f.problem;
      err.classList.toggle('hidden', !f.problem);
      const money = p => '<b class="font-semibold text-slate-900 dark:text-white">' + fmtGBP(p / 100) + '</b>';
      document.getElementById('personalShared').innerHTML = f.problem ? '' : 'Shared ' + money(f.grossP - f.mineP - f.theirsP) + ' · ' + esc(q) + ' owes ' + money(f.shareP);
      document.getElementById('personalYours').innerHTML = f.problem ? '' : 'Your share ' + money(f.grossP - f.shareP);
    }
    function onGrossAmountInput() {
      if (formSplit === 'custom' && autoEqualActive && customSplitEntries.length > 0) {
        applyEqualGroupSplit();
      } else {
        updateSplitSummary();
      }
    }

    // ---- The list (a sheet over the Add or Edit sheet) ----
    function openWhoList() {
      if (document.getElementById('whoRow').disabled) return;
      showWhoStep(false);
      document.getElementById('whoListModal').classList.remove('hidden');
      const on = document.querySelector('#whoListRows [aria-checked="true"]');
      if (on) on.focus();
    }
    function closeWhoList() {
      if (document.getElementById('whoListModal').classList.contains('hidden')) return;
      document.getElementById('whoListModal').classList.add('hidden');
      document.getElementById(whoSheet === 'add' ? 'whoSeg_other' : 'whoRow').focus();
    }
    // The list, or (`iowe`) the "Someone paid for me" step in its place.
    function showWhoStep(iowe) {
      const isRefund = splitIsRefund(), gross = amountIn(splitAmountId()) || 0;
      document.getElementById('whoListBack').classList.toggle('hidden', !iowe);
      document.getElementById('whoListRows').classList.toggle('hidden', iowe);
      document.getElementById('iOweStep').classList.toggle('hidden', !iowe);
      document.getElementById('whoListTitle').textContent = iowe ? 'Someone paid for me' : isRefund ? 'Whose money is it?' : "Who's paying?";
      if (iowe) return renderIOweStep();
      document.getElementById('whoListRows').innerHTML = whoChoices(isRefund).map(k => {
        const on = k === formSplit, w = whoWords(k, isRefund, gross);
        return `<button type="button" role="radio" aria-checked="${on}" data-action="pickWho" data-arg="${k}" class="${on ? PICK_ON : PICK_OFF} w-full min-h-[52px] flex items-center gap-3 px-3 py-1.5 text-left">
            <span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-slate-900 dark:text-white">${esc(k === 'iowe' ? 'Someone paid for me' : w.main)}</span>
              <span class="block text-xs text-slate-500 dark:text-slate-400">${esc(w.more)}</span></span>
            <span class="shrink-0 w-5 h-5 inline-flex items-center justify-center rounded-full ${on ? 'bg-emerald-500 text-slate-950' : 'border border-slate-300 dark:border-slate-600'}">${on ? icon('check', 'w-3 h-3') : ''}</span>
          </button>`;
      }).join('');
    }
    function pickWho(kind) {
      if (kind === 'iowe') return openIOweStep();
      editWhoPicked = true;
      selectSplit(kind);
      closeWhoList();
      if (kind === 'custom') showSplitBox();
    }
    // On a short screen the group box opens below the sheet's Save button: bring it into sight.
    function showSplitBox() {
      document.getElementById('customSplitBox').scrollIntoView({ block: 'nearest', behavior: scrollMotion() });
    }

    // ---- Someone paid for me ----
    // Your share of the whole bill (the Amount box): half, all of it, or an amount typed in the step.
    const iOweShareOf = gross => iOwe.share === 'all' ? +gross.toFixed(2) : iOwe.share === 'other' ? iOwe.amount : halfOf(gross);
    // The step works on a copy (iOweDraft), which becomes the choice only on Done: closing the list or going back to it
    // leaves the choice made before as it was.
    let iOweDraft = null;
    function openIOweStep() {
      iOweDraft = { ...iOwe };
      clearIOweWho();
      const typed = !!iOwe.person && !PEOPLE.includes(iOwe.person);
      const name = document.getElementById('iOweName'), amt = document.getElementById('iOweAmt');
      name.value = typed ? iOwe.person : '';
      name.classList.toggle('hidden', !typed);
      amt.value = iOwe.share === 'other' ? boxAmount(iOwe.amount) : '';
      ['iOweName', 'iOweAmt'].forEach(clearFieldError);
      showWhoStep(true);
    }
    function renderIOweStep() {
      const gross = amountIn('inpAmount') || 0, d = iOweDraft;
      const chip = (on, attrs, label) => `<button type="button" ${attrs} aria-pressed="${on}" class="${on ? CHIP_ON : CHIP_OFF} hit hit-32">${label}</button>`;
      const otherOpen = !document.getElementById('iOweName').classList.contains('hidden');
      document.getElementById('iOweWho').innerHTML = PEOPLE.map(p => chip(!otherOpen && p === d.person, `data-action="pickIOwePerson" data-person="${esc(p)}"`, esc(nameOf(p))))
        .concat(chip(otherOpen, 'data-action="pickIOwePerson" data-person=""', '＋ Other')).join('');
      document.getElementById('lblIOweShare').textContent = gross > 0 ? 'Your share of ' + fmtGBP(gross) : 'Your share';
      document.getElementById('iOweShare').innerHTML = [['half', 'Half ' + fmtGBP(halfOf(gross))], ['all', 'All ' + fmtGBP(gross)], ['other', 'Other amount']]
        .map(([k, label]) => chip(d.share === k, `data-action="pickIOweShare" data-arg="${k}"`, label)).join('');
      document.getElementById('iOweAmt').classList.toggle('hidden', d.share !== 'other');
      // Enter in a typed name goes on to the share box when that shows, else presses Done.
      const nameBox = document.getElementById('iOweName');
      nameBox.dataset.enter = d.share === 'other' ? 'iOweAmt' : 'btnIOweDone';
      nameBox.enterKeyHint = d.share === 'other' ? 'next' : 'done';
    }
    // A name chip, or "＋ Other" (key ''), which opens a box for a name typed in (read on Done).
    // Takes away "Pick who paid" (shown by the chips or under the name box) and its link from the chips.
    function clearIOweWho() {
      clearFieldError('iOweName');
      document.getElementById('iOweWho').removeAttribute('aria-describedby');
    }
    function pickIOwePerson(key) {
      clearIOweWho();
      const box = document.getElementById('iOweName');
      box.classList.toggle('hidden', !!key);
      iOweDraft.person = key;
      renderIOweStep();
      if (!key) box.focus();
    }
    function pickIOweShare(k) {
      clearFieldError('iOweAmt');
      iOweDraft.share = k;
      renderIOweStep();
      if (k === 'other') document.getElementById('iOweAmt').focus();
    }
    function doneIOwe() {
      const d = { ...iOweDraft }, name = document.getElementById('iOweName');
      if (!name.classList.contains('hidden')) d.person = splitPersonKey(name.value);
      if (!d.person && name.classList.contains('hidden')) {
        // Nobody picked and the name box is hidden: say it by the chips and focus the first one (never a hidden box).
        const note = document.getElementById('iOweNameErr'), first = document.querySelector('#iOweWho button');
        note.textContent = 'Pick who paid';
        note.classList.remove('hidden');
        document.getElementById('iOweWho').setAttribute('aria-describedby', 'iOweNameErr');   // cleared by clearIOweWho
        if (first) first.focus();
        return;
      }
      if (!d.person) return showFieldError('iOweName', 'Add their name');
      if (!validSplitName(d.person)) return showFieldError('iOweName', 'Pick a person');
      if (d.share === 'other') {
        const amt = checkedAmount('iOweAmt', true);
        if (amt === null) return;
        d.amount = amt;
      }
      iOwe = d;
      selectSplit('iowe');
      closeWhoList();
    }
    // The Add sheet while "Someone paid for me" is picked: nothing goes on a card, so the card choice goes; the amount
    // is the whole bill; the button says what will be saved.
    function renderIOweLook(gross) {
      const on = formSplit === 'iowe';
      document.getElementById('addAcctBlock').classList.toggle('hidden', on);
      document.querySelector('label[for="inpAmount"]').textContent = on ? 'Whole bill (£)' : 'Amount (£)';
      document.getElementById('btnSubmitTx').textContent = on ? 'Save: I owe ' + nameOf(iOwe.person) + ' ' + fmtGBP(iOweShareOf(gross))
        : txDirection === 'refund' ? 'Save money in' : 'Save spend';
    }

    function togglePersonChip(personKey) {
      const idx = customSplitEntries.findIndex(e => splitPersonKey(e.person) === splitPersonKey(personKey));
      if (idx > -1) {
        customSplitEntries.splice(idx, 1);
      } else {
        customSplitEntries.push({ person: personKey, amount: 0 });
      }
      if (autoEqualActive) applyEqualGroupSplit();
      else {
        renderDynamicSplitRows();
        updateSplitSummary();
      }
    }

    function addBlankPersonRow() {
      customSplitEntries.push({ person: '', amount: 0 });
      if (autoEqualActive) applyEqualGroupSplit(); else renderDynamicSplitRows();
    }

    function removePersonRow(idx) {
      customSplitEntries.splice(idx, 1);
      if (autoEqualActive) applyEqualGroupSplit();
      else {
        renderDynamicSplitRows();
        updateSplitSummary();
      }
    }

    function updatePersonRowName(idx, val) {
      if (customSplitEntries[idx]) customSplitEntries[idx].person = val;
      updateSplitSummary();
    }

    function updatePersonRowAmt(idx, val) {
      autoEqualActive = false;
      const e = customSplitEntries[idx];
      if (e) { const n = parseAmount(val); e.amount = n || 0; e.bad = Number.isNaN(n); }
      updateSplitSummary();
    }

    // `pence` shared equally between `count` people, in pence. With includeMe you have a share too (what's left after
    // theirs); without, the last person takes the odd pence. A few pence between many: no share is below 0.
    function equalShares(pence, count, includeMe) {
      const divisor = count + (includeMe ? 1 : 0);
      if (!divisor) return [];
      let each = Math.round(pence / divisor);
      if (!includeMe && each * (count - 1) > pence) each = Math.floor(pence / divisor);
      const shares = new Array(count).fill(each);
      if (!includeMe) shares[count - 1] = pence - each * (count - 1);
      return shares;
    }
    // Equal shares of the amount, less anything typed for Marcus (savings are never shared out by themselves). With
    // "Include me", what's left after the shares is yours; without, the last person takes the odd penny, so the shares
    // add up to the amount.
    function applyEqualGroupSplit() {
      autoEqualActive = true;
      const isMarcus = e => splitPersonKey(e.person) === 'marcus';
      const people = customSplitEntries.filter(e => !isMarcus(e));
      const marcus = customSplitEntries.filter(isMarcus).reduce((a, e) => a + (e.amount || 0), 0);
      const pence = Math.max(0, Math.round(((amountIn(splitAmountId()) || 0) - marcus) * 100));
      const incMe = document.getElementById('chkEqualIncludeMe').checked;
      equalShares(pence, people.length, incMe).forEach((p, i) => { people[i].amount = p / 100; });
      renderDynamicSplitRows();
      updateSplitSummary();
    }

    function renderDynamicSplitRows() {
      PEOPLE.concat('marcus').forEach(p => {
        const btn = document.getElementById('chip_' + p);
        if (!btn) return;
        const on = customSplitEntries.some(e => splitPersonKey(e.person) === p);
        btn.className = (on ? CHIP_ON : CHIP_OFF) + ' ' + SPLIT_CHIP_HIT;
        btn.setAttribute('aria-pressed', String(on));
      });

      const container = document.getElementById('dynamicSplitRows');
      customSplitEntries.forEach(e => { e.bad = false; });   // the boxes are redrawn from the amounts, so no bad text is left
      if (customSplitEntries.length === 0) {
        container.innerHTML = '<div class="text-xs text-slate-500 dark:text-slate-400 py-1">Tap any name above to split this spend…</div>';
        return;
      }

      // Enter goes name -> amount -> the next row's name, and from the last amount presses the sheet's own Save/Add button.
      const last = customSplitEntries.length - 1, submit = whoSheet === 'edit' ? 'btnSaveEditTx' : 'btnSubmitTx';
      container.innerHTML = customSplitEntries.map((entry, idx) => `
        <div class="flex items-center gap-2">
          <input id="splitName_${idx}" type="text" autocapitalize="words" enterkeyhint="next" data-enter="splitAmt_${idx}" value="${esc(entry.person)}" placeholder="Name (e.g. Sam)" aria-label="Name" data-input="updatePersonRowName" data-idx="${idx}"
                 class="split-name w-32 min-h-[44px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-white capitalize focus:outline-none focus:border-emerald-500" />
          <div class="relative flex-1">
            <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 text-xs tabular-nums">£</span>
            <input id="splitAmt_${idx}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="${idx === last ? 'done' : 'next'}" data-enter="${idx === last ? submit : 'splitName_' + (idx + 1)}" aria-label="Their share (£)" value="${boxAmount(entry.amount)}" placeholder="0.00" data-input="updatePersonRowAmt" data-idx="${idx}"
                   class="split-amt w-full min-h-[44px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-6 pr-2.5 py-1.5 text-xs tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500" />
          </div>
          <button type="button" data-action="removePersonRow" data-idx="${idx}" aria-label="Take ${esc(displayName(entry.person) || 'this person')} off the split" class="hit hit-32 text-slate-500 dark:text-slate-400 hover:text-rose-500 px-1.5 font-bold">✕</button>
        </div>
      `).join('');
    }

    // The shares the open sheet would save (positive amounts; the sign comes from the direction, as on the server).
    // Shares saved from the Edit sheet always go in Owed; on Add, the "Add to Owed" tick says.
    function buildSplitData() {
      const gross = amountIn(splitAmountId()) || 0;
      const isRefund = splitIsRefund();
      // (From Marcus has no tick by design: savings paying it always goes in Owed. The tick is only read where it is on screen.)
      // Nothing owed (Personal items leave no share): Just me in effect, whatever the tick last said.
      const need = formSplit !== '100_me' && !personalNoShare() && (!needTickShown() || document.getElementById('chkNeed').checked);
      const splits = [];
      let marcusShare = 0;

      if (formSplit === 'half' && QUICK_SPLIT) {
        const share = personalActive() ? personalFigures(gross).shareP / 100 : halfOf(gross);
        if (share > 0) splits.push({ person: QUICK_SPLIT, amount: share, need });
      } else if (formSplit === 'all' && QUICK_SPLIT) {
        splits.push({ person: QUICK_SPLIT, amount: gross, need });
      } else if (formSplit === 'marcus') {
        marcusShare = gross;
      } else if (formSplit === 'custom') {
        customSplitEntries.forEach(e => {
          const p = splitPersonKey(e.person);
          const amt = e.amount || 0;
          if (amt > 0 && p) {
            if (p === 'marcus') marcusShare += amt;
            else {
              // The same person twice is one share: two rows for them couldn't be told apart when the spend is edited.
              const have = splits.find(sp => sp.person === p);
              if (have) have.amount = +(have.amount + amt).toFixed(2);
              else splits.push({ person: p, amount: amt, need });
            }
          }
        });
      }
      // Edit: the amount changed but her share stays what it was (or has half of the change added): not half of the new amount.
      const held = whoSheet === 'edit' ? heldShare() : null;
      if (held) { splits.length = 0; if (held.amount > 0) splits.push({ person: held.person, amount: held.amount, need }); }
      return { gross, isRefund, need, splits, marcusShare };
    }

    // What is wrong with the group split's shares, or '' if nothing: a share that isn't an amount, a share with no
    // name, or shares that come to more than the whole amount (each would otherwise be dropped or hidden quietly).
    function splitProblem() {
      if (personalActive()) return personalFigures(amountIn(splitAmountId()) || 0).problem;
      if (formSplit !== 'custom') return '';
      if (customSplitEntries.some(e => e.bad)) return 'Each share needs an amount like 12.50';
      if (customSplitEntries.some(e => e.amount > 0 && !(e.person || '').trim())) return 'Add a name for each share';
      if (customSplitEntries.some(e => splitPersonKey(e.person) === 'savings')) return '"Savings" is kept for Marcus: use another name';
      if (splitAcct() === 'marcus' && customSplitEntries.some(e => e.amount > 0 && splitPersonKey(e.person) === 'marcus')) return "This is Marcus's own account: leave Marcus off the shares";
      const { gross, splits, marcusShare } = buildSplitData();
      const others = splits.reduce((a, b) => a + b.amount, 0) + marcusShare;
      if (others - gross > 0.005) return 'The shares come to ' + fmtGBP(others) + ', more than ' + fmtGBP(gross);
      return '';
    }
    // Shows splitProblem's words under the group box; true if there was one.
    function showSplitProblem() {
      const problem = splitProblem();
      if (!problem) return false;
      // Safety net: with Who's paying hidden, nobody could see the words under its rows, so they go under the amount.
      if (document.getElementById('whoBlock').classList.contains('hidden')) { showFieldError(splitAmountId(), problem); return true; }
      if (personalActive()) {   // its words are under the Personal items boxes, which open if they were shut
        personalOpen = true;
        updateSplitSummary();
        document.getElementById('personalMine').focus();
        return true;
      }
      showFieldError('dynamicSplitRows', problem);   // the rows can't take the cursor, so their first box does
      const box = document.querySelector('#dynamicSplitRows .split-amt');
      if (box) box.focus();
      return true;
    }

    // The share rows a spend saves, shown at once as "saving..." (made-up rows from `firstRow` up until the server says
    // where each went), the way the server writes them (see addTransactionBundle).
    function addPendingShares(merchant, { isRefund, need, splits, marcusShare }, firstRow, ts) {
      const splitSign = isRefund ? -1 : 1, added = [];
      if (marcusShare > 0) {
        added.push(addPendingTx('marcus', firstRow, merchant, -splitSign * marcusShare, false, ts));
        added.push(addPendingTx('checking', firstRow + 1, 'savings ' + merchant, splitSign * marcusShare, need, ts));
      }
      splits.forEach((s, i) => added.push(addPendingTx('checking', firstRow + 2 + i, `${s.person} ${merchant}`, +(splitSign * Math.abs(s.amount)).toFixed(2), s.need, ts)));
      return added;
    }

    function submitExpense() {
      const merchant = document.getElementById('inpMerchant').value.trim();
      if (checkedAmount('inpAmount', true) === null) return;
      if (!merchant) return showFieldError('inpMerchant', 'Add where it was');
      if (showSplitProblem()) return;
      if (formSplit === 'iowe') return submitIOwe(merchant);
      const data = buildSplitData();
      const { gross, isRefund, need, splits, marcusShare } = data;
      lsSet(LAST_ACCT_KEY, formAcct);
      const sheetName = activeMonth;

      const now = Date.now();
      // Made-up row numbers (99 and up) until the server says where each entry went.
      addPendingTx(formAcct, 99, merchant, isRefund ? gross : -gross, false, now);
      addPendingShares(merchant, data, 100, now);

      closeAddModal();
      document.getElementById('inpMerchant').value = '';
      document.getElementById('inpAmount').value = '';
      savePhoneCache(activeMonth, state);
      renderAll();

      sendNewSpend({
        sheetName,
        merchant,
        grossAmount: gross,
        isRefund,
        account: formAcct,
        splits,
        marcusShare,
        markNeed: need,
        clientId: newClientId()
      }, isRefund ? undefined : () => offerBillTick(sheetName, merchant));
    }
    // Someone paid and you owe them your share: one Nationwide row "<person> <what>" with minus your share, in Owed
    // (the row a split refund writes for "Pay Kim"), and nothing on a card. Sent as its own action (addIOwe), queued
    // offline and never saved twice like a spend.
    function submitIOwe(merchant) {
      const gross = amountIn('inpAmount'), share = iOweShareOf(gross);
      if (!(share > 0)) return showFieldError('inpAmount', AMOUNT_HINT);
      if (share - gross > 0.005) return showFieldError('inpAmount', 'Your share (' + fmtGBP(share) + ') is more than the whole bill');
      const person = splitPersonKey(iOwe.person);
      if (!validSplitName(person)) { openWhoList(); return openIOweStep(); }   // (Done checks it, so only if that was skipped)
      addPendingTx('checking', 99, person + ' ' + merchant, -share, true, Date.now());
      closeAddModal();
      document.getElementById('inpMerchant').value = '';
      document.getElementById('inpAmount').value = '';
      savePhoneCache(activeMonth, state);
      renderAll();
      sendNewSpend({ sheetName: activeMonth, merchant, person, grossAmount: share, iOwe: true, clientId: newClientId() });
    }

    // ================= PAY OFF A CARD =================
    // A tap on the Amex or Barclays tile: money in on the card and the same amount out of the account it was paid from,
    // sent through sendNewSpend as a card payment (addCardPayment, with payFrom), so it is queued offline and never saved
    // twice like a spend. Both rows are named "<Card> CC Payment", which SPEND_SKIP keeps out of Spending. Once saved, Delete
    // and a new amount change both (cardPaymentPair). PAY_FROM is the one list of cards that can be paid off and where from;
    // the first account in each is the usual one, picked when the sheet opens.
    const PAY_FROM = { barclays: ['checking', 'marcus'], amex: ['barclays', 'checking'] };
    const paymentName = card => accountCard(card).name + ' CC Payment';
    let payFrom = null, payWhole = true;   // the Pay off choices (only a card's sheet has them)
    // The sheet is one for every account (the four tiles): acctSheet is the account it shows (null when closed) and the
    // ONE thing the rest is worked out from, sheetTab 'main' (a card's Pay off, the others' Balance) or 'bank' (My bank
    // says, below), bankAsk the over-£100 question being on screen ({ fix: the correction it asked about, at: when }),
    // bankNeg the sign switch (the other way round: a card in credit, an account overdrawn).
    let acctSheet = null, sheetTab = 'main', bankAsk = null, bankNeg = false;
    const isCardSheet = () => !!acctSheet && !!PAY_FROM[acctSheet];

    const balanceOf = acct => sumAmounts(state[acct]);   // the same adder as sheetFigures, so to the penny
    // What a balance holds that is not in the bank yet: Nationwide rows still ticked as owed. A share someone has yet to pay
    // back (money in later) and an I owe line (money out later) have not moved, so the bank does not show them; a part-paid
    // share counts for what has arrived (its marker), a minus line for nothing. A savings share row is the same as any share.
    // Returns { toYou, youOwe } (both >= 0). Cards and Marcus have none.
    function notInBank(acct) {
      let toYou = 0, youOwe = 0;
      if (acct === 'checking') (state.checking || []).filter(r => r.need && !isStartRow(r) && !isPayRow(r)).forEach(r => {
        const amount = Number(r.amount || 0), left = amount > 0 ? money2(amount - Math.min(partPaid(r.desc).paid, amount)) : amount;
        if (left > 0) toYou = money2(toYou + left); else youOwe = money2(youOwe - left);
      });
      return { toYou, youOwe };
    }
    // The balance as the bank would show it (the tile and the Balance total keep the full figure).
    const bankBalanceOf = acct => { const o = notInBank(acct); return +(balanceOf(acct) - o.toYou + o.youOwe).toFixed(2); };
    // The two rows of the saved card payment `item` (with its acct) is one side of: { card, from }, each { acct, row, desc,
    // amount, clientTs }, or null when they can't be told for certain. The server stamps the card's row T and the other
    // T-1 (PAY_FROM_TS_BACK in Code.js, which checks all this again): the payment's own name on both, the same amount in and
    // out, and only one row that fits. A spend's Marcus share is stamped T-1 too, but goes the other way.
    function cardPaymentPair(st, item) {
      if (!item || !item.clientTs) return null;
      const rows = ACCTS.flatMap(a => (st[a] || []).filter(r => !r.pending && r.clientTs && !r.need).map(r => ({ acct: a, row: r.row, desc: r.desc, amount: Number(r.amount), clientTs: r.clientTs })));
      const pairs = rows.filter(c => PAY_FROM[c.acct] && c.amount > 0 && spendKey(c.desc) === spendKey(paymentName(c.acct)))
        .flatMap(card => rows.filter(f => f.acct !== card.acct && f.clientTs === card.clientTs - 1 && f.desc === card.desc && Math.abs(f.amount + card.amount) < 0.005)
          .map(from => ({ card, from })));
      const is = r => r.acct === item.acct && r.row === item.row;
      const mine = pairs.filter(p => is(p.card) || is(p.from));
      return mine.length === 1 && pairs.filter(p => p.card === mine[0].card || p.from === mine[0].from).length === 1 ? mine[0] : null;
    }
    // What the card owes (0 if nothing, or if it is in credit): what "Whole" pays, and the most a payment may be.
    const cardOwes = card => Math.max(0, -balanceOf(card));
    // The amount the sheet would pay now, to the penny: the whole balance, or what is typed (NaN if not an amount).
    const payAmountNow = () => payWhole ? cardOwes(acctSheet) : amountIn('payAmount');

    // A tap on a card's tile: its sheet, on Pay off while it owes something, else on My bank says (nothing to pay off).
    function openPayCard(card) {
      if (!PAY_FROM[card] || state.loading) return;
      // A payment still in this device's queue isn't on screen after a sync, so the card would look unpaid: no second one
      // (nor a check against the bank, which would be of a balance that is about to change) until it has gone, or you
      // have removed it (one set aside waits for a tap on ↻).
      const waiting = queuedFor(card);   // (anything for the card: a spend or refund on it changes its balance too)
      if (waiting) return showToast('Something for ' + accountCard(card).name + (waiting.setAside
        ? " couldn't be sent and is set aside: send it again or remove it from Not sent (tap the red line at the top)." : " is still waiting to send, so paying it off isn't offered yet."), { kind: 'info' });
      openAcctSheet(card, cardOwes(card) > 0 ? 'main' : 'bank');
    }
    function openAcctSheet(acct, tab = 'main') {
      if (!ACCTS.includes(acct) || state.loading) return;
      acctSheet = acct;
      sheetTab = tab;
      bankAsk = null;
      bankNeg = false;
      if (isCardSheet()) { payFrom = PAY_FROM[acct][0]; payWhole = true; }   // (the Pay off choices start afresh)
      ['payAmount', 'bankAmount'].forEach(id => { document.getElementById(id).value = ''; clearFieldError(id); });
      document.getElementById('payLogo').innerHTML = getBankLogo(acct);
      document.getElementById('payTitle').textContent = accountCard(acct).name;
      document.getElementById('payTab_main').textContent = isCardSheet() ? 'Pay off' : 'Balance';
      if (isCardSheet()) {
        // The rows are drawn once here; renderPaySheet only updates them, so a sync never moves the focus off one.
        document.getElementById('payFromList').innerHTML = PAY_FROM[acct].map(a => `<button type="button" role="radio" data-action="selectPayFrom" data-arg="${a}">
            ${getBankLogo(a)}<span class="text-sm font-semibold text-slate-900 dark:text-white">${accountCard(a).name}</span>
            <span class="pay-bal ml-auto text-xs tabular-nums text-slate-500 dark:text-slate-400"></span><span class="pay-tick"></span>
          </button>`).join('');
      }
      renderAcctSheet();
      document.getElementById('payModal').classList.remove('hidden');
      if (tab === 'bank') document.getElementById('bankAmount').focus();
    }
    function closePayModal() {
      document.getElementById('payModal').classList.add('hidden');
      acctSheet = null;
      bankAsk = null;
    }
    function setPayTab(tab) {
      if (!acctSheet || sheetTab === tab) return;
      sheetTab = tab;
      bankAsk = null;
      renderAcctSheet();
      if (tab === 'bank') document.getElementById('bankAmount').focus();
    }

    function setPayWhole(how) {
      payWhole = how === 'whole';
      clearFieldError('payAmount');
      renderPaySheet();
      if (!payWhole) document.getElementById('payAmount').focus();
    }
    function selectPayFrom(acct) {
      if (!isCardSheet() || !PAY_FROM[acctSheet].includes(acct)) return;
      payFrom = acct;
      renderPaySheet();
    }

    // Brings the open sheet up to date (the figures may have changed underneath it): the choices, each account's
    // balance, the "After this" line and the Pay button.
    function renderPaySheet() {
      if (!isCardSheet()) return;
      const payCard = acctSheet, amt = payAmountNow(), name = a => accountCard(a).name, owes = cardOwes(payCard) > 0;
      document.getElementById('payOffForm').classList.toggle('hidden', !owes);
      const none = document.getElementById('payNothing');
      none.classList.toggle('hidden', owes);
      none.textContent = name(payCard) + ' owes nothing, so there is nothing to pay off.';
      document.getElementById('payWholeAmt').textContent = fmtGBP(cardOwes(payCard));
      markChoice('payHow_', ['whole', 'part'], payWhole ? 'whole' : 'part', TOGGLE_ON_NW, TOGGLE_OFF_NW);
      document.getElementById('payAmountBox').classList.toggle('hidden', payWhole);
      document.querySelectorAll('#payFromList [role="radio"]').forEach(row => {
        const a = row.dataset.arg, on = a === payFrom, tick = row.querySelector('.pay-tick');
        row.className = (on ? PICK_ON : PICK_OFF) + ' w-full flex items-center gap-3 px-3 min-h-[48px] text-left';
        row.setAttribute('aria-checked', String(on));
        row.querySelector('.pay-bal').textContent = fmtGBP(balanceOf(a));
        tick.className = 'pay-tick shrink-0 w-5 h-5 inline-flex items-center justify-center rounded-full ' + (on ? 'bg-emerald-500 text-slate-950' : 'border border-slate-300 dark:border-slate-600');
        tick.innerHTML = on ? icon('check', 'w-3 h-3') : '';
      });
      const ok = amt > 0;
      const after = (a, change) => `<span class="whitespace-nowrap">${name(a)} <strong class="tabular-nums">${fmtGBP(+(balanceOf(a) + change).toFixed(2))}</strong></span>`;
      document.getElementById('payAfter').innerHTML = ok
        ? `<span class="text-slate-500 dark:text-slate-400">After this:</span> ${after(payCard, amt)} · ${after(payFrom, -amt)}`
        : '<span class="text-slate-500 dark:text-slate-400">Type how much you paid.</span>';
      document.getElementById('btnPay').textContent = ok ? 'Pay ' + fmtGBP(amt) : 'Pay';
    }

    function submitPayCard() {
      if (!isCardSheet()) return;
      const payCard = acctSheet, owes = cardOwes(payCard);
      if (!payWhole && checkedAmount('payAmount', true) === null) return;
      const amt = payAmountNow();   // to the penny, as the button shows it
      if (amt > owes) return showFieldError('payAmount', `That's more than ${accountCard(payCard).name} owes (${fmtGBP(owes)})`);
      if (!(amt > 0)) return closePayModal();   // nothing owed any more (the figures changed while the sheet was open)
      const from = payFrom;
      closePayModal();
      sendCardPayment(payCard, from, amt, activeMonth);
    }
    // Shows a card payment and sends it. `keepTs`: the save time it had (Undo of a delete). If you've since left `month`,
    // only the sheet is updated.
    function sendCardPayment(card, from, amount, month, keepTs) {
      const desc = paymentName(card), at = keepTs || Date.now();
      if (month === activeMonth) {
        addPendingTx(card, 99, desc, amount, false, at);   // made-up rows until the server says where each went
        addPendingTx(from, 100, desc, -amount, false, at);
        savePhoneCache(activeMonth, state);
        renderAll();
      }
      sendNewSpend({ sheetName: month, merchant: desc, grossAmount: amount, isRefund: true, account: card,
        payFrom: from, splits: [], marcusShare: 0, markNeed: false, clientId: newClientId(), ...(keepTs ? { keepTs } : {}) });
    }

    // Draws whichever tab of the open sheet is showing, and keeps the tab buttons right.
    function renderAcctSheet() {
      if (!acctSheet) return;
      const main = sheetTab === 'main';
      markChoice('payTab_', ['main', 'bank'], sheetTab, TOGGLE_ON_NW, TOGGLE_OFF_NW);
      const card = isCardSheet();
      document.getElementById('payOffBody').classList.toggle('hidden', !(main && card));
      document.getElementById('payBalBody').classList.toggle('hidden', !(main && !card));
      document.getElementById('payBankBody').classList.toggle('hidden', main);
      if (main) { if (card) renderPaySheet(); else renderBalanceTab(); }
      else renderBankSays();
      document.getElementById('payFoot').classList.toggle('hidden', !(main && card && cardOwes(acctSheet) > 0));   // (the strip of the open tab only)
      if (main) document.getElementById('bankFoot').classList.add('hidden');
    }

    // ================= BALANCES AND "MY BANK SAYS" =================
    // The rest of the account's sheet. Balance (Nationwide, Marcus): what the balance is made of, from the rows on screen.
    function renderBalanceTab() {
      const rows = state[acctSheet] || [], rest = rows.filter(r => !isStartRow(r));
      const set = (id, n) => { document.getElementById(id).textContent = fmtGBP(n); };
      set('balTotal', balanceOf(acctSheet));
      set('balStart', sumAmounts(rows.filter(isStartRow)));
      set('balIn', sumAmounts(rest.filter(r => Number(r.amount) > 0)));
      const out = notInBank(acctSheet);   // what the total holds that the bank does not show yet
      [['balOwedIn', out.toYou], ['balOwedOut', -out.youOwe]].forEach(([id, n]) => { set(id, n); document.getElementById(id).parentElement.classList.toggle('hidden', !n); });
      set('balOut', sumAmounts(rest.filter(r => Number(r.amount) < 0)));
    }

    // My bank says: the figure on the bank's own app against PaydayFlow's, and one correction line for the difference. It is
    // an ordinary row (words "Bank correction", dated now, just you: no shares, nothing in Owed or Spending) saved the way a
    // spend is, so it queues offline like one, shows in Activity and can be edited or deleted like any row.
    const BANK_FIX = 'Bank correction';
    const BANK_ASK_OVER = 100;       // a gap bigger than this is asked about first (a missed decimal point is the likely cause)
    const BANK_ASK_GUARD_MS = 400;   // "Yes" ignores taps this soon after the question appears (a double tap on the button below)
    // The most one row may hold. The server's own limit (MAX_AMOUNT in Code.js), kept here on purpose so the page refuses
    // before sending; the two must agree.
    const BANK_FIX_MAX = 1000000;
    const BANK_BAD = 'Type an amount, like 426.88', BANK_BIG = 'That is more than the £1,000,000 one line can hold';
    // What was typed as a signed amount: null for nothing typed, NaN for something that is not an amount, else the figure
    // to the penny. A minus (or a typographic one) turns it round: a card in credit, an account overdrawn.
    function parseSigned(raw) {
      let t = String(raw == null ? '' : raw).trim();
      const neg = /^[-−–]/.test(t);
      if (neg) t = t.slice(1).trim();
      if (t.replace(/^£\s*/, '') === '') return neg ? NaN : null;
      const v = parseAmount(t);
      return Number.isNaN(v) ? NaN : (neg ? -v : v) || 0;   // (|| 0: never a negative zero)
    }
    // PaydayFlow's balance against what the bank says, in pence so nothing drifts. `card`: a card is said as what it OWES
    // (its balance with the sign turned), anything else as what it HAS. Returns pf and bank (both said that way), gap (bank
    // minus pf) and fix: the correction row's amount, plus for money in, 0 when they match.
    function bankGap(balance, said, card) {
      const pence = n => Math.round(n * 100), back = p => (p / 100) || 0;
      const have = pence(balance), pf = card ? -have : have, bank = pence(said), gap = bank - pf;
      return { pf: back(pf), bank: back(bank), gap: back(gap), fix: back(card ? -gap : gap) };
    }
    // Why a correction can't be made now (a plain line), or '' when it can. Only the newest month is checked against the
    // bank (an older tab holds last month's figures). And nothing for the account may be waiting in this device's queue
    // (sent or set aside): a sync leaves it out of the balance on screen, so the gap would hide it and, once it sent,
    // the balance would be wrong again (or a queued correction would be made twice).
    function bankBlocked() {
      const months = state.availableMonths || [];
      if (months.length && activeMonth !== newestMonth(months)) return 'Check against your bank in the newest month.';
      const waiting = queuedFor(acctSheet);
      if (!waiting) return '';
      return 'Something for ' + accountCard(acctSheet).name + (waiting.setAside
        ? " couldn't be sent and is set aside: send it again or remove it from Not sent (tap the red line at the top), then check against your bank."
        : ' is still waiting to send. Check against your bank once it has gone.');
    }
    // The first thing in the queue that will change this account's rows when sent: a spend, refund, correction or payment on it
    // (a payment's `payFrom` too), an I owe or shares (they land on Nationwide), a Marcus share, or an Undo that puts rows back.
    // (queuedOwedKeys says which people's Owed lines change: a new kind of save goes in both.)
    function queuedFor(acct) {
      return queuedHere().find(x => {   // (another month's rows are not in the balance on screen)
        const p = x.payload || {};
        const marcus = Number(p.marcusShare) > 0, shares = (p.splits || []).length > 0 || p.iOwe || marcus;   // (a savings share is a Marcus row and a Nationwide one)
        const accts = p.restore ? [p.spend && p.spend.acct, ...(p.rows || []).map(r => r.acct), (p.untrim || []).length > 0 && 'checking'] : [p.account || 'checking', p.payFrom, shares && 'checking', marcus && 'marcus'];
        return accts.includes(acct);
      });
    }
    // What the box holds, worked out once for the drawing and for the button: the figure said (the sign switch turns it
    // round, as a typed minus does), the gap, and what is wrong with it, if anything.
    function bankRead() {
      const typed = parseSigned(document.getElementById('bankAmount').value), ok = typed !== null && !Number.isNaN(typed);
      const said = ok && bankNeg ? (-Math.abs(typed) || 0) : typed;   // either one makes it negative: both together are not a double negative
      const g = bankGap(bankBalanceOf(acctSheet), ok ? said : 0, isCardSheet());
      const matches = ok && g.fix === 0, tooBig = ok && Math.abs(g.fix) > BANK_FIX_MAX;
      return { typed, ok, g, matches, tooBig, problem: typed === null ? 'Add what your bank says' : !ok ? BANK_BAD : tooBig ? BANK_BIG : '' };
    }
    // The question is on screen only while the gap is still the one it asked about (a sync or a new figure drops it).
    const bankAskOpen = r => !!bankAsk && r.ok && !r.matches && !r.tooBig && r.g.fix === bankAsk.fix;
    // Brings the tab up to date (the figures can change underneath it): the sign switch, the words on the box, the three
    // figures, what would be saved and the button, or "All matches", or the over-£100 question. It draws, and drops a
    // question that no longer applies.
    function renderBankSays() {
      if (!acctSheet) return;
      const why = bankBlocked();
      document.getElementById('bankBlock').textContent = why;
      document.getElementById('bankBlock').classList.toggle('hidden', !why);
      document.getElementById('bankForm').classList.toggle('hidden', !!why);
      if (why) document.getElementById('bankFoot').classList.add('hidden');
      const card = isCardSheet(), name = accountCard(acctSheet).name, r = bankRead(), g = r.g;
      // A question whose gap has moved, or that a block has hidden, is gone for good: coming back to the same figure later
      // asks again (with its own pause before Yes), rather than showing the old question with Yes already live.
      if (bankAsk && (why || !bankAskOpen(r))) bankAsk = null;
      if (why) return;
      document.getElementById('bankSign_pos').textContent = card ? 'I owe' : 'I have';
      document.getElementById('bankSign_neg').textContent = card ? 'In credit' : 'Overdrawn';
      markChoice('bankSign_', ['pos', 'neg'], bankNeg ? 'neg' : 'pos', TOGGLE_ON_NW, TOGGLE_OFF_NW);
      document.getElementById('bankLbl').textContent = card ? 'My bank says I owe (£)' : 'My bank says I have (£)';
      document.getElementById('bankHint').textContent = card ? 'Tap In credit, or type a minus, if the card is in credit.' : 'Tap Overdrawn, or type a minus, if the account is overdrawn.';
      document.getElementById('bankPf').textContent = fmtGBP(g.pf);
      const out = notInBank(acctSheet), leaves = document.getElementById('bankLeaves');   // (Nationwide only: money not moved yet is not in the bank)
      leaves.textContent = !out.toYou && !out.youOwe ? '' : 'Leaves out ' + [out.toYou && fmtGBP(out.toYou) + ' still owed to you', out.youOwe && fmtGBP(out.youOwe) + ' you still owe'].filter(Boolean).join(' and ') + '.';
      leaves.classList.toggle('hidden', !leaves.textContent);
      document.getElementById('bankSays').textContent = r.ok ? fmtGBP(g.bank) : '—';
      const gapEl = document.getElementById('bankGapText');   // green for money in (and All matches), red for money out
      gapEl.textContent = !r.ok ? '—' : r.matches ? 'All matches' : fmtGBP(Math.abs(g.gap)) + (g.gap > 0 ? ' more' : ' less') + ' at the bank';
      gapEl.className = 'font-semibold tabular-nums whitespace-nowrap ' + (!r.ok ? 'text-slate-900 dark:text-white' : r.matches || g.fix > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
      document.getElementById('bankNote').textContent = !r.ok ? (r.typed === null ? 'Type what your bank shows.' : onScreen(r.problem))
        : r.matches ? '' : r.tooBig ? onScreen(r.problem) + '.'
        : 'Records ' + fmtGBP(Math.abs(g.fix)) + (g.fix > 0 ? ' money in' : ' money out') + ' on ' + name + '.';
      const asking = bankAskOpen(r);
      document.getElementById('bankAsk').classList.toggle('hidden', !asking);
      document.getElementById('bankFoot').classList.toggle('hidden', r.matches || asking);
      document.getElementById('btnBank').textContent = r.ok && !r.matches && !r.tooBig ? 'Add a ' + fmtGBP(Math.abs(g.fix)) + ' correction' : 'Add a correction';
      if (asking) document.getElementById('bankAskText').textContent = 'That is ' + fmtGBP(Math.abs(g.gap)) + ' away from what PaydayFlow says. Is that right?';
    }
    // Typing, or the sign switch, changes the figures, so a question asked about the old ones is dropped.
    function bankTyped() {
      bankAsk = null;
      clearFieldError('bankAmount');
      renderBankSays();
    }
    function setBankSign(which) {
      bankNeg = which === 'neg';
      bankTyped();
    }
    function submitBank() {
      if (!acctSheet || sheetTab !== 'bank') return;
      if (bankBlocked()) return renderBankSays();
      const r = bankRead();
      if (r.problem) return showFieldError('bankAmount', onScreen(r.problem));
      if (r.matches) return renderBankSays();   // it matches now (the figures changed while the sheet was open)
      if (Math.abs(r.g.fix) <= BANK_ASK_OVER) return addBankCorrection(acctSheet, r.g.fix);
      // Over £100: ask first, about this gap. (A second press while the question is up only takes you back to it.)
      if (!bankAskOpen(r)) { bankAsk = { fix: r.g.fix, at: Date.now() }; renderBankSays(); }
      document.getElementById('btnBankNo').focus();   // "Check it" is where a stray press lands, not "Yes"
    }
    // "Yes, add it": only for the gap that was asked about, and not for a tap that lands as the question appears.
    function bankAskYes() {
      if (!acctSheet || sheetTab !== 'bank' || !bankAsk || Date.now() - bankAsk.at < BANK_ASK_GUARD_MS) return;
      if (bankBlocked()) return renderBankSays();
      const r = bankRead();
      if (!bankAskOpen(r)) return renderBankSays();   // the gap moved: it is asked again, not saved
      addBankCorrection(acctSheet, r.g.fix);
    }
    function bankAskNo() {
      bankAsk = null;
      renderBankSays();
      document.getElementById('bankAmount').focus();
    }
    function addBankCorrection(acct, fix) {
      const month = activeMonth;
      const known = new Set((state[acct] || []).filter(r => !r.pending).map(r => r.row));   // the saved rows before this one
      addPendingTx(acct, 99, BANK_FIX, fix, false, Date.now());   // a made-up row until the server says where it went
      closePayModal();
      savePhoneCache(activeMonth, state);
      renderAll();
      sendNewSpend({ sheetName: month, merchant: BANK_FIX, grossAmount: Math.abs(fix), isRefund: fix > 0, account: acct,
        splits: [], marcusShare: 0, markNeed: false, clientId: newClientId() }, () => offerBankUndo(month, acct, fix, known));
    }
    // Once the correction is saved (so it has its row): Undo takes it out again, as deleting that row would. The saved rows
    // carry no clientId, so the new row is the one that was not there before the save: an older identical correction is
    // never taken for it, and if no single new row can be told, no Undo is offered.
    function offerBankUndo(month, acct, fix, known) {
      if (month !== activeMonth) return;
      const fresh = (state[acct] || []).filter(r => !r.pending && !known.has(r.row) && isBankFix(r) && Number(r.amount) === fix);
      if (fresh.length !== 1) return;
      const item = fresh[0], expect = { desc: item.desc, amount: Number(item.amount) };
      offerUndo('Added a ' + fmtGBP(Math.abs(fix)) + ' correction', Promise.resolve(true), () => {
        const now = month === activeMonth ? findEditedTx(acct, item.row, expect) : null;
        if (!now) return showToast("That line has changed, so it was left as it is.", { kind: 'info' });
        mutate('the deletion', () => removeItem(state[acct], now), () => apiCall('deleteTransactionRow', { sheetName: month, acct, row: item.row, expect }));
      });
    }

    // ================= EDIT OR MOVE TRANSACTION MODAL =================
    // What the edit form showed when it opened (see budFormExpect).
    let editTxExpect = null;
    let editPair = null;   // both rows of the card payment being edited (cardPaymentPair, as the sheet opened), or null
    // The save of a spend with its shares (editSpendSplit) carries a clientId so the server can tell a repeat of the same
    // save (after a failure or a lost reply) from a new one. The id belongs to the CONTENT: the same payload sent again
    // reuses it, any change (amount, shares, row, what it expected) gets a new one, and it is dropped once the save
    // works. An id is never reused for a different edit, or the server would take that edit for one it already saved.
    let lastEditSplit = null;   // { key: the payload as text, id, at: when the id was made }
    const EDIT_SPLIT_ID_MS = 10 * 60 * 1000;   // an id older than this is not reused (a retry comes within minutes)
    function sendEditSplit(payload, action = 'editSpendSplit') {
      const key = action + JSON.stringify(payload);
      if (!lastEditSplit || lastEditSplit.key !== key || Date.now() - lastEditSplit.at > EDIT_SPLIT_ID_MS) lastEditSplit = { key, id: newClientId(), at: Date.now() };
      const mine = lastEditSplit;
      return apiCall(action, { ...payload, clientId: mine.id }).then(res => { if (lastEditSplit === mine && !(res && res.ok === false)) lastEditSplit = null; return res; });
    }
    function openEditTxModal(acct, row, desc, amount) {
      clearFieldError('editTxAmt');
      clearFieldError('editTxDesc');
      editTxExpect = { desc, amount: Number(amount) };
      halfTapped = false;
      editWhoPicked = false;
      document.getElementById('editTxOldAcct').value = acct;
      document.getElementById('editTxRow').value = row;
      document.getElementById('editTxDesc').value = desc;
      const num = Number(amount || 0);
      document.getElementById('editTxAmt').value = boxAmount(num);
      selectEditTxAcct(acct);
      // Who's paying: the spend's shares as saved (none for an entry that is itself a share or an "I owe").
      const item = findEditedTx(acct, row, editTxExpect);
      startWho('edit', item ? sharesOf(state, { ...item, acct }) : null);
      editPair = item ? cardPaymentPair(state, { ...item, acct }) : null;
      const payment = CARD_PAYMENT.test(spendKey(desc));
      document.getElementById('editTxTitle').textContent = payment ? 'Edit card payment' : 'Edit spend';
      const hint = document.getElementById('editTxHint'), hintText = editPair ? 'The amount and Delete change both sides'
        : payment ? "Can't find the other side of this payment, so only this side changes" : '';   // (a card payment only)
      hint.textContent = hintText;
      hint.classList.toggle('hidden', !hintText);
      syncWhoVisibility();
      setEditTxSign(num >= 0 ? 1 : -1);
      if (editShares) selectSplit(editShares.unknown ? '100_me' : editShares.kind);
      renderDynamicSplitRows();
      // Refund is offered on this month's money-out spends only (an older month's card balance was carried forward already).
      document.getElementById('btnEditRefund').classList.toggle('hidden', !canRefund(item, acct));
      document.getElementById('editTxModal').classList.remove('hidden');
      focusSheet('editTxModal');
    }

    function closeEditTxModal() {
      closeWhoList();
      document.getElementById('editTxModal').classList.add('hidden');
      editTxExpect = null;
      editPair = null;
      halfTapped = false;
      document.getElementById('whoBlock').classList.remove('hidden');
      startWho('add', null);   // the block goes back to the Add sheet, empty, as it rests between sheets
    }

    function setEditTxSign(sign) {
      editTxSign = sign < 0 ? -1 : 1;
      markToggle('etsign_', ['neg', 'pos'], editTxSign < 0 ? 'neg' : 'pos');
      if (whoSheet === 'edit') updateSplitSummary();
    }

    // The share rows saved with a spend (see addTransactionBundle): one "<person> <shop>" Nationwide row per person, and
    // for a savings share a Marcus row "<shop>" with a Nationwide row "savings <shop>". The sheet doesn't link them to
    // their spend, so they are found by their save times: the server stamps the spend T, Marcus T-1, savings T-2 and
    // person i T-3-i (SHARE_TS_BACK in Code.js; the test page's shareRows the same), and keeps them in step when the spend
    // is edited with its shares (editSpendSplit). A time is the spend's own, so a share found by it counts whatever it
    // says (the spend may have been renamed since). A spend with no time (typed in the sheet, or in a month
    // older than the times kept) has its shares found by their words instead, among rows with no time either; that only works when
    // no other spend that month has the same words. A spend the app saved never takes a typed row: its own shares have times.
    // Returns null for an entry that can't be split (a share, an "I owe", a card payment, a Marcus row);
    // { unknown: true } when its shares can't be told apart from another spend's (or a share's time links it to none);
    // else { olds, kind, entries, locked }: the share rows (with what each held), the choice they make ('100_me',
    // 'half', 'all', 'marcus' or 'custom' with its entries: { person, amount }, Marcus as 'marcus'), and locked when one
    // has been paid back (or was never put in Owed), which an edit must not change.
    // A share of money in that was passed on: "<friend or savings> <words>" in minus, beside a spend with those words in
    // plus (or whose own spend, by its time, is money in).
    function isShareOfRefund(spends, r, marcus) {
      const parent = parentSpendOf(spends.concat(marcus || []), r.acct ? r : { ...r, acct: 'checking' }), m = /^(\S+) (.+)$/.exec(partPaid(r.desc).base);
      if (parent) return Number(parent.amount) > 0;
      return !!m && spends.some(x => String(x.desc).trim().toLowerCase() === m[2].toLowerCase() && Number(x.amount) > 0);
    }
    // The refunds of the spend called `desc` waiting in this device's queue for the month on screen (sent or set aside): { clientId, amount }.
    const queuedRefunds = desc => loadOutbox().map(x => x.payload || {})
      .filter(p => !p.restore && !p.iOwe && p.isRefund && p.sheetName === activeMonth && spendKey(p.merchant) === spendKey('Refund ' + desc))
      .map(p => ({ clientId: p.clientId, amount: Number(p.grossAmount) || 0 }));
    // Refunds of a card spend: "Refund <words>" rows with money in, on any card (a refund may be put on another card than the
    // spend), the ones the Refund button writes and typed ones alike. Returns { total (the spend), refunded, left (never
    // below 0), rows }; money-in rows have nothing to refund.
    // `queued`: refunds for this spend waiting in the outbox (see queuedRefunds). A refund still saving on screen carries the
    // clientId it was sent with, so a queued one already shown as saving is counted once, and two different ones twice.
    function refundLeft(st, spend, queued = []) {
      const total = Math.max(0, -Number(spend.amount || 0)), want = spendKey('Refund ' + spend.desc);
      const all = ['amex', 'barclays', 'checking'].flatMap(a => (st && st[a]) || []);   // (a refund still saving counts: a second one can't be sent meanwhile)
      const rows = all.filter(r => Number(r.amount) > 0 && spendKey(r.desc) === want);
      const shown = new Set(rows.filter(r => r.pending && r.clientId).map(r => r.clientId));
      const refunded = money2(rows.reduce((t, r) => t + Number(r.amount), 0) + queued.filter(q => !shown.has(q.clientId)).reduce((t, q) => t + q.amount, 0));
      // Spends with the same words on other cards share the refunds (a refund names no card), so what is left is the spend itself or
      // what is left of all of them together, whichever is less: a second "Amazon" on another card is not blocked by the first's refund.
      const shopTotal = money2(all.filter(r => Number(r.amount) < 0 && spendKey(r.desc) === spendKey(spend.desc)).reduce((t, r) => t - Number(r.amount), 0));
      return { total: money2(total), refunded, left: total ? Math.min(money2(total), Math.max(0, money2(Math.max(total, shopTotal) - refunded))) : 0, rows };
    }
    function sharesOf(st, item) {
      const desc = String(item.desc || '').trim(), low = desc.toLowerCase(), amount = Number(item.amount);
      if (!desc || !amount || item.acct === 'marcus' || SPEND_SKIP.test(low)) return null;
      const rows = acct => (st[acct] || []).filter(r => !r.pending && !(acct === item.acct && r.row === item.row)).map(r => ({ ...r, acct }));
      const same = (a, b) => partPaid(a).base.toLowerCase() === b;
      // A part-paid marker is not part of the words. A row stamped with the spend's time is its share whatever it says (a spend
      // renamed "Tesco" keeps its locked "kim Tesco Extra"); one found by its words must have exactly the spend's words, so the
      // " extra" / " less" line of a payback ("kim Tesco extra") is never taken for the share of "Tesco".
      const words = r => { const m = /^(\S+) (.+)$/.exec(partPaid(r.desc).base); return m ? [m[1].toLowerCase(), m[2].toLowerCase()] : [null, null]; };
      const spends = ['amex', 'barclays', 'checking'].flatMap(rows);
      const parentOf = r => parentSpendOf(spends.concat(rows('marcus')), r);
      // A Nationwide row that is itself someone's share (stamped beside its spend, or "kim Tesco" signed against a
      // "Tesco"), or is still owed: nothing to split.
      if (item.acct === 'checking' && (isOwedLine(item) || parentOf(item)
        || spends.some(r => same(r.desc, words(item)[1] || '\u0000') && Math.sign(r.amount) === -Math.sign(amount)))) return null;
      const sign = amount < 0 ? 1 : -1;   // the shares' sign: + on money out (they owe you), - on money in (you pass it on)
      const T = Number(item.clientTs) || 0;
      const isSavings = r => words(r)[0] === 'savings';
      const marcus = [], savings = [], people = [];
      // Start New Month stamped the owed rows it carried over 1 ms apart until 2026-12-21, so in those months the newest looks
      // like a spend with shares. A real one never has a Nationwide row at T-1, or one at T-2 that isn't savings: that is a carried row.
      const isCarried = rows('checking').some(r => r.clientTs === T - 1 || (r.clientTs === T - 2 && !isSavings(r)));
      const timed = [];   // rows with the right words that have a time (only looked for when the spend has none)
      if (T && !isCarried) {
        marcus.push(...rows('marcus').filter(r => r.clientTs === T - 1));
        savings.push(...rows('checking').filter(r => r.clientTs === T - 2 && isSavings(r)));
        for (let i = 0; i < SHARE_ROWS_MAX; i++) people.push(...rows('checking').filter(r => r.clientTs === T - 3 - i && words(r)[0] && !isSavings(r)));
      } else if (!T) {
        // By words: rows with no save time of their own. One with a time is another spend's (stamped beside it), or its
        // spend can't be found, so it is never taken by its words.
        const add = list => r => { (r.clientTs ? timed : list).push(r); };
        rows('marcus').filter(r => same(r.desc, low) && Math.sign(r.amount) === -sign).forEach(add(marcus));
        rows('checking').filter(r => same(r.desc, 'savings ' + low) && Math.sign(r.amount) === sign).forEach(add(savings));
        rows('checking').filter(r => !isSavings(r) && words(r)[1] === low && Math.sign(r.amount) === sign).forEach(add(people));
      }
      // A Nationwide row that starts with a friend's name is only taken for a shop (isFriendNamedShop) if the rows just under its time
      // are its shares. In months made before 2026-12-22 a settled "Jo Dinner" typed by hand can have other carried-over rows
      // there: Delete must not take them, and a new split would be stamped among them and lost.
      const forItem = r => r.acct === 'marcus' ? same(r.desc, low) : words(r)[1] === low;
      if (item.acct === 'checking' && SETTLED_PREFIX.test(desc) && (isCarried || !marcus.concat(savings, people).every(forItem))) return null;
      const byWords = !T && marcus.length + savings.length + people.length > 0;
      // A timed share with these words whose spend isn't stamped just above it: whose it is can't be told. (On money in a
      // minus row like that is an "I owe", saved on its own, so not a share at all.)
      const stray = sign > 0 && timed.some(r => !parentOf(r));
      // Another spend with the same words (a Marcus share has them too, so not in Marcus), or the same share twice.
      const twin = spends.some(r => same(r.desc, low));
      const twice = marcus.length > 1 || savings.length > 1 || new Set(people.map(r => words(r)[0])).size < people.length;
      if (stray || twice || (byWords && twin)) return { unknown: true };
      const olds = marcus.concat(savings, people).map(r => ({ acct: r.acct, row: r.row, desc: r.desc, amount: Number(r.amount), need: !!r.need }));
      const locked = olds.some(r => r.acct === 'checking' && (!r.need || partPaid(r.desc).paid > 0));
      const entries = people.map(r => ({ person: words(r)[0], amount: Math.abs(Number(r.amount)) }));
      const marcusShare = Math.abs(Number((savings[0] || marcus[0] || { amount: 0 }).amount));
      if (marcusShare) entries.push({ person: 'marcus', amount: marcusShare });
      const gross = Math.abs(amount), near = (a, b) => Math.abs(a - b) < 0.005;
      let kind = 'custom';
      if (!entries.length) kind = '100_me';
      else if (!people.length && near(marcusShare, gross) && marcus.length && savings.length) kind = 'marcus';
      else if (entries.length === 1 && entries[0].person === QUICK_SPLIT) {
        if (near(entries[0].amount, halfOf(gross))) kind = 'half';
        else if (near(entries[0].amount, gross)) kind = 'all';
      }
      return { olds, kind, entries, locked };
    }

    // ---- Edit: the amount changed on a spend shared with one person ----
    // Her share stays what it was; this card offers half of the change as a button. Before she has paid, the tap makes her
    // share bigger (or smaller) and Save sends it as an ordinary split edit. After she has paid (or part paid), her line is
    // never touched: the tap adds a separate line in Owed ("<person> <spend> extra" / "less"; editSpendLines).
    let halfTapped = false;   // the button is on (reset whenever the Edit sheet opens or closes)
    let editWhoPicked = false;   // a choice was made in the Who's paying list since the Edit sheet opened: the shares follow the choice, not the card
    // Whether this spend's shares have anything paid or part paid yet.
    const sharesPartPaid = sh => !!sh && sh.olds.some(o => o.acct === 'checking' && o.need);
    // The card's figures, or null when it isn't shown: exactly one person's share and none for Marcus (the saved spend), the
    // direction as saved, an amount that is a real change, and who's paying still as saved (changing that is its own edit).
    function halfCardState() {
      const sh = whoSheet === 'edit' ? editShares : null;
      if (!sh || sh.unknown || !editTxExpect || editTxNewAcct === 'marcus' || editWhoPicked) return null;
      if (sh.olds.length !== 1 || sh.olds[0].acct !== 'checking' || sh.entries.length !== 1 || sh.entries[0].person === 'marcus') return null;
      const was = editTxExpect.amount, e = sh.entries[0];
      // A spend only: a refund's change is a new Refund (editSpendLines refuses money in too), so no card on money in.
      if (!(was < 0) || editTxSign !== -1 || formSplit !== sh.kind) return null;
      if (sh.kind === 'all') return null;   // "All <name>'s" follows the whole amount, as it always did: half of a change is no part of it
      if (sh.kind === 'custom' && !(customSplitEntries.length === 1 && splitPersonKey(customSplitEntries[0].person) === e.person && Math.abs((customSplitEntries[0].amount || 0) - e.amount) < 0.005)) return null;
      const gross = amountIn('editTxAmt');
      if (!(gross > 0)) return null;
      const delta = money2(gross - Math.abs(was)), half = halfOf(Math.abs(delta));
      if (Math.abs(delta) < 0.005 || !(half > 0)) return null;
      const paid = partPaid(sh.olds[0].desc).paid;
      return { person: e.person, share: e.amount, gross, up: delta > 0, delta: Math.abs(delta), half, locked: sh.locked, paid, left: money2(e.amount - paid), settled: !sh.olds[0].need };
    }
    // Her share as it will be saved while the card is up and her line can still change (before any payback), or null. Never more
    // than the spend: a £20 share kept on a spend cut to £10 becomes £10 (the server refuses shares above the spend).
    function heldShare() {
      const hc = halfCardState();
      if (!hc || hc.locked) return null;
      return { person: hc.person, amount: Math.max(0, Math.min(hc.gross, money2(hc.share + (halfTapped ? (hc.up ? hc.half : -hc.half) : 0)))) };
    }
    function renderHalfCard() {
      const box = document.getElementById('halfCard'), hc = halfCardState();
      box.classList.toggle('hidden', !hc);
      if (!hc) return;
      const name = nameOf(hc.person), line2 = document.getElementById('halfLine2'), desc = document.getElementById('editTxDesc').value.trim() || editTxExpect.desc;
      document.getElementById('halfHead').textContent = 'Amount went ' + (hc.up ? 'up ' : 'down ') + fmtGBP(hc.delta);
      let l1, l2 = '';
      if (!hc.locked) { const held = heldShare().amount; l1 = name + (halfTapped || held !== hc.share ? "'s share becomes " : "'s share stays ") + fmtGBP(held); }
      else if (hc.paid > 0 && !hc.settled) { l1 = name + "'s share stays " + fmtGBP(hc.share); l2 = 'A separate line: the ' + fmtGBP(hc.left) + ' left is not touched'; }
      else { l1 = name + "'s " + fmtGBP(hc.share) + ' is paid back'; l2 = 'Adds a new line in Owed: ' + desc + (hc.up ? ' extra' : ' less'); }
      document.getElementById('halfLine1').textContent = l1;
      line2.textContent = l2;
      line2.classList.toggle('hidden', !l2);
      const btn = document.getElementById('btnHalf'), money = (hc.up ? '+' : '−') + fmtGBP(hc.half);
      btn.textContent = halfTapped ? 'Added ' + money + ' · Undo' : (hc.up ? 'Add half ' : 'Take off half ') + money;
      btn.setAttribute('aria-pressed', String(halfTapped));
      document.getElementById('btnHalfChange').classList.toggle('hidden', !(formSplit === 'custom' && !hc.locked));
    }
    // "Change amounts" on the half card (a group share): the group box comes back with the share as it would be saved, and the card steps aside.
    function halfChangeAmounts() {
      const held = heldShare();
      if (!held) return;
      editWhoPicked = true;
      halfTapped = false;
      autoEqualActive = false;
      customSplitEntries = [{ person: held.person, amount: held.amount }];
      renderDynamicSplitRows();
      updateSplitSummary();
      showSplitBox();
    }
    function toggleHalf() {
      halfTapped = !halfTapped;
      updateSplitSummary();
    }

    // ---- Delete a split spend with its shares ----
    // What deleting does to each share row sharesOf found: 'clear' (owed, nothing paid: it goes), 'trim' (part paid: it stays as
    // what has arrived, at most the share, settled) or 'keep' (settled: stays; so does the Marcus row of a savings share that
    // stays). Every share row is sent, 'keep' ones too: the server checks each is still what was seen (and still settled) and
    // refuses if it finds a share of the spend the page did not send. Returns null
    // when this path doesn't apply (no shares, or a Marcus row with no savings row to go with): then Delete works as it always has.
    // Everything the delete, its toast, its "Delete anyway?" question and its Undo need is worked out here, from the sheet as it is now.
    function planDelete(st, item, sh) {
      if (!sh || sh.unknown || !sh.olds.length) return null;
      const savings = o => o.acct === 'checking' && /^savings /i.test(partPaid(o.desc).base);
      const sav = sh.olds.find(savings);
      if (sh.olds.some(o => o.acct === 'marcus') && !sav) return null;
      const howOf = o => o.acct === 'marcus' ? null : !o.need ? 'keep' : partPaid(o.desc).paid > 0 ? 'trim' : 'clear';
      const savHow = sav ? howOf(sav) : null;
      let person = 0;
      const entries = sh.olds.map(o => {
        const how = o.acct === 'marcus' ? (savHow === 'clear' ? 'clear' : 'keep') : howOf(o);
        const row = (st[o.acct] || []).find(r => r.row === o.row && !r.pending), T = Number(item.clientTs) || 0, gap = T && row && row.clientTs ? T - row.clientTs : 0;
        // How far below the spend's time the row was stamped (so Undo puts it back where it was); else where the server would.
        const back = o.acct === 'marcus' ? 1 : savings(o) ? 2 : 3 + person++;
        return { ...o, how, tsBack: Number.isInteger(gap) && gap >= 1 && gap <= 2 + SHARE_ROWS_MAX ? gap : back, key: savings(o) ? 'savings' : o.acct === 'marcus' ? 'marcus' : owedPerson(o.desc).key };
      });
      const paidSoFar = e => Math.min(partPaid(e.desc).paid, e.amount);   // a typed marker above the share counts as the whole share
      const clearedShares = entries.filter(e => e.how === 'clear' && e.acct === 'checking');
      const goes = clearedShares.filter(e => e.key !== 'savings').map(e => nameOf(e.key) + "'s share").concat(clearedShares.some(e => e.key === 'savings') ? ['the savings share'] : []);
      const lines = spendTopUps(st, item.desc).length > 0;   // extra, less and refund lines still owed stay behind in Owed
      const toast = 'Deleted ' + item.desc + (goes.length === 1 ? ' and ' + goes[0] : goes.length ? ' and ' + goes.length + ' shares' : '') + (lines ? '. Its extra and refund lines stay in Owed' : '');
      const stays = entries.filter(e => e.acct === 'checking' && e.how !== 'clear');
      const keepTs = Number.isInteger(item.clientTs) && item.clientTs > 0 ? item.clientTs : 0;
      return {
        entries, toast, stays,
        shares: entries.map(e => ({ acct: e.acct, row: e.row, expect: { desc: e.desc, amount: e.amount, need: e.need }, how: e.how })),
        undo: {
          keepTs, spend: { acct: item.acct, desc: item.desc, amount: item.amount },
          rows: entries.filter(e => e.how === 'clear').map(e => ({ acct: e.acct, desc: e.desc, amount: e.amount, need: e.need, tsBack: e.tsBack })),
          untrim: entries.filter(e => e.how === 'trim').map(e => ({ row: e.row, expect: { desc: partPaid(e.desc).base, amount: paidSoFar(e), need: false }, back: { desc: e.desc, amount: e.amount } }))
        }
      };
    }
    // The Owed lines of a spend that are not its share and are still owed (extra, less and refund lines, whoever they are for):
    // deleting the spend leaves them where they are.
    function spendTopUps(st, desc) {
      return (st.checking || []).filter(r => r.need && !r.pending && ['extra', 'less', 'refund'].includes(spendLineKindOf(st, r, desc)));
    }
    // The question when a share has been paid back or part paid: who, and that their payback stays in Paid back.
    function deleteAskText(st, item, plan) {
      const names = [...new Set(plan.stays.map(e => e.key === 'savings' ? 'Savings' : nameOf(e.key)))];
      const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0], many = names.length > 1;
      const full = plan.stays.some(e => e.how === 'keep'), part = plan.stays.some(e => e.how === 'trim');
      const topUps = spendTopUps(st, item.desc).length > 0;
      return list + (many ? ' have' : ' has') + ' paid ' + (full ? 'this' : 'part of this') + ' back'
        + (full && part ? ' (some of it only in part)' : '') + '. Delete anyway? '
        + (many ? 'Their paybacks stay' : (names[0] === 'Savings' ? 'The payback stays' : nameOf(plan.stays[0].key) + "'s payback stays")) + ' in Paid back.'
        + (topUps ? ' Its extra and refund lines stay in Owed.' : '');
    }
    let pendingDelete = null;   // the delete the open "Delete anyway?" question is about
    const drawDeleteAskTitle = () => { if (pendingDelete) document.getElementById('deleteAskTitle').textContent = 'Delete ' + onScreen(pendingDelete.item.desc) + '?'; };
    function openDeleteAsk(job) {
      pendingDelete = job;
      drawDeleteAskTitle();
      document.getElementById('deleteAskText').textContent = deleteAskText(state, job.item, job.plan);
      document.getElementById('deleteAskModal').classList.remove('hidden');
      document.getElementById('btnDeleteCancel').focus();   // the safe answer, never "Delete anyway"
    }
    function closeDeleteAsk() {
      document.getElementById('deleteAskModal').classList.add('hidden');
      pendingDelete = null;
    }
    function confirmDeleteAnyway() {
      const job = pendingDelete;
      closeDeleteAsk();
      if (job) deleteSplitSpend(job);
    }
    // The spend and its shares go in one save (deleteSpend); on screen at once, put back if the server refuses. A share part
    // paid stays as what has arrived. Undo is one save too (restoreSpend, through the outbox like a new spend).
    function deleteSplitSpend({ item, plan, acct, row, expect }) {
      const month = activeMonth;
      closeEditTxModal();
      const deleted = mutate('the deletion', () => {
        const undos = [removeItem(state[acct] || [], item)];
        plan.entries.forEach(e => {
          const r = (state[e.acct] || []).find(x => x.row === e.row && !x.pending && x.desc === e.desc && Number(x.amount) === e.amount);
          if (!r) return;
          if (e.how === 'clear') undos.push(removeItem(state[e.acct], r));
          else if (e.how === 'trim') { undos.push(keepFields(r, ['desc', 'amount', 'need'])); r.desc = partPaid(e.desc).base; r.amount = Math.min(partPaid(e.desc).paid, e.amount); r.need = false; }
        });
        return () => undos.reverse().forEach(u => u());
      }, () => apiCall('deleteSpend', { sheetName: month, acct, row, expect, shares: plan.shares }));
      offerUndo(plan.toast, deleted, () => undoDeleteSpend(plan.undo, month));
    }
    // Undo of deleteSpend: the spend and its cleared shares come back as new rows with the times they had; a trimmed share gets its
    // part-payment words back. Shown at once if that month is still on screen, the trimmed shares as still saving (pending): until
    // the restore is saved they can't be ticked or paid, and if it is refused, set aside and removed, or the sheet is read again,
    // the sheet's own rows (trimmed, as they are) replace them.
    function undoDeleteSpend(u, month) {
      const payload = { sheetName: month, clientId: newClientId(), restore: true, ...(u.keepTs ? { keepTs: u.keepTs } : {}), spend: u.spend, rows: u.rows, untrim: u.untrim };
      if (month === activeMonth) {
        const at = u.keepTs || Date.now();
        addPendingTx(u.spend.acct, 99, u.spend.desc, u.spend.amount, false, at);
        u.rows.forEach((r, i) => addPendingTx(r.acct, 100 + i, r.desc, r.amount, r.need, at - r.tsBack));
        u.untrim.forEach(t => {
          const r = (state.checking || []).find(x => x.row === t.row && !x.pending && x.desc === t.expect.desc && Number(x.amount) === t.expect.amount);
          if (r) { r.desc = t.back.desc; r.amount = t.back.amount; r.need = true; r.pending = true; }
        });
        savePhoneCache(activeMonth, state);
        renderAll();
      }
      sendNewSpend(payload);
    }

    // ---- Refund ----
    // The Refund button: a saved, money-out spend on this month's tab (not a Marcus row, a share, an I owe or a card payment).
    function canRefund(item, acct) {
      const months = state.availableMonths || [];
      return !!item && Number(item.amount) < 0 && acct !== 'marcus' && !!editShares && !!months.length && activeMonth === newestMonth(months);
    }
    let refundCtx = null;   // the spend the open Refund sheet is for: { acct, desc, amount, ts, month, people, shares (person -> share), card, whose }
    function openRefund() {
      const expect = editTxExpect;
      if (!expect) return;
      const acct = document.getElementById('editTxOldAcct').value, row = Number(document.getElementById('editTxRow').value);
      const item = findEditedTx(acct, row, expect);
      if (!canRefund(item, acct)) return;
      const sh = sharesOf(state, { ...item, acct });
      const mine = sh && !sh.unknown ? sh.olds.filter(o => o.acct === 'checking' && !/^savings /i.test(o.desc)) : [];
      const people = [...new Set(mine.map(o => owedPerson(o.desc).key))];
      // What each person's own share of this spend is (the row stamped with it), the most "Just <name>'s" may give back.
      const shares = Object.fromEntries(mine.map(o => [owedPerson(o.desc).key, Number(o.amount)]));
      refundCtx = { acct, desc: item.desc, amount: Number(item.amount), ts: item.clientTs, month: activeMonth, people, shares, card: acct, whose: people.length ? 'shared' : 'mine' };
      closeEditTxModal();
      ['refundAmt', 'refundDesc'].forEach(clearFieldError);
      document.getElementById('refundAmt').value = '';
      document.getElementById('refundDesc').value = 'Refund ' + item.desc;
      renderRefundSheet();
      document.getElementById('refundModal').classList.remove('hidden');
      document.getElementById('refundAmt').focus();
    }
    function closeRefundModal() {
      document.getElementById('refundModal').classList.add('hidden');
      refundCtx = null;
    }
    function pickRefundAcct(a) { if (refundCtx) { refundCtx.card = a; renderRefundSheet(); } }
    function pickRefundWhose(w) { if (refundCtx) { refundCtx.whose = w; renderRefundSheet(); } }
    // What the refund would do: the amount, how it splits, what Owed does, and what stops it (a red line, Save dimmed).
    function refundPlan() {
      const c = refundCtx, amt = amountIn('refundAmt'), one = c.people.length === 1;
      const spend = { acct: c.acct, desc: c.desc, amount: c.amount }, left = refundLeft(state, spend, queuedRefunds(c.desc));
      const out = { amt, splits: [], text: '', problem: '' };
      if (Number.isNaN(amt) || !(amt > 0)) return out;
      if (amt - left.left > 0.005) {
        out.problem = left.refunded > 0 ? 'Only ' + fmtGBP(left.left) + ' of this spend is left to refund.' : 'That is more than the ' + fmtGBP(left.total) + ' ' + c.desc + ' spend';
        return out;
      }
      const pence = Math.round(amt * 100);
      if (c.whose === 'shared') {
        const each = one ? [Math.round(halfOf(amt) * 100)] : equalShares(pence, c.people.length, true);
        c.people.forEach((p, i) => { if (each[i] > 0) out.splits.push({ person: p, amount: each[i] / 100, need: true }); });
      } else if (c.whose === 'theirs') {
        const cap = personShareOfSpend(state, c.people[0], c.shares[c.people[0]], c.desc);
        if (amt - cap > 0.005) { out.problem = 'That is more than ' + nameOf(c.people[0]) + "'s " + fmtGBP(cap) + ' share'; return out; }
        out.splits.push({ person: c.people[0], amount: amt, need: true });
      }
      const owedLeft = p => { const g = owedLines(state).find(x => x.key === p); return g ? money2(g.lines.filter(l => spendLineKindOf(state, state.checking.find(r => r.row === l.row), c.desc)).reduce((t, l) => t + l.owed, 0)) : 0; };
      const parts = out.splits.map(sp => ({ sp, now: owedLeft(sp.person) }));
      if (parts.length === 1) {
        const { sp, now } = parts[0], n = nameOf(sp.person), after = money2(now - sp.amount);
        out.text = now < 0.005 ? '<b>You owe ' + esc(n) + ' ' + esc(fmtGBP(sp.amount)) + '</b> (they had paid this back)'
          : after >= 0 ? 'Takes <b>' + esc(fmtGBP(sp.amount)) + '</b> off ' + esc(n) + "'s Owed (<b>" + esc(fmtGBP(after)) + '</b> left)'
          : 'Takes <b>' + esc(fmtGBP(now)) + '</b> off ' + esc(n) + "'s Owed, and you owe them <b>" + esc(fmtGBP(-after)) + '</b>';
      } else if (parts.length) {
        out.text = 'Takes ' + parts.map(x => '<b>' + esc(fmtGBP(x.sp.amount)) + '</b> off ' + esc(nameOf(x.sp.person)) + "'s").join(', ') + ' Owed';
      }
      return out;
    }
    // What one person's share of a spend comes to now (settled or not): their own share of it (`share`, the row stamped with the
    // spend, not any row with the same words), plus extras, less the less lines and what was refunded to them earlier. The most a
    // "Just <name>'s" refund may be.
    function personShareOfSpend(st, person, share, desc) {
      const lines = (st.checking || []).filter(r => !r.pending && owedPerson(r.desc).key === person && ['extra', 'less', 'refund'].includes(spendLineKindOf(st, r, desc)));
      return Math.max(0, money2(Number(share || 0) + lines.reduce((t, r) => t + Number(r.amount || 0), 0)));
    }
    function renderRefundSheet() {
      const c = refundCtx;
      if (!c) return;
      const plan = refundPlan(), many = c.people.length > 1, one = c.people.length === 1;
      const day = c.ts ? dayLabel(c.ts, null, true) : '';
      document.getElementById('refundLinked').innerHTML = 'Linked to <strong class="text-slate-900 dark:text-white">' + esc(onScreen(c.desc)) + '</strong>' + (day ? ' · <strong class="text-slate-900 dark:text-white">' + esc(day) + '</strong>' : '')
        + ' · <strong class="text-slate-900 dark:text-white">' + esc(fmtGBP(Math.abs(c.amount))) + '</strong> on ' + esc(accountCard(c.acct).name);
      document.getElementById('lblRefundDesc').textContent = 'Description · dated ' + dayLabel(Date.now(), null, true);
      markChoice('rfx_', ACCTS, c.card, TOGGLE_ON_NW, TOGGLE_OFF_NW);
      document.getElementById('refundWhoseBox').classList.toggle('hidden', !c.people.length);
      const seg = document.getElementById('refundWhose'), theirs = document.getElementById('rfw_theirs');
      seg.classList.toggle('grid-cols-[1fr_1fr_1.5fr]', one);
      seg.classList.toggle('grid-cols-2', !one);
      theirs.textContent = one ? 'Just ' + nameOf(c.people[0]) + "'s" : '';
      markChoice('rfw_', ['shared', 'mine', 'theirs'], c.whose, TOGGLE_ON + ' px-1 truncate', TOGGLE_OFF + ' px-1 truncate');   // (one line each, a long name cut short, as in the markup)
      theirs.classList.toggle('hidden', !one);   // (markChoice sets the whole class)
      const res = document.getElementById('refundResult');
      res.innerHTML = plan.problem ? esc(plan.problem) : plan.text;
      res.className = 'min-h-[1.25rem] text-[13px] leading-snug ' + (plan.problem ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400 [&_b]:text-slate-900 dark:[&_b]:text-white');
      document.getElementById('btnRefund').disabled = !!plan.problem;
    }
    // Saved like any money-in with a split (Add > Money in): the card row "Refund <words>" and, for a shared refund, each person's
    // share of it as a minus line in Owed; sent through the outbox so it is kept if the signal is gone.
    function submitRefund() {
      const c = refundCtx;
      if (!c) return;
      if (checkedAmount('refundAmt', true) === null) return;
      const desc = document.getElementById('refundDesc').value.trim();
      if (!desc) return showFieldError('refundDesc', 'Add what it was');
      const plan = refundPlan();
      if (plan.problem) return showFieldError('refundAmt', plan.problem);
      const now = Date.now(), month = c.month, card = c.card, splits = plan.splits;
      const clientId = newClientId();
      if (month === activeMonth) {
        addPendingTx(card, 99, desc, plan.amt, false, now).clientId = clientId;   // (refundLeft tells it from a queued copy)
        addPendingShares(desc, { isRefund: true, need: true, splits, marcusShare: 0 }, 100, now);
        savePhoneCache(activeMonth, state);
      }
      closeRefundModal();
      renderAll();
      sendNewSpend({ sheetName: month, merchant: desc, grossAmount: plan.amt, isRefund: true, account: card, splits, marcusShare: 0, markNeed: splits.length > 0, clientId });
    }

    // Under the row in the Edit sheet: why it can't be changed, or what saving will do to Owed.
    function renderWhoNote(isRefund) {
      const note = document.getElementById('whoNote'), sh = whoSheet === 'edit' ? editShares : null;
      let text = '', tone = 'text-slate-500 dark:text-slate-400';
      if (sh && sh.unknown) {
        text = "Another spend this month has the same name, so its shares can't be told apart. Change them in Owed.";
      } else if (sh && sh.locked) {
        // Nothing to say under the row when the "Amount went up/down" card is up: it says what happens.
        const settled = sh.olds.find(r => r.acct === 'checking' && !r.need), paid = owedPerson((settled || sh.olds.find(r => r.acct === 'checking')).desc);
        text = halfCardState() ? '' : settled
          ? (paid.key === 'savings' ? 'The savings' : paid.name + "'s") + " share has been paid back. To change who's paying, untick it under Paid back in Owed first."
          : (paid.key === 'savings' ? 'The savings' : paid.name) + " has paid part of this back, so who's paying can't be changed.";
      } else if (sh) {
        const was = new Map(sh.entries.map(e => [e.person, e.amount]));
        const { splits, marcusShare } = buildSplitData();
        const now = new Map(splits.map(s => [s.person, s.amount]).concat(marcusShare ? [['marcus', marcusShare]] : []));
        const name = k => k === 'marcus' ? 'Marcus' : nameOf(k), parts = [];
        was.forEach((amt, k) => { if (!now.has(k)) parts.push('takes ' + name(k) + "'s " + fmtGBP(amt) + ' off Owed'); });
        now.forEach((amt, k) => {
          if (!was.has(k)) parts.push('adds ' + name(k) + "'s " + fmtGBP(amt) + ' to Owed');
          else if (Math.abs(was.get(k) - amt) >= 0.005) parts.push('makes ' + name(k) + "'s share " + fmtGBP(amt));
        });
        if (parts.length) {
          const wasWords = whoWords(sh.kind, isRefund, 0).main;
          text = (sh.kind !== formSplit && sh.kind !== '100_me' ? 'Was ' + wasWords + '. ' : '') + 'Saving ' + parts.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.';
          tone = 'font-medium text-amber-700 dark:text-amber-300';
        }
      }
      note.textContent = text;
      note.className = 'mt-1.5 text-xs leading-snug ' + tone + (text ? '' : ' hidden');
    }

    function selectEditTxAcct(a) {
      editTxNewAcct = a;
      markChoice('etx_', ACCTS, a, TOGGLE_ON_NW, TOGGLE_OFF_NW);
      if (whoSheet === 'edit') dropMarcusSplitOnMarcus();
    }

    // Shows a new entry straight away (marked pending until the server confirms it and gives it a real row); the
    // totals count it from the next render (sheetFigures).
    function addPendingTx(acct, row, desc, amount, need, ts) {
      const tx = { row, acct, desc, amount, need: !!need, clientTs: ts, relOrder: 0, pending: true };
      state[acct].unshift(tx);
      return tx;
    }

    // The saved (not still-saving) entry in a row, and only if it is still the one the form showed.
    function findEditedTx(acct, row, expect) {
      return (state[acct] || []).find(r => r.row === row && !r.pending && r.desc === expect.desc && Number(r.amount) === expect.amount);
    }

    function saveEditedTx() {
      const expect = editTxExpect;
      if (!expect) return;
      const oldAcct = document.getElementById('editTxOldAcct').value;
      const newAcct = editTxNewAcct;
      const row = Number(document.getElementById('editTxRow').value);
      const newDesc = document.getElementById('editTxDesc').value.trim();
      const rawAbs = checkedAmount('editTxAmt', true);
      if (rawAbs === null) return;
      if (!newDesc) return showFieldError('editTxDesc', 'Add where it was');
      if (editPair) return saveCardPayment(editPair, { abs: rawAbs, desc: newDesc, moved: newAcct !== oldAcct || editTxSign !== Math.sign(expect.amount) }, expect);
      // The shares go with the spend (editSpendSplit) when they can change: found, none paid back, and there are some
      // now or some wanted. Shares that can't change (one is paid back) still go with a spend moved to another card, just
      // as they are (keepShares: only their save times follow the spend's), so they are found again next time.
      // Otherwise only the spend's own row changes, as before.
      const sh = editShares && !editShares.unknown ? editShares : null;
      let split = null, lines = null;
      const hc = halfCardState();
      if (sh && sh.locked) {
        // After a payback her line is never touched: half of the change goes on a line of its own (editSpendLines).
        if (hc && halfTapped) lines = [{ person: hc.person, kind: hc.up ? 'extra' : 'less', amount: hc.half }];
        if (lines || (newAcct !== oldAcct && sh.olds.length)) split = { keep: true };
      } else if (sh && (sh.olds.length > 0 || formSplit !== '100_me')) {
        if (showSplitProblem()) return;
        split = buildSplitData();
      }

      const newAmount = +(rawAbs * editTxSign).toFixed(2);
      const now = Date.now();

      closeEditTxModal();
      mutate('the spend', () => {
        const oldArr = state[oldAcct] || [];
        const oldItem = findEditedTx(oldAcct, row, expect);
        if (!oldItem) return;
        const undos = [];
        if (oldAcct === newAcct) {
          undos.push(keepFields(oldItem, ['desc', 'amount']));   // an edit in place keeps its time, so it keeps its place in Activity
          oldItem.desc = newDesc;
          oldItem.amount = newAmount;
        } else {
          undos.push(removeItem(oldArr, oldItem));
          const moved = addPendingTx(newAcct, 98, newDesc, newAmount, false, oldItem.clientTs);   // a move keeps the time too
          undos.push(takeOut(state[newAcct], moved));
        }
        if (split && !split.keep) {
          // The old shares go and the new ones show as "saving..." until the sheet's figures come back.
          sh.olds.forEach(o => {
            const r = (state[o.acct] || []).find(x => x.row === o.row && !x.pending && x.desc === o.desc && Number(x.amount) === o.amount);
            if (r) undos.push(removeItem(state[o.acct], r));
          });
          addPendingShares(newDesc, split, 100, oldItem.clientTs || now).forEach(r => undos.push(takeOut(state[r.acct], r)));
        }
        if (lines) lines.forEach(l => undos.push(takeOut(state.checking, addPendingTx('checking', 110, `${l.person} ${newDesc} ${l.kind}`, l.kind === 'less' ? -l.amount : l.amount, true, now))));
        return () => undos.reverse().forEach(u => u());
      }, () => split
        ? sendEditSplit({
          sheetName: activeMonth, oldAcct, newAcct, row, newDesc, newAmount, expect,
          oldShares: sh.olds.map(o => ({ acct: o.acct, row: o.row, expect: { desc: o.desc, amount: o.amount, need: o.need } })),
          ...(split.keep ? { keepShares: true } : { splits: split.splits, marcusShare: split.marcusShare, markNeed: true }),
          ...(lines ? { lines } : {})
        }, lines ? 'editSpendLines' : 'editSpendSplit')
        : apiCall('editOrMoveTransaction', { sheetName: activeMonth, oldAcct, newAcct, row, newDesc, newAmount, expect }));
    }

    // ---- Both sides of a card payment ----
    // Each side as the request names it (the server refuses both if either has changed).
    const pairPayload = pair => {
      const side = r => ({ acct: r.acct, row: r.row, expect: { desc: r.desc, amount: r.amount } });
      return { sheetName: activeMonth, card: side(pair.card), from: side(pair.from) };
    };
    // The two rows on screen, or null if either is no longer as the sheet showed it.
    function pairOnScreen(pair) {
      const rows = [pair.card, pair.from].map(r => findEditedTx(r.acct, r.row, r));
      return rows.every(Boolean) ? rows : null;
    }
    // Only the amount can change: a payment with another account, direction or name on one side would no longer be a pair.
    function saveCardPayment(pair, { abs, desc, moved }, expect) {
      if (desc !== expect.desc) return showFieldError('editTxDesc', "A card payment's name can't be changed");
      if (moved) return showToast('Only the amount of a card payment can be changed. To change anything else, delete it and pay the card again.', { kind: 'info' });
      const amount = money2(abs), most = Math.max(0, money2(pair.card.amount - balanceOf(pair.card.acct)));
      if (amount === pair.card.amount) return closeEditTxModal();
      if (amount > most) return showFieldError('editTxAmt', `That's more than ${accountCard(pair.card.acct).name} owes without this payment (${fmtGBP(most)})`);
      const payload = { ...pairPayload(pair), newAmount: amount };
      closeEditTxModal();
      mutate('the payment', () => {
        const rows = pairOnScreen(pair);
        if (!rows) return;
        const undos = rows.map(r => keepFields(r, ['amount']));
        rows[0].amount = amount;
        rows[1].amount = -amount;
        return () => undos.forEach(u => u());
      }, () => apiCall('editCardPayment', payload));
    }
    function deleteCardPayment(pair) {
      const month = activeMonth, payload = pairPayload(pair), rows = pairOnScreen(pair);
      closeEditTxModal();
      const deleted = mutate('the deletion', () => {
        if (!rows) return;
        const undos = [removeItem(state[pair.card.acct], rows[0]), removeItem(state[pair.from.acct], rows[1])];
        return () => undos.forEach(u => u());
      }, () => apiCall('deleteCardPayment', payload));
      if (rows) offerUndo('Deleted both sides of "' + pair.card.desc + '"', deleted, () => sendCardPayment(pair.card.acct, pair.from.acct, pair.card.amount, month, pair.card.clientTs));
    }

    function deleteCurrentTx() {
      const expect = editTxExpect;
      if (!expect) return;
      if (editPair) return deleteCardPayment(editPair);
      const oldAcct = document.getElementById('editTxOldAcct').value;
      const row = Number(document.getElementById('editTxRow').value);

      const oldArr = state[oldAcct] || [];
      const item = findEditedTx(oldAcct, row, expect);
      const month = activeMonth;

      // A spend with shares goes with them, in one save; the question first if one has been paid (or part paid).
      const plan = item ? planDelete(state, item, sharesOf(state, { ...item, acct: oldAcct })) : null;
      if (plan) {
        const job = { item, plan, acct: oldAcct, row, expect };
        return plan.stays.length ? openDeleteAsk(job) : deleteSplitSpend(job);
      }

      closeEditTxModal();
      // `deleted` settles true once the sheet has lost the row (also when only its new figures couldn't be read
      // back), false if the delete didn't go through.
      const deleted = mutate('the deletion', () => {
        if (!item) return;
        return removeItem(oldArr, item);
      }, () => apiCall('deleteTransactionRow', { sheetName: month, acct: oldAcct, row, expect }));
      // Undo only for an entry that is really going (if the row changed meanwhile, the server refuses the delete, and
      // an Undo would add a second copy).
      if (!item) return;
      const gone = { acct: oldAcct, desc: item.desc, amount: item.amount, need: !!item.need, clientTs: item.clientTs };
      offerUndo('Deleted "' + gone.desc + '"', deleted, () => undoDeleteTx(gone, month));
    }

    // Undo of a delete that went through (offerUndo waits for it): the entry is re-added as a new spend (with a clientId and the outbox, so a failed re-add is kept on this device,
    // never lost or sent twice). It lands in the first empty row of its account, so it may sit in a different
    // position than before. A Nationwide row that was owed comes back owed in the same write (need), so it can't
    // come back unticked if the re-add is queued or you've left the month. If you've since left that month, only
    // the sheet is updated.
    function undoDeleteTx(item, month) {
      const need = item.acct === 'checking' && !!item.need;   // only Nationwide has the owed tick
      // The spend comes back at the time it had (keepTs, for the order of Activity); one with no time comes back as new.
      const keepTs = Number.isInteger(item.clientTs) && item.clientTs > 0 ? item.clientTs : 0;
      if (month === activeMonth) {
        addPendingTx(item.acct, 99, item.desc, item.amount, need, keepTs || Date.now());
        savePhoneCache(activeMonth, state);
        renderAll();
      }
      sendNewSpend({
        sheetName: month, merchant: item.desc, grossAmount: Math.abs(item.amount), isRefund: item.amount > 0,
        account: item.acct, splits: [], marcusShare: 0, markNeed: false, need, clientId: newClientId(), ...(keepTs ? { keepTs } : {})
      });
    }

    // ================= START NEW MONTH ROLLOVER MODAL =================
    function getNextMonthName(currentMonthStr) {
      const str = String(currentMonthStr || '').trim();
      const idx = MONTHS.findIndex(m => str.toLowerCase().startsWith(m.toLowerCase()));
      if (idx === -1) return str ? (str + ' (Next)') : 'New Payday Month';

      const nextIdx = (idx + 1) % 12;
      const yearMatch = str.match(/\b(20\d{2})\b/);
      let year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
      if (idx === 11) year += 1; // December -> January rolls the year forward!

      return `${MONTHS[nextIdx]} Payday ${year}`;
    }

    // This month's figure for an entry like "paycheck", as a starting point for next month (blank if there isn't one).
    function thisMonthAmount(re) {
      const r = (state.checking || []).find(x => re.test(String(x.desc).trim()));
      return boxAmount(r && r.amount);
    }

    // Not while the month is still loading: the bills list is empty then, so every bill would be dropped from the new month.
    function newMonthNotReady() {
      if (!needMonth()) return true;
      if (state.loading) { showToast('Still loading your sheet. Try again in a moment.', { kind: 'info' }); return true; }
      return false;
    }
    function openNewMonthModal() {
      if (newMonthNotReady()) return;
      nmOpened++;
      ['nmPaycheck', 'nmSavings'].forEach(clearFieldError);
      document.getElementById('nmName').value = getNextMonthName(activeMonth);
      document.getElementById('nmPaycheck').value = thisMonthAmount(/^paycheck$/i);
      document.getElementById('nmSavings').value = thisMonthAmount(/^\S+ to savings$/i);
      updateNewMonthName();
      setNmMessage('');
      renderRollover();

      renderRolloverChecklist();
      document.getElementById('newMonthModal').classList.remove('hidden');
      focusSheet('newMonthModal');
    }

    // The interactive checklist of bills/events to pull into the new month (not ones still saving: their row number is
    // only a guess until the server answers). `ticks` (row -> ticked) keeps the choices already made when it is drawn
    // again; a bill it doesn't know is ticked as usual (recurring ones).
    // What is ticked now, by row and name, so a tick can't move to another bill if the rows shift.
    const rolloverTicks = () => new Map(Array.from(document.querySelectorAll('.ro-bud-chk'), el => [el.value + '|' + el.dataset.name, el.checked]));
    function renderRolloverChecklist(ticks) {
      const listEl = document.getElementById('roBudgetChecklist');
      const bills = state.budgets.filter(b => !b.pending);
      // Drawn again only when the bills changed (a bill finishing its save while the sheet is open), so a tap isn't lost.
      const sig = JSON.stringify([pubOn, bills.map(b => [b.row, b.name, b.isRecurring, b.originalBudget, b.amount])]);
      if (ticks && listEl.dataset.sig === sig) return;
      listEl.dataset.sig = sig;
      listEl.innerHTML = bills.map(b => {
        const on = ticks && ticks.has(b.row + '|' + b.name) ? ticks.get(b.row + '|' + b.name) : b.isRecurring;
        const resetAmt = b.originalBudget !== 0 ? b.originalBudget : b.amount;
        return `
          <label class="relative min-h-11 py-1.5 flex items-center justify-between gap-2 cursor-pointer">
            <div class="flex items-center gap-2.5 min-w-0">
              <input type="checkbox" class="ro-bud-chk peer sr-only" value="${b.row}" data-name="${esc(b.name)}" ${on ? 'checked' : ''} data-change="updateRolloverCount" />
              <span class="shrink-0 w-6 h-6 rounded-full border border-emerald-500/40 peer-checked:hidden peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500"></span>
              <span class="shrink-0 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 hidden peer-checked:inline-flex items-center justify-center peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-300">${icon('check', 'w-3.5 h-3.5')}</span>
              <span class="min-w-0 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">${billKindIcon(b, 'w-3.5 h-3.5 shrink-0 ' + billKindTone(b))}<span class="truncate">${esc(onScreen(b.name))}</span></span>
            </div>
            <span class="tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">${fmtGBP(resetAmt)}</span>
          </label>
        `;
      }).join('');
      updateRolloverCount();
    }

    // What the new month starts from (balances, what is still owed) and any spends still waiting to be sent, which
    // those figures leave out. Drawn again once the waiting spends are sent.
    function renderRollover() {
      const waiting = waitingSpends().length;
      document.getElementById('nmWaiting').classList.toggle('hidden', !waiting);
      document.getElementById('nmWaitingText').textContent = waiting === 1
        ? "1 spend saved offline hasn't been sent yet. The new month's balances won't include it."
        : waiting + " spends saved offline haven't been sent yet. The new month's balances won't include them.";
      const s = sheetFigures(state, skippedBudgetRows);
      document.getElementById('roNCA').textContent = fmtGBP(s.nCA);
      document.getElementById('roMarcus').textContent = fmtGBP(s.mSAV);
      document.getElementById('roAmex').textContent = fmtGBP(s.amex);
      document.getElementById('roBarclays').textContent = fmtGBP(s.barclays);

      // What is still owed carries over to the new month: what is left on each line (a part payment is taken off, a line you owe
      // counts minus), as the Owed screen shows it.
      const owedGroups = owedGroupsNow(), owedItems = owedGroups.flatMap(g => g.lines), owedSum = money2(owedItems.reduce((t, l) => t + l.owed, 0));
      document.getElementById('roSettle').textContent = owedItems.length
        ? `${owedItems.length} item${owedItems.length === 1 ? '' : 's'} · ${fmtSigned(owedSum)}`
        : 'None';
      document.getElementById('roOwedNote').classList.toggle('hidden', !owedItems.length);
      const owedBox = document.getElementById('roOwedList');
      owedBox.classList.toggle('hidden', !owedItems.length);
      // A plain list (nothing to tick): who, what, what is left. Long words are cut; the amount never wraps.
      owedBox.innerHTML = owedGroups.flatMap(g => g.lines.map(l => `
        <div class="py-2 flex items-baseline gap-2">
          <span class="shrink-0 max-w-[40%] truncate">${esc(onScreen(g.name))}</span>
          <span class="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">${esc(onScreen(l.what))}</span>
          <strong class="tabular-nums whitespace-nowrap shrink-0 ${amtTone(l.owed)}">${fmtSigned(l.owed)}</strong>
        </div>`)).join('');
    }

    function updateRolloverCount() {
      const checked = document.querySelectorAll('.ro-bud-chk:checked').length;
      document.getElementById('roBudCount').textContent = checked;
    }

    function closeNewMonthModal() { document.getElementById('newMonthModal').classList.add('hidden'); }

    // A second tap within a few seconds is needed when Create would replace a month that already exists (the sheet
    // keeps the old tab as a hidden backup), or when spends are still waiting to be sent (the new month's balances
    // would leave them out, and they would then go into this month). One tap again covers both: each says so above.
    // nmBusy: waiting for a save still on its way, or sending the waiting spends; both buttons are off meanwhile.
    // nmOpened counts openings, so a tap from before the sheet was closed and opened again does nothing.
    let nmArmed = false, nmArmTimer = null, nmBusy = false, nmOpened = 0;
    const setNmMessage = text => setSheetMessage('nmMsg', text);
    function updateNewMonthName() {
      const name = document.getElementById('nmName').value.trim();
      const exists = !!name && (state.availableMonths || []).includes(name);
      const warn = document.getElementById('nmExistsWarn');
      warn.textContent = exists ? '"' + name + '" already exists. Creating it again replaces it with a fresh copy of this month (the sheet keeps the old one as a hidden backup tab).' : '';
      warn.classList.toggle('hidden', !exists);
      nmArmed = false;
      clearTimeout(nmArmTimer);
      setNewMonthButton(exists ? 'Replace month' : 'Create month', exists);
    }
    function setNewMonthButton(label, danger) {
      const btn = document.getElementById('nmCreateBtn');
      btn.textContent = label;
      btn.className = 'hit w-full min-h-[44px] rounded-xl font-bold text-sm transition disabled:opacity-50 ' + (danger ? ARMED : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950');
    }
    function setNewMonthBusy(busy) {
      nmBusy = busy;
      ['nmCreateBtn', 'nmSendBtn'].forEach(id => { document.getElementById(id).disabled = busy; });
    }

    async function sendWaitingBeforeNewMonth() {
      if (nmBusy) return;
      setNewMonthBusy(true);
      updateNewMonthName();   // a tap of "Create" armed before this doesn't count any more
      try { await sendWaitingNow(document.getElementById('nmSendBtn'), setNmMessage, 'Creating the month now would leave it out.'); } finally { setNewMonthBusy(false); }
      renderRollover();   // what was sent is now in the balances
    }

    async function confirmStartNewMonth() {
      if (nmBusy) return;
      if (newMonthNotReady()) return;
      if (apiInflight) {
        const opened = nmOpened;
        setNewMonthBusy(true);
        try { await savesSettled(); } finally { setNewMonthBusy(false); }
        if (opened !== nmOpened || document.getElementById('newMonthModal').classList.contains('hidden') || newMonthNotReady()) return;   // (the screen may have gone back to loading meanwhile)
      }
      // Read only now: the boxes may have changed while waiting.
      const newMonthName = document.getElementById('nmName').value.trim();
      const paycheck = checkedAmount('nmPaycheck'), savingsAmount = checkedAmount('nmSavings');
      if (paycheck === null || savingsAmount === null) return;
      if (!newMonthName) return;
      renderRollover();
      const replaceExisting = (state.availableMonths || []).includes(newMonthName);
      if ((replaceExisting || waitingSpends().length) && !nmArmed) {
        nmArmed = true;
        setNewMonthButton(replaceExisting ? 'Tap again to replace "' + newMonthName + '"' : 'Tap again to create anyway', true);
        clearTimeout(nmArmTimer);
        nmArmTimer = setTimeout(updateNewMonthName, 5000);
        return;
      }
      const keepBudgetRows = Array.from(document.querySelectorAll('.ro-bud-chk:checked')).map(el => Number(el.value));

      closeNewMonthModal();
      const finished = activeMonth;
      apiCall('startNewMonth', {
        sourceSheetName: activeMonth,
        newMonthName,
        paycheck,
        savingsAmount,
        keepBudgetRows,
        replaceExisting
      }).then(s => {
        forgetBillOffers(newMonthName);   // a new (or replaced) month starts with no bill offered (only once it is made)
        applyServerState(s);
        sendMonthSummary(finished);   // for the Year view
      }).catch(err => {
        // Made, but its figures couldn't be read back: open it, which fetches them.
        if (failureKind(err) === 'saved') {
          forgetBillOffers(newMonthName);
          openMadeMonth(newMonthName);
          sendMonthSummary(finished);
        } else if (err && err.code === 'EXISTS') {
          // Another device made this month in the meantime: nothing was changed. Load the latest so the warning shows.
          showToast('"' + newMonthName + '" already exists, so nothing was changed. Open Start new month again if you want to replace it.', { kind: 'info' });
          forceSyncSheet();
        } else if (failureKind(err) === 'reach') {
          checkNewMonthAfterNoReply(newMonthName, replaceExisting);
        } else {
          // The server answered and said no (or is busy, or wants a sign-in): say why in its own words, never a code.
          const kind = failureKind(err);
          showToast(kind === 'busy' ? 'Your sheet is busy. Try again in a moment.'
            : kind === 'signin' ? 'Sign in again, then try Start new month once more.'
            : "Couldn't create the month. " + plainError(err), { kind: 'error' });
        }
      });
    }
    // The month is in the sheet: open it, which fetches its figures.
    function openMadeMonth(newMonthName) {
      showToast('Made ' + newMonthName + '. Loading it now.', { kind: 'info' });
      switchMonth(newMonthName, true);
    }
    // No reply (no signal, or it took too long), yet the server may have finished the month anyway. Look at the sheet
    // before saying it failed, so you aren't sent to make (or replace) it a second time.
    function checkNewMonthAfterNoReply(newMonthName, replaceExisting) {
      showToast('No reply yet about ' + newMonthName + '. Checking your sheet…', { kind: 'info' });
      apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: true }).then(s => {
        const there = !!(s && (s.availableMonths || []).includes(newMonthName));
        if (there && !replaceExisting) return openMadeMonth(newMonthName);
        applyServerState(s);
        if (there) {
          showToast('No reply about replacing ' + newMonthName + '; it may have gone through. Open it to check before trying again.', { kind: 'info' });
        } else {
          showToast(newMonthName + " isn't in your sheet yet. It may still appear in a minute; check before trying again.", { kind: 'info' });
        }
      }).catch(() => {
        showToast("Couldn't reach your sheet to check whether " + newMonthName + ' was made. Check again before trying again.', { kind: 'info' });
      });
    }


    // Back in the app after a minute or more away: fetch the latest figures and send anything saved offline. If the
    // sign-in ran out while you were away, the lock screen (and fingerprint prompt) appears now, not on your next tap.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      dropOverdueRequests();   // nothing stale may hold up what coming back (or unlocking) asks for
      updateSyncUi();
      const awayFor = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      if (IS_GAS_ENV || awayFor < RETURN_REFRESH_MS) return;
      // Left on the lock screen: ask for the fingerprint again now you're back, in place of any old message (but not
      // after Sign out or a refused account, where the lock screen never asks by itself).
      if (lockScreenShowing()) {
        if (lockAllowsAuto && !passkeyAttempt && passkeyEnrolledHere()) { passkeyAutoTried = false; showLockScreen(passkeyNeedsReload ? PASSKEY_STUCK_MSG : LOCK_IDLE_MSG); }
        return;
      }
      if (!appUiReady) return;
      if (!hasValidToken()) { showLockScreen('Session ended. Unlock to continue.'); return; }
      apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: false })
        .then(applyStateIfViewing(activeMonth))
        .catch(err => console.error(err))
        .then(flushOutbox);
    });

    // A newer version of the page has been saved by the service worker: offer to switch to it.
    if (!IS_GAS_ENV && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', e => {
        if (e.data && e.data.type === 'pf-updated') {
          showToast('A new version of PaydayFlow is ready.', { kind: 'info', actionLabel: 'Reload', actionIcon: 'refresh', duration: 15000, onAction: () => location.reload() });
        }
      });
    }

    // One-time page setup. Runs on load when already signed in, or straight after a fresh sign-in.
    let appUiReady = false;
    function initAppUi() {
      if (appUiReady) return;
      appUiReady = true;
      document.getElementById('logoCardAmex').innerHTML = getBankLogo('amex');
      document.getElementById('logoCardBarclays').innerHTML = getBankLogo('barclays');
      document.getElementById('logoCardChecking').innerHTML = getBankLogo('checking');
      document.getElementById('logoCardMarcus').innerHTML = getBankLogo('marcus');
      applyThemeMode();
    }

    // Home-screen shortcuts (manifest.json) open the app at /?go=add, ?go=owed or ?go=spending. The marker is taken
    // off the address straight away, so a reload doesn't open the same screen again; the screen opens once signed in.
    let launchGo = new URLSearchParams(location.search).get('go') || '';
    if (launchGo) {
      try { const u = new URL(location.href); u.searchParams.delete('go'); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
    }
    function applyLaunchShortcut() {
      const go = launchGo;
      if (go === 'add' && !activeMonth) return;   // kept until the first read gives a month (applyServerState): a spend needs one
      launchGo = '';
      if (go === 'add') openAddModal();
      else if (go === 'owed') setView('pending');
      else if (go === 'spending') openSpendModal();
    }

    // Shows the app from the figures saved on this device (the latest are asked for straight after). Used both when the
    // app opens already signed in and after a sign-in.
    function openApp() {
      initAppUi();
      loadPhoneCache(activeMonth);
      renderAll();
      applyLaunchShortcut();
    }

    function startApp() {
      if (window.PF_FRAMED) return;   // inside another website's frame (see guard.js)
      hydrateIcons();
      renderPersonChips();
      loadSavedConfig();
      if (!passkeySupported()) {   // e.g. inside Apps Script, or a browser without WebAuthn
        ['menuPasskeyItem', 'sidePasskeyBtn'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
      }
      if (IS_GAS_ENV) {   // Apps Script signs you in with your Google account itself, so there is nothing to sign out of here
        ['menuSignOutRule', 'menuSignOutItem', 'sideSignOutBtn'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
      }
      // If on jonhoag.co.uk without a valid token, stop here and show Lock Screen. Straight after signing out, say
      // so, and don't ask for the fingerprint by itself.
      if (!IS_GAS_ENV && !hasValidToken()) {
        if (justSignedOut()) {
          clearThisDevice(false);   // a reply that landed between Sign out and the reload may have saved figures again
          showLockScreen('Signed out. Nothing is saved on this device any more.', { noAuto: true });
        } else showLockScreen();
        return;
      }
      hideLockScreen();
      openApp();

      apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: false })
        .then(applyServerState)
        .catch(console.error)
        .then(flushOutbox);
    }

    // ---- What each button and field does ----
    // The page holds no inline handlers (onclick="..."), so its security policy can refuse inline script. A control
    // names its job instead: data-action (a tap or click), data-input or data-change (typing, or a pick from a list),
    // each the name of one of these ACTIONS; data-arg, data-row, data-idx and the like carry what it acts on. Every
    // action is called as action(element).
    const rowOf = el => Number(el.dataset.row);
    const idxOf = el => Number(el.dataset.idx);
    const ACTIONS = {
      // lock screen, header, menu, sidebar
      unlockWithPasskey: () => unlockWithPasskey(false),
      cycleTheme: () => cycleTheme(),
      syncNow: () => forceSyncSheet(),   // spends set aside are not sent by this: only Send again (Not sent) or Send now (Sign out)
      syncNote: el => el.dataset.opens === 'notSent' ? openNotSentModal() : ACTIONS.syncNow(),
      closeNotSentModal: () => closeNotSentModal(),
      nsSend: el => sendSetAsideAgain(el.dataset.id),
      nsRemove: el => removeFromNotSent(el.dataset.id),
      switchMonth: el => switchMonth(el.value),
      toggleMenu: () => toggleMenu(),
      closeMenu: () => closeMenu(),
      togglePub: () => togglePub(),
      menuNewMonth: () => { closeMenu(); openNewMonthModal(); },
      jumpToSection: el => jumpToSection(el.dataset.arg),
      setView: el => setView(el.dataset.arg),
      toggleSection: el => toggleSection(el.dataset.arg),
      toggleShowAll: el => toggleShowAll(el.dataset.arg),
      openAddModal: () => openAddModal(),
      openSpendModal: () => openSpendModal(),
      closeSpendModal: () => closeSpendModal(),
      openNewMonthModal: () => openNewMonthModal(),
      // fingerprint sign-in
      openPasskeyModal: () => openPasskeyModal(),
      closePasskeyModal: () => closePasskeyModal(),
      dismissPasskeyOffer: () => dismissPasskeyOffer(),
      runPasskeySetup: () => runPasskeySetup(),
      testPasskey: () => testPasskey(),
      removeThisPasskey: () => removePasskeyDevice(lsGet(PASSKEY_ID_KEY)),
      removePasskeyDevice: el => removePasskeyDevice(el.dataset.id),
      // sign out
      openSignOutModal: () => openSignOutModal(),
      closeSignOutModal: () => closeSignOutModal(),
      sendWaitingBeforeSignOut: () => sendWaitingBeforeSignOut(),
      signOut: () => signOut(false),
      signOutAndForget: () => signOut(true),
      signOutEverywhere: () => signOutEverywhere(),
      // bills
      openBudgetForm: () => openBudgetForm(),
      openBudgetFormForRow: el => openBudgetFormForRow(rowOf(el)),
      setBudFilter: el => setBudFilter(el.dataset.arg),
      toggleWhatIf: el => toggleWhatIf(rowOf(el)),
      toggleWhatIfMode: () => setWhatIfMode(!whatIfMode),
      markBudgetPaid: el => markBudgetPaid(rowOf(el)),
      restoreBudget: el => restoreBudget(rowOf(el)),
      closeBudgetForm: () => closeBudgetForm(),
      setBudFormType: el => setBudFormType(el.dataset.arg === 'true'),
      setBudFormSign: el => setBudFormSign(Number(el.dataset.arg)),
      deleteBudgetFromForm: () => deleteBudgetFromForm(),
      submitBudgetForm: () => submitBudgetForm(),
      // Owed
      handleSettleAll: () => handleSettleAll(),
      handleSettlePerson: el => handleSettlePerson(el.dataset.person),
      setSplitPanel: el => setSplitPanel(el.dataset.arg),
      markPaidBack: el => toggleSplitNeed(rowOf(el), false),
      undoPaidBack: el => toggleSplitNeed(rowOf(el), true),
      shareOwed: el => shareOwed(el.dataset.person),
      openOwedPay: el => openOwedPay(el.dataset.person),
      closeOwedPay: () => closeOwedPay(),
      renderOwedPay: () => renderOwedPay(),
      submitOwedPay: () => submitOwedPay(),
      // Activity and Spending
      toggleTxFilters: () => toggleTxFilters(),
      toggleBudFilters: () => toggleBudFilters(),
      setTxFilter: el => setTxFilter(el.dataset.arg),
      showAllAccounts: () => setTxFilter('all'),
      clearTxSearch: () => clearTxSearch(),
      renderTransactions: () => renderTransactions(),
      setActCat: el => setActCat(el.dataset.cat),
      setSpendView: el => setSpendView(el.dataset.arg),
      setSpendTab: el => setSpendTab(el.dataset.arg),
      pickYearMonth: el => pickYearMonth(el.dataset.arg),
      pickYearCat: el => pickYearCat(el.dataset.cat),
      clearYearPick: () => clearYearPick(),
      setYearPeriod: el => setYearPeriod(el.value),
      setYearTable: el => setYearTable(el.dataset.arg),
      openEditTxForRow: el => openEditTxForRow(el.dataset.acct, rowOf(el)),
      toggleSpendCat: el => toggleSpendCat(el.dataset.cat),
      setSpendCategory: el => setSpendCategory(el.dataset.key, el.value),
      // Add sheet
      closeAddModal: () => closeAddModal(),
      setTxDirection: el => setTxDirection(el.dataset.arg),
      onGrossAmountInput: () => onGrossAmountInput(),
      selectAcct: el => selectAcct(el.dataset.arg),
      openWhoList: () => openWhoList(),
      closeWhoList: () => closeWhoList(),
      whoListBack: () => showWhoStep(false),   // (the step's choices are left as they were before it opened)
      pickWho: el => pickWho(el.dataset.arg),
      whoLeftTap: () => whoLeftTap(),
      onPersonalInput: () => updateSplitSummary(),
      clearPersonalAmounts: () => { clearPersonalAmounts(); updateSplitSummary(); },
      pickIOwePerson: el => pickIOwePerson(el.dataset.person),
      pickIOweShare: el => pickIOweShare(el.dataset.arg),
      doneIOwe: () => doneIOwe(),
      togglePersonChip: el => togglePersonChip(el.dataset.person),
      addBlankPersonRow: () => addBlankPersonRow(),
      updatePersonRowName: el => updatePersonRowName(idxOf(el), el.value),
      updatePersonRowAmt: el => updatePersonRowAmt(idxOf(el), el.value),
      removePersonRow: el => removePersonRow(idxOf(el)),
      applyEqualGroupSplit: () => applyEqualGroupSplit(),
      includeMeChanged: () => { if (autoEqualActive) applyEqualGroupSplit(); },
      submitExpense: () => submitExpense(),
      // pay off a card
      openPayCard: el => openPayCard(el.dataset.arg),
      openAcctSheet: el => openAcctSheet(el.dataset.arg),
      setPayTab: el => setPayTab(el.dataset.arg),
      bankTyped: () => bankTyped(),
      submitBank: () => submitBank(),
      bankAskYes: () => bankAskYes(),
      setBankSign: el => setBankSign(el.dataset.arg),
      bankAskNo: () => bankAskNo(),
      closePayModal: () => closePayModal(),
      setPayWhole: el => setPayWhole(el.dataset.arg),
      selectPayFrom: el => selectPayFrom(el.dataset.arg),
      renderPaySheet: () => renderPaySheet(),
      submitPayCard: () => submitPayCard(),
      // Edit sheet
      closeEditTxModal: () => closeEditTxModal(),
      setEditTxSign: el => setEditTxSign(Number(el.dataset.arg)),
      selectEditTxAcct: el => selectEditTxAcct(el.dataset.arg),
      deleteCurrentTx: () => deleteCurrentTx(),
      saveEditedTx: () => saveEditedTx(),
      renderHalfCard: () => renderHalfCard(),
      toggleHalf: () => toggleHalf(),
      halfChangeAmounts: () => halfChangeAmounts(),
      closeDeleteAsk: () => closeDeleteAsk(),
      confirmDeleteAnyway: () => confirmDeleteAnyway(),
      openRefund: () => openRefund(),
      closeRefundModal: () => closeRefundModal(),
      pickRefundAcct: el => pickRefundAcct(el.dataset.arg),
      pickRefundWhose: el => pickRefundWhose(el.dataset.arg),
      renderRefundSheet: () => renderRefundSheet(),
      submitRefund: () => submitRefund(),
      // Start new month
      closeNewMonthModal: () => closeNewMonthModal(),
      updateNewMonthName: () => updateNewMonthName(),
      updateRolloverCount: () => updateRolloverCount(),
      confirmStartNewMonth: () => confirmStartNewMonth(),
      sendWaitingBeforeNewMonth: () => sendWaitingBeforeNewMonth()
    };
    // One listener per kind of event, on the page itself. It walks out from what was tapped, the way the browser
    // passes an event outwards: each control on the way that names an action for this event runs it (innermost
    // first). data-stop ends the walk there and keeps the tap from going any further (so it doesn't close the
    // menu); data-backdrop acts only on a tap on the element itself (the dark area round a sheet), not inside it.
    // A disabled control does nothing. The walk follows the path the event set out on, so it carries on as before
    // when an action redraws the list it was in; anything on it that isn't an element (say a browser add-on's own
    // panel) is passed over.
    const ACTION_ATTRS = { click: 'action', input: 'input', change: 'change' };
    Object.keys(ACTION_ATTRS).forEach(type => document.documentElement.addEventListener(type, e => {
      const key = ACTION_ATTRS[type];
      for (const el of e.composedPath()) {
        if (el === document.documentElement) break;
        if (el.nodeType !== 1) continue;
        if (el.disabled) return;
        const name = el.dataset && el.dataset[key];
        if (name && !(el.hasAttribute('data-backdrop') && e.target !== el)) {
          if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) throw new Error('No such action: ' + name);
          ACTIONS[name](el);
        }
        if (type === 'click' && el.hasAttribute('data-stop')) { e.stopPropagation(); break; }
      }
    }));

    // Start as soon as the page is parsed rather than on `load`, which also waits for every font and
    // script (including Google sign-in) and so delayed the first data request.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startApp);
    else startApp();

    // The service worker can wait until the page has fully loaded.
    window.addEventListener('load', () => {
      if (!IS_GAS_ENV && !window.PF_FRAMED && 'serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => {}); }
    });
