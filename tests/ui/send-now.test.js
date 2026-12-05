// Screen tests, real Chrome: "Send now" in the Sign out sheet tries spends set aside again, and one the round does not
// get saved goes back to being set aside with its reason (it is not left to be sent later, unseen).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/send-now.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, settles } = require('../lib/ui');

const REFUSED = 'Your sheet turned down this payment.';
const seedAside = (page, ids) => page.evaluate(([list, why]) => {
  saveOutbox(list.map(id => ({ id, setAside: why, payload: { sheetName: activeMonth, account: 'amex', merchant: 'Shop ' + id, grossAmount: 4.2, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: id } })));
  openSignOutModal();
}, [ids, REFUSED]);
const sendNow = async page => { await page.click('#soSendBtn'); await settles(page, () => document.getElementById('soSendBtn').textContent === 'Send now' && apiInflight === 0, 8000); };
const msg = page => page.evaluate(() => document.getElementById('soMsg').textContent);
const outboxState = page => page.evaluate(() => loadOutbox().map(x => [x.id, !!x.setAside, x.setAside === REACH_ASIDE]));

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  // Each case has its own page (a sign-in problem locks the first one).
  const own = (name, body) => step(name, async () => {
    const from = errors.length;
    const { ctx, page } = await open(phone);
    try { await body(page); } finally { await ctx.close(); dropExpectedSyncErrors(from); }
  });

  await own('signed out: Send now leaves the spend set aside, not waiting to be sent later', async page => {
    await seedAside(page, ['sn1']);
    await page.evaluate(() => { MOCK.authError = { code: 'AUTH_EXPIRED', error: 'AUTH_EXPIRED: Sign in again.' }; });
    await sendNow(page);
    const s = await outboxState(page);
    assert.strictEqual(s.length, 1);
    assert.strictEqual(s[0][1], true, 'the spend was left waiting, to be sent unseen: ' + JSON.stringify(s));
    assert.ok(/^Couldn't send them yet/.test(await msg(page)), 'not tried: says so, no claim about the sheet: ' + await msg(page));
  });

  await own('no reply: Send now puts the spend back as "may already be in your sheet"', async page => {
    await seedAside(page, ['sn2']);
    await page.evaluate(() => { MOCK.dropNext = 1; });
    await sendNow(page);
    assert.deepStrictEqual(await outboxState(page), [['sn2', true, true]]);
    const m = await msg(page);
    assert.ok(m.includes('may already be in your sheet') && !m.includes("didn't take"), 'no reply: warns it may be in the sheet: ' + m);
  });

  await own('two spends, one saved and one not: the saved one goes, the other is set aside again', async page => {
    await seedAside(page, ['sn3', 'sn4']);
    await page.evaluate(() => {   // the second request gets no reply
      let n = 0;
      MOCK.calls.push = function (c) { if (c.action === 'addTransactionBundle' && ++n === 2) MOCK.dropNext = 1; return Array.prototype.push.call(this, c); };
    });
    await sendNow(page);
    const s = await outboxState(page);
    assert.deepStrictEqual(s, [['sn4', true, true]], JSON.stringify(s));
    assert.strictEqual(await page.evaluate(() => MOCK.calls.filter(c => c.action === 'addTransactionBundle').length), 2);
  });

  await own('a spend not tried at all (sheet busy) keeps the reason it had', async page => {
    await seedAside(page, ['sn5']);
    await page.evaluate(() => { MOCK.failWith = { code: 'BUSY', error: 'Lock timeout: busy.' }; MOCK.failNext = 1; });
    await sendNow(page);
    const s = await page.evaluate(() => loadOutbox().map(x => [x.id, x.setAside]));
    assert.deepStrictEqual(s, [['sn5', REFUSED]]);
    assert.ok(/^Couldn't send them yet/.test(await msg(page)), await msg(page));
  });

  await own('two Send agains at once (and Remove while waiting): each spend is sent once, and Remove does nothing to one being sent or queued', async page => {
    await seedAside(page, ['sn7', 'sn8']);
    // A slow request already on its way, so both Send agains really have to wait their turn before they start.
    await page.evaluate(() => {
      MOCK.nextLatencies = [700];
      window.slowRead = apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: true }).catch(() => {});
      window.both = Promise.all([resendSetAside('sn7'), resendSetAside('sn8')]).then(r => r.map(x => x.putBack));
    });
    // sn7 is next in line, sn8 is queued behind it: Remove must take neither.
    await page.evaluate(() => { removeSetAside('sn7'); removeSetAside('sn8'); });
    assert.deepStrictEqual((await outboxState(page)).map(x => [x[0], x[1]]), [['sn7', true], ['sn8', true]], 'Remove took a spend that was waiting to be sent again');
    assert.deepStrictEqual(await page.evaluate(() => window.both), [0, 0]);
    assert.deepStrictEqual(await outboxState(page), []);
    assert.strictEqual(await page.evaluate(() => sendingAgainIds.size), 0, 'the claims were not all released');
    const sent = await page.evaluate(() => MOCK.calls.filter(c => c.action === 'addTransactionBundle').map(c => c.payload.clientId));
    assert.deepStrictEqual(sent.sort(), ['sn7', 'sn8'], 'each spend sent exactly once: ' + sent);
  });

  await own('Send now while a Send again of the same spend is under way: it holds its own claim, so Remove does nothing after the first one fails', async page => {
    await seedAside(page, ['sn7']);
    await page.evaluate(() => {
      MOCK.nextLatencies = [600]; MOCK.failWith = 'Mock server failure'; MOCK.failNext = 1;
      window.c1 = resendSetAside('sn7');
    });
    // The first call is sending sn7 now (no setAside on it meanwhile) ...
    await settles(page, () => MOCK.calls.some(c => c.action === 'addTransactionBundle' && !c.end) && !loadOutbox()[0].setAside, 3000);
    // ... when Send now starts, behind a slow read so it has to wait after the first call ends.
    await page.evaluate(() => {
      MOCK.nextLatencies = [1500];
      window.slowRead = apiCall('getCachedSheetState', { sheetName: activeMonth, forceRefresh: true }).catch(() => {});
      window.c2 = resendSetAside();
    });
    assert.strictEqual((await page.evaluate(() => window.c1)).refused, 1, 'the first try was meant to be refused');
    assert.deepStrictEqual((await outboxState(page)).map(x => [x[0], x[1]]), [['sn7', true]], 'set aside again after the first try');
    await page.evaluate(() => removeSetAside('sn7'));
    assert.deepStrictEqual((await outboxState(page)).map(x => x[0]), ['sn7'], 'Remove took a spend Send now was waiting to send');
    assert.strictEqual((await page.evaluate(() => window.c2)).putBack, 0);
    assert.deepStrictEqual(await outboxState(page), [], 'Send now did not send it');
    assert.strictEqual(await page.evaluate(() => sendingAgainIds.size), 0, 'the claims were not all released');
  });

  await own('Send now counts a plain waiting spend the sheet refuses (it was not set aside before the round)', async page => {
    await page.evaluate(() => {
      saveOutbox([{ id: 'sn9', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Shop sn9', grossAmount: 4.2, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'sn9' } }]);
      openSignOutModal();
      MOCK.failWith = 'Mock server failure'; MOCK.failNext = 1;
    });
    await sendNow(page);
    assert.deepStrictEqual((await outboxState(page)).map(x => [x[0], x[1]]), [['sn9', true]]);
    const m = await msg(page);
    assert.ok(m.startsWith("Your sheet didn't take one of them") && m.endsWith('Signing out would lose it.'), m);
  });

  await own('Send now: a plain waiting spend first sent hours ago and now with no reply is the "may already be in your sheet" kind', async page => {
    await page.evaluate(() => {
      saveOutbox([{ id: 'sn10', sentAt: Date.now() - 6 * 3600 * 1000, payload: { sheetName: activeMonth, account: 'amex', merchant: 'Shop sn10', grossAmount: 4.2, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'sn10' } }]);
      openSignOutModal();
      MOCK.dropNext = 1;
    });
    await sendNow(page);
    assert.deepStrictEqual(await outboxState(page), [['sn10', true, true]]);
    assert.ok((await msg(page)).includes('may already be in your sheet'), await msg(page));
  });

  await own('storage refuses the change: the spend is not counted as a fresh refusal, it is put back', async page => {
    await seedAside(page, ['sn11']);
    const r = await page.evaluate(async () => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === OUTBOX_KEY) throw new Error('full'); return real.call(this, k, v); };
      try { return await resendSetAside('sn11'); } finally { Storage.prototype.setItem = real; }
    });
    assert.deepStrictEqual([r.putBack, r.refused, r.noReply], [1, 0, 0], JSON.stringify(r));
    assert.deepStrictEqual((await outboxState(page)).map(x => [x[0], x[1]]), [['sn11', true]]);
  });

  await own('offline when the round starts: nothing changes and the caller is told it is offline', async page => {
    await seedAside(page, ['sn12']);
    const r = await page.evaluate(async () => {
      const real = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
      Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false });
      try { return await resendSetAside('sn12'); } finally { Object.defineProperty(Navigator.prototype, 'onLine', real); }
    });
    assert.deepStrictEqual([r.putBack, r.refused, r.noReply, r.offline], [0, 0, 0, true], JSON.stringify(r));
    assert.deepStrictEqual(await outboxState(page), [['sn12', true, false]]);
    assert.strictEqual(await page.evaluate(() => MOCK.calls.filter(c => c.action === 'addTransactionBundle').length), 0);
  });

  await own('the sheet refuses it this time: the message says the sheet did not take it', async page => {
    await seedAside(page, ['sn6']);
    await page.evaluate(() => { MOCK.failWith = 'Mock server failure'; MOCK.failNext = 1; });
    await sendNow(page);
    const m = await msg(page);
    assert.ok(m.startsWith("Your sheet didn't take one of them") && !m.includes('may already be'), m);
    assert.ok(m.endsWith('Signing out would lose it.'), m);
  });
});
