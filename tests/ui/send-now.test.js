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
const state = page => page.evaluate(() => loadOutbox().map(x => [x.id, !!x.setAside, x.setAside === REACH_ASIDE]));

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
    const s = await state(page);
    assert.strictEqual(s.length, 1);
    assert.strictEqual(s[0][1], true, 'the spend was left waiting, to be sent unseen: ' + JSON.stringify(s));
    assert.ok(/^Couldn't send them yet/.test(await msg(page)), 'not tried: says so, no claim about the sheet: ' + await msg(page));
  });

  await own('no reply: Send now puts the spend back as "may already be in your sheet"', async page => {
    await seedAside(page, ['sn2']);
    await page.evaluate(() => { MOCK.dropNext = 1; });
    await sendNow(page);
    assert.deepStrictEqual(await state(page), [['sn2', true, true]]);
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
    const s = await state(page);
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

  await own('two Send agains at once (and Remove while waiting): each spend is sent once, and Remove does nothing to one being sent', async page => {
    await seedAside(page, ['sn7', 'sn8']);
    await page.evaluate(() => { MOCK.nextLatencies = [400]; });
    const done = page.evaluate(() => Promise.all([resendSetAside('sn7'), resendSetAside('sn8')]).then(r => r.map(x => x.putBack)));
    await page.evaluate(() => removeSetAside('sn7'));   // the first is waiting to start: Remove must not take it
    assert.deepStrictEqual(await done, [0, 0]);
    assert.deepStrictEqual(await state(page), []);
    const sent = await page.evaluate(() => MOCK.calls.filter(c => c.action === 'addTransactionBundle').map(c => c.payload.clientId));
    assert.deepStrictEqual(sent.sort(), ['sn7', 'sn8'], 'each spend sent exactly once: ' + sent);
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
