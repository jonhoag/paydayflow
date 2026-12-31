// Screen tests, real Chrome: small things that looked wrong as you used them (UI review, 2026-12-24). A tapped category
// stays in sight, a group split opens where you can see it, "Everyone paid" is only on the list it acts on and leaves what
// you owe alone, the "<name> paid" list keeps its order as you type, and amount boxes open with their pence.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/ui-odd-behaviour.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, visible, lineCounts, sendsAndSettles } = require('../lib/ui');

const touch = (width, height) => ({ viewport: { width, height }, isMobile: true, hasTouch: true, colorScheme: 'light', reducedMotion: 'reduce' });

// Kim owes on balance, with one line owed to Kim among them; Lee owes; Jo is owed. Save times run 1, 2, 3 (Pizza the oldest).
const OWED = () => {
  const at = n => new Date(2026, 11, n, 12).getTime();
  state.checking = state.checking.filter(r => !r.need).concat([
    { row: 901, desc: 'kim Taxi', amount: 9.5, need: true, clientTs: at(3) },
    { row: 902, desc: 'kim Cinema', amount: 12, need: true, clientTs: at(2) },
    { row: 903, desc: 'kim Pizza', amount: 20, need: true, clientTs: at(1) },
    { row: 904, desc: 'kim Refund Shoes', amount: -3, need: true, clientTs: at(3) },
    { row: 905, desc: 'lee Lunch', amount: 7.1, need: true, clientTs: at(2) },
    { row: 906, desc: 'jo Theatre', amount: -32.5, need: true, clientTs: at(2) },
  ]);
  renderAll();
  setView('pending');
};

// Edit opened on a card spend of £14.20 that nobody shares yet.
const EDIT_PLAIN = () => {
  const r = state.amex.find(x => { const s = Number(x.amount) < 0 && sharesOf(state, { ...x, acct: 'amex' }); return s && !s.unknown && !s.olds.length; });
  r.amount = -14.2;
  openEditTxModal('amex', r.row, r.desc, r.amount);
};

uiSuite(async ({ open, step }) => {
  await step('Activity: the category you tap stays where it was, and so does the row when you tap it again', async () => {
    const { ctx, page } = await open(touch(344, 760));
    await page.evaluate(() => setView('activity'));
    await page.waitForFunction(() => apiInflight === 0);   // opening Activity asks for more, and the reply redraws the row
    const last = page.locator('#actSpend [data-action="setActCat"]').last();
    await page.evaluate(async () => { document.body.offsetWidth; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; });   // (the widths settle when the font is in)
    await last.evaluate(e => { e.parentElement.scrollLeft = e.parentElement.scrollWidth; });
    const at = () => last.evaluate(e => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), inSight: r.left >= 0 && r.right <= innerWidth + 1, on: e.getAttribute('aria-pressed'), along: e.parentElement.scrollLeft }; });
    const before = await at();
    assert.ok(before.along > 0, 'the row has to be long enough to scroll for this test to mean anything');
    await last.tap();
    const on = await at();
    assert.ok(on.inSight, 'the chosen category went out of sight');
    assert.deepStrictEqual([on.on, on.left], ['true', before.left]);
    await last.tap();
    assert.deepStrictEqual(await at(), before);
    await ctx.close();
  });

  for (const [width, height] of [[749, 638], [411, 640]]) {
    await step(`a group split opens in sight above the Save button (${width}x${height}), in Add and in Edit`, async () => {
      const { ctx, page } = await open(touch(width, height));
      const inSight = sheet => page.evaluate(id => {
        const box = document.getElementById('customSplitBox').getBoundingClientRect(), foot = document.querySelector('#' + id + ' .sheet-foot').getBoundingClientRect();
        return { shown: box.height > 0, top: box.top >= 0, above: box.bottom <= foot.top + 1 };
      }, sheet);
      await page.evaluate(() => openAddModal());
      await page.fill('#inpAmount', '60');
      await page.click('#whoSeg_other');
      await page.click('#whoListRows [data-arg="custom"]');
      assert.deepStrictEqual(await inSight('addModal'), { shown: true, top: true, above: true });
      await page.evaluate(() => closeAddModal());
      await page.evaluate(EDIT_PLAIN);
      await page.click('#whoRow');
      await page.click('#whoListRows [data-arg="custom"]');
      assert.deepStrictEqual(await inSight('editTxModal'), { shown: true, top: true, above: true });
      await ctx.close();
    });
  }

  await step('"Everyone paid" shows on Still owed only, on one line at 344, and only while two people owe you', async () => {
    const { ctx, page } = await open(touch(344, 760));
    await page.evaluate(OWED);
    assert.ok(await visible(page, '#btnSettleAll'));
    assert.strictEqual((await page.textContent('#btnSettleAll')).trim(), 'Everyone paid');
    assert.deepStrictEqual(await lineCounts(page, ['#btnSettleAll']), ['#btnSettleAll:1']);
    await page.click('#pill_settled');
    assert.ok(!(await visible(page, '#btnSettleAll')), 'it shows on Paid back');
    await page.evaluate(() => renderAll());
    assert.ok(!(await visible(page, '#btnSettleAll')), 'a refresh brought it back on Paid back');
    await page.click('#pill_pending');
    assert.ok(await visible(page, '#btnSettleAll'));
    await page.evaluate(() => { state.checking = state.checking.filter(r => !/^lee /.test(r.desc)); renderAll(); });
    assert.ok(!(await visible(page, '#btnSettleAll')), 'it shows with one person owing you and one you owe');
    await ctx.close();
  });

  // Put in the pretend sheet, so what is saved and what comes back are checked too.
  const seedSheet = (page, rows) => page.evaluate(async rs => {
    MOCK.db.checking = MOCK.db.checking.filter(r => !r.need).concat(rs.map(([row, desc, amount]) => ({ row, desc, amount, need: true })));
    forceSyncSheet();
    const since = Date.now();
    while (apiInflight > 0) { if (Date.now() - since > 8000) throw new Error('the read never came back'); await new Promise(r => setTimeout(r, 20)); }
    setView('pending');
  }, rows);
  const stillOwed = page => page.evaluate(() => [state.checking, MOCK.db.checking].map(l => l.filter(r => r.need).map(r => r.desc).sort()));

  await step('"Everyone paid" clears the people who owe you or are all square, whole, and leaves what you owe', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await seedSheet(page, [[91, 'kim Taxi', 9.5], [92, 'kim Refund Shoes', -3], [93, 'lee Lunch', 7.1], [94, 'jo Theatre', -32.5], [95, 'sam Tea', 4], [96, 'sam Cake', -4]]);
    const s = await sendsAndSettles(page, 'settleAllNeeds', () => page.click('#btnSettleAll'));
    assert.deepStrictEqual([...s.rows].sort(), [91, 92, 93, 95, 96]);
    assert.deepStrictEqual(await stillOwed(page), [['jo Theatre'], ['jo Theatre']]);
    await ctx.close();
  });

  // Half of what is between you must never be cleared: not the line you owe with a new share of theirs still on its way,
  // and not their line with one you owe still on its way.
  for (const [saved, saving] of [[-30, 40], [10, -10]]) {
    await step('"Everyone paid" leaves someone with a line still saving (' + saved + ' saved, ' + saving + ' saving)', async () => {
      const { ctx, page } = await open(touch(411, 847));
      await seedSheet(page, [[91, 'kim Theatre', saved], [92, 'lee Lunch', 7.1]]);
      const adds = rows => page.evaluate(rs => { state.checking.push(...rs); renderAll(); }, rows);
      await adds([{ row: 98, desc: 'kim Shoes', amount: saving, need: true, pending: true }]);
      assert.ok(!(await visible(page, '#btnSettleAll')), 'it shows with only Lee to clear');
      await page.evaluate(() => MOCK.db.checking.push({ row: 93, desc: 'robin Lunch', amount: 5, need: true }));
      await adds([{ row: 93, desc: 'robin Lunch', amount: 5, need: true }]);
      const s = await sendsAndSettles(page, 'settleAllNeeds', () => page.click('#btnSettleAll'));
      assert.deepStrictEqual([...s.rows].sort(), [92, 93]);
      await ctx.close();
    });
  }

  await step('"All paid back" is not offered while a line of theirs is still saving, and clears them whole once it is saved', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await seedSheet(page, [[91, 'kim Taxi', 9.5], [92, 'kim Cinema', 12], [93, 'lee Lunch', 7.1], [94, 'lee Tea', 3]]);
    const offered = () => page.$$eval('.owed-groups [data-action="handleSettlePerson"]', b => b.map(x => x.dataset.person).sort());
    assert.deepStrictEqual(await offered(), ['kim', 'lee']);
    // A real spend split with Kim, its save held up long enough to look.
    await page.evaluate(() => { MOCK.latency = 3000; openAddModal(); document.getElementById('inpMerchant').value = 'Shoes'; document.getElementById('inpAmount').value = '80'; selectSplit('half'); submitExpense(); });
    assert.ok(await page.evaluate(() => state.checking.some(r => r.desc === 'kim Shoes' && r.pending)), 'the save came back too soon to look');
    assert.deepStrictEqual(await offered(), ['lee'], 'Kim can be cleared with a line still saving');
    await page.evaluate(() => { MOCK.latency = 50; });
    await page.waitForFunction(() => apiInflight === 0 && state.checking.some(r => r.desc === 'kim Shoes' && !r.pending), null, { timeout: 10000 });
    assert.deepStrictEqual(await offered(), ['kim', 'lee'], 'it did not come back once saved');
    const kims = await page.evaluate(() => state.checking.filter(r => r.need && /^kim /.test(r.desc)).map(r => r.row).sort());
    assert.strictEqual(kims.length, 3);
    const s = await sendsAndSettles(page, 'settleAllNeeds', () => page.click('.owed-groups [data-action="handleSettlePerson"][data-person="kim"]'));
    assert.deepStrictEqual([...s.rows].sort(), kims);
    assert.deepStrictEqual(await stillOwed(page), [['lee Lunch', 'lee Tea'], ['lee Lunch', 'lee Tea']]);
    await ctx.close();
  });

  // A spend still in the queue (waiting, or set aside in Not sent) whose "saving…" rows a sync has taken off the screen: its
  // people are left alone all the same, until it is saved or removed.
  const QUEUED = {
    'an I owe': { merchant: 'Theatre', person: 'kim', grossAmount: 30, iOwe: true },
    'a share': { merchant: 'Shoes', grossAmount: 80, account: 'amex', splits: [{ person: 'kim', amount: 40, need: true }], marcusShare: 0, markNeed: true },
    'the Undo of a deleted Owed line': { merchant: 'kim Theatre', grossAmount: 30, isRefund: false, account: 'checking', splits: [], marcusShare: 0, markNeed: false, need: true },
    'the Undo of a deleted spend': { restore: true, spend: { acct: 'amex', desc: 'Shoes', amount: -80 }, rows: [{ acct: 'checking', desc: 'kim Shoes', amount: 40, need: true, tsBack: 3 }], untrim: [] },
    'the Undo of a deleted spend, part paid': { restore: true, spend: { acct: 'amex', desc: 'Shoes', amount: -80 }, rows: [], untrim: [{ row: 91, expect: { desc: 'kim Taxi', amount: 9.5, need: false }, back: { desc: 'kim Taxi (paid 9.50)', amount: 40 } }] },
  };
  const NOT_OWED = {
    'a share already paid': { merchant: 'Shoes', grossAmount: 80, account: 'amex', splits: [{ person: 'kim', amount: 40, need: false }], marcusShare: 0, markNeed: false },
    'a spend of your own': { merchant: 'kim Shoes', grossAmount: 80, account: 'amex', splits: [], marcusShare: 0, markNeed: false },
    'a share in another month': { sheetName: 'June Payday 2020', merchant: 'Shoes', grossAmount: 80, account: 'amex', splits: [{ person: 'kim', amount: 40, need: true }], marcusShare: 0, markNeed: true },
  };
  await step('a queued spend no longer on screen: "Everyone paid" and "All paid back" leave its people alone, and only them', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await seedSheet(page, [[91, 'kim Taxi', 9.5], [92, 'kim Cinema', 12], [93, 'lee Lunch', 7.1], [94, 'lee Tea', 3], [95, 'robin Lunch', 5]]);
    // (set aside, so nothing sends it while the test looks)
    const queue = payload => page.evaluate(p => { saveOutbox(p ? [{ id: 'q1', payload: { sheetName: activeMonth, clientId: 'q1', ...p }, setAside: 'Made up.' }] : []); updateSyncUi(); renderAll(); return [settleAllKeys().sort(), [...document.querySelectorAll('.owed-groups [data-action="handleSettlePerson"]')].map(b => b.dataset.person).sort()]; }, payload);
    for (const [what, p] of Object.entries(QUEUED)) assert.deepStrictEqual(await queue(p), [['lee', 'robin'], ['lee']], what);
    for (const [what, p] of Object.entries(NOT_OWED)) assert.deepStrictEqual(await queue(p), [['kim', 'lee', 'robin'], ['kim', 'lee']], what);
    // The real thing: a sync takes the "saving…" row away; Remove in Not sent lets the person be cleared again.
    await queue(QUEUED['an I owe']);
    await page.evaluate(() => { state.checking.push({ row: 98, desc: 'kim Theatre', amount: -30, need: true, pending: true }); renderAll(); forceSyncSheet(); });
    await page.waitForFunction(() => apiInflight === 0 && !state.checking.some(r => r.pending), null, { timeout: 8000 });
    const s = await sendsAndSettles(page, 'settleAllNeeds', () => page.click('#btnSettleAll'));
    assert.deepStrictEqual([...s.rows].sort(), [93, 94, 95]);
    assert.deepStrictEqual(await stillOwed(page), [['kim Cinema', 'kim Taxi'], ['kim Cinema', 'kim Taxi']]);
    assert.ok(!(await visible(page, '.owed-groups [data-action="handleSettlePerson"]')));
    await page.evaluate(() => removeSetAside('q1'));
    await page.waitForSelector('.owed-groups [data-action="handleSettlePerson"][data-person="kim"]', { timeout: 8000 });
    await ctx.close();
  });

  await step('a queued savings share leaves the savings line alone', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await seedSheet(page, [[91, 'savings Taxi', 9.5], [92, 'kim Cinema', 12], [93, 'lee Lunch', 7.1]]);
    const keys = (markNeed, share = 80) => page.evaluate(([m, marcusShare]) => { saveOutbox([{ id: 'q1', payload: { sheetName: activeMonth, clientId: 'q1', merchant: 'Shoes', grossAmount: 80, account: 'amex', splits: [], marcusShare, markNeed: m }, setAside: 'Made up.' }]); return settleAllKeys().sort(); }, [markNeed, share]);
    assert.deepStrictEqual(await keys(true), ['kim', 'lee']);
    assert.deepStrictEqual(await keys(false), ['kim', 'lee', 'savings']);
    assert.deepStrictEqual(await keys(true, 0), ['kim', 'lee', 'savings'], 'a spend savings has no share of');
    await page.evaluate(() => saveOutbox([]));
    await ctx.close();
  });

  await step('"Kim paid…": the list is in the order it clears, before and after an amount is typed', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await page.evaluate(OWED);
    await page.click('[data-action="openOwedPay"][data-person="kim"]');
    const names = () => page.$$eval('#owedPayList > div', d => d.map(x => x.children[0].children[0].textContent));
    const want = ['Refund Shoes', 'Pizza', 'Cinema', 'Taxi'];
    assert.deepStrictEqual(await names(), want);
    await page.fill('#owedPayAmount', '20');
    assert.deepStrictEqual(await names(), want);
    await page.fill('#owedPayAmount', '900');   // more than is owed
    assert.deepStrictEqual(await names(), want);
    await ctx.close();
  });

  await step('saved amounts open with their pence: Edit spend and its shares, a bill, a paid bill, your share', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await page.evaluate(EDIT_PLAIN);
    assert.strictEqual(await page.inputValue('#editTxAmt'), '14.20');
    await page.click('#whoRow');
    await page.click('#whoListRows [data-arg="custom"]');
    assert.strictEqual(await page.inputValue('#dynamicSplitRows .split-amt'), '7.10');
    await page.evaluate(() => { closeEditTxModal(); openBudgetForm(9, 'Energy', -110, true); });
    assert.strictEqual(await page.inputValue('#inpBudAmt'), '110.00');
    await page.evaluate(() => { closeTopSheet(); openBudgetForm(9, 'Energy', 0, true, -7.5); });
    assert.strictEqual(await page.inputValue('#inpBudAmt'), '7.50');
    await page.evaluate(() => { closeTopSheet(); openBudgetForm(); });
    assert.strictEqual(await page.inputValue('#inpBudAmt'), '', 'a new bill starts empty');
    await page.evaluate(() => { closeTopSheet(); openAddModal(); });
    await page.fill('#inpAmount', '60');
    await page.click('#whoSeg_other');
    await page.evaluate(() => { iOwe = { person: 'kim', share: 'other', amount: 12.5 }; openIOweStep(); });
    assert.strictEqual(await page.inputValue('#iOweAmt'), '12.50', 'your share of what someone paid for you');
    await ctx.close();
  });
});
