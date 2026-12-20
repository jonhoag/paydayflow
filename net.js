// PaydayFlow: talking to the server, and keeping saves safe. Loaded by index.html just before app.js (and put back
// inside the page for the copy Apps Script serves, by deploy-backend.ps1), in the same shared scope. It uses app.js's
// screen functions (updateSyncUi, showToast, renderAll, applyServerState, showLockScreen...) only from inside its own
// functions, which run once app.js has loaded: never name one of them at the top level here (as a listener passed by
// name, say), where it doesn't exist yet. The screen tests' "no page errors" check catches that.
// - Requests: one at a time (apiCall), with time limits, one resend for a slow read, and what a failure means
//   (failureKind), which the sync status and the outbox act on. A new bill and the bill Undo opt in to the same resend.
// - Saves shown before the sheet has them (mutate), put back if the save fails.
// - The offline outbox for new spends (sendNewSpend, flushOutbox).

// ---- Requests ----
// (let, not const, so the screen tests can shorten the waits; nothing else changes them)
let REQUEST_TIMEOUT_MS = 45000;           // how long any request to the server may take before it is given up
// Reading the figures takes the server 0.5-3 s, but Google can hold a request for a minute before it even starts
// (seen 2026-11-20 on about 1 in 8). So a read with no reply after 15 s is sent once more, and the two together wait
// no longer than one request did before. Only reads, and the saves that opt in (apiCall's resendOnNoReply): a new bill
// and the bill Undo carry a clientId, so the server ignores the repeat of one it already saved.
let READ_FIRST_TRY_MS = 15000;
// A save that ended with no usable reply may still land later (Google held it); the sheet is read once more this long after.
let LATE_LANDING_MS = 45000;

// Aborts `to` as soon as `from` aborts (at once if it already has). Returns a function that unhooks it again.
function chainAbort(from, to) {
  if (!from) return () => {};
  const go = () => to.abort();
  if (from.aborted) go(); else from.addEventListener('abort', go);
  return () => from.removeEventListener('abort', go);
}

// Requests go to the server strictly one at a time. Apps Script can answer two quick requests out of
// order, and a late, older reply would otherwise overwrite newer screen state.
let apiQueue = Promise.resolve();
// For the sync status (updateSyncUi): requests not yet answered, and how the last one to the sheet went:
// lastSyncFailed is null (fine), 'reach' (no reply, none that could be read, or a read the server couldn't answer)
// or 'refused' (the server turned a change down). Fingerprint requests aren't about the sheet, so they don't count.
let apiInflight = 0, lastSyncAt = null, lastSyncFailed = null;
// The reads: a failed one shows as 'reach' in the sync status, and a slow one is sent again (postResendingToServer).
// So only actions that change nothing on the server belong here.
const SHEET_READS = ['getCachedSheetState', 'getCategoryChoices', 'getYearSummaries'];
// What a failed request means: 'signin' (the lock screen deals with it), 'reach' (no usable reply), 'busy' (the
// sheet was busy with another save, so the server did nothing), 'saved' (the change is in the sheet, but its new
// figures couldn't be read back: fetch them afresh) or 'refused' (turned down, or failed part way).
function failureKind(err) {
  if (err && (err.needsSignIn || err.auth)) return 'signin';
  if (!err || isConnectionError(err)) return 'reach';
  if (err.code === 'SAVED_NO_STATE') return 'saved';
  // `unsure`: a resent save whose first try got no reply and whose second failed or was turned down. The first may
  // still have saved it, so this is 'reach' too, whatever the reply said.
  return err.unsure ? 'reach' : err.code === 'BUSY' ? 'busy' : 'refused';
}
// What a failed sheet request means for the sync status: null for a sign-in problem (the lock screen shows that),
// 'reach' when nothing usable came back or a read failed, 'refused' when the server turned a change down.
function syncFailure(action, err) {
  const kind = failureKind(err);
  if (kind === 'signin') return null;
  return (kind === 'reach' || kind === 'saved' || SHEET_READS.includes(action)) ? 'reach' : 'refused';
}
// `opts.onStart` runs when the request leaves the queue (requests go one at a time), just before it is sent.
// `opts.resendOnNoReply`: sent again once if the first try gets no reply in time, like a read. Only for a save the
// server ignores a repeat of (it carries a clientId).
function apiCall(action, payload = {}, opts = {}) {
  const run = () => { if (opts.onStart) opts.onStart(); return apiCallNow(action, payload, opts); };
  apiInflight++;
  updateSyncUi();
  const p = apiQueue.then(run, run);
  apiQueue = p.catch(() => {});
  // Track sync health for the status (a sign-in problem is the lock screen's to show instead).
  const counts = !/^passkey/.test(action);
  p.then(() => { if (counts) { lastSyncFailed = null; lastSyncAt = Date.now(); } },
         err => { if (counts) lastSyncFailed = syncFailure(action, err) || lastSyncFailed; })
   .then(() => { apiInflight--; updateSyncUi(); });
  return p;
}

async function apiCallNow(action, payload = {}, opts = {}) {
  // Mode 1: the copy of the page Apps Script serves itself. gasCall runs the same actions, checks and write
  // lock as the website's requests.
  if (IS_GAS_ENV) {
    // Apps Script hands back an error whose text may start "Error: " or "Exception: ", then the server's code in
    // brackets ("[STALE] ..."; see gasCall). A lost connection is named (or worded) "NetworkError": like no
    // reply on the website, not a refusal.
    const failed = e => {
      const name = String((e && e.name) || ''), text = String((e && e.message) || e);
      const plain = text.replace(/^(?:(?:Error|Exception|ScriptError): )+/, '');
      const coded = /^\[([A-Z_]+)\] ([\s\S]*)$/.exec(plain);
      const err = new Error(coded ? coded[2] : plain);
      if (coded) err.code = coded[1];
      if (/NetworkError/.test(name + ' ' + text)) err.network = true;
      return err;
    };
    return new Promise((resolve, reject) => {
      google.script.run.withSuccessHandler(resolve).withFailureHandler(e => reject(failed(e))).gasCall(action, payload);
    });
  }

  // Mode 2: Running externally on https://jonhoag.co.uk
  // `needGoogle` is for adding a fingerprint device, which always needs a Google sign-in (the server also checks it is recent).
  const needGoogle = !!opts.needGoogle;
  if (needGoogle ? !hasValidGoogleToken() : !hasValidToken()) {
    showLockScreen(needGoogle ? 'Sign in with Google to continue.' : 'Session expired. Please tap below to unlock.', needGoogle ? { noAuto: true } : undefined);
    throw Object.assign(new Error('Authentication required'), { needsSignIn: true });   // never sent: not a failed sync
  }

  const auth = needGoogle ? { idToken: lsGet(TOKEN_STORAGE_KEY) } : getAuthFields();
  const heldAtSend = { [SESSION_STORAGE_KEY]: lsGet(SESSION_STORAGE_KEY), [TOKEN_STORAGE_KEY]: lsGet(TOKEN_STORAGE_KEY) };   // see authError below
  const body = { action, payload, ...auth };
  const sent = opts.resendOnNoReply ? { save: true } : undefined;   // (a read has none) sent.resent: the second try was made (see postResendingToServer)
  const json = await (SHEET_READS.includes(action) || opts.resendOnNoReply ? postResendingToServer(body, sent) : postToServer(body));

  if (!json.ok) {
    const apiErr = serverError(json, 'API request failed');
    // The server couldn't fetch Google's keys just now: the sign-in wasn't turned down, so keep it and try again later.
    if (apiErr.code === 'AUTH_UNAVAILABLE') {
      throw Object.assign(new Error(String(json.error).replace(/^[A-Z_]+: /, '')), { unavailable: true, code: apiErr.code });
    }
    if (json.authError) {
      const usedSession = !!auth.session;
      // Both kinds of sign-in go: after "Sign out everywhere" the other one is refused too, and one left behind would
      // let this device open its saved figures offline until it runs out (security G2-1, 2026-12-06). Not when only a
      // Google sign-in could be used (setting up a fingerprint device): the session wasn't tried, so it is kept. Nor
      // one made while this request was on its way: the refusal is older than it, so it also leaves the app unlocked.
      const unchanged = k => lsGet(k) === heldAtSend[k];
      const signedInSince = [SESSION_STORAGE_KEY, TOKEN_STORAGE_KEY].some(k => lsGet(k) && !unchanged(k));
      if (!needGoogle && unchanged(SESSION_STORAGE_KEY)) clearSession();
      if (unchanged(TOKEN_STORAGE_KEY)) lsDel(TOKEN_STORAGE_KEY);
      if (!signedInSince) {
        if (!usedSession) stopGoogleAutoSignIn();
        // An expired fingerprint session is normal: go straight back to the fingerprint prompt.
        showLockScreen(usedSession ? 'Session ended. Unlock to continue.' : 'Access denied: ' + String(json.error || 'Unauthorised account.').replace(/^[A-Z_]+: /, ''), usedSession ? undefined : { noAuto: true });
      }
    }
    apiErr.auth = !!json.authError;
    // A reply to the second try says nothing about the first, which may have run: unsure, whatever the reply was.
    apiErr.unsure = !!(sent && sent.resent);
    throw apiErr;
  }
  return json.data;
}

// A refused reply as an error. What happened is its `code` (see ERROR CODES in the backend; ERROR if it has none):
// the page acts on that alone, and the words are only for showing.
const serverError = (json, fallback) => Object.assign(new Error(json.error || fallback), { code: String(json.code || 'ERROR') });

// No reply, one that wasn't readable, or a server that couldn't check the sign-in just now: worth trying again
// later, not a refusal.
const isConnectionError = err => !!(err && (err.network || err.badReply || err.unavailable));

// Requests on their way: when each runs out of time (by the clock), and how to give it up.
const liveRequests = new Set();
// A phone that sleeps, or a page Android freezes in the background, may not count the time limit down meanwhile, so a
// request sent just before can still hold up the queue for most of its 45 s once the app is back. So, coming back,
// the requests already past their limit by the clock are given up, exactly as if their time limit had run out; after
// a moment (DROP_OVERDUE_AFTER_MS), so that a reply which arrived while the app was away still lands. They are marked
// overdue at once, though: a request's own time limit, also past by then, may run out before that moment, and must
// still count as given up after the phone slept (postToServer), not as an ordinary wait.
const DROP_OVERDUE_AFTER_MS = 1500;
const LATE_TIMER_MS = 3000;   // a time limit that ran out later than this was asleep too (see postToServer)
function dropOverdueRequests() {
  const now = Date.now();
  const overdue = [...liveRequests].filter(r => now >= r.deadline);
  overdue.forEach(r => { r.overdue = true; });
  if (overdue.length) setTimeout(() => overdue.forEach(r => { if (liveRequests.has(r)) r.abort.abort(); }), DROP_OVERDUE_AFTER_MS);
}

// One POST to the Apps Script web app; resolves with the parsed { ok, data | error, authError } reply.
// `opts.timeoutMs` shortens the wait; `opts.signal` lets the caller cancel it.
async function postToServer(bodyObj, opts = {}) {
  // Give up after a while so one stuck request can't block every request queued behind it.
  const abort = new AbortController();
  const limit = opts.timeoutMs || REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => abort.abort(), limit);
  const unlink = chainAbort(opts.signal, abort);
  const live = { deadline: Date.now() + limit, abort };
  liveRequests.add(live);
  let rawText;
  try {
    const res = await fetch(APPS_SCRIPT_EXEC_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj),
      signal: abort.signal
    });
    rawText = await res.text();
  } catch (e) {
    const netErr = new Error(e && e.name === 'AbortError' ? 'The server took too long to respond.' : (e && e.message) || 'Network error');
    netErr.network = true;   // never reached a reply, so the save may be retried later (the server ignores repeats)
    netErr.timedOut = !!(e && e.name === 'AbortError');
    // Given up on coming back after the phone slept (or the page was frozen), rather than after an ordinary wait.
    netErr.afterSleep = netErr.timedOut && !!(live.overdue || Date.now() > live.deadline + LATE_TIMER_MS);
    throw netErr;
  } finally {
    clearTimeout(timer);
    unlink();
    liveRequests.delete(live);
  }
  try {
    return JSON.parse(rawText);
  } catch (e) {
    console.warn('Unreadable reply from the server:', rawText.slice(0, 200));
    throw Object.assign(new Error('The server sent back something unexpected. Try again in a moment.'), { badReply: true });
  }
}

// A read (see READ_FIRST_TRY_MS): sent again once if the first try got no reply in time. Any other failure is final,
// and so is a try given up after the phone slept (afterSleep): coming back, the page asks afresh anyway, and the
// sign-in the read was sent with may have run out meanwhile. The second try gets what is left of REQUEST_TIMEOUT_MS
// since the first was sent, so the two together never wait longer than one request used to (a first time limit
// that ran out a little late leaves a little less).
// A save that opts in (resendOnNoReply) is sent the same way, with `info` = { save: true }. Its first try may have run all
// the same (Google held it), so an error after a first try that got no reply (the second try's own failure, or the
// sleep) is marked `unsure`, and `info.resent` says the second try was made, for a refusal that comes back in its
// reply. A read (no `info`) is never marked: asking again changes nothing.
async function postResendingToServer(bodyObj, info = {}) {
  const unsure = e => info.save ? Object.assign(e, { unsure: true }) : e;
  const sentAt = Date.now();
  try {
    return await postToServer(bodyObj, { timeoutMs: READ_FIRST_TRY_MS });
  } catch (err) {
    if (!err || !err.timedOut) throw err;
    if (err.afterSleep) throw unsure(err);
    // (never more than the usual second wait, even if the phone's clock was put back meanwhile)
    const left = Math.min(REQUEST_TIMEOUT_MS - READ_FIRST_TRY_MS, REQUEST_TIMEOUT_MS - (Date.now() - sentAt));
    if (left <= 0) throw unsure(err);
    info.resent = true;
    try {
      return await postToServer(bodyObj, { timeoutMs: left });
    } catch (second) {
      throw unsure(second || new Error('No reply'));
    }
  }
}

// ---- Saves shown before the sheet has them ----
// A save failed: say so, then reload the real sheet state so the screen never silently disagrees with it. `month` is the
// month the save was for (the one on screen unless a save says otherwise).
let lateReadTimer = null;   // the one read waiting to catch a held save landing; a newer failure replaces it
function handleSaveError(what, err, month = activeMonth) {
  // Saved after all, only its new figures couldn't be read back: nothing to say (a "Deleted / Undo" toast stays
  // up), just fetch them.
  if (failureKind(err) === 'saved') return refreshFromSheet(true);
  // Signed out: the lock screen says so; a refresh or a toast here would replace its message.
  if (failureKind(err) === 'signin') return;
  console.error(what + ' error:', err);
  // Something may have been sent and got no usable reply (the time ran out, an unreadable reply, a resent save): the
  // change may still have saved, or Google may run the request a little later. Say so, show the sheet now, and once
  // more after a while if that month is still on screen. A plain failure to connect sent nothing: said as a failure.
  if (failureKind(err) === 'reach' && err && (err.unsure || err.timedOut || err.badReply)) {
    showToast('No reply from your sheet, so ' + what + ' may still have saved. Showing the latest.', { kind: 'info' });
    clearTimeout(lateReadTimer);
    lateReadTimer = setTimeout(() => { if (activeMonth === month) refreshFromSheet(); }, LATE_LANDING_MS);
    return refreshFromSheet();
  }
  // The server refuses an edit or delete when the row changed on another device since this screen loaded.
  const stale = !!err && err.code === 'STALE';
  // A changed split with a share paid back meanwhile (on another device): the server says what to do.
  showToast(stale ? 'That entry changed on another device, so nothing was changed. Showing the latest.'
    : err && err.code === 'SHARE_PAID_BACK' ? plainError(err) : "Couldn't save " + what + '. Refreshing from your sheet.', { kind: stale ? 'info' : 'error' });
  refreshFromSheet();
}

// A change shown straight away, before the sheet has it. `change()` updates `state` and returns how to undo that
// (or nothing); `send()` makes the request. If the save fails, other than 'saved' (it is in the sheet), the change
// is undone before the sheet is fetched afresh, so a fetch that fails too (offline) can't leave it there. On screen
// that is `undo()`. If the screen has moved on (another month, or this month read back from its copy), undo() is not
// called, as its closures may touch whatever `state` is now: the month's saved copy is put back to how it was before
// the change instead, provided nothing else has replaced it since.
// Resolves true once the change is in the sheet, false if it isn't.
function mutate(what, change, send, onReply = applyServerState) {
  const month = activeMonth, shown = state, before = JSON.stringify(shown);
  const undo = change();
  savePhoneCache(month, state);
  const written = lsGet(CACHE_PREFIX + month);   // the copy as written just now
  renderAll();
  return send().then(s => {
    try { onReply(s); } catch (e) { console.error('after the save:', e); }
    return true;
  }, err => {
    const saved = failureKind(err) === 'saved';
    if (!saved && undo) {
      if (state === shown && activeMonth === month) {
        undo();
        renderAll();
        savePhoneCache(month, state);
      } else if (written !== null && lsGet(CACHE_PREFIX + month) === written) {
        savePhoneCache(month, JSON.parse(before), false);
        // Back on this month meanwhile: the screen was built from the copy that held the change.
        if (activeMonth === month && loadPhoneCache(month)) renderAll();
      }
    }
    handleSaveError(what, err, month);
    return saved;
  });
}
// Undo helpers for mutate. keepFields: what puts back the fields an object holds now. removeItem: takes an item out
// of its list; what puts it back. takeOut: what takes an added item out again.
const keepFields = (obj, keys) => { const was = keys.map(k => [k, obj[k]]); return () => was.forEach(([k, v]) => { obj[k] = v; }); };
const removeItem = (list, item) => {
  const at = list.indexOf(item);
  if (at >= 0) list.splice(at, 1);
  return () => { if (at >= 0 && !list.includes(item)) list.splice(at, 0, item); };
};
const takeOut = (list, item) => () => { const at = list.indexOf(item); if (at >= 0) list.splice(at, 1); };

// ---- Offline outbox: a new spend that can't reach the server (no signal, timeout) is kept on this device and
// sent when the connection returns. Every spend carries a clientId, and the server ignores a repeat of one it
// has already saved, so a retry after a lost reply can't add it twice. Only new spends are queued: edits and
// deletes point at sheet rows, which could have moved by the time they were sent. ----
let outboxFlushing = null;   // the round of sending under way (a promise), if any
function newClientId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
function loadOutbox() {
  const a = lsJson(OUTBOX_KEY);
  return Array.isArray(a) ? a : [];
}
function saveOutbox(list) {
  return lsSet(OUTBOX_KEY, JSON.stringify(list));
}
// False when this device's storage can't be written, so the spend couldn't be kept.
function queueSpend(payload, extra) {
  const kept = saveOutbox(loadOutbox().concat([{ id: payload.clientId, payload, ...extra }]));
  updateSyncUi();
  return kept;
}
// Changes one waiting spend (null removes it; a key set to undefined is dropped when saved).
function updateOutboxItem(id, change) {
  saveOutbox(loadOutbox().flatMap(x => x.id !== id ? [x] : change ? [{ ...x, ...change }] : []));
}
// When a spend is sent again (see failureKind):
// - the sheet was busy ('busy'): nothing was done, so it is sent again, up to OUTBOX_MAX_TRIES times in a row;
// - no usable reply ('reach'): it may have got there, but the server ignores a repeat of a spend it already saved.
//   It only remembers that for a few hours, though, so one first sent longer ago than RESEND_WITHIN_MS (`sentAt`)
//   is set aside for you to check instead;
// - any other server error ('refused'): set aside at once, since it may have failed part way. The screen is
//   fetched afresh, so you can see whether it got there.
// A spend set aside (`setAside`: why) stays on this device until Send again in Not sent (or Send now when signing out)
// sends it again, or you remove it.
const OUTBOX_MAX_TRIES = 5;
const RESEND_WITHIN_MS = 5 * 3600 * 1000;
// A spend set aside for want of a reply carries asideKind 'noReply' beside its words. Spends stored before the kind
// existed are still recognised by their old words.
const REACH_ASIDE = 'it may already be in your sheet. Check there before sending it again.';
const OLD_REACH_ASIDE = 'it may already be in your sheet. Check, then tap ↻ to send it anyway.';
const isNoReply = x => x.asideKind === 'noReply' || x.setAside === OLD_REACH_ASIDE;
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
// An Undo of a delete (restoreSpend) carries its spend inside; the lists of waiting spends show it like any other.
const spendFields = p => p.spend ? { merchant: p.spend.desc, grossAmount: Math.abs(p.spend.amount), isRefund: p.spend.amount > 0, account: p.spend.acct } : p;
const spendName = p => String(spendFields(p).merchant || 'a spend');
const plainError = err => String((err && err.message) || 'unknown error').replace(/^[A-Z_]+: /, '');
let asideToastClose = null;   // puts away the toast for a spend set aside (opening Not sent does)
function setSpendAside(item, why, kind) {
  updateOutboxItem(item.id, { setAside: why, asideKind: kind, tries: undefined });
  if (notSentShowing()) return;   // the Not sent sheet shows it
  const p = spendFields(item.payload);
  const what = spendName(p) + (p.grossAmount ? ' ' + fmtGBP(p.grossAmount) : '');
  asideToastClose = showToast("Couldn't send " + what + ': ' + why, {
    kind: kind === 'noReply' ? 'info' : 'error', actionLabel: 'Remove', actionIcon: 'trash', duration: 9000,
    onAction: () => removeSetAside(item.id)
  });
}
// Ids of set-aside spends being sent again, each with how many sends again claim it. app.js (resendSetAside) owns
// adding and removing; here they only stop Remove, even while a send again is still queued behind another.
const sendingAgainIds = new Map();
// Takes a spend set aside off this device (Remove, on the toast or in the Not sent sheet). Nothing happens if it is
// being sent again just now, or is no longer set aside (it was sent, or removed, meanwhile).
function removeSetAside(id) {
  const x = loadOutbox().find(y => y.id === id);
  if (!x || !x.setAside || sendingAgainIds.has(id)) return;   // (a spend being sent again has no setAside once the round starts)
  updateOutboxItem(id, null);
  forceSyncSheet();
}
// The sheet fetched afresh for the screen only: it sends nothing, so it can't set off another round of sending.
// `again`: if the sheet can't be read just now either, try once more a little later. After a save whose figures
// couldn't be read back, its "saving…" rows would otherwise stay until the next sync.
const REFRESH_AGAIN_MS = 5000;
function refreshFromSheet(again) {
  apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: true })
    .then(applyServerState)
    .catch(err => {
      console.error(err);
      if (again && failureKind(err) !== 'signin') setTimeout(() => refreshFromSheet(false), REFRESH_AGAIN_MS);   // signing in fetches them anyway
    });
}
// Send now when signing out, or Send again in Not sent: spends set aside go back in the queue, counted afresh. Offline,
// nothing could be sent, so they stay as they are.
// `id`: only that one (Send again in the Not sent sheet); without it, all of them. True only if the change was stored.
function retrySetAside(id) {
  if (!IS_GAS_ENV && navigator.onLine === false) return false;
  return saveOutbox(loadOutbox().map(x => x.setAside && (!id || x.id === id) ? { ...x, setAside: undefined, asideKind: undefined, tries: undefined, sentAt: undefined } : x));
}
// A card payment (it carries payFrom) and an "I owe" (iOwe: someone else paid, you owe them your share) have their own
// actions, so a backend from before them refuses them instead of saving them as an ordinary spend; everything else
// about sending, queueing and resending is the same as for a spend.
const spendAction = payload => payload.iOwe ? 'addIOwe' : payload.payFrom ? 'addCardPayment' : payload.restore ? 'restoreSpend' : 'addTransactionBundle';
// Spends this page has just asked to send (sendNewSpend), until their first try is over: id -> { onSaved, tried }.
// They are in the outbox already, so a page that goes away before the reply leaves them to be sent at the next
// open; but to Jon they are being sent, not waiting, so the sync status, Sign out and Start New Month count only
// the others (waitingSpends). The queue checks on the account sheets (queuedFor) count them too.
const freshSends = new Map();
const waitingSpends = () => loadOutbox().filter(x => !freshSends.has(x.id));
// The words when a spend couldn't be sent just now and is kept on this device to send later.
function keptToast(err) {
  const offline = (err && err.network) || (!IS_GAS_ENV && navigator.onLine === false);
  showToast(offline ? "No connection. Saved on this device, it will send when you're back online."
    : "Couldn't save it just now. It's kept on this device and will send again shortly.", { kind: 'info' });
}
// A spend's first try from this page didn't save it: it stays in the outbox, sent again later (see OUTBOX_MAX_TRIES).
// `err` is what stopped it (null: it was never tried); `quiet`: Jon has already been told this round. Returns
// whether he has been told now (or already was).
function firstTryFailed(id, err, quiet) {
  if (!freshSends.delete(id)) return !!quiet;
  updateSyncUi();
  // Another tab (they share the outbox) may have sent it meanwhile: then it is saved, not waiting.
  if (!loadOutbox().some(x => x.id === id)) { refreshFromSheet(); return !!quiet; }
  if (!quiet) keptToast(err);
  return true;
}
// `onSaved` runs once the sheet's figures after this save are on screen (not when it is queued or set aside).
// The spend is kept on this device before it is sent, so closing the app, Android stopping it or a Reload while it
// waits its turn behind a slow read can't lose it: the next open sends it, and the server ignores a repeat of a
// spend it already saved (clientId). It is sent by the same round as the waiting ones (sendOutboxRound), which owns
// every rule about trying again. (Two tabs could both send one; the server's clientId check, made under its lock,
// keeps that to one save.)
function sendNewSpend(payload, onSaved) {
  if (!IS_GAS_ENV && navigator.onLine === false) {
    if (!queueSpend(payload)) return showToast("You're offline and this device couldn't keep that spend, so it isn't saved.", { kind: 'error' });
    showToast("You're offline. Saved on this device, it will send when you're back online.", { kind: 'info' });
    return;
  }
  const id = payload.clientId;
  freshSends.set(id, { onSaved, tried: false });
  if (!queueSpend(payload)) { freshSends.delete(id); return sendNow(payload, onSaved); }   // this device can't keep it
  // Signed out: the lock screen asks, and signing in sends what is waiting.
  if (!hasValidToken() && !lockScreenShowing()) showLockScreen('Session expired. Please tap below to unlock.');
  sendFresh(id);
}
// A round under way picks a new spend up if it is still looking; if it wasn't tried (the round had finished
// looking, or stopped, or there is no sign-in), one more round is asked for, and if that can't try it either, it
// waits in the outbox like any other.
async function sendFresh(id) {
  const untried = () => { const f = freshSends.get(id); return !!f && !f.tried; };
  try {
    if (outboxFlushing) await outboxFlushing;
    if (untried()) await flushOutbox();
  } catch (e) { console.error('sending a new spend:', e); }
  if (untried()) firstTryFailed(id, null);
}
// Last resort, when this device's storage can't be written: sent once, straight away. If that fails it can't be
// kept, so the sheet is shown afresh and the screen doesn't pretend it was saved.
function sendNow(payload, onSaved) {
  apiCall(spendAction(payload), payload)
    .then(s => {
      try { applyStateIfViewing(payload.sheetName)(s); } catch (e) { console.error('showing a save:', e); }
      if (onSaved) try { onSaved(); } catch (e) { console.error('after the save:', e); }
    })
    .catch(err => failureKind(err) === 'saved' ? refreshFromSheet(true) : handleSaveError('the spend', err));
}
// Sends the waiting spends, oldest first. Ones set aside wait for a tap on sync (retrySetAside).
// A round already under way is waited for rather than started again, so a tap of "Send now" knows how it went.
async function flushOutbox() {
  if (outboxFlushing) return outboxFlushing;
  if (!loadOutbox().some(x => !x.setAside) || (!IS_GAS_ENV && navigator.onLine === false)) return;
  // Signed out or locked: wait. Asking now would redraw the lock screen and overwrite what it says.
  if (!hasValidToken() || lockScreenShowing()) return;
  outboxFlushing = sendOutboxRound();
  try { await outboxFlushing; } finally { outboxFlushing = null; }   // cleared here: a round may end before it is stored
}
async function sendOutboxRound() {
  let refresh = false;   // a spend was set aside, or saved without its figures: the screen is fetched afresh once, at the end
  try {
    const tried = new Set();   // each spend at most once a round, even if this phone's storage can't be written
    // This page's new spends go first, so a waiting one that keeps failing can't hold them up; then oldest first.
    const next = () => { const list = loadOutbox().filter(x => !x.setAside && !tried.has(x.id)); return list.find(x => freshSends.has(x.id)) || list[0]; };
    let item, stopped = null;   // stopped: what ended the round early, if something did
    while ((item = next())) {
      tried.add(item.id);
      const fresh = freshSends.get(item.id);
      if (fresh) fresh.tried = true;
      if (item.sentAt && Date.now() - item.sentAt > RESEND_WITHIN_MS) {
        setSpendAside(item, REACH_ASIDE, 'noReply');
        refresh = true;
        continue;
      }
      // Stamped as it is sent (if it has no time yet; not while it waits its turn), so if this page goes away before
      // the reply, the next open knows it may already be in the sheet. Taken off again when the reply shows nothing
      // was done.
      const stamped = !item.sentAt;
      let s;
      try {
        s = await apiCall(spendAction(item.payload), item.payload, stamped ? { onStart: () => updateOutboxItem(item.id, { sentAt: Date.now() }) } : {});
      } catch (err) {
        const kind = failureKind(err);
        if (kind === 'saved') { updateOutboxItem(item.id, null); freshSends.delete(item.id); refresh = true; continue; }
        if ((kind === 'busy' || kind === 'signin') && stamped) updateOutboxItem(item.id, { sentAt: undefined });   // nothing was done
        const tries = (item.tries || 0) + (fresh ? 0 : 1);   // a new spend's first try isn't one of the retries
        if (kind === 'reach' || kind === 'signin' || (kind === 'busy' && tries < OUTBOX_MAX_TRIES)) {
          if (kind === 'busy' && !fresh) updateOutboxItem(item.id, { tries });
          stopped = { err, told: firstTryFailed(item.id, err) };
          break;   // try again later
        }
        freshSends.delete(item.id);
        // (an Undo of a delete that the server refuses can never succeed on a retry: the spend stays deleted)
        setSpendAside(item, plainError(err) + (item.payload.restore ? ' The spend stays deleted.' : ''));
        refresh = true;
        continue;
      }
      updateOutboxItem(item.id, null);
      freshSends.delete(item.id);
      // Saved. Drawing it, or what follows, must not be taken for a failed save (it would be set aside or sent again).
      try { applyStateIfViewing(item.payload.sheetName)(s); } catch (e) { console.error('showing a save:', e); }
      if (fresh && fresh.onSaved) try { fresh.onSaved(); } catch (e) { console.error('after the save:', e); }
    }
    // New spends from this page this round never got to: they wait in the outbox like the rest (one toast says so).
    if (stopped) [...freshSends].forEach(([id, f]) => { if (!f.tried) stopped.told = firstTryFailed(id, stopped.err, stopped.told); });
  } finally {
    updateSyncUi();
  }
  if (refresh) refreshFromSheet(true);
}
// Back online: send what was saved here. If a request failed meanwhile, check the sheet again too (which also
// sends), so the red caption doesn't stay up once the connection is back.
window.addEventListener('online', () => {
  if (lastSyncFailed && appUiReady && hasValidToken() && !lockScreenShowing()) forceSyncSheet(); else flushOutbox();
});
window.addEventListener('offline', () => updateSyncUi());   // (app.js's, there by the time this runs)
setInterval(flushOutbox, 60000);
