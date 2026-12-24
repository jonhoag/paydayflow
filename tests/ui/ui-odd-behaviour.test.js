// Screen tests, real Chrome: small things that looked wrong as you used them (UI review, 2026-12-24). A tapped category
// stays in sight, a group split opens where you can see it, "Everyone paid" is only on the list it acts on and leaves what
// you owe alone, the "<name> paid" list keeps its order as you type, and amount boxes open with their pence.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/ui-odd-behaviour.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, visible, lineCounts } = require('../lib/ui');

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

  await step('"Everyone paid" clears the people who owe you, and leaves what you owe', async () => {
    const { ctx, page } = await open(touch(411, 847));
    await page.evaluate(OWED);
    // (the rows are only on screen, so what is checked is what would be saved; the pretend sheet may refuse it)
    const sent = await page.evaluate(() => { let got = null; const real = settleOwed; settleOwed = items => { got = items.map(r => r.row); }; document.getElementById('btnSettleAll').click(); settleOwed = real; return got; });
    assert.deepStrictEqual(sent.sort(), [901, 902, 903, 904, 905]);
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

  await step('saved amounts open with their pence: Edit spend and its shares, a bill, a paid bill, the new month', async () => {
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
    await page.evaluate(() => { closeTopSheet(); openNewMonthModal(); });
    assert.match(await page.inputValue('#nmPaycheck'), /^\d+\.\d\d$/);
    assert.match(await page.inputValue('#nmSavings'), /^\d+\.\d\d$/);
    await ctx.close();
  });
});
