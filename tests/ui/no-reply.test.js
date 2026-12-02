// Screen tests, real Chrome: a new bill (or a bill Undo) whose first try gets no reply is sent once more with the same
// clientId, so it is saved once however late Google runs the first; a save that ends with no reply says it may still have
// saved, and the sheet is read again a while later; Undo of a deleted owed Nationwide row comes back owed in the same
// write (audit 2026-12-02, O2 and F8).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/no-reply.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, settles, toastSays, sheetReads, resetFailures } = require('../lib/ui');

uiSuite(async ({ open, step, errors }) => {
  const { ctx, page } = await open(phone);
  // The waits, shortened (the page's own are 15 s, 45 s and 45 s): first try 300 ms, both tries 900 ms, late read 600 ms.
  await page.evaluate(() => { READ_FIRST_TRY_MS = 300; REQUEST_TIMEOUT_MS = 900; LATE_LANDING_MS = 600; });
  const idle = () => settles(page, () => apiInflight === 0, 8000);
  // The page logs a save that got no reply: that is what these tests do on purpose.
  const dropNoReplyErrors = from => { for (let i = errors.length - 1; i >= from; i--) if (/took too long/.test(errors[i])) errors.splice(i, 1); };
  const bills = name => page.evaluate(n => ({ screen: state.budgets.filter(b => b.name === n).length, mock: MOCK.db.budgets.filter(b => b.name === n).length }), name);
  const addBill = name => page.evaluate(n => {
    openBudgetForm();
    document.getElementById('inpBudName').value = n;
    document.getElementById('inpBudAmt').value = '12';
    setBudFormType(true);
    submitBudgetForm();
  }, name);
  const billSends = name => calls(page, 'saveBudgetItem').then(l => l.filter(p => p.name === name));

  await step('a new bill whose first try gets no reply is sent again with the same clientId: one bill, on screen and in the sheet', async () => {
    const from = errors.length;
    await page.evaluate(() => { MOCK.nextLatencies = [5000]; });   // the first try did its work, but the reply never comes
    await addBill('Gym one');
    await idle();
    const sent = await billSends('Gym one');
    assert.strictEqual(sent.length, 2, 'sent ' + sent.length + ' times');
    assert.ok(sent[0].clientId && sent[0].clientId === sent[1].clientId, 'not the same clientId: ' + JSON.stringify(sent.map(p => p.clientId)));
    assert.deepStrictEqual(await bills('Gym one'), { screen: 1, mock: 1 });
    assert.ok(!/No reply|Couldn't save/.test(await page.textContent('#toast')), 'a toast said it failed');
    dropNoReplyErrors(from);
  });

  await step('a new bill held by Google (runs after the page gave up and the second try saved it) is still one bill', async () => {
    const from = errors.length;
    await page.evaluate(() => { MOCK.runLateNext = 1; MOCK.runLateMs = 1500; });
    await addBill('Gym two');
    await idle();
    assert.deepStrictEqual(await bills('Gym two'), { screen: 1, mock: 1 }, 'before the held one runs');
    await settles(page, () => MOCK.calls.some(c => c.late && c.lateRan), 5000);   // the held first try has now run
    await page.evaluate(() => forceSyncSheet());
    await idle();
    assert.deepStrictEqual(await bills('Gym two'), { screen: 1, mock: 1 }, 'the held request added a second bill');
    dropNoReplyErrors(from);
  });

  await step('both tries get no reply: the pending bill goes, the toast says it may still have saved, and the sheet is read again later', async () => {
    const from = errors.length;
    await page.evaluate(() => { MOCK.nextLatencies = [5000, 5000]; });
    const reads = await sheetReads(page);
    await addBill('Gym three');
    await toastSays(page, /No reply from your sheet - the bill may still have saved\. Showing the latest\./, 6000);
    assert.strictEqual((await billSends('Gym three')).length, 2, 'two tries');
    // Read now (the sheet has it, as the first try did its work), and once more LATE_LANDING_MS later.
    await idle();
    await page.waitForFunction(([n]) => MOCK.calls.filter(c => c.action === 'getCachedSheetState').length >= n + 2, [reads], { timeout: 4000 })
      .catch(() => { throw new Error('no second read after the wait: ' + reads); });
    assert.ok((await sheetReads(page)) >= reads + 2);
    await idle();
    assert.deepStrictEqual(await bills('Gym three'), { screen: 1, mock: 1 }, 'the sheet has it, so the late read shows it');
    dropNoReplyErrors(from);
  });

  await step('a second try that is turned down still says the bill may have saved (the first try may have run)', async () => {
    const from = errors.length;
    await page.evaluate(() => { closeToast(); MOCK.nextLatencies = [5000]; });
    await addBill('Gym four');
    await settles(page, () => MOCK.calls.filter(c => c.action === 'saveBudgetItem' && c.payload.name === 'Gym four').length === 1, 3000);
    await page.evaluate(() => { MOCK.failNext = 1; });   // the second try is turned down
    await toastSays(page, /No reply from your sheet - the bill may still have saved/, 6000);
    await idle();
    assert.ok(!/Couldn't save/.test(await page.textContent('#toast')));
    await resetFailures(page);
    dropNoReplyErrors(from);
    for (let i = errors.length - 1; i >= from; i--) if (/Mock server failure/.test(errors[i])) errors.splice(i, 1);
  });

  await step('an edit of an existing bill is not sent twice: its own check already stops a repeat', async () => {
    const from = errors.length;
    await page.evaluate(() => closeToast());   // the last step's message
    await page.evaluate(() => { MOCK.nextLatencies = [5000]; openBudgetFormForRow(4); document.getElementById('inpBudName').value = 'Mortgage renamed'; submitBudgetForm(); });
    await toastSays(page, /No reply from your sheet - the bill may still have saved/, 6000);
    await idle();
    assert.strictEqual((await billSends('Mortgage renamed')).length, 1, 'an edit was sent again');
    dropNoReplyErrors(from);
  });

  await step('Undo of a deleted owed Nationwide row, offline: it shows ticked meanwhile, and is saved ticked once back online', async () => {
    await page.evaluate(() => { MOCK.db.checking.push({ row: 9, desc: 'kim Pizza', amount: -12, need: true }); forceSyncSheet(); });
    await idle();
    assert.ok(await page.evaluate(() => state.checking.some(r => r.desc === 'kim Pizza' && r.need)), 'no owed row to start from');
    await ctx.setOffline(true);
    const shown = await page.evaluate(() => {
      const item = state.checking.find(r => r.desc === 'kim Pizza');
      undoDeleteTx({ acct: 'checking', desc: item.desc, amount: item.amount, need: !!item.need }, activeMonth);
      const back = state.checking.filter(r => r.desc === 'kim Pizza' && r.pending);
      return back.map(r => r.need);
    });
    assert.deepStrictEqual(shown, [true], 'the pending row does not show the tick');
    const queued = await page.evaluate(() => JSON.parse(localStorage.getItem('pf_outbox') || '[]').map(x => x.payload.need));
    assert.deepStrictEqual(queued, [true], 'the queued Undo lost its tick');
    await ctx.setOffline(false);
    await page.evaluate(() => { MOCK.db.checking = MOCK.db.checking.filter(r => r.row !== 9); flushOutbox(); });   // the delete had taken the row
    await settles(page, () => apiInflight === 0 && JSON.parse(localStorage.getItem('pf_outbox') || '[]').length === 0, 8000);
    const saved = await page.evaluate(() => MOCK.db.checking.filter(r => r.desc === 'kim Pizza').map(r => !!r.need));
    assert.deepStrictEqual(saved, [true], 'the re-added row is not owed in the sheet');
    assert.strictEqual((await calls(page, 'toggleNeedFlag')).length, 0, 'a second save was needed to tick it');
  });

  await resetFailures(page);
});
