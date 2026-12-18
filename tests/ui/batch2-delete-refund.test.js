// Screen tests, real Chrome: batch 2 on the Edit sheet. Delete a split spend with all its parts (and Undo), the
// "Amount went up / down" card (Add half / Take off half, before and after a payback), and the Refund sheet.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/batch2-delete-refund.test.js   (or: node tests/run-all.js screens)
// SHOTS=<folder> saves screenshots of each scene at 411 and 344.
const assert = require('assert');
const fs = require('fs');
const { uiSuite, calls, sendsAndSettles, toastSays, toastParts, lineCounts, visible } = require('../lib/ui');

const SHOTS = process.env.SHOTS;
const phone = w => ({ viewport: { width: w, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });

uiSuite(async ({ open, step: step0, errors, dropExpectedSyncErrors }) => {
  // FULL=1 prints a failed step's whole message (the step counter keeps four lines).
  const step = (name, fn) => step0(name, async () => { try { await fn(); } catch (e) { if (process.env.FULL) console.log('\n#### ' + name + '\n' + e.message); throw e; } });
  const { page, ctx } = await open(phone(411));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const shot = async name => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize().width}.png` }); };

  // ---- helpers ----
  const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
  const sync = async () => { await page.evaluate(() => forceSyncSheet()); await page.waitForTimeout(30); await idle(); };
  // A spend with its shares, saved through the pretend backend like the page's own Save (so the rows carry save times).
  const seed = async (desc, amount, { splits = [], marcusShare = 0, acct = 'amex' } = {}) => {
    await page.evaluate(([desc, amount, splits, marcusShare, acct]) => apiCall('addTransactionBundle', {
      sheetName: activeMonth, merchant: desc, grossAmount: amount, isRefund: false, account: acct, splits, marcusShare, markNeed: true, clientId: newClientId()
    }), [desc, amount, splits, marcusShare, acct]);
    await sync();
  };
  // Changes a Nationwide row in the pretend sheet by hand (paid back, part paid), as another device would.
  const setRow = async (desc, change) => { await page.evaluate(([d, c]) => Object.assign(MOCK.db.checking.find(r => r.desc === d), c), [desc, change]); await sync(); };
  const row = (acct, desc) => page.evaluate(([a, d]) => { const r = state[a].find(x => x.desc === d && !x.pending); return r ? { row: r.row, amount: r.amount, need: !!r.need, ts: r.clientTs, desc: r.desc } : null; }, [acct, desc]);
  const rowsOf = () => page.evaluate(() => ['checking', 'amex', 'barclays', 'marcus'].flatMap(a => state[a].filter(r => !r.pending && !/^start$/i.test(r.desc)).map(r => [a, r.desc, r.amount, !!r.need, r.clientTs].join('|'))).sort());
  const openEdit = (acct, desc) => page.evaluate(([a, d]) => { const r = state[a].find(x => x.desc === d && !x.pending); openEditTxModal(a, r.row, r.desc, r.amount); document.activeElement.blur(); }, [acct, desc]);
  const closeAll = () => page.evaluate(() => { while (closeTopSheet()); });
  const toast = () => toastParts(page);
  const dismissToast = () => page.evaluate(() => closeToast());
  const sheetShown = id => page.evaluate(i => !document.getElementById(i).classList.contains('hidden'), id);
  const text = sel => page.evaluate(s => { const el = document.querySelector(s); return el && el.getClientRects().length ? el.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
  const typeAmount = async v => { await page.fill('#editTxAmt', v); await page.dispatchEvent('#editTxAmt', 'input'); };
  const card = () => page.evaluate(() => {
    const g = id => document.getElementById(id), shown = !g('halfCard').classList.contains('hidden');
    return !shown ? null : { head: g('halfHead').textContent, l1: g('halfLine1').textContent, l2: g('halfLine2').classList.contains('hidden') ? '' : g('halfLine2').textContent, button: g('btnHalf').textContent };
  });
  const whoRow = () => page.evaluate(() => ({ main: whoMain.textContent, sub: whoSub.textContent, right: whoRight.textContent.trim(), note: whoNote.classList.contains('hidden') ? '' : whoNote.textContent }));
  const nowRows = () => page.evaluate(() => state.checking.filter(r => !r.pending && !/^(start|paycheck)$/i.test(r.desc)).map(r => [r.desc, r.amount, !!r.need]));
  const saveEdit = (action) => sendsAndSettles(page, action, () => page.click('#btnSaveEditTx'));
  const kimHalf = (amount, share) => ({ splits: [{ person: 'kim', amount: share === undefined ? amount / 2 : share, need: true }] });

  // ===================== Delete =====================
  await step('Delete, nothing paid: one tap removes the spend and Kim\'s share (deleteSpend, shares cleared), no question, toast says so', async () => {
    await seed('Waitrose A', 74.6, kimHalf(74.6, 32.3));
    const spend = await row('amex', 'Waitrose A'), share = await row('checking', 'kim Waitrose A');
    await openEdit('amex', 'Waitrose A');
    await shot('p6-before');
    const p = await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.deepStrictEqual(p, { sheetName: 'Test Payday 2026', acct: 'amex', row: spend.row, expect: { desc: 'Waitrose A', amount: -74.6 },
      shares: [{ acct: 'checking', row: share.row, expect: { desc: 'kim Waitrose A', amount: 32.3, need: true }, how: 'clear' }] });
    assert.strictEqual(await sheetShown('deleteAskModal'), false, 'asked although nothing was paid');
    assert.deepStrictEqual([await row('amex', 'Waitrose A'), await row('checking', 'kim Waitrose A')], [null, null]);
    assert.deepStrictEqual(await toast(), ["Deleted Waitrose A and Kim's share", 'Undo']);
    await shot('p6-after');
  });

  await step('Undo brings both rows back with the save times they had (restoreSpend: spend, cleared rows with their gaps, keepTs)', async () => {
    // Deleted just above: put it back by hand first to read the times it had (the seed's rows are gone), so seed a twin.
    await dismissToast();
    await seed('Waitrose B', 74.6, kimHalf(74.6, 32.3));
    const before = await rowsOf(), spend = await row('amex', 'Waitrose B');
    await openEdit('amex', 'Waitrose B');
    await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.ok((await rowsOf()).length === before.length - 2);
    const p = await sendsAndSettles(page, 'restoreSpend', () => page.click('#toastAction'));
    assert.deepStrictEqual(Object.keys(p).sort(), ['clientId', 'keepTs', 'restore', 'rows', 'sheetName', 'spend', 'untrim']);
    assert.deepStrictEqual([p.sheetName, p.keepTs, p.spend, p.rows, p.untrim, !!p.clientId],
      ['Test Payday 2026', spend.ts, { acct: 'amex', desc: 'Waitrose B', amount: -74.6 }, [{ acct: 'checking', desc: 'kim Waitrose B', amount: 32.3, need: true, tsBack: 3 }], [], true]);
    assert.deepStrictEqual(await rowsOf(), before, 'rows or save times differ after Undo');
  });

  await step('Delete, share paid back: asks first (Cancel leaves everything), Delete anyway keeps her paid row (sent as "keep", for the server to check)', async () => {
    await dismissToast();
    await seed('Waitrose C', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose C', { need: false });
    const spend = await row('amex', 'Waitrose C'), paidShare = await row('checking', 'kim Waitrose C');
    await openEdit('amex', 'Waitrose C');
    const sent = (await calls(page, 'deleteSpend')).length;
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    assert.strictEqual(await sheetShown('deleteAskModal'), true);
    assert.strictEqual(await text('#deleteAskTitle'), 'Delete Waitrose C?');
    assert.strictEqual(await text('#deleteAskText'), "Kim has paid this back. Delete anyway? Kim's payback stays in Paid back.");
    await shot('p6-ask');
    await page.click('#deleteAskModal [data-action="closeDeleteAsk"]');
    assert.deepStrictEqual([await sheetShown('deleteAskModal'), await sheetShown('editTxModal'), (await calls(page, 'deleteSpend')).length], [false, true, sent], 'Cancel should leave the Edit sheet open and send nothing');
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    const p = await sendsAndSettles(page, 'deleteSpend', () => page.click('#btnDeleteAnyway'));
    assert.deepStrictEqual(p, { sheetName: 'Test Payday 2026', acct: 'amex', row: spend.row, expect: { desc: 'Waitrose C', amount: -74.6 },
      shares: [{ acct: 'checking', row: paidShare.row, expect: { desc: 'kim Waitrose C', amount: 32.3, need: false }, how: 'keep' }] });
    assert.strictEqual(await row('amex', 'Waitrose C'), null);
    assert.strictEqual((await row('checking', 'kim Waitrose C')).need, false, 'her paid row must stay, still paid');
    assert.deepStrictEqual(await toast(), ['Deleted Waitrose C', 'Undo']);
  });

  await step('Delete, share part paid: asks, then trims her row to what arrived (how: trim); Undo puts the part-payment words back (untrim)', async () => {
    await dismissToast();
    await seed('Waitrose D', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose D', { desc: 'kim Waitrose D (paid 20.00)' });
    const before = await rowsOf(), share = await row('checking', 'kim Waitrose D (paid 20.00)'), spend = await row('amex', 'Waitrose D');
    await openEdit('amex', 'Waitrose D');
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    assert.strictEqual(await text('#deleteAskText'), "Kim has paid part of this back. Delete anyway? Kim's payback stays in Paid back.");
    const p = await sendsAndSettles(page, 'deleteSpend', () => page.click('#btnDeleteAnyway'));
    assert.deepStrictEqual(p.shares, [{ acct: 'checking', row: share.row, expect: { desc: 'kim Waitrose D (paid 20.00)', amount: 32.3, need: true }, how: 'trim' }]);
    assert.deepStrictEqual(await row('checking', 'kim Waitrose D'), { row: share.row, amount: 20, need: false, ts: share.ts, desc: 'kim Waitrose D' });
    const u = await sendsAndSettles(page, 'restoreSpend', () => page.click('#toastAction'));
    assert.deepStrictEqual([u.keepTs, u.rows, u.untrim], [spend.ts, [], [{ row: share.row, expect: { desc: 'kim Waitrose D', amount: 20, need: false }, back: { desc: 'kim Waitrose D (paid 20.00)', amount: 32.3 } }]]);
    assert.deepStrictEqual(await rowsOf(), before);
  });

  await step('Delete, From Marcus (spend + Marcus row + savings row + Kim): all four go together, "and 2 shares"; Undo restores the gaps 1, 2, 3', async () => {
    await dismissToast();
    await seed('Dentist', 50, { splits: [{ person: 'kim', amount: 10, need: true }], marcusShare: 20 });
    const before = await rowsOf();
    const m = await row('marcus', 'Dentist'), s = await row('checking', 'savings Dentist'), k = await row('checking', 'kim Dentist');
    await openEdit('amex', 'Dentist');
    const p = await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.deepStrictEqual(p.shares, [
      { acct: 'marcus', row: m.row, expect: { desc: 'Dentist', amount: -20, need: false }, how: 'clear' },
      { acct: 'checking', row: s.row, expect: { desc: 'savings Dentist', amount: 20, need: true }, how: 'clear' },
      { acct: 'checking', row: k.row, expect: { desc: 'kim Dentist', amount: 10, need: true }, how: 'clear' }]);
    assert.strictEqual((await rowsOf()).length, before.length - 4);
    assert.deepStrictEqual(await toast(), ['Deleted Dentist and 2 shares', 'Undo']);
    const u = await sendsAndSettles(page, 'restoreSpend', () => page.click('#toastAction'));
    assert.deepStrictEqual(u.rows.map(r => [r.acct, r.desc, r.amount, r.need, r.tsBack]),
      [['marcus', 'Dentist', -20, false, 1], ['checking', 'savings Dentist', 20, true, 2], ['checking', 'kim Dentist', 10, true, 3]]);
    assert.deepStrictEqual(await rowsOf(), before, 'rows or save times differ after Undo');
  });

  await step('Delete of an unsplit spend is the old one-row delete (deleteTransactionRow), toast as before', async () => {
    await dismissToast();
    await seed('Plain spend', 12);
    await openEdit('amex', 'Plain spend');
    const before = (await calls(page, 'deleteSpend')).length;
    await sendsAndSettles(page, 'deleteTransactionRow', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.strictEqual((await calls(page, 'deleteSpend')).length, before);
    assert.deepStrictEqual(await toast(), ['Deleted "Plain spend"', 'Undo']);
  });

  await step('Delete refused by the server (STALE: her row changed on another device): nothing is lost, rows come back, a message says why', async () => {
    await dismissToast();
    await seed('Waitrose E', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose E');
    await page.evaluate(() => { MOCK.db.checking.find(r => r.desc === 'kim Waitrose E').need = false; });   // not re-read by the page
    await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    await toastSays(page, /changed on another device/);
    await sync();
    assert.ok(await row('amex', 'Waitrose E') && await row('checking', 'kim Waitrose E'), 'rows are gone although the server refused');
    for (let i = errors.length - 1; i >= 0; i--) if (/the deletion error: .*changed on another device/s.test(errors[i])) errors.splice(i, 1);   // the page logs a refused save
    await dismissToast();
  });

  await step('Delete when another device added a share meanwhile: the server refuses (STALE), nothing is lost, the new share shows after the refresh', async () => {
    await seed('Waitrose V', 74.6, kimHalf(74.6, 32.3));
    const spend = await row('amex', 'Waitrose V'), share = await row('checking', 'kim Waitrose V');
    await openEdit('amex', 'Waitrose V');
    // the other device: Lee's share added to the same spend (this page has not read it)
    await page.evaluate(([row, shareRow]) => apiCall('editSpendSplit', { sheetName: activeMonth, oldAcct: 'amex', newAcct: 'amex', row, newDesc: 'Waitrose V', newAmount: -74.6, expect: { desc: 'Waitrose V', amount: -74.6 },
      oldShares: [{ acct: 'checking', row: shareRow, expect: { desc: 'kim Waitrose V', amount: 32.3, need: true } }], splits: [{ person: 'kim', amount: 32.3, need: true }, { person: 'lee', amount: 5, need: true }], marcusShare: 0, markNeed: true }),
    [spend.row, share.row]);
    await page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
    await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    await toastSays(page, /changed on another device/);
    await page.waitForFunction(() => state.checking.some(r => r.desc === 'lee Waitrose V'), null, { timeout: 10000 });   // the page's own refresh after the refusal, not a sync of ours
    assert.ok(await row('amex', 'Waitrose V') && await row('checking', 'kim Waitrose V') && await row('checking', 'lee Waitrose V'), 'a row was lost although the server refused');
    for (let i = errors.length - 1; i >= 0; i--) if (/the deletion error: .*changed on another device/s.test(errors[i])) errors.splice(i, 1);
    await dismissToast();
  });

  await step('the question and the toast mention extra / refund lines only while they are still owed, for any person, and also when no share stays', async () => {
    await dismissToast();
    await seed('Dinner X', 60, { splits: [{ person: 'kim', amount: 20, need: true }, { person: 'lee', amount: 10, need: true }] });
    await setRow('kim Dinner X', { need: false });
    await page.evaluate(() => { MOCK.db.checking.push({ row: 150, desc: 'kim Dinner X extra', amount: 2, need: false }); });   // an extra line already paid back: not "in Owed"
    await sync();
    await openEdit('amex', 'Dinner X');
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    assert.strictEqual(await text('#deleteAskText'), "Kim has paid this back. Delete anyway? Kim's payback stays in Paid back.");
    await page.click('#deleteAskModal [data-action="closeDeleteAsk"]');
    await closeAll();
    await page.evaluate(() => { MOCK.db.checking.push({ row: 151, desc: 'lee Dinner X extra', amount: 3, need: true }); });   // another person's, still owed
    await sync();
    await openEdit('amex', 'Dinner X');
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    assert.strictEqual(await text('#deleteAskText'), "Kim has paid this back. Delete anyway? Kim's payback stays in Paid back. Its extra and refund lines stay in Owed.");
    await page.click('#deleteAskModal [data-action="closeDeleteAsk"]');
    await closeAll();
    await seed('Dinner Y', 60, kimHalf(60, 20));
    await page.evaluate(() => { MOCK.db.checking.push({ row: 152, desc: 'kim Dinner Y extra', amount: 2, need: true }); });
    await sync();
    await openEdit('amex', 'Dinner Y');
    await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.deepStrictEqual(await toast(), ["Deleted Dinner Y and Kim's share. Its extra and refund lines stay in Owed", 'Undo']);
    await dismissToast();
  });

  await step('Delete with a typed part payment above her share ("(paid 50)"): trimmed to her whole share, and Undo writes the words back as "(paid 50.00)"', async () => {
    await seed('Waitrose W', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose W', { desc: 'kim Waitrose W (paid 50)' });
    const share = await row('checking', 'kim Waitrose W (paid 50)');
    await openEdit('amex', 'Waitrose W');
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    assert.strictEqual(await text('#deleteAskText'), "Kim has paid part of this back. Delete anyway? Kim's payback stays in Paid back.");
    const p = await sendsAndSettles(page, 'deleteSpend', () => page.click('#btnDeleteAnyway'));
    assert.deepStrictEqual(p.shares, [{ acct: 'checking', row: share.row, expect: { desc: 'kim Waitrose W (paid 50)', amount: 32.3, need: true }, how: 'trim' }]);
    const trimmed = await row('checking', 'kim Waitrose W');
    assert.deepStrictEqual([trimmed.amount, trimmed.need], [32.3, false], 'trimmed to more than her share');
    const u = await sendsAndSettles(page, 'restoreSpend', () => page.click('#toastAction'));
    assert.deepStrictEqual(u.untrim, [{ row: share.row, expect: { desc: 'kim Waitrose W', amount: 32.3, need: false }, back: { desc: 'kim Waitrose W (paid 50)', amount: 32.3 } }]);
    const back = await row('checking', 'kim Waitrose W (paid 50.00)');
    assert.deepStrictEqual([back && back.amount, back && back.need], [32.3, true]);
  });

  await step('Undo of a delete with a part-paid share: her row shows as saving (not in Owed to tick or pay) until saved; a refused restore puts it back trimmed and says the spend stays deleted', async () => {
    await dismissToast();
    await seed('Waitrose D2', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose D2', { desc: 'kim Waitrose D2 (paid 20.00)' });
    const from = errors.length;
    await openEdit('amex', 'Waitrose D2');
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    await sendsAndSettles(page, 'deleteSpend', () => page.click('#btnDeleteAnyway'));
    await page.evaluate(() => { MOCK.failNext = 1; MOCK.nextLatencies = [800]; });
    await page.click('#toastAction');
    const during = await page.evaluate(() => {
      const r = state.checking.find(x => x.desc === 'kim Waitrose D2 (paid 20.00)');
      return { pending: !!r.pending, need: r.need, saved: owedLines(state).some(g => g.lines.some(l => /Waitrose D2/.test(l.desc))), shown: owedGroupsNow().some(g => g.lines.some(l => /Waitrose D2/.test(l.desc) && typeof l.row === 'string')) };
    });
    assert.deepStrictEqual(during, { pending: true, need: true, saved: false, shown: true }, 'the untrimmed row looks saved while the restore waits');
    await toastSays(page, /Couldn't send Waitrose D2.*The spend stays deleted/s, 10000);
    await page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
    await page.waitForFunction(() => state.checking.some(x => x.desc === 'kim Waitrose D2' && !x.pending), null, { timeout: 10000 });   // the page's own refresh after the refusal, not a sync of ours
    const now = await page.evaluate(() => { const r = state.checking.find(x => /^kim Waitrose D2/.test(x.desc) && !x.pending); return r && { desc: r.desc, amount: r.amount, need: !!r.need }; });
    assert.deepStrictEqual(now, { desc: 'kim Waitrose D2', amount: 20, need: false }, 'her row is not back as the sheet has it');
    assert.strictEqual(await row('amex', 'Waitrose D2'), null);
    await page.evaluate(() => loadOutbox().forEach(x => removeSetAside(x.id)));   // Remove, as the toast offers
    await sync();
    dropExpectedSyncErrors(from);
    await dismissToast();
  });

  // ===================== Add half / Take off half =====================
  await step('before a payback: the amount goes up, Kim\'s share stays; the card offers half; not tapped Save keeps £32.30', async () => {
    await seed('Waitrose F', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose F');
    assert.strictEqual(await card(), null, 'the card shows with no change');
    await typeAmount('79.60');
    assert.deepStrictEqual(await card(), { head: 'Amount went up £5.00', l1: "Kim's share stays £32.30", l2: '', button: 'Add half +£2.50' });
    assert.strictEqual((await whoRow()).sub, 'Kim owes £32.30');
    await shot('p2-up');
    const spend = await row('amex', 'Waitrose F'), share = await row('checking', 'kim Waitrose F');
    const p = await saveEdit('editSpendSplit');
    assert.deepStrictEqual([p.newAmount, p.splits, p.marcusShare, p.keepShares, p.markNeed], [-79.6, [{ person: 'kim', amount: 32.3, need: true }], 0, undefined, true]);
    assert.deepStrictEqual(p.oldShares, [{ acct: 'checking', row: share.row, expect: { desc: 'kim Waitrose F', amount: 32.3, need: true } }]);
    assert.strictEqual((await row('checking', 'kim Waitrose F')).amount, 32.3);
    assert.ok(spend);
  });

  await step('tap Add half: her share becomes £34.80 (the line under the row says so); tapping again takes it back; re-typing keeps the tap', async () => {
    await seed('Waitrose G', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose G');
    await typeAmount('79.60');
    await page.click('#btnHalf');
    assert.deepStrictEqual(await card(), { head: 'Amount went up £5.00', l1: "Kim's share becomes £34.80", l2: '', button: 'Added +£2.50 · Undo' });
    const w = await whoRow();
    assert.strictEqual(w.sub, 'Kim owes £34.80');
    assert.ok(/Kim's share £34\.80/.test(w.note), w.note);
    await page.click('#btnHalf');
    assert.strictEqual((await card()).button, 'Add half +£2.50');
    await page.click('#btnHalf');
    await typeAmount('84.60');   // up £10: half £5.00, from the saved amount
    assert.deepStrictEqual(await card(), { head: 'Amount went up £10.00', l1: "Kim's share becomes £37.30", l2: '', button: 'Added +£5.00 · Undo' });
    await typeAmount('79.60');
    const p = await saveEdit('editSpendSplit');
    assert.deepStrictEqual(p.splits, [{ person: 'kim', amount: 34.8, need: true }]);
    assert.strictEqual((await row('checking', 'kim Waitrose G')).amount, 34.8);
  });

  await step('the amount goes down: "Take off half −£2.00" makes the share £30.30', async () => {
    await seed('Waitrose H', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose H');
    await typeAmount('70.60');
    assert.deepStrictEqual(await card(), { head: 'Amount went down £4.00', l1: "Kim's share stays £32.30", l2: '', button: 'Take off half −£2.00' });
    await page.click('#btnHalf');
    assert.strictEqual((await card()).button, 'Added −£2.00 · Undo');
    const p = await saveEdit('editSpendSplit');
    assert.deepStrictEqual([p.newAmount, p.splits], [-70.6, [{ person: 'kim', amount: 30.3, need: true }]]);
  });

  await step('a plain Half: the amount goes up, her share stays £30.00 unless tapped', async () => {
    await seed('Waitrose I', 60, kimHalf(60));
    await openEdit('amex', 'Waitrose I');
    assert.strictEqual((await whoRow()).main, 'Half with Kim');
    await typeAmount('65');
    assert.strictEqual((await card()).l1, "Kim's share stays £30.00");
    const p = await saveEdit('editSpendSplit');
    assert.deepStrictEqual(p.splits, [{ person: 'kim', amount: 30, need: true }]);
  });

  await step('the card stays away: nothing changed, two people, Just me, who\'s paying changed, money in', async () => {
    await seed('Waitrose J', 60, { splits: [{ person: 'kim', amount: 10, need: true }, { person: 'lee', amount: 10, need: true }] });
    await openEdit('amex', 'Waitrose J');
    await typeAmount('70');
    assert.strictEqual(await card(), null, 'two people');
    await closeAll();
    await seed('Solo', 20);
    await openEdit('amex', 'Solo');
    await typeAmount('25');
    assert.strictEqual(await card(), null, 'no share');
    await closeAll();
    await openEdit('amex', 'Waitrose I');
    await typeAmount('70');
    assert.ok(await card());
    await page.click('#whoRow');
    await page.click('#whoListRows [data-arg="all"]');
    assert.strictEqual(await card(), null, 'who\'s paying was changed, so the share follows that, not this card');
    await closeAll();
  });

  await step('money in with a share (a refund passed on): no card when the amount changes (a refund\'s change is a new Refund)', async () => {
    await page.evaluate(() => apiCall('addTransactionBundle', { sheetName: activeMonth, merchant: 'Refund Dress', grossAmount: 20, isRefund: true, account: 'amex', splits: [{ person: 'kim', amount: 5, need: true }], marcusShare: 0, markNeed: true, clientId: newClientId() }));
    await sync();
    assert.ok(await row('checking', 'kim Refund Dress'), 'the seed has no share');
    await openEdit('amex', 'Refund Dress');
    await typeAmount('25');
    assert.strictEqual(await card(), null, 'the card shows on money in');
    await closeAll();
  });

  await step('the amount falls below her share: her share is held at the new amount (never more than the spend), and the card says so', async () => {
    await seed('Waitrose U', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose U');
    await typeAmount('10');
    assert.deepStrictEqual(await card(), { head: 'Amount went down £64.60', l1: "Kim's share becomes £10.00", l2: '', button: 'Take off half −£32.30' });
    assert.strictEqual((await whoRow()).sub, 'Kim owes £10.00');
    const p = await saveEdit('editSpendSplit');
    assert.deepStrictEqual([p.newAmount, p.splits], [-10, [{ person: 'kim', amount: 10, need: true }]]);
    assert.strictEqual((await row('checking', 'kim Waitrose U')).amount, 10);
  });

  await step('after she paid in full: the card adds a line; Save sends editSpendLines (shares kept, one "extra" line), her paid row untouched', async () => {
    await seed('Waitrose K', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose K', { need: false });
    await openEdit('amex', 'Waitrose K');
    assert.deepStrictEqual(await whoRow(), { main: 'Split with others', sub: '', right: 'Paid back', note: "Kim's share has been paid back. To change who's paying, untick it under Paid back in Owed first." });
    await typeAmount('79.60');
    assert.strictEqual((await whoRow()).note, '', 'the card says it; the note goes');
    assert.deepStrictEqual(await card(), { head: 'Amount went up £5.00', l1: "Kim's £32.30 is paid back", l2: 'Adds a new line in Owed: Waitrose K extra', button: 'Add half +£2.50' });
    await shot('p3-up');
    // not tapped: today's keep-shares edit, no lines
    const rowsBefore = await nowRows();
    await page.click('#btnHalf');
    assert.strictEqual((await card()).button, 'Added +£2.50 · Undo');
    const share = await row('checking', 'kim Waitrose K');
    const p = await saveEdit('editSpendLines');
    assert.strictEqual(p.keepShares, true);
    assert.deepStrictEqual([p.newAmount, p.lines, p.splits, p.marcusShare], [-79.6, [{ person: 'kim', kind: 'extra', amount: 2.5 }], undefined, undefined]);
    assert.deepStrictEqual(p.oldShares, [{ acct: 'checking', row: share.row, expect: { desc: 'kim Waitrose K', amount: 32.3, need: false } }]);
    const after = await nowRows();
    assert.deepStrictEqual(after.filter(r => !rowsBefore.some(b => b[0] === r[0])), [['kim Waitrose K extra', 2.5, true]]);
    assert.deepStrictEqual(await row('checking', 'kim Waitrose K').then(r => [r.amount, r.need]), [32.3, false]);
  });

  await step('after she paid: not tapped, Save is the old edit (no lines); amount down + tap: a "less" line of £2.00', async () => {
    await seed('Waitrose L', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose L', { need: false });
    await openEdit('amex', 'Waitrose L');
    await typeAmount('70.60');
    assert.deepStrictEqual(await card(), { head: 'Amount went down £4.00', l1: "Kim's £32.30 is paid back", l2: 'Adds a new line in Owed: Waitrose L less', button: 'Take off half −£2.00' });
    const before = (await calls(page, 'editSpendLines')).length;
    await page.click('#btnSaveEditTx');
    await page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
    assert.strictEqual((await calls(page, 'editSpendLines')).length, before, 'lines were sent without a tap');
    assert.ok(!(await nowRows()).some(r => /Waitrose L (extra|less)/.test(r[0])));
    await openEdit('amex', 'Waitrose L');
    await typeAmount('66.60');
    await page.click('#btnHalf');
    const p = await saveEdit('editSpendLines');
    assert.deepStrictEqual(p.lines, [{ person: 'kim', kind: 'less', amount: 2 }]);
    assert.deepStrictEqual((await nowRows()).filter(r => r[0] === 'kim Waitrose L less'), [['kim Waitrose L less', -2, true]]);
  });

  await step('part paid: the card says her line is not touched; the extra line is separate; the row says "Part paid back"', async () => {
    await seed('Waitrose M', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose M', { desc: 'kim Waitrose M (paid 20.00)' });
    await openEdit('amex', 'Waitrose M');
    assert.deepStrictEqual(await whoRow(), { main: 'Split with others', sub: '', right: 'Part paid back', note: "Kim has paid part of this back, so who's paying can't be changed." });
    await typeAmount('79.60');
    assert.deepStrictEqual(await card(), { head: 'Amount went up £5.00', l1: "Kim's share stays £32.30", l2: 'A separate line: the £12.30 left is not touched', button: 'Add half +£2.50' });
    await shot('p4-edit');
    await page.click('#btnHalf');
    const p = await saveEdit('editSpendLines');
    assert.deepStrictEqual(p.lines, [{ person: 'kim', kind: 'extra', amount: 2.5 }]);
    assert.deepStrictEqual(p.oldShares.map(o => o.expect), [{ desc: 'kim Waitrose M (paid 20.00)', amount: 32.3, need: true }]);
    assert.ok(await row('checking', 'kim Waitrose M (paid 20.00)'), 'her part-paid row was changed');
  });

  // ===================== Refund =====================
  const refundOpen = async (acct, desc) => { await openEdit(acct, desc); await page.click('#btnEditRefund'); };
  const refundNow = () => page.evaluate(() => ({
    linked: document.getElementById('refundLinked').textContent, label: document.getElementById('lblRefundDesc').textContent.replace(/ dated .*/, ' dated D'),
    desc: document.getElementById('refundDesc').value, card: ACCTS.find(a => document.getElementById('rfx_' + a).getAttribute('aria-pressed') === 'true'),
    whose: ['shared', 'mine', 'theirs'].filter(k => document.getElementById('rfw_' + k).getClientRects().length).map(k => document.getElementById('rfw_' + k).textContent + (document.getElementById('rfw_' + k).getAttribute('aria-checked') === 'true' ? '*' : '')),
    result: document.getElementById('refundResult').textContent, disabled: document.getElementById('btnRefund').disabled
  }));
  await step('Refund button: on this month\'s money-out spends only (not money in, a share, an older month)', async () => {
    await seed('Waitrose N', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose N');
    assert.strictEqual(await visible(page, '#btnEditRefund'), true);
    await shot('p5-edit');
    await closeAll();
    await openEdit('checking', 'kim Waitrose N');
    assert.strictEqual(await visible(page, '#btnEditRefund'), false, 'a share');
    await closeAll();
    await page.evaluate(() => { MOCK.db.amex.push({ row: 60, desc: 'Money in thing', amount: 15 }); });
    await sync();
    await openEdit('amex', 'Money in thing');
    assert.strictEqual(await visible(page, '#btnEditRefund'), false, 'money in');
    await closeAll();
    await page.evaluate(() => { state.availableMonths = ['Newer', activeMonth]; });
    await openEdit('amex', 'Waitrose N');
    assert.strictEqual(await visible(page, '#btnEditRefund'), false, 'an older month');
    await closeAll();
    await sync();
  });

  await step('Refund sheet, Shared: linked line, "Refund <spend>", the same card, result line; Save sends a money-in with half to Kim in Owed', async () => {
    await refundOpen('amex', 'Waitrose N');
    assert.strictEqual(await sheetShown('editTxModal'), false);
    await page.fill('#refundAmt', '6');
    await page.dispatchEvent('#refundAmt', 'input');
    const r = await refundNow();
    assert.ok(/^Linked to Waitrose N · \w{3} \d+ \w{3} · £74\.60 on Amex$/.test(r.linked), r.linked);
    assert.deepStrictEqual([r.label, r.desc, r.card, r.whose, r.disabled], ['Description · dated D', 'Refund Waitrose N', 'amex', ['Shared*', 'Just mine', "Just Kim's"], false]);
    assert.strictEqual(r.result, "Takes £3.00 off Kim's Owed (£29.30 left)");
    await shot('p5-shared');
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnRefund'));
    assert.deepStrictEqual([p.merchant, p.grossAmount, p.isRefund, p.account, p.splits, p.marcusShare, p.markNeed, p.sheetName],
      ['Refund Waitrose N', 6, true, 'amex', [{ person: 'kim', amount: 3, need: true }], 0, true, 'Test Payday 2026']);
    assert.deepStrictEqual([(await row('amex', 'Refund Waitrose N')).amount, (await row('checking', 'kim Refund Waitrose N')).amount], [6, -3]);
    assert.strictEqual(await sheetShown('refundModal'), false);
  });

  await step('over the limit: refused with words before sending (Save dimmed); a second refund sees what is left', async () => {
    await refundOpen('amex', 'Waitrose N');
    await page.fill('#refundAmt', '80');
    await page.dispatchEvent('#refundAmt', 'input');
    let r = await refundNow();
    assert.deepStrictEqual([r.result, r.disabled], ['Only £68.60 of this spend is left to refund.', true]);
    await page.fill('#refundAmt', '68.60');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).disabled, false);
    await page.fill('#refundAmt', '68.61');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).disabled, true);
    await closeAll();
    await seed('Waitrose O', 74.6, kimHalf(74.6, 32.3));
    await refundOpen('amex', 'Waitrose O');
    await page.fill('#refundAmt', '80');
    await page.dispatchEvent('#refundAmt', 'input');
    r = await refundNow();
    assert.deepStrictEqual([r.result, r.disabled], ['That is more than the £74.60 Waitrose O spend', true]);
    await shot('p5-big');
    const sent = (await calls(page, 'addTransactionBundle')).length;
    await page.evaluate(() => submitRefund());
    assert.strictEqual((await calls(page, 'addTransactionBundle')).length, sent, 'a refund over the limit was sent');
    await closeAll();
  });

  await step('Just mine: no share, nothing in Owed (markNeed false); Just Kim\'s: the whole refund to her, refused above her share', async () => {
    await refundOpen('amex', 'Waitrose O');
    await page.fill('#refundAmt', '4');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.click('#rfw_mine');
    assert.strictEqual((await refundNow()).result, '');
    await shot('p5-mine');
    let p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnRefund'));
    assert.deepStrictEqual([p.merchant, p.grossAmount, p.splits, p.markNeed], ['Refund Waitrose O', 4, [], false]);
    assert.strictEqual(await row('checking', 'kim Refund Waitrose O'), null);
    await seed('Waitrose P', 74.6, kimHalf(74.6, 32.3));
    await refundOpen('amex', 'Waitrose P');
    await page.fill('#refundAmt', '40');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.click('#rfw_theirs');
    let r = await refundNow();
    assert.deepStrictEqual([r.result, r.disabled], ["That is more than Kim's £32.30 share", true]);
    await page.fill('#refundAmt', '4');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).result, "Takes £4.00 off Kim's Owed (£28.30 left)");
    p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnRefund'));
    assert.deepStrictEqual([p.splits, p.markNeed], [[{ person: 'kim', amount: 4, need: true }], true]);
    assert.strictEqual((await row('checking', 'kim Refund Waitrose P')).amount, -4);
  });

  await step('a refund of "Just Kim\'s" can\'t be more than what is left of her share after an earlier refund (£32.30 - £4.00), whatever another spend with the same words has for Kim', async () => {
    await seed('Waitrose P', 20, { ...kimHalf(20, 10), acct: 'barclays' });   // a second "Waitrose P" with its own "kim Waitrose P" share: not part of the first one's cap
    assert.strictEqual((await page.evaluate(() => state.checking.filter(x => x.desc === 'kim Waitrose P').length)), 2);
    await refundOpen('amex', 'Waitrose P');
    await page.fill('#refundAmt', '28.40');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.click('#rfw_theirs');
    const r = await refundNow();
    assert.deepStrictEqual([r.result, r.disabled], ["That is more than Kim's £28.30 share", true]);
    await page.fill('#refundAmt', '28.30');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).disabled, false);
    await closeAll();
  });

  await step('a refund put on another card still counts against the spend (£50 on Barclays leaves £24.60 of £74.60)', async () => {
    await seed('Waitrose CC', 74.6);
    await refundOpen('amex', 'Waitrose CC');
    await page.fill('#refundAmt', '50');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.click('#rfx_barclays');
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnRefund'));
    assert.deepStrictEqual([p.merchant, p.account, p.grossAmount], ['Refund Waitrose CC', 'barclays', 50]);
    await refundOpen('amex', 'Waitrose CC');
    await page.fill('#refundAmt', '30');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.deepStrictEqual([(await refundNow()).result, (await refundNow()).disabled], ['Only £24.60 of this spend is left to refund.', true]);
    await page.fill('#refundAmt', '24.60');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).disabled, false);
    await closeAll();
  });

  await step('she had paid it back: the result says "You owe Kim £3.00 (they had paid this back)"', async () => {
    await seed('Waitrose Q', 74.6, kimHalf(74.6, 32.3));
    await setRow('kim Waitrose Q', { need: false });
    await refundOpen('amex', 'Waitrose Q');
    await page.fill('#refundAmt', '6');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).result, 'You owe Kim £3.00 (they had paid this back)');
    await shot('p5-paid');
    await closeAll();
  });

  await step('a spend nobody shares: no "Whose was it?", a plain money-in; Escape closes the sheet', async () => {
    await seed('Solo B', 20);
    await refundOpen('amex', 'Solo B');
    assert.strictEqual(await visible(page, '#refundWhoseBox'), false);
    await page.fill('#refundAmt', '5');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.keyboard.press('Escape');
    assert.strictEqual(await sheetShown('refundModal'), false);
    await refundOpen('amex', 'Solo B');
    await page.fill('#refundAmt', '5');
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnRefund'));
    assert.deepStrictEqual([p.splits, p.markNeed, p.grossAmount], [[], false, 5]);
  });

  await step('two people on the spend: Shared splits the refund equally over you and them, no "Just <name>\'s"', async () => {
    await seed('Waitrose R', 60, { splits: [{ person: 'kim', amount: 20, need: true }, { person: 'lee', amount: 20, need: true }] });
    await refundOpen('amex', 'Waitrose R');
    assert.deepStrictEqual((await refundNow()).whose, ['Shared*', 'Just mine']);
    await page.fill('#refundAmt', '9');
    await page.dispatchEvent('#refundAmt', 'input');
    assert.strictEqual((await refundNow()).result, "Takes £3.00 off Kim's, £3.00 off Lee's Owed");
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnRefund'));
    assert.deepStrictEqual(p.splits, [{ person: 'kim', amount: 3, need: true }, { person: 'lee', amount: 3, need: true }]);
  });

  // ===================== Pub mode, offline, narrow =====================
  await step('Pub mode: the card, the refund sheet and the row show no figures', async () => {
    await seed('Waitrose S', 74.6, kimHalf(74.6, 32.3));
    await openEdit('amex', 'Waitrose S');
    await typeAmount('79.60');
    await page.evaluate(() => setPub(true));
    const c = await card();
    assert.ok(!/\d/.test(Object.values(c).join(' ')), JSON.stringify(c));
    assert.ok(!/\d/.test((await whoRow()).sub));
    await page.evaluate(() => setPub(false));
    assert.strictEqual((await card()).head, 'Amount went up £5.00', 'switching Pub off redraws the open sheet');
    await closeAll();
    await refundOpen('amex', 'Waitrose S');
    await page.fill('#refundAmt', '6');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.evaluate(() => setPub(true));
    const r = await refundNow();
    assert.ok(!/\d/.test(r.linked.replace(/\d{1,2} \w{3}|\w{3} \d{1,2}/, '')) && !/£\d/.test(r.linked + r.result), JSON.stringify(r));
    await page.evaluate(() => setPub(false));
    await closeAll();
    await openEdit('amex', 'Waitrose S');
    await page.evaluate(() => setPub(true));
    await page.click('#editTxModal [data-action="deleteCurrentTx"]');
    assert.ok(!/£\d/.test((await toast())[0]), 'the delete toast shows a figure');
    await page.evaluate(() => setPub(false));
    await dismissToast();
  });

  await step('offline: a refund is kept in the outbox and sent later; a delete is refused like an unsplit one (nothing lost)', async () => {
    await seed('Waitrose T', 74.6, kimHalf(74.6, 32.3));
    await seed('Plain T', 10);
    // (the page's backend is pretend, so "offline" is the browser's flag plus requests that get no reply)
    await page.evaluate(() => { Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false }); MOCK.dropNext = 1000; window.dispatchEvent(new Event('offline')); });
    await refundOpen('amex', 'Waitrose T');
    await page.fill('#refundAmt', '6');
    await page.dispatchEvent('#refundAmt', 'input');
    await page.click('#btnRefund');
    await toastSays(page, /offline - saved on this device/);
    const queued = await page.evaluate(() => loadOutbox().map(x => [x.payload.merchant, x.payload.isRefund]));
    assert.deepStrictEqual(queued, [['Refund Waitrose T', true]]);
    // delete offline: the same words for a split and an unsplit spend, and the rows are back
    const failure = async (acct, desc) => {
      await openEdit(acct, desc);
      await page.click('#editTxModal [data-action="deleteCurrentTx"]');
      await page.waitForFunction(() => !document.getElementById('toast').classList.contains('hidden') && !/Deleted/.test(document.getElementById('toast').textContent), null, { timeout: 30000 });
      const t = (await toast())[0].replace(/^No reply.*$/, 'No reply');
      await dismissToast();
      return t;
    };
    const plainWords = await failure('amex', 'Plain T');
    const splitWords = await failure('amex', 'Waitrose T');
    assert.strictEqual(splitWords, plainWords);
    await page.evaluate(() => { delete Navigator.prototype.onLine; MOCK.dropNext = 0; window.dispatchEvent(new Event('online')); });
    await page.waitForFunction(() => loadOutbox().length === 0 && apiInflight === 0, null, { timeout: 15000 });
    await sync();
    assert.ok(await row('amex', 'Waitrose T') && await row('checking', 'kim Waitrose T'), 'the refused delete took rows');
    assert.strictEqual((await row('checking', 'kim Refund Waitrose T')).amount, -3);
    dropExpectedSyncErrors(0);
  });

  // ===================== Narrow screens: 344 and 411, long name =====================
  for (const w of [411, 344]) {
    await step(`${w}px with a long name: Delete / Refund / Save, the card, the refund sheet and the ask sheet fit (no wrap, no clip)`, async () => {
      const { page: p2, ctx: c2 } = await open(phone(w));
      try {
        await p2.evaluate(() => { MOCK.config.people.push('annabelle'); MOCK.config.quickSplit = 'annabelle'; forceSyncSheet(); });
        await p2.waitForFunction(() => QUICK_SPLIT === 'annabelle' && apiInflight === 0);
        await p2.evaluate(() => apiCall('addTransactionBundle', { sheetName: activeMonth, merchant: 'Waitrose Z', grossAmount: 74.6, isRefund: false, account: 'amex', splits: [{ person: 'annabelle', amount: 32.3, need: true }], marcusShare: 0, markNeed: true, clientId: newClientId() }).then(() => forceSyncSheet()));
        await p2.waitForFunction(() => state.amex.some(r => r.desc === 'Waitrose Z') && apiInflight === 0);
        await p2.evaluate(() => { const r = state.amex.find(x => x.desc === 'Waitrose Z'); openEditTxModal('amex', r.row, r.desc, r.amount); document.activeElement.blur(); });
        await p2.fill('#editTxAmt', '79.60');
        await p2.dispatchEvent('#editTxAmt', 'input');
        const fits = sel => p2.evaluate(s => [...document.querySelectorAll(s)].filter(el => el.getClientRects().length).map(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 0.5), sel);
        assert.deepStrictEqual(await lineCounts(p2, ['#editTxModal button[data-action="deleteCurrentTx"]', '#btnEditRefund', '#btnSaveEditTx', '#btnHalf', '#halfHead']), ['#editTxModal button[data-action="deleteCurrentTx"]:1', '#btnEditRefund:1', '#btnSaveEditTx:1', '#btnHalf:1', '#halfHead:1']);
        assert.ok((await fits('#editTxModal .sheet-foot > button, #btnHalf, #whoRow, #halfCard')).every(Boolean), 'something spills out of the Edit sheet');
        assert.strictEqual(await p2.evaluate(() => document.getElementById('halfCard').scrollWidth <= document.getElementById('halfCard').clientWidth + 1), true);
        if (SHOTS) await p2.screenshot({ path: `${SHOTS}/p2-up-annabelle-${w}.png` });
        // the ask sheet
        await p2.evaluate(() => { const r = state.checking.find(x => x.desc === 'annabelle Waitrose Z'); r.need = false; });
        await p2.click('#editTxModal [data-action="deleteCurrentTx"]');
        assert.strictEqual(await p2.evaluate(() => !document.getElementById('deleteAskModal').classList.contains('hidden')), true);
        assert.ok((await fits('#deleteAskModal .sheet-foot > button, #deleteAskTitle')).every(Boolean));
        if (SHOTS) await p2.screenshot({ path: `${SHOTS}/p6-ask-annabelle-${w}.png` });
        await p2.click('#deleteAskModal [data-action="closeDeleteAsk"]');
        await p2.evaluate(() => { while (closeTopSheet()); });
        // the refund sheet
        await p2.evaluate(() => { const r = state.checking.find(x => x.desc === 'annabelle Waitrose Z'); r.need = true; const s = state.amex.find(x => x.desc === 'Waitrose Z'); openEditTxModal('amex', s.row, s.desc, s.amount); document.activeElement.blur(); });
        await p2.click('#btnEditRefund');
        await p2.fill('#refundAmt', '6');
        await p2.dispatchEvent('#refundAmt', 'input');
        assert.deepStrictEqual(await lineCounts(p2, ['#rfw_shared', '#rfw_mine', '#rfw_theirs', '#btnRefund', '#rfx_checking', '#rfx_barclays']), ['#rfw_shared:1', '#rfw_mine:1', '#rfw_theirs:1', '#btnRefund:1', '#rfx_checking:1', '#rfx_barclays:1']);
        assert.ok((await fits('#refundWhose button, #refundAmt, #refundDesc, #btnRefund')).every(Boolean), 'something spills out of the Refund sheet');
        if (SHOTS) await p2.screenshot({ path: `${SHOTS}/p5-shared-annabelle-${w}.png` });
      } finally { await c2.close(); }
    });
  }
});
