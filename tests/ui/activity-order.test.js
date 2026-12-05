// Screen tests, real Chrome: Activity stays in date and time order. A spend edited in place keeps its place (before
// and after the reply), a moved one keeps it while saving, Undo of a delete sends the old time (keepTs) with a new
// clientId, Marcus has no Who's paying, and the old edit times kept on a device are cleared on start-up.
// Uses the test page (real index.html, pretend backend); every name and amount here is made up.
//
//   node tests/ui/activity-order.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, sendsAndSettles, settles } = require('../lib/ui');

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  const { ctx, page } = await open(phone);
  const MINE = /^Zed /;
  const order = () => page.evaluate(re => { renderTransactions(); return [...document.querySelectorAll('#txListContainer .tx-row .truncate')].map(e => e.textContent.trim()).filter(t => new RegExp(re).test(t)); }, MINE.source);
  const add = async name => {
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
    await page.fill('#inpAmount', '5');
    await page.fill('#inpMerchant', name);
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    await page.waitForTimeout(25);
  };
  const edit = (acct, desc) => page.evaluate(([a, d]) => { const r = state[a].find(x => x.desc === d && !x.pending); openEditTxModal(a, r.row, r.desc, r.amount); document.activeElement.blur(); }, [acct, desc]);
  const tsOf = (acct, desc) => page.evaluate(([a, d]) => state[a].find(x => x.desc === d).clientTs, [acct, desc]);

  await step('three spends added one after another: newest first', async () => {
    for (const n of ['Zed one', 'Zed two', 'Zed three']) await add(n);
    assert.deepStrictEqual(await order(), ['Zed three', 'Zed two', 'Zed one']);
  });

  await step('editing the middle one in place keeps its place, while saving and after the reply', async () => {
    await edit('amex', 'Zed two');
    await page.fill('#editTxDesc', 'Zed two edited');
    await page.evaluate(() => { MOCK.nextLatencies = [1200]; });
    await page.click('#btnSaveEditTx');
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => apiInflight > 0), 'the save was not under way');
    assert.deepStrictEqual(await order(), ['Zed three', 'Zed two edited', 'Zed one'], 'while saving');
    await settles(page, () => apiInflight === 0, 8000);
    assert.deepStrictEqual(await order(), ['Zed three', 'Zed two edited', 'Zed one'], 'after the reply');
  });

  await step('moving it to another account keeps its place while saving', async () => {
    const before = await tsOf('amex', 'Zed two edited');
    assert.ok(before > 0);
    await edit('amex', 'Zed two edited');
    await page.click('#etx_barclays');
    await page.evaluate(() => { MOCK.nextLatencies = [1200]; });
    await page.click('#btnSaveEditTx');
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => apiInflight > 0));
    { const o = await order(); assert.deepStrictEqual(o, ['Zed three', 'Zed two edited', 'Zed one'], 'the moved row jumped while saving: ' + o); }
    assert.strictEqual(await tsOf('barclays', 'Zed two edited'), before, 'the stand-in row has another time');
    await settles(page, () => apiInflight === 0, 8000);
    assert.deepStrictEqual(await order(), ['Zed three', 'Zed two edited', 'Zed one'], 'the moved row jumped after the reply');
    assert.strictEqual(await tsOf('barclays', 'Zed two edited'), before, "the server's reply changed the moved spend's time");
  });

  await step('Undo of a delete sends the old time (keepTs) and a new clientId, and the row is back in place at once', async () => {
    const t = await tsOf('amex', 'Zed one');
    const oldId = (await calls(page, 'addTransactionBundle')).find(p => p.merchant === 'Zed one').clientId;
    await edit('amex', 'Zed one');
    await page.evaluate(() => deleteCurrentTx());
    await settles(page, () => apiInflight === 0, 8000);
    assert.ok(!(await order()).includes('Zed one'));
    await page.evaluate(() => { MOCK.nextLatencies = [1200]; });
    await page.click('#toastAction');
    await page.waitForTimeout(150);
    { const o = await order(); assert.deepStrictEqual(o, ['Zed three', 'Zed two edited', 'Zed one'], 'back at its old place while saving: ' + o); }
    await settles(page, () => apiInflight === 0, 8000);
    { const o = await order(); assert.deepStrictEqual(o, ['Zed three', 'Zed two edited', 'Zed one'], 'not back at its old place after the reply: ' + o); }
    assert.strictEqual(await tsOf('amex', 'Zed one'), t, 'the reply gave the restored spend another time');
    const p = (await calls(page, 'addTransactionBundle')).filter(x => x.merchant === 'Zed one').pop();
    assert.strictEqual(p.keepTs, t, 'keepTs is not the old time');
    assert.notStrictEqual(p.clientId, oldId, 'the old clientId was reused');
  });

  await step('Undo of a row with no time sends no keepTs', async () => {
    await page.evaluate(() => {
      state.amex.push({ row: 85, acct: 'amex', desc: 'Zed untimed', amount: -3, need: false, clientTs: 0 });
      undoDeleteTx({ acct: 'amex', desc: 'Zed untimed', amount: -3, need: false, clientTs: 0 }, activeMonth);
    });
    await settles(page, () => apiInflight === 0, 8000);
    const p = (await calls(page, 'addTransactionBundle')).filter(x => x.merchant === 'Zed untimed').pop();
    assert.ok(p && !('keepTs' in p), JSON.stringify(p));
  });

  await step('Marcus has no Who\'s paying (Add and Edit), and choosing it resets a chosen split to all mine', async () => {
    const hidden = () => page.evaluate(() => document.getElementById('whoBlock').classList.contains('hidden'));
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
    assert.strictEqual(await hidden(), false);
    await page.evaluate(() => selectSplit(QUICK_SPLIT ? 'half' : 'custom'));
    await page.click('#acct_marcus');
    assert.strictEqual(await hidden(), true, 'shown on Marcus (Add)');
    assert.strictEqual(await page.evaluate(() => formSplit), '100_me');
    await page.click('#acct_amex');
    assert.strictEqual(await hidden(), false, 'still hidden after leaving Marcus');
    await page.evaluate(() => closeAddModal());
    await page.evaluate(() => { const r = state.marcus.find(x => !x.pending && x.desc.toLowerCase() !== 'start'); openEditTxModal('marcus', r.row, r.desc, r.amount); });
    assert.strictEqual(await hidden(), true, 'shown on a Marcus spend (Edit)');
    await page.evaluate(() => closeEditTxModal());
    // An ordinary spend (found, no shares) moved to Marcus in the Edit sheet: hidden too, and back when it leaves Marcus.
    await edit('barclays', 'Zed two edited');
    assert.ok(await page.evaluate(() => editShares !== null && !editHasShares()), 'this should be a spend with no shares');
    assert.strictEqual(await hidden(), false);
    // A split chosen here first, then Marcus: reset to all mine, as in Add (no shares to keep).
    await page.evaluate(() => selectSplit(QUICK_SPLIT ? 'half' : 'custom'));
    assert.notStrictEqual(await page.evaluate(() => formSplit), '100_me');
    await page.click('#etx_marcus');
    assert.strictEqual(await hidden(), true, 'shown on Marcus (Edit, no shares)');
    assert.strictEqual(await page.evaluate(() => formSplit), '100_me', 'a split chosen on a spend with no shares was kept on Marcus');
    await page.click('#etx_barclays');
    assert.strictEqual(await hidden(), false);
    assert.strictEqual(await page.evaluate(() => formSplit), '100_me');
    await page.evaluate(() => closeEditTxModal());
  });

  await step('old pf_tx_ts_ keys are cleared on start-up', async () => {
    await page.evaluate(() => localStorage.setItem('pf_tx_ts_Old Payday 2025', '{"x":1}'));
    const p2 = await ctx.newPage();
    await p2.goto(page.url() + (page.url().includes('?') ? '&' : '?') + 'keep=1');
    await p2.waitForFunction(() => typeof state !== 'undefined');
    assert.deepStrictEqual(await p2.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('pf_tx_ts_'))), []);
    await p2.close();
  });
  dropExpectedSyncErrors(0);
});
