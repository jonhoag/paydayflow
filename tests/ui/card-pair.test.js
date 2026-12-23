// Screen tests, real Chrome: both sides of a saved card payment act as one in the Edit sheet. Delete takes both (one Undo
// puts both back) and a new amount changes both; when the other side can't be found, only the one side changes and the
// sheet says so.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/card-pair.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, sendsAndSettles, toastSays, lineCounts, visible, resetFailures } = require('../lib/ui');

const BOTH = 'The amount and Delete change both sides';
const ONE = "Can't find the other side of this payment, so only this side changes";
const NAME = 'Barclays CC Payment';

uiSuite(async ({ open, step, dropExpectedSyncErrors, errors }) => {
  const { ctx, page } = await open(phone);
  const settled = () => page.waitForFunction(() => apiInflight === 0 && !loadOutbox().length && MOCK.calls.every(c => c.end), null, { timeout: 10000 });
  // The payment's rows, on screen (st) and in the pretend sheet (db): [account, amount, save time].
  const rows = (name = NAME) => page.evaluate(n => ACCTS.flatMap(a => state[a].filter(r => r.desc === n && !r.pending).map(r => [a, Number(r.amount), r.clientTs])), name);
  const inSheet = (name = NAME) => page.evaluate(n => ACCTS.flatMap(a => MOCK.db[a].filter(r => r.desc === n).map(r => [a, Number(r.amount)])), name);
  const totals = () => page.evaluate(() => ACCTS.map(a => balanceOf(a)));
  const pay = async (card, from, amount) => {
    await page.evaluate(c => openPayCard(c), card);
    await page.click(`#payFromList [data-arg="${from}"]`);
    await page.click('#payHow_part');
    await page.fill('#payAmount', String(amount));
    await sendsAndSettles(page, 'addCardPayment', () => page.click('#btnPay'));
  };
  const edit = (acct, name = NAME) => page.evaluate(([a, n]) => { const r = state[a].find(x => x.desc === n && !x.pending); openEditTxModal(a, r.row, r.desc, r.amount); }, [acct, name]);
  const sheet = () => page.evaluate(() => [document.getElementById('editTxTitle').textContent, document.getElementById('editTxHint').textContent]);
  const isOpen = () => visible(page, '#editTxModal');
  const tapDelete = () => page.click('#editTxModal [data-action="deleteCurrentTx"]');
  const save = () => page.click('#btnSaveEditTx');
  const count = async () => (await page.evaluate(() => MOCK.calls.length));
  let start;

  for (const [from, side] of [['checking', 'barclays'], ['checking', 'checking'], ['marcus', 'marcus']]) {
    await step(`paid from ${from}, Delete on the ${side} side: both go in one save, and one Undo puts both back with their times`, async () => {
      start = await totals();
      await pay('barclays', from, 30);
      const before = await rows(), paidTotals = await totals();
      assert.deepStrictEqual(before.map(r => r.slice(0, 2)), [['barclays', 30], [from, -30]]);
      await edit(side);
      assert.deepStrictEqual(await sheet(), ['Edit card payment', BOTH]);
      const single = (await calls(page, 'deleteTransactionRow')).length;
      await sendsAndSettles(page, 'deleteCardPayment', tapDelete);
      assert.strictEqual((await calls(page, 'deleteTransactionRow')).length, single);
      assert.deepStrictEqual([await rows(), await inSheet(), await totals()], [[], [], start]);
      assert.ok((await page.textContent('#toast')).includes('Deleted both sides of "' + NAME + '"'));
      const p = await sendsAndSettles(page, 'addCardPayment', () => page.click('#toastAction'));
      assert.deepStrictEqual([p.account, p.payFrom, Number(p.grossAmount), p.keepTs], ['barclays', from, 30, before[0][2]]);
      assert.deepStrictEqual([await rows(), await totals()], [before, paidTotals]);
      await edit(from);   // (still a pair after Undo)
      await sendsAndSettles(page, 'deleteCardPayment', tapDelete);
      assert.deepStrictEqual(await totals(), start);
    });
  }

  await step('a new amount on either side changes both, on screen and in the sheet, and keeps their times', async () => {
    await pay('barclays', 'checking', 30);
    const before = await rows();
    for (const [side, amount] of [['checking', 20], ['barclays', 25.5]]) {
      await edit(side);
      await page.fill('#editTxAmt', String(amount));
      let shown;   // (both at once, before the reply)
      const p = await sendsAndSettles(page, 'editCardPayment', async () => { shown = await page.evaluate(n => { document.getElementById('btnSaveEditTx').click(); return ['barclays', 'checking'].map(a => state[a].find(r => r.desc === n).amount); }, NAME); });
      assert.deepStrictEqual([p.newAmount, shown], [amount, [amount, -amount]]);
      assert.deepStrictEqual(await rows(), [['barclays', amount, before[0][2]], ['checking', -amount, before[1][2]]]);
      assert.deepStrictEqual(await inSheet(), [['barclays', amount], ['checking', -amount]]);
    }
  });

  await step('a new amount may be all the card owes without this payment, and no more: said under the box, nothing sent', async () => {
    const most = await page.evaluate(() => +(cardOwes('barclays') + 25.5).toFixed(2)), n = await count();
    await edit('checking');
    await page.fill('#editTxAmt', (most + 0.01).toFixed(2));
    await save();
    assert.ok(await isOpen());
    assert.strictEqual(await page.textContent('#editTxAmtErr'), `That's more than Barclays owes without this payment (${await page.evaluate(m => fmtGBP(m), most)})`);
    assert.strictEqual(await count(), n);
    await page.fill('#editTxAmt', most.toFixed(2));
    await sendsAndSettles(page, 'editCardPayment', save);
    assert.strictEqual(await page.evaluate(() => cardOwes('barclays')), 0);
    await edit('checking');
    await page.fill('#editTxAmt', '25.50');
    await sendsAndSettles(page, 'editCardPayment', save);
  });

  await step('the account, the direction and the name stay as they are: the sheet stays open, says why, and nothing is sent', async () => {
    const n = await count();
    for (const change of ['#etx_marcus', '#etsign_pos']) {
      await edit('checking');
      await page.click(change);
      await save();
      await toastSays(page, /Only the amount of a card payment can be changed/);
      assert.ok(await isOpen(), change);
      await page.evaluate(() => { closeEditTxModal(); closeToast(); });
    }
    await edit('checking');
    await page.fill('#editTxDesc', 'Barclays');
    await save();
    assert.strictEqual(await page.textContent('#editTxDescErr'), "A card payment's name can't be changed");
    await page.evaluate(() => closeEditTxModal());
    await edit('checking');   // nothing changed: just closes
    await save();
    assert.ok(!(await isOpen()));
    assert.strictEqual(await count(), n);
  });

  await step('the other side changed on another device: refused whole, both rows as the sheet has them, no Undo left', async () => {
    for (const [act, action] of [[tapDelete, 'deleteCardPayment'], [async () => { await page.fill('#editTxAmt', '10'); await save(); }, 'editCardPayment']]) {
      const was = await inSheet();
      await edit('barclays');
      await page.evaluate(n => { MOCK.db.checking.find(r => r.desc === n).amount = -26; }, NAME);
      const from = errors.length, sent = (await calls(page, action)).length;
      await act();
      await toastSays(page, /changed on another device, so nothing was changed/);
      await settled();
      for (let i = errors.length - 1; i >= from; i--) if (/changed on another device/.test(errors[i])) errors.splice(i, 1);
      assert.strictEqual((await calls(page, action)).length, sent + 1);
      assert.ok(!(await visible(page, '#toastAction')), 'Undo is still offered');
      assert.deepStrictEqual(await inSheet(), [was[0], ['checking', -26]]);
      assert.deepStrictEqual((await rows()).map(r => r.slice(0, 2)), [was[0], ['checking', -26]]);
      await page.evaluate(n => { MOCK.db.checking.find(r => r.desc === n).amount = -25.5; return forceSyncSheet(); }, NAME);
      await settled();
    }
  });

  await step('the server fails: both sides come back on screen', async () => {
    const before = await rows(), from = errors.length;
    for (const [act, said] of [[tapDelete, /Couldn't save the deletion/], [async () => { await page.fill('#editTxAmt', '10'); await save(); }, /Couldn't save the payment/]]) {
      await edit('barclays');
      await page.evaluate(() => { MOCK.failNext = 1; MOCK.dropReadsNext = 1; });   // (the read after it fails too, so only the page's own undo can put the rows back)
      await act();
      await toastSays(page, said);
      await settled();
      assert.deepStrictEqual(await rows(), before);
      assert.ok(!(await visible(page, '#toastAction')), 'Undo is still offered');
      await resetFailures(page);
    }
    dropExpectedSyncErrors(from);
  });

  await step('the other side is gone or no longer matches: the sheet says only this side changes, and that is all that happens', async () => {
    await page.evaluate(n => { MOCK.db.checking.find(r => r.desc === n).amount = -7; return forceSyncSheet(); }, NAME);
    await settled();
    await edit('barclays');
    assert.deepStrictEqual(await sheet(), ['Edit card payment', ONE]);
    assert.ok(!(await visible(page, '#btnEditRefund')), 'Refund is offered on a payment');
    await page.setViewportSize({ width: 344, height: 882 });
    assert.deepStrictEqual(await lineCounts(page, ['#editTxTitle', '#editTxHint']), ['#editTxTitle:1', '#editTxHint:2']);
    if (process.env.PF_SHOTS) await page.screenshot({ path: process.env.PF_SHOTS + '/single-344.png' });
    await page.setViewportSize(phone.viewport);
    await page.fill('#editTxAmt', '9');
    const p = await sendsAndSettles(page, 'editOrMoveTransaction', save);
    assert.strictEqual(p.newAmount, 9);
    assert.deepStrictEqual(await inSheet(), [['barclays', 9], ['checking', -7]]);
    await edit('barclays');
    await sendsAndSettles(page, 'deleteTransactionRow', tapDelete);
    assert.deepStrictEqual(await inSheet(), [['checking', -7]]);
    await edit('checking');
    assert.strictEqual((await sheet())[1], ONE);
    await sendsAndSettles(page, 'deleteTransactionRow', tapDelete);
  });

  await step('an ordinary spend keeps its own title and hint', async () => {
    await page.evaluate(() => { const r = state.amex.find(x => x.desc !== 'start' && Number(x.amount) < 0 && !x.pending); openEditTxModal('amex', r.row, r.desc, r.amount); });
    assert.deepStrictEqual(await sheet(), ['Edit spend', 'Change the card, the amount, or money out / in']);
    await page.evaluate(() => closeEditTxModal());
  });

  await step('at 344px the title and the both-sides hint take one line each, and nothing runs off the side', async () => {
    await page.setViewportSize({ width: 344, height: 882 });
    await pay('amex', 'barclays', 12);
    await edit('barclays', 'Amex CC Payment');
    assert.deepStrictEqual(await sheet(), ['Edit card payment', BOTH]);
    assert.deepStrictEqual(await lineCounts(page, ['#editTxTitle', '#editTxHint']), ['#editTxTitle:1', '#editTxHint:1']);
    assert.ok(await page.evaluate(() => { const d = document.querySelector('#editTxModal [role="dialog"]'); return d.scrollWidth <= d.clientWidth; }));
    if (process.env.PF_SHOTS) await page.screenshot({ path: process.env.PF_SHOTS + '/pair-344.png' });
    await page.evaluate(() => closeEditTxModal());
  });
  await ctx.close();
});
