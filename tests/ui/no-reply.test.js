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
  // The waits, shortened (the page's own are 15 s, 45 s and 45 s): first try 300 ms, both tries 900 ms, late read 1 s after.
  await page.evaluate(() => { READ_FIRST_TRY_MS = 300; REQUEST_TIMEOUT_MS = 900; LATE_LANDING_MS = 1000; });
  const idle = () => settles(page, () => apiInflight === 0, 8000);
  // Each step starts with no late read waiting from the one before.
  const fresh = () => page.evaluate(() => { clearTimeout(lateReadTimer); lateReadTimer = null; closeToast(); });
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
    await fresh();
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
    await fresh();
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
    await fresh();
    const from = errors.length;
    // Google holds both tries: neither has done its work when the page gives up, the first runs soon after.
    // (late read 2 s after giving up, so well after both held runs, at about 1.4 s and 1.7 s)
    await page.evaluate(() => { MOCK.runLateNext = 2; MOCK.runLateMs = 1400; LATE_LANDING_MS = 2000; });
    const reads = await sheetReads(page);
    await addBill('Gym three');
    await toastSays(page, /No reply from your sheet, so the bill may still have saved. Showing the latest./, 6000);
    assert.strictEqual((await billSends('Gym three')).length, 2, 'two tries');
    assert.strictEqual(await page.evaluate(() => state.budgets.filter(b => b.pending).length), 0, 'the pending bill is still shown');
    // The read straight away finds nothing (nothing has run yet); the late one finds the bill.
    await page.waitForFunction(n => MOCK.calls.filter(c => c.action === 'getCachedSheetState' && c.end).length > n && apiInflight === 0, reads, { timeout: 4000 });
    assert.deepStrictEqual(await bills('Gym three'), { screen: 0, mock: 0 }, 'after the first read');
    await page.waitForFunction(n => MOCK.calls.filter(c => c.action === 'getCachedSheetState' && c.end).length > n + 1 && apiInflight === 0, reads, { timeout: 8000 });
    assert.deepStrictEqual(await bills('Gym three'), { screen: 1, mock: 1 }, 'after the late read');
    await page.evaluate(() => { LATE_LANDING_MS = 1000; });
    await settles(page, () => MOCK.calls.filter(c => c.late).every(c => c.lateRan), 4000);
    assert.deepStrictEqual(await bills('Gym three'), { screen: 1, mock: 1 }, 'the second held try added another');
    dropNoReplyErrors(from);
  });

  await step('a second try that is turned down still says the bill may have saved (the first try may have run)', async () => {
    await fresh();
    const from = errors.length;
    // The first try is held (it neither runs nor takes the failure), so the second is the one turned down.
    await page.evaluate(() => { MOCK.runLateNext = 1; MOCK.runLateMs = 1200; MOCK.failNext = 1; });
    await addBill('Gym four');
    await toastSays(page, /No reply from your sheet, so the bill may still have saved/, 6000);
    await idle();
    assert.ok(!/Couldn't save/.test(await page.textContent('#toast')));
    await settles(page, () => MOCK.calls.filter(c => c.late).every(c => c.lateRan), 4000);   // the held first try has run: nothing is left to land in a later step
    await fresh();
    await idle();
    await resetFailures(page);
    dropNoReplyErrors(from);
    for (let i = errors.length - 1; i >= from; i--) if (/Mock server failure/.test(errors[i])) errors.splice(i, 1);
  });

  await step('a new bill with no connection at all (nothing was sent) says it could not save, and does no late read', async () => {
    await fresh();
    const from = errors.length;
    await page.evaluate(() => { MOCK.dropNext = 1; });
    await addBill('Gym five');
    await toastSays(page, /^Couldn't save the bill. Refreshing from your sheet./, 4000);
    await idle();
    const reads = await sheetReads(page);
    assert.strictEqual(await page.evaluate(() => lateReadTimer), null, 'a late read is waiting');
    await page.waitForTimeout(1400);   // kept on purpose (nothing must happen): longer than the late wait
    assert.strictEqual(await sheetReads(page), reads, 'a late read happened');
    await resetFailures(page);
    for (let i = errors.length - 1; i >= from; i--) if (/Failed to fetch/.test(errors[i])) errors.splice(i, 1);
  });

  await step('the late read is for the month of the save: not done if you have gone to another month meanwhile', async () => {
    await fresh();
    const from = errors.length;
    await page.evaluate(() => { MOCK.nextLatencies = [5000, 5000]; });
    await addBill('Gym six');
    await page.evaluate(m => switchMonth(m), await page.evaluate(() => MOCK.MONTH2));   // before the save has given up
    await toastSays(page, /No reply from your sheet, so the bill may still have saved/, 6000);
    await idle();
    const reads = await sheetReads(page);
    await page.waitForTimeout(1400);   // kept on purpose (nothing must happen): longer than the late wait
    assert.strictEqual(await sheetReads(page), reads, 'the month that is on screen was read for a save to another month');
    await page.evaluate(m => switchMonth(m), await page.evaluate(() => MOCK.MONTH));
    await idle();
    dropNoReplyErrors(from);
  });

  await step('an edit of an existing bill is not sent twice: its own check already stops a repeat', async () => {
    await fresh();
    const from = errors.length;
    await page.evaluate(() => closeToast());   // the last step's message
    await page.evaluate(() => { MOCK.nextLatencies = [5000]; openBudgetFormForRow(4); document.getElementById('inpBudName').value = 'Mortgage renamed'; submitBudgetForm(); });
    await toastSays(page, /No reply from your sheet, so the bill may still have saved/, 6000);
    await idle();
    assert.strictEqual((await billSends('Mortgage renamed')).length, 1, 'an edit was sent again');
    dropNoReplyErrors(from);
  });

  await step('Undo of a deleted owed Nationwide row, offline: it shows ticked meanwhile, and is saved ticked once back online', async () => {
    await fresh();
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
