// Screen tests, real Chrome: a new spend is kept on this device BEFORE it is sent (audit 2026-12-02, O1/O3), so
// closing the app, Android stopping it or a Reload while it waits behind a slow read can't lose it.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/outbox-first.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, settles, toastSays, BUSY, resetFailures } = require('../lib/ui');

const spend = (id, extra) => ({ sheetName: '', account: 'amex', merchant: 'Kept shop', grossAmount: 4.5, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: id, ...extra });
const outbox = page => page.evaluate(() => JSON.parse(localStorage.getItem('pf_outbox') || '[]'));

uiSuite(async ({ open, step, PORT, dropExpectedSyncErrors, errors }) => {
  const { ctx, page } = await open(phone);

  await step('a spend waiting behind a slow read is already on this device, and is not called "waiting"', async () => {
    const s = await page.evaluate(p => {
      MOCK.nextLatencies = [8000];   // the next request (the read) takes 8 s to come back
      forceSyncSheet();
      sendNewSpend({ ...p, sheetName: activeMonth });
      const stored = JSON.parse(localStorage.getItem('pf_outbox') || '[]');
      return { stored: stored.map(x => x.id), stamped: stored.some(x => x.sentAt), waiting: waitingSpends().length,
        sent: MOCK.calls.filter(c => c.action === 'addTransactionBundle').length };
    }, spend('of1'));
    // Not stamped as sent while it only waits its turn (a page that goes away now never sent it).
    assert.deepStrictEqual(s, { stored: ['of1'], stamped: false, waiting: 0, sent: 0 }, JSON.stringify(s));
  });

  await step('the app opened again before it was sent: the spend is sent once, and leaves the outbox', async () => {
    await page.goto(`http://localhost:${PORT}/tests/harness.html?demo=1&keep=1&latency=50`);
    await settles(page, () => window.MOCK && MOCK.calls.some(c => c.action === 'addTransactionBundle' && c.payload.clientId === 'of1' && c.end)
      && JSON.parse(localStorage.getItem('pf_outbox') || '[]').length === 0 && apiInflight === 0, 10000);
    const sent = (await calls(page, 'addTransactionBundle')).filter(p => p.clientId === 'of1');
    assert.strictEqual(sent.length, 1, 'sent ' + sent.length + ' times');
    assert.ok(await page.evaluate(() => state.amex.some(r => r.desc === 'Kept shop' && !r.pending)), 'the spend is not on screen');
  });

  await step('a card payment being sent counts as waiting for that card, so a second one is not offered meanwhile', async () => {
    const s = await page.evaluate(() => {
      MOCK.nextLatencies = [3000];
      sendNewSpend({ sheetName: activeMonth, account: 'amex', payFrom: 'barclays', merchant: 'Amex CC Payment', grossAmount: 10, isRefund: true, splits: [], marcusShare: 0, markNeed: false, clientId: 'of2' });
      return { blocked: !!payWaiting('amex'), waiting: waitingSpends().length };
    });
    assert.deepStrictEqual(s, { blocked: true, waiting: 0 }, JSON.stringify(s));
    await settles(page, () => apiInflight === 0 && !payWaiting('amex'), 8000);
  });

  await step('a new spend the sheet was too busy for stays on this device with no "sent" time (nothing was done), and says so', async () => {
    const from = errors.length;
    await page.evaluate(b => { MOCK.failWith = b; MOCK.failNext = 1; }, BUSY);
    await page.evaluate(p => sendNewSpend({ ...p, sheetName: activeMonth }), spend('of3'));
    await toastSays(page, /kept on this device/);
    await settles(page, () => apiInflight === 0);
    const item = (await outbox(page)).find(x => x.id === 'of3');
    assert.ok(item, 'not kept');
    assert.deepStrictEqual([item.sentAt, item.tries, item.setAside], [undefined, undefined, undefined], JSON.stringify(item));   // its first try isn't a retry
    assert.strictEqual(await page.evaluate(() => waitingSpends().length), 1, 'a spend that failed is waiting');
    await resetFailures(page);
    dropExpectedSyncErrors(from);
    await page.evaluate(() => flushOutbox());
    await settles(page, () => apiInflight === 0 && JSON.parse(localStorage.getItem('pf_outbox') || '[]').length === 0, 5000);
  });

  await step('a waiting spend is stamped with a "sent" time as it goes, so a page that goes away mid-send leaves it to be checked', async () => {
    const stamped = await page.evaluate(async p => {
      localStorage.setItem('pf_outbox', JSON.stringify([{ id: 'of4', payload: { ...p, sheetName: activeMonth } }]));
      MOCK.nextLatencies = [1500];
      const round = flushOutbox();
      // Until the request is on its way (its reply takes 1.5 s), for at most 5 s.
      await new Promise((r, no) => { const since = Date.now(), t = setInterval(() => {
        if (MOCK.calls.some(c => c.payload && c.payload.clientId === 'of4')) { clearInterval(t); r(); } else if (Date.now() - since > 5000) { clearInterval(t); no(new Error('never sent')); }
      }, 10); });
      const item = JSON.parse(localStorage.getItem('pf_outbox') || '[]').find(x => x.id === 'of4');
      await round;
      return !!(item && item.sentAt);
    }, spend('of4'));
    assert.strictEqual(stamped, true);
    await settles(page, () => apiInflight === 0 && JSON.parse(localStorage.getItem('pf_outbox') || '[]').length === 0, 5000);
  });

  await step("a new spend's follow-up (onSaved) runs once when it is saved, and not when it only waits", async () => {
    const from = errors.length;
    await page.evaluate(p => { window.savedCount = 0; sendNewSpend({ ...p, sheetName: activeMonth }, () => { window.savedCount++; }); }, spend('of5'));
    await settles(page, () => apiInflight === 0 && !JSON.parse(localStorage.getItem('pf_outbox') || '[]').length, 5000);
    assert.strictEqual(await page.evaluate(() => window.savedCount), 1, 'saved: run once');
    await page.evaluate(b => { MOCK.failWith = b; MOCK.failNext = 1; }, BUSY);
    await page.evaluate(p => { window.savedCount = 0; sendNewSpend({ ...p, sheetName: activeMonth }, () => { window.savedCount++; }); }, spend('of6'));
    await toastSays(page, /kept on this device/);
    await settles(page, () => apiInflight === 0);
    await resetFailures(page);
    dropExpectedSyncErrors(from);
    await page.evaluate(() => flushOutbox());
    await settles(page, () => apiInflight === 0 && !JSON.parse(localStorage.getItem('pf_outbox') || '[]').length, 5000);
    assert.strictEqual(await page.evaluate(() => window.savedCount), 0, 'kept and sent later: not run (as before)');
  });

  await step('a new spend is sent before an older one still waiting (so an older one that keeps failing cannot hold it up)', async () => {
    const order = await page.evaluate(async ([old, now]) => {
      localStorage.setItem('pf_outbox', JSON.stringify([{ id: 'of7', payload: { ...old, sheetName: activeMonth } }]));
      const n = MOCK.calls.length;
      sendNewSpend({ ...now, sheetName: activeMonth });
      await savesSettled();
      return MOCK.calls.slice(n).filter(c => c.action === 'addTransactionBundle').map(c => c.payload.clientId);
    }, [spend('of7'), spend('of8')]);
    assert.deepStrictEqual(order, ['of8', 'of7']);
  });

  await step('waiting for saves (Sign out, Start new month) also waits for a new spend still queued behind a round', async () => {
    const left = await page.evaluate(async ([old, now]) => {
      localStorage.setItem('pf_outbox', JSON.stringify([{ id: 'of9', payload: { ...old, sheetName: activeMonth } }]));
      MOCK.nextLatencies = [1500];
      flushOutbox();   // a round is sending the older one
      sendNewSpend({ ...now, sheetName: activeMonth });   // the round will get to this one after it
      await savesSettled();
      return JSON.parse(localStorage.getItem('pf_outbox') || '[]').map(x => x.id);
    }, [spend('of9'), spend('of10')]);
    assert.deepStrictEqual(left, []);
  });

  await ctx.close();
}).catch(e => { console.error(e); process.exit(1); });
