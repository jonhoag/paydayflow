// Screen tests, real Chrome: batch 1 small fixes (Start New Month while loading, a fingerprint tap during a Google
// sign-in, Year retry, Not sent "I owe" label, a failed save after a month switch, the test page's amount check).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/batch1-fixes.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, toastSays } = require('../lib/ui');

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  const { page } = await open(phone);
  const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });

  await step('C2: Start New Month will not open or confirm while the month is still loading', async () => {
    const before = (await calls(page, 'startNewMonth')).length;
    await page.evaluate(() => { window.__saved = state; state = loadingState(); openNewMonthModal(); });
    assert.ok(await page.evaluate(() => document.getElementById('newMonthModal').classList.contains('hidden')), 'the sheet opened');
    await toastSays(page, /Still loading/);
    // Opened earlier, then the screen went back to loading: Create must send nothing.
    await page.evaluate(() => { state = window.__saved; openNewMonthModal(); state = loadingState(); confirmStartNewMonth(); });
    await page.waitForTimeout(300);
    assert.strictEqual((await calls(page, 'startNewMonth')).length, before, 'a new month was sent while loading');
    await page.evaluate(() => { state = window.__saved; closeNewMonthModal(); });
  });

  await step('C2: loading again while Create waits for saves to settle: nothing is sent', async () => {
    const before = (await calls(page, 'startNewMonth')).length;
    await page.evaluate(async () => {
      window.__saved = state; openNewMonthModal();
      let release; const realQueue = apiQueue; apiQueue = new Promise(r => { release = r; }); apiInflight = 1;
      const p = confirmStartNewMonth();
      state = loadingState();           // the sheet went back to loading while it waited
      release(); await p;
      apiQueue = realQueue; apiInflight = 0;
      state = window.__saved; closeNewMonthModal();
    });
    await page.waitForTimeout(300);
    assert.strictEqual((await calls(page, 'startNewMonth')).length, before, 'a new month was sent after the wait');
  });

  await step('C5: a fingerprint tap does nothing while a Google sign-in is waiting', async () => {
    const r = await page.evaluate(async () => {
      localStorage.setItem('pf_passkey_cid', 'cid-test');
      const n = () => MOCK.calls.filter(c => c.action === 'passkeyLoginBegin').length, was = n();
      signInInFlight = true;
      await unlockWithPasskey(false);
      const during = n() - was, tried = !!passkeyAttempt;
      signInInFlight = false;
      localStorage.removeItem('pf_passkey_cid');
      return { during, tried };
    });
    assert.deepStrictEqual(r, { during: 0, tried: false });
    // A tap says why nothing happened on the lock screen; the automatic try stays silent.
    const says = await page.evaluate(async () => {
      localStorage.setItem('pf_passkey_cid', 'cid-test'); signInInFlight = true;
      const el = document.getElementById('authLockMsg'), was = el.textContent;
      await unlockWithPasskey(true); const auto = el.textContent;
      await unlockWithPasskey(false); const tap = el.textContent;
      signInInFlight = false; localStorage.removeItem('pf_passkey_cid'); el.textContent = was;
      return { auto: auto === was, tap };
    });
    assert.deepStrictEqual(says, { auto: true, tap: 'Finishing your Google sign-in…' });
  });

  await step('C6: opening Year again retries a month whose fill failed', async () => {
    await page.evaluate(() => {
      const m = 'August Payday 2026';
      MOCK.dbs[m] = JSON.parse(JSON.stringify(MOCK.db2));
      state.availableMonths = ['November Payday 2026', m].filter((x, i, a) => a.indexOf(x) === i);
      yearAsked = false; yearRows = null; yearFillTries.clear(); openSpendModal(); setSpendTab('year');
    });
    await idle();
    // The fill's save failed: the month is not in the view and counts as tried.
    await page.evaluate(() => { yearRows = yearRows.filter(r => r.month !== 'August Payday 2026'); yearFillTries.set('August Payday 2026', 1); });
    const sent = (await calls(page, 'saveMonthSummary')).length;
    await page.evaluate(() => { closeSpendModal(); openSpendModal(); });
    await idle();
    assert.strictEqual((await calls(page, 'saveMonthSummary')).length, sent + 1, 'the failed month was not tried again');
    await page.evaluate(() => closeSpendModal());
  });

  await step('C6: a month that never fills is retried on at most two later opens; a failed fill never leaves Year stuck "getting your months"', async () => {
    const r = await page.evaluate(async () => {
      const real = window.sendMonthSummary, tries = [];
      let mode = 'resolve';
      window.sendMonthSummary = m => { tries.push(m); return mode === 'reject' ? Promise.reject(new Error('refused')) : Promise.resolve(); };
      const missing = 'August Payday 2026';
      yearRows = yearRows.filter(x => x.month !== missing); yearFillTries.clear();
      const settle = () => new Promise(res => setTimeout(res, 60));
      const counts = [];
      for (let i = 0; i < 4; i++) { closeSpendModal(); openSpendModal(); await settle(); counts.push(tries.length); }
      // A rejected fill (e.g. the category read failing) clears the flag whatever happened.
      mode = 'reject'; yearFillTries.clear();
      closeSpendModal(); openSpendModal(); await settle();
      const stuck = yearFilling;
      window.sendMonthSummary = real; closeSpendModal();
      return { counts, stuck };
    });
    // (the first open is the month's first try; the next two are its retries; the cap is per month now)
    assert.deepStrictEqual(r.counts, [1, 2, 3, 3], 'the retries were not capped at two: ' + JSON.stringify(r));
    assert.strictEqual(r.stuck, false, 'a failed fill left yearFilling on');
  });

  await step('G2-3: two missing months, the first refused: the second is still filled, and each month has its own retry count', async () => {
    const r = await page.evaluate(async () => {
      const real = window.sendMonthSummary, tried = [];
      const a = 'August Payday 2026', b = 'September Payday 2026';
      for (const m of [a, b]) MOCK.dbs[m] = JSON.parse(JSON.stringify(MOCK.db2));
      state.availableMonths = [...new Set(state.availableMonths.concat([a, b]))];
      yearRows = (yearRows || []).filter(x => x.month !== a && x.month !== b); yearFillTries.clear(); yearFilling = false;
      // oldest first: a is sent before b; a is refused
      window.sendMonthSummary = m => { tried.push(m); return m === a ? Promise.reject(new Error('refused')) : Promise.resolve(); };
      fillYear();
      await new Promise(res => setTimeout(res, 80));
      window.sendMonthSummary = real;
      return { tried, tries: [yearFillTries.get(a), yearFillTries.get(b)] };
    });
    assert.deepStrictEqual(r.tried, ['August Payday 2026', 'September Payday 2026'], JSON.stringify(r));
    assert.deepStrictEqual(r.tries, [1, 1]);
  });

  await step('C7: a set-aside "I owe" says I owe, not Marcus', async () => {
    const html = await page.evaluate(() => {
      const x = { id: 'io1', payload: { sheetName: activeMonth, merchant: 'Dinner', person: 'kim', grossAmount: 12, iOwe: true, clientId: 'io1' }, setAside: 'Test words.' };
      const y = { id: 'io2', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Shop', grossAmount: 5, clientId: 'io2' }, setAside: 'Test words.' };
      return [notSentCard(x), notSentCard(y)];
    });
    assert.ok(/I owe · Test words/.test(html[0].replace(/<[^>]+>/g, '')) && !/Marcus/.test(html[0]), html[0]);
    assert.ok(/Amex · Test words/.test(html[1].replace(/<[^>]+>/g, '')), html[1]);
  });

  const from = errors.length;
  // C8: a real caller (deleting a bill) whose save is refused after the screen has moved on. The send is held so the
  // switch can happen first; the page's own refresh is stubbed (the real one would fetch the figures and hide the check).
  const c8 = (away) => page.evaluate(async (away) => {
    const month = activeMonth, key = CACHE_PREFIX + month, b = state.budgets[0], row = b.row, name = b.name;
    const realApi = window.apiCall, realRefresh = window.refreshFromSheet;
    let reject; window.refreshFromSheet = () => {};
    window.apiCall = () => new Promise((_, rej) => { reject = rej; });
    const inCopy = () => (JSON.parse(localStorage.getItem(key)).budgets || []).some(x => x.row === row && x.name === name);
    removeBudgetRow(row);
    const during = inCopy();
    const savedState = state;
    // Another month comes on screen. Its own bill list has a bill in the same slot: undo() must not touch it.
    activeMonth = 'Elsewhere Payday 2031'; state = { ...emptyState(), activeMonth, budgets: [{ row, name: 'Other', amount: 5 }] };
    if (away === 'back') { activeMonth = month; loadPhoneCache(month); }   // away and back: rebuilt from the copy
    const other = state;
    reject(new Error('Invalid amount.'));
    await new Promise(r => setTimeout(r, 50));
    const out = { during, after: inCopy(), otherBills: JSON.stringify(other.budgets), onScreen: state.budgets.some(x => x.row === row && x.name === name) };
    window.apiCall = realApi; window.refreshFromSheet = realRefresh;
    activeMonth = month; state = savedState; loadPhoneCache(month);
    return out;
  }, away);
  await step('C8: a bill deleted, save refused after another month is on screen: that month\'s copy is put right, the other month untouched', async () => {
    const r = await c8('away');
    assert.strictEqual(r.during, false, 'the copy should not hold the bill while the delete is pending');
    assert.strictEqual(r.after, true, JSON.stringify(r));
    assert.ok(r.otherBills.includes('"Other"') && r.otherBills.length < 60, 'the other month was changed: ' + r.otherBills);
    dropExpectedSyncErrors(from);
  });
  await step('C8: away and back before the refusal: the bill is back on screen and in the copy', async () => {
    const r = await c8('back');
    assert.strictEqual(r.after, true, JSON.stringify(r));
    assert.strictEqual(r.onScreen, true, JSON.stringify(r));
    dropExpectedSyncErrors(from);
  });

  await step('G2-5: the copy was never written (storage refused) and the screen moves on: a refused save writes nothing back', async () => {
    const r = await page.evaluate(async () => {
      const month = activeMonth, key = CACHE_PREFIX + month, b = state.budgets[0], row = b.row;
      const realApi = window.apiCall, realRefresh = window.refreshFromSheet, realSet = Storage.prototype.setItem, savedState = state, savedCopy = localStorage.getItem(key);
      let reject; window.refreshFromSheet = () => {};
      window.apiCall = () => new Promise((_, rej) => { reject = rej; });
      localStorage.removeItem(key);
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      removeBudgetRow(row);
      Storage.prototype.setItem = realSet;
      const wrote = localStorage.getItem(key);
      activeMonth = 'Elsewhere Payday 2031'; state = { ...emptyState(), activeMonth, budgets: [] };
      reject(new Error('Invalid amount.'));
      await new Promise(res => setTimeout(res, 50));
      const after = localStorage.getItem(key);
      window.apiCall = realApi; window.refreshFromSheet = realRefresh;
      activeMonth = month; state = savedState;
      if (savedCopy !== null) localStorage.setItem(key, savedCopy);
      loadPhoneCache(month);
      return { wrote, after };
    });
    assert.strictEqual(r.wrote, null, 'the write should have been refused: ' + JSON.stringify(r).slice(0, 80));
    assert.strictEqual(r.after, null, 'a copy was written back that was never there');
    dropExpectedSyncErrors(from);
  });

  await step('C11: the test page refuses "1e3" and "0x10" as amounts, as the backend does, and takes a plain one', async () => {
    const send = amount => page.evaluate(a => apiCall('addTransactionBundle', { sheetName: activeMonth, account: 'amex', merchant: 'Amount check', grossAmount: a,
      isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'amt-' + Math.random() }).then(() => 'ok', e => String(e.message || e)), amount);
    assert.match(await send('1e3'), /Invalid amount/);
    assert.match(await send('0x10'), /Invalid amount/);
    assert.strictEqual(await send('12.50'), 'ok');
    await idle();
  });
});
