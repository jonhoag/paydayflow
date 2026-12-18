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
  });

  await step('C6: opening Year again retries a month whose fill failed', async () => {
    await page.evaluate(() => {
      const m = 'August Payday 2026';
      MOCK.dbs[m] = JSON.parse(JSON.stringify(MOCK.db2));
      state.availableMonths = ['November Payday 2026', m].filter((x, i, a) => a.indexOf(x) === i);
      yearAsked = false; yearRows = null; yearFillTried.clear(); openSpendModal(); setSpendTab('year');
    });
    await idle();
    // The fill's save failed: the month is not in the view and counts as tried.
    await page.evaluate(() => { yearRows = yearRows.filter(r => r.month !== 'August Payday 2026'); yearFillTried.add('August Payday 2026'); });
    const sent = (await calls(page, 'saveMonthSummary')).length;
    await page.evaluate(() => { closeSpendModal(); openSpendModal(); });
    await idle();
    assert.strictEqual((await calls(page, 'saveMonthSummary')).length, sent + 1, 'the failed month was not tried again');
    await page.evaluate(() => closeSpendModal());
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
  await step('C8: a save that fails after another month is on screen puts right that month\'s saved copy', async () => {
    const r = await page.evaluate(async () => {
      const month = activeMonth, key = CACHE_PREFIX + month, b = state.budgets[0], was = b.amount;
      window.refreshFromSheet = () => {};   // (the real one would fetch the figures and hide what is being checked)
      let reject;
      const p = mutate('test', () => { const undo = keepFields(b, ['amount']); b.amount = 777; return undo; }, () => new Promise((_, rej) => { reject = rej; }));
      const inCopy = () => (JSON.parse(localStorage.getItem(key)).budgets[0] || {}).amount;
      const during = inCopy();
      window.__shown = state; activeMonth = 'Elsewhere Payday 2031'; state = { ...emptyState(), activeMonth };   // another month comes on screen
      reject(new Error('Invalid amount.'));
      await p;
      const out = { was, during, after: inCopy(), unchangedScreen: state.activeMonth === 'Elsewhere Payday 2031' };
      activeMonth = month; state = window.__shown;
      return out;
    });
    assert.strictEqual(r.during, 777, 'the copy should hold the change while saving');
    assert.strictEqual(r.after, r.was, JSON.stringify(r));
    assert.ok(r.unchangedScreen);
    dropExpectedSyncErrors(from);   // the refused save is logged on purpose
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
