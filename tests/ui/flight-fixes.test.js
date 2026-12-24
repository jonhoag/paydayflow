// Screen tests, real Chrome: the fixes after the flight review (F1-F11): My bank says leaves out what is still owed (F1),
// the sign switch and a typed minus (F2), the Refund sheet (F3, F4), the queue guards (F5), Edit's half card (F6), Pub mode
// error lines (F8), the pay sheet's button strip (F9), "<name> paid" keeps typed figures (F10), the toast button (F11).
// Uses the test page (real index.html, pretend backend); see tests/lib/ui.js.
// Every name and amount here is made up (Amelia, Kim, the demo figures).
//
//   node tests/ui/flight-fixes.test.js   (or: node tests/run-all.js screens)
// SHOTS=<folder> saves stills of the Nationwide Balance and My bank says tabs (344 and 411, dark and light).
const assert = require('assert');
const fs = require('fs');
const { uiSuite, calls, sendsAndSettles, toastParts, visible } = require('../lib/ui');

const SHOTS = process.env.SHOTS;
const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });

uiSuite(async ({ open, step: step0 }) => {
  const step = (name, fn) => step0(name, async () => { try { await fn(); } catch (e) { if (process.env.FULL) console.log('\n#### ' + name + '\n' + e.message); throw e; } });
  const { page } = await open(at(400));
  const idle = p => p.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
  const sync = async () => { await page.evaluate(() => forceSyncSheet()); await page.waitForTimeout(30); await idle(page); };
  const closeSheet = p => p.evaluate(() => closePayModal());
  const openTile = async (p, id, tab) => {
    await p.evaluate(() => { if (!document.getElementById('payModal').classList.contains('hidden')) closePayModal(); });
    await p.click('#payTile' + id);
    if (tab === 'bank') await p.click('#payTab_bank');
    else if (tab === 'main') await p.click('#payTab_main');
  };
  const bank = p => p.evaluate(() => ({
    pf: bankPf.textContent, says: bankSays.textContent, gap: bankGapText.textContent.trim(), note: bankNote.textContent,
    leaves: bankLeaves.classList.contains('hidden') ? '' : bankLeaves.textContent, btn: document.getElementById('btnBank').textContent,
  }));
  const balance = p => p.evaluate(() => ({ total: balTotal.textContent, owedIn: balOwedIn.parentElement.classList.contains('hidden') ? '' : balOwedIn.textContent, owedOut: balOwedOut.parentElement.classList.contains('hidden') ? '' : balOwedOut.textContent }));
  // The demo Nationwide: 3,714.00 of money that has moved, plus three owed rows (9.60 + 7.50 + 4.20 = 21.30) = 3,735.30.
  const setChecking = rows => page.evaluate(r => { state.checking = r.map((x, i) => ({ row: 4 + i, ...x })); renderAll(); }, rows);

  await step('F1: My bank says leaves out what is still owed to you: the demo Nationwide (3,735.30 with 21.30 owed) is 3,714.00 in the bank', async () => {
    await openTile(page, 'Checking', 'bank');
    await page.fill('#bankAmount', '3714');
    assert.deepStrictEqual(await bank(page), { pf: '£3,714.00', says: '£3,714.00', gap: 'All matches', note: '', leaves: 'Leaves out £21.30 still owed to you.', btn: 'Add a correction' });
    await closeSheet(page);
    assert.strictEqual(await page.textContent('#kpiNCA'), '£3,735.30', 'the Nationwide tile keeps the full figure');
  });

  await step('F1: the Balance tab keeps the full total and adds a "Still owed to you" row when there is something', async () => {
    await openTile(page, 'Checking', 'main');
    assert.deepStrictEqual(await balance(page), { total: '£3,735.30', owedIn: '£21.30', owedOut: '' });
    await closeSheet(page);
    await openTile(page, 'Marcus', 'main');
    assert.deepStrictEqual(await balance(page), { total: '£3,550.00', owedIn: '', owedOut: '' });
    await closeSheet(page);
  });

  await step('F1: a part-paid share counts for what has arrived, a settled one in full, a minus (I owe) line for nothing, a savings share like any share', async () => {
    await setChecking([{ desc: 'Start', amount: 1000 }, { desc: 'kim Cafe (paid 20.00)', amount: 50, need: true }, { desc: 'amelia Lunch', amount: 30, need: false },
      { desc: 'kim Taxi', amount: -12.5, need: true }, { desc: 'savings Dentist', amount: 80, need: true }, { desc: 'kim Cafe extra', amount: 5, need: true }]);
    // balance = 1000 + 50 + 30 - 12.5 + 80 + 5 = 1152.50; not in the bank: 30 (50 less 20 paid) + 80 + 5 owed to you, and 12.50 you owe
    await openTile(page, 'Checking', 'bank');
    await page.fill('#bankAmount', '1020');
    assert.deepStrictEqual(await bank(page), { pf: '£1,050.00', says: '£1,020.00', gap: '£30.00 less at the bank', note: 'Records £30.00 money out on Nationwide.', leaves: 'Leaves out £115.00 still owed to you and £12.50 you still owe.', btn: 'Add a £30.00 correction' });
    await closeSheet(page);
    await openTile(page, 'Checking', 'main');
    assert.deepStrictEqual(await balance(page), { total: '£1,152.50', owedIn: '£115.00', owedOut: '−£12.50' });
    await closeSheet(page);
  });

  await step('F1: a card and Marcus are as before (nothing to leave out)', async () => {
    await openTile(page, 'Amex', 'bank');
    await page.fill('#bankAmount', '429.19');
    const b = await bank(page);
    assert.deepStrictEqual([b.pf, b.gap, b.leaves], ['£429.19', 'All matches', '']);
    await closeSheet(page);
  });

  await step('F2: the sign switch and a typed minus do not cancel out: either makes it negative, both together too', async () => {
    await sync();
    await openTile(page, 'Checking', 'bank');
    await page.fill('#bankAmount', '-50');
    assert.strictEqual((await bank(page)).says, '−£50.00');
    await page.click('#bankSign_neg');
    assert.strictEqual((await bank(page)).says, '−£50.00', 'switch + typed minus must stay negative');
    await page.fill('#bankAmount', '50');
    assert.strictEqual((await bank(page)).says, '−£50.00', 'the switch alone');
    await closeSheet(page);
  });

  // ---- Edit: the half card ----
  const seed = async (desc, amount, splits, acct = 'amex') => {
    await page.evaluate(([d, a, s, ac]) => apiCall('addTransactionBundle', { sheetName: activeMonth, merchant: d, grossAmount: a, isRefund: false, account: ac, splits: s, marcusShare: 0, markNeed: true, clientId: newClientId() }), [desc, amount, splits, acct]);
    await sync();
  };
  const openEdit = (acct, desc) => page.evaluate(([a, d]) => { const r = state[a].find(x => x.desc === d && !x.pending); openEditTxModal(a, r.row, r.desc, r.amount); document.activeElement.blur(); }, [acct, desc]);
  const typeAmount = async v => { await page.fill('#editTxAmt', v); await page.dispatchEvent('#editTxAmt', 'input'); };
  const card = () => page.evaluate(() => { const g = id => document.getElementById(id); return g('halfCard').classList.contains('hidden') ? null : { l1: g('halfLine1').textContent, button: g('btnHalf').textContent }; });
  const closeAll = () => page.evaluate(() => { while (closeTopSheet()); });
  const customBox = () => page.evaluate(() => ({ shown: !document.getElementById('customSplitBox').classList.contains('hidden'), fields: [...document.querySelectorAll('#dynamicSplitRows .split-amt')].map(e => e.value) }));

  await step('F6a: lowering a spend with a group share: the half card is in charge, the group box does not show the old figure, Save goes through', async () => {
    await seed('Cafe P', 100, [{ person: 'amelia', amount: 60, need: true }]);
    await openEdit('amex', 'Cafe P');
    assert.deepStrictEqual(await customBox(), { shown: true, fields: ['60.00'] });
    await typeAmount('50');
    assert.deepStrictEqual(await card(), { l1: "Amelia's share becomes £50.00", button: 'Take off half −£25.00' });
    assert.deepStrictEqual(await customBox(), { shown: false, fields: ['60.00'] }, 'the stale £60 is on screen beside the card');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual(p.splits.map(x => [x.person, x.amount]), [['amelia', 50]]);
    await closeAll();
  });

  await step('F6b: an unlocked "All Kim\'s" spend follows the whole new amount (no half card)', async () => {
    await seed('Parking K', 40, [{ person: 'kim', amount: 40, need: true }]);
    await openEdit('amex', 'Parking K');
    await typeAmount('50');
    assert.strictEqual(await card(), null);
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual(p.splits.map(x => [x.person, x.amount]), [['kim', 50]]);
    await closeAll();
  });

  // ---- Refund sheet ----
  const refundOpen = async (acct, desc) => { await openEdit(acct, desc); await page.click('#btnEditRefund'); };
  await step('F3a/F8: the Refund sheet offers Amex, Barclays and Nationwide only (no Marcus); its Whose buttons keep one line and padding when redrawn', async () => {
    await seed('Waitrose R', 40, [{ person: 'kim', amount: 20, need: true }]);
    await refundOpen('amex', 'Waitrose R');
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('[id^=rfx_]')].map(b => b.id)), ['rfx_amex', 'rfx_barclays', 'rfx_checking']);
    await page.click('#rfw_mine');
    await page.click('#rfw_shared');
    assert.deepStrictEqual(await page.evaluate(() => ['shared', 'mine', 'theirs'].map(k => { const c = document.getElementById('rfw_' + k).classList; return c.contains('px-1') && c.contains('truncate'); })), [true, true, true]);
  });

  await step('F4: a sync while the Refund sheet is open redraws it (nothing left to refund: a red reason, Save dimmed); Save with a problem says why', async () => {
    await page.fill('#refundAmt', '30');
    assert.strictEqual(await page.evaluate(() => btnRefund.disabled), false);
    await page.evaluate(() => { MOCK.db.amex.push({ row: 90, desc: 'Refund Waitrose R', amount: 30 }); });
    await sync();
    assert.deepStrictEqual(await page.evaluate(() => [btnRefund.disabled, refundResult.textContent]), [true, 'Only £10.00 of this spend is left to refund.']);
    await page.evaluate(() => submitRefund());
    assert.strictEqual(await page.evaluate(() => [refundAmtErr.classList.contains('hidden'), refundAmtErr.textContent].join('|')), 'false|Only £10.00 of this spend is left to refund.');
    await closeAll();
  });

  await step('F8: Pub mode clears a red line that holds a figure', async () => {
    await openTile(page, 'Checking', 'bank');
    await page.fill('#bankAmount', '2000000');
    await page.click('#btnBank');
    assert.ok(/£1,000,000/.test(await page.textContent('#bankAmountErr')) && await visible(page, '#bankAmountErr'));
    await page.evaluate(() => setPub(true));
    assert.ok(!(await visible(page, '#bankAmountErr')), 'the red line still shows a figure in Pub mode');
    await page.evaluate(() => setPub(false));
    await closeSheet(page);
  });

  // ---- F9: the pay sheet's button strip ----
  for (const scheme of ['light', 'dark']) {
    await step('F9 (' + scheme + '): on a short screen both tabs\' button strips are the dialog\'s last child, opaque, at its bottom, with no extra padding below; the Balance tab keeps its padding', async () => {
      const { ctx, page: p } = await open({ viewport: { width: 411, height: 500 }, isMobile: true, hasTouch: true, colorScheme: scheme });
      try {
        const strip = (id) => p.evaluate(i => {
          const d = document.querySelector('#payModal [role=dialog]'), f = document.getElementById(i), cs = getComputedStyle(f), b = f.getBoundingClientRect(), db = d.getBoundingClientRect();
          return { direct: f.parentElement === d, shown: f.getClientRects().length > 0, bg: cs.backgroundColor, sticky: cs.position === 'sticky', padBottom: getComputedStyle(d).paddingBottom, scrollPad: getComputedStyle(d).scrollPaddingBottom, atBottom: Math.abs(b.bottom - db.bottom) <= 3 };
        }, id);
        const white = scheme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(15, 23, 42)';
        await p.click('#payTileAmex');
        let f = await strip('payFoot');
        assert.deepStrictEqual([f.direct, f.shown, f.bg, f.sticky, f.padBottom, f.scrollPad, f.atBottom], [true, true, white, true, '0px', '96px', true]);
        await p.evaluate(() => closePayModal());
        await p.click('#payTileChecking');
        await p.click('#payTab_bank');
        await p.fill('#bankAmount', '3000');
        f = await strip('bankFoot');
        assert.deepStrictEqual([f.direct, f.shown, f.bg, f.sticky, f.padBottom, f.scrollPad, f.atBottom], [true, true, white, true, '0px', '96px', true]);
        await p.click('#payTab_main');
        assert.deepStrictEqual(await p.evaluate(() => [payFoot, bankFoot].map(e => e.getClientRects().length > 0).concat(getComputedStyle(document.querySelector('#payModal [role=dialog]')).paddingBottom)), [false, false, '20px']);
        await p.evaluate(() => closePayModal());
        await p.evaluate(() => { openEditTxModal('amex', state.amex.find(r => Number(r.amount) < 0).row, 'x', -1); });
        assert.strictEqual(await p.evaluate(() => getComputedStyle(document.querySelector('#editTxModal [role=dialog]')).paddingBottom), '0px', 'another sheet changed');
      } finally { await ctx.close(); }
    });
  }

  await step('F10: a tap on the dark area leaves the "<name> paid" sheet open with its typed figure; the close button, Escape and Back still close it', async () => {
    await page.evaluate(() => { openOwedPay('robin'); });
    await page.fill('#owedPayAmount', '12.34');
    await page.mouse.click(3, 3);
    assert.deepStrictEqual(await page.evaluate(() => [!owedPayModal.classList.contains('hidden'), owedPayAmount.value]), [true, '12.34']);
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(() => owedPayModal.classList.contains('hidden')), 'Escape did not close it');
    await page.evaluate(() => { openOwedPay('robin'); });
    await page.click('#owedPayModal button[data-action="closeOwedPay"]');
    assert.ok(await page.evaluate(() => owedPayModal.classList.contains('hidden')));
    await page.evaluate(() => { openOwedPay('robin'); });
    await page.evaluate(() => new Promise(r => { addEventListener('popstate', () => setTimeout(r, 0), { once: true }); history.back(); }));
    assert.ok(await page.evaluate(() => owedPayModal.classList.contains('hidden')), 'Back did not close it');
  });

  await step('F11: the toast button is a plain button that never wraps or shrinks', async () => {
    await page.evaluate(() => showToast('Done', { kind: 'info', actionLabel: 'Tick it', onAction() {} }));
    assert.deepStrictEqual(await page.evaluate(() => { const b = document.getElementById('toastAction'); return [b.type, b.classList.contains('shrink-0'), b.classList.contains('whitespace-nowrap')]; }), ['button', true, true]);
    await page.evaluate(() => closeToast());
  });

  await step('F5: a queued spend on a card blocks its Pay off, a queued item for another month does not', async () => {
    await page.evaluate(() => saveOutbox([{ id: 'q1', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Cafe', grossAmount: 5, clientId: 'c1' } }]));
    assert.ok(await page.evaluate(() => !!queuedFor('amex') && !queuedFor('barclays')));
    await page.click('#payTileAmex');
    assert.ok(!(await visible(page, '#payModal')) && /Something for Amex is still waiting to send/.test(await page.textContent('#toast')));
    await page.evaluate(() => saveOutbox([{ id: 'q2', payload: { sheetName: 'Some Older Month', account: 'amex', merchant: 'Cafe', grossAmount: 5, clientId: 'c2' } }]));
    assert.ok(await page.evaluate(() => !queuedFor('amex')), 'another month counted');
    await page.evaluate(() => { saveOutbox([]); closeToast(); });
  });

  await step('R5: a refund waiting in the queue counts: a second full refund of the same spend cannot be saved', async () => {
    await seed('Gym R', 20, []);
    await page.evaluate(() => saveOutbox([{ id: 'qr', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Refund Gym R', grossAmount: 20, isRefund: true, splits: [], marcusShare: 0, markNeed: false, clientId: 'qr' } }]));
    await refundOpen('amex', 'Gym R');
    await page.fill('#refundAmt', '5');
    assert.deepStrictEqual(await page.evaluate(() => [btnRefund.disabled, refundResult.textContent]), [true, 'Only £0.00 of this spend is left to refund.']);
    await closeAll();
    await page.evaluate(() => saveOutbox([]));
  });

  await step('R3: "Change amounts" on the half card brings the group box back with the held share, and the card steps aside', async () => {
    await seed('Cafe Q', 100, [{ person: 'amelia', amount: 60, need: true }]);
    const size = page.viewportSize();
    await page.setViewportSize({ width: 749, height: 638 });   // (short: the box opens below Save)
    await openEdit('amex', 'Cafe Q');
    await typeAmount('50');
    assert.ok(await visible(page, '#btnHalfChange'));
    await page.click('#btnHalfChange');
    assert.strictEqual(await card(), null);
    assert.deepStrictEqual(await customBox(), { shown: true, fields: ['50.00'] }, 'prefilled with the stale or no figure');
    // (it may glide there) the group box must end up above the Save strip
    await page.waitForFunction(() => customSplitBox.getBoundingClientRect().bottom <= btnSaveEditTx.parentElement.getBoundingClientRect().top + 1, null, { timeout: 3000 });
    await page.fill('#dynamicSplitRows .split-amt', '30');
    await page.dispatchEvent('#dynamicSplitRows .split-amt', 'input');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual(p.splits.map(x => [x.person, x.amount]), [['amelia', 30]]);
    await closeAll();
    await page.setViewportSize(size);
  });
});
