// Screen tests, real Chrome: the "Not sent" sheet (batch 5). Spends set aside on this device show as one card each,
// reached from the red line under the header, with Send again (just that spend) and Remove (two taps).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/not-sent.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, settles, calls, lineCounts, toastSays } = require('../lib/ui');

const item = (id, merchant, amount, why, extra) => ({ id, payload: { sheetName: '', account: 'amex', merchant, grossAmount: amount, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: id, ...extra }, setAside: why });
const REFUSED = 'Your sheet turned down this payment.';
// Puts the given spends in the outbox as "set aside" and redraws (sheetName is the month on screen).
const seed = (page, list) => page.evaluate(l => { saveOutbox(l.map(x => ({ ...x, payload: { ...x.payload, sheetName: activeMonth } }))); updateSyncUi(); }, list);
const two = () => [item('ns1', 'Corner Cafe', 8.4, 'REACH'), item('ns2', 'Test Garage', 120, REFUSED, { isRefund: true })];
const seedTwo = page => page.evaluate(l => { saveOutbox(l.map(x => ({ ...x, setAside: x.setAside === 'REACH' ? REACH_ASIDE : x.setAside, payload: { ...x.payload, sheetName: activeMonth } }))); updateSyncUi(); }, two());
const outboxIds = page => page.evaluate(() => loadOutbox().map(x => x.id));
const modalOpen = page => page.evaluate(() => !document.getElementById('notSentModal').classList.contains('hidden'));
const captionOf = page => page.evaluate(() => { const n = document.getElementById('syncStatus'); return n.classList.contains('hidden') ? null : n.textContent.trim(); });
const cards = page => page.evaluate(() => [...document.querySelectorAll('#nsList > div')].map(c => ({
  shop: c.querySelector('span.font-semibold').textContent, amount: c.querySelector('span.tabular-nums').textContent, line: c.querySelector('p').textContent,
  buttons: [...c.querySelectorAll('button')].map(b => b.textContent.trim()) })));
// history.back(), then wait until the page has handled it.
const back = page => page.evaluate(() => new Promise(r => { addEventListener('popstate', () => setTimeout(r, 0), { once: true }); history.back(); }));

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  const { ctx, page } = await open(phone);

  await step('the caption says how many spends are not sent, in words only', async () => {
    await seed(page, [item('ns1', 'Corner Cafe', 8.4, REFUSED)]);
    assert.strictEqual(await captionOf(page), '1 spend not sent. Tap to review.');
    await seedTwo(page);
    assert.strictEqual(await captionOf(page), '2 spends not sent. Tap to review.');
    assert.strictEqual(await page.evaluate(() => document.getElementById('syncBtn').getAttribute('aria-label')), "A spend saved on this device couldn't be sent. Tap to try again");
  });

  await step('tapping the caption opens the Not sent sheet with one card per spend: shop, amount, account and why', async () => {
    assert.ok(!(await modalOpen(page)));
    await page.click('#syncStatus');
    assert.ok(await modalOpen(page), 'the sheet did not open');
    assert.deepStrictEqual(await cards(page), [
      { shop: 'Corner Cafe', amount: '−£8.40', line: 'Amex · No reply - may already be in your sheet', buttons: ['Send again', 'Remove'] },
      { shop: 'Test Garage', amount: '+£120.00', line: 'Amex · Your sheet turned down this payment', buttons: ['Send again', 'Remove'] }]);
    assert.ok((await page.textContent('#notSentModal')).includes('These are saved on this device only.'));
  });

  await step('the sync button still sends everything set aside again (the caption no longer does)', async () => {
    const from = errors.length;
    const before = (await calls(page, 'addTransactionBundle')).length;
    await page.click('#notSentModal [aria-label="Close"]');
    assert.ok(!(await modalOpen(page)));
    await page.evaluate(() => { MOCK.failWith = 'Mock server failure'; MOCK.failNext = 2; });
    await page.click('#syncBtn');
    await settles(page, () => MOCK.failNext === 0 && apiInflight === 0, 8000);
    assert.strictEqual((await calls(page, 'addTransactionBundle')).length - before, 2, 'both spends are sent again');
    assert.deepStrictEqual(await outboxIds(page), ['ns1', 'ns2']);   // both turned down again: still set aside
    assert.strictEqual(await captionOf(page), '2 spends not sent. Tap to review.');
    dropExpectedSyncErrors(from);
  });

  await step('Send again sends just that spend, with its own clientId, and it leaves the list once saved', async () => {
    await page.evaluate(() => { MOCK.failNext = 0; MOCK.calls.length = 0; });
    await page.click('#syncStatus');
    await page.click('#nsList > div:nth-child(1) [data-action="nsSend"]');
    await settles(page, () => !loadOutbox().some(x => x.id === 'ns1') && apiInflight === 0, 8000);
    const sent = await calls(page, 'addTransactionBundle');
    assert.deepStrictEqual(sent.map(p => p.clientId), ['ns1'], JSON.stringify(sent.map(p => p.clientId)));
    assert.deepStrictEqual(await outboxIds(page), ['ns2']);
    assert.ok(await modalOpen(page), 'the sheet closes only when the list is empty');
    assert.deepStrictEqual((await cards(page)).map(c => c.shop), ['Test Garage']);
    assert.strictEqual(await captionOf(page), '1 spend not sent. Tap to review.');
  });

  await step('a spend that is turned down again stays in the list', async () => {
    const from = errors.length;
    await page.evaluate(() => { MOCK.failWith = 'Invalid amount.'; MOCK.failNext = 1; });
    await page.click('#nsList [data-action="nsSend"]');
    await settles(page, () => MOCK.failNext === 0 && apiInflight === 0 && /Invalid amount/.test(document.querySelector('#nsList p').textContent), 8000);   // redrawn with its new reason
    assert.deepStrictEqual(await outboxIds(page), ['ns2']);
    assert.strictEqual((await cards(page))[0].line, 'Amex · Invalid amount');
    assert.strictEqual((await cards(page))[0].buttons[0], 'Send again', 'not left on "Sending…"');
    await page.evaluate(() => { MOCK.failWith = 'Mock server failure'; });
    dropExpectedSyncErrors(from);
  });

  await step('Remove needs two taps; another button resets it; it removes only that spend', async () => {
    await page.evaluate(() => closeToast());
    await seedTwo(page);
    const labels = () => page.evaluate(() => [...document.querySelectorAll('#nsList [data-action="nsRemove"]')].map(b => [b.textContent.trim(), b.className.includes('bg-rose-600')]));
    await page.click('#nsList > div:nth-child(1) [data-action="nsRemove"]');
    assert.deepStrictEqual(await labels(), [['Tap again', true], ['Remove', false]]);
    assert.deepStrictEqual(await outboxIds(page), ['ns1', 'ns2'], 'one tap removed something');
    await page.click('#nsList > div:nth-child(2) [data-action="nsRemove"]');   // another button: the first goes back
    assert.deepStrictEqual(await labels(), [['Remove', false], ['Tap again', true]]);
    await page.click('#nsList > div:nth-child(2) [data-action="nsRemove"]');
    await settles(page, () => !loadOutbox().some(x => x.id === 'ns2'), 5000);
    assert.deepStrictEqual(await outboxIds(page), ['ns1']);
    assert.deepStrictEqual((await cards(page)).map(c => c.shop), ['Corner Cafe']);
  });

  await step('an armed Remove goes back by itself after a few seconds', async () => {
    await page.click('#nsList [data-action="nsRemove"]');
    assert.strictEqual(await page.textContent('#nsList [data-action="nsRemove"]'), 'Tap again');
    await page.waitForFunction(() => document.querySelector('#nsList [data-action="nsRemove"]').textContent.trim() === 'Remove', null, { timeout: 8000 });
    assert.deepStrictEqual(await outboxIds(page), ['ns1']);
  });

  await step('the buttons work from the keyboard', async () => {
    await page.focus('#nsList [data-action="nsRemove"]');
    await page.keyboard.press('Enter');
    assert.strictEqual(await page.textContent('#nsList [data-action="nsRemove"]'), 'Tap again');
    await page.keyboard.press('Enter');
    await settles(page, () => loadOutbox().length === 0, 5000);
  });

  await step('when the list is empty the sheet closes and the caption goes back to normal', async () => {
    assert.ok(!(await modalOpen(page)), 'the sheet stayed open on an empty list');
    assert.strictEqual(await captionOf(page), null);
    await settles(page, () => apiInflight === 0 && document.getElementById('syncBtn').dataset.sync === 'synced', 8000);
  });

  await step('the sheet redraws when the outbox changes while it is open (another tab)', async () => {
    await seedTwo(page);
    await page.click('#syncStatus');
    assert.strictEqual((await cards(page)).length, 2);
    await page.evaluate(() => { localStorage.setItem('pf_outbox', JSON.stringify(loadOutbox().slice(1))); window.dispatchEvent(new StorageEvent('storage', { key: 'pf_outbox' })); });
    assert.deepStrictEqual((await cards(page)).map(c => c.shop), ['Test Garage']);
    assert.strictEqual(await captionOf(page), '1 spend not sent. Tap to review.');
  });

  await step('Back closes the sheet and stays in the app', async () => {
    assert.ok(await modalOpen(page));
    await back(page);
    assert.ok(!(await modalOpen(page)), 'Back did not close the sheet');
    assert.strictEqual(await page.evaluate(() => document.body.dataset.view), 'home');
  });

  await step('a card payment set aside points to Not sent, and that is where it can be sent again or removed', async () => {
    await page.evaluate(() => saveOutbox([{ id: 'ns3', setAside: 'Unknown action: addCardPayment', payload: { sheetName: activeMonth, account: 'barclays', payFrom: 'checking', merchant: 'Barclays CC Payment', grossAmount: 7, isRefund: true, splits: [], marcusShare: 0, markNeed: false, clientId: 'ns3' } }]));
    await page.evaluate(() => updateSyncUi());
    await page.click('#payTileBarclays');
    await toastSays(page, /set aside: send it again or remove it from Not sent \(tap the red line at the top\)\./);
    await page.evaluate(() => closeToast());
    await page.click('#syncStatus');
    assert.deepStrictEqual((await cards(page)).map(c => [c.shop, c.line]), [['Barclays CC Payment', 'Barclays · Unknown action: addCardPayment']]);
    await page.click('#notSentModal [aria-label="Close"]');
    await page.evaluate(() => { saveOutbox([]); updateSyncUi(); });
  });

  await ctx.close();

  await step('in the Apps Script copy of the page the caption, the sheet and Send again work the same', async () => {
    const gas = await open(phone, 'demo=1&gas=1');
    const p = gas.page;
    await seedTwo(p);
    await p.click('#syncStatus');
    assert.ok(await modalOpen(p));
    await p.click('#nsList > div:nth-child(1) [data-action="nsSend"]');
    await settles(p, () => loadOutbox().length === 1 && apiInflight === 0, 8000);
    assert.deepStrictEqual((await cards(p)).map(c => c.shop), ['Test Garage']);
    await gas.ctx.close();
  });

  await step('at 344px nothing wraps or clips: buttons, "Tap again", reasons; no sideways scroll', async () => {
    const small = await open({ viewport: { width: 344, height: 740 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = small.page;
    await seedTwo(p);
    assert.ok((await p.evaluate(() => document.getElementById('syncText').getBoundingClientRect().width < innerWidth)), 'caption wider than the screen');
    assert.deepStrictEqual(await lineCounts(p, ['#syncText']), ['#syncText:1']);
    await p.click('#syncStatus');
    await p.click('#nsList > div:nth-child(1) [data-action="nsRemove"]');   // armed: the longest label
    const m = await p.evaluate(() => {
      const bs = [...document.querySelectorAll('#nsList button')], one = el => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; };
      return { buttons: bs.map(b => [b.textContent.trim(), one(b), b.scrollWidth <= b.clientWidth, Math.round(b.getBoundingClientRect().height)]),
        reasons: [...document.querySelectorAll('#nsList p')].map(x => one(x)), hScroll: document.documentElement.scrollWidth > innerWidth };
    });
    assert.deepStrictEqual(m, { buttons: [['Send again', 1, true, 44], ['Tap again', 1, true, 44], ['Send again', 1, true, 44], ['Remove', 1, true, 44]], reasons: [1, 1], hScroll: false }, JSON.stringify(m));
    await small.ctx.close();
  });
});
