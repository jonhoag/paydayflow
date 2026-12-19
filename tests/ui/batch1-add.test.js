// Screen tests, real Chrome: the Add sheet's tidier Who's paying (Just me | Half with <name> | Other...), the Personal
// items calculator under Half, and the two ticks that used to keep their state between spends (bug C1).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/batch1-add.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, sendsAndSettles, calls } = require('../lib/ui');

uiSuite(async ({ open, step }) => {
  const at = async w => (await open({ ...phone, viewport: { width: w, height: 860 } })).page;
  const fillAdd = async (page, amount, where) => {
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
    await page.fill('#inpAmount', amount);
    await page.fill('#inpMerchant', where);
  };
  const seg = page => page.evaluate(() => {
    const s = document.getElementById('whoSeg'), r = e => e.getBoundingClientRect();
    const b = k => document.getElementById('whoSeg_' + k);
    return {
      labels: ['me', 'half', 'other'].filter(k => b(k).getClientRects().length).map(k => b(k).textContent),
      on: ['me', 'half', 'other'].filter(k => b(k).getAttribute('aria-checked') === 'true'),
      // (the three buttons are equal width, so a label too long for its own button is what spills)
      segFits: s.scrollWidth <= s.clientWidth + 1,
      // (the half label sits in an unpadded span: the button's padding would hide a clip)
      fits: s.scrollWidth <= s.clientWidth + 1 && ['me', 'half', 'other'].every(k => { const t = k === 'half' ? b(k).firstElementChild : b(k); return t.scrollWidth <= t.clientWidth + 1; }),
      oneLine: ['me', 'half', 'other'].every(k => !b(k).getClientRects().length || r(b(k)).height < 50),
      tall: ['me', 'half', 'other'].every(k => !b(k).getClientRects().length || r(b(k)).height >= 43.5),
      rowHidden: document.getElementById('whoRow').classList.contains('hidden'),
      left: document.getElementById('whoLeft').classList.contains('hidden') ? '' : document.getElementById('whoLeftText').textContent,
      tick: document.getElementById('needToggleWrap').classList.contains('hidden') ? null : document.getElementById('needText').textContent,
      box: !document.getElementById('personalBox').classList.contains('hidden'),
    };
  });
  // The line under the control: one 44px line, nothing wrapped or cut off, the tick inside the sheet.
  const lineFits = page => page.evaluate(() => {
    const line = document.getElementById('whoLine').getBoundingClientRect(), sheet = document.querySelector('#addModal [role="dialog"]').getBoundingClientRect();
    const parts = ['whoLeftText', 'needText'].map(id => document.getElementById(id)).filter(e => e.getClientRects().length);
    return { height: Math.round(line.height), inside: line.right <= sheet.right && line.left >= sheet.left,
      oneLine: parts.every(e => e.getBoundingClientRect().height < 24), clipped: parts.some(e => e.scrollWidth > e.clientWidth + 1),
      overlap: document.getElementById('whoLeft').getBoundingClientRect().right > document.getElementById('needToggleWrap').getBoundingClientRect().left + 0.5 };
  });
  const sendTesco = (page, amount, where) => sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));

  for (const w of [411, 344]) {
    const page = await at(w);
    await step(`${w}px: Just me | Half with Kim | Other... in one row, Just me lit, no line under it`, async () => {
      await fillAdd(page, '40', 'Tesco');
      const s = await seg(page);
      assert.deepStrictEqual([s.labels, s.on, s.fits, s.oneLine, s.tall, s.rowHidden, s.left, s.tick, s.box],
        [['Just me', 'Half with Kim', 'Other…'], ['me'], true, true, true, true, '', null, false]);
    });
    await step(`${w}px: Half lights up; "Personal items" on the left and "Add £20.00 to Owed" on the right share one 44px line`, async () => {
      await page.click('#whoSeg_half');
      const s = await seg(page);
      assert.deepStrictEqual([s.on, s.left, s.tick, s.box], [['half'], 'Personal items', 'Add £20.00 to Owed', false]);
      const l = await lineFits(page);
      assert.deepStrictEqual(l, { height: 44, inside: true, oneLine: true, clipped: false, overlap: false });
    });
    await step(`${w}px: a long name keeps its button whole ("Half with <name>", else "Half <name>", else "\u00BD <name>": in an equal third)`, async () => {
      await page.evaluate(() => { PEOPLE.push('annabelle', 'wilhelmina-rose'); QUICK_SPLIT = 'annabelle'; selectSplit('half'); });
      let s = await seg(page);
      // (at 344 "Half Annabelle" is still too wide for a third, so the last fallback "\u00BD Annabelle" is used: whole, no ellipsis)
      assert.deepStrictEqual([s.labels[1], s.fits], [w === 344 ? '\u00BD Annabelle' : 'Half Annabelle', true]);
      await page.evaluate(() => { QUICK_SPLIT = 'wilhelmina-rose'; selectSplit('half'); });
      s = await seg(page);
      // Too long even as "\u00BD <name>" for a third: the label is cut with an ellipsis inside its own button, the control never spills.
      assert.ok(s.segFits && s.oneLine, 'the control spills: ' + JSON.stringify(s));
      assert.strictEqual(s.labels[1], '\u00BD Wilhelmina-Rose', 'the shortest wording that fits was not used');
      assert.deepStrictEqual(await lineFits(page), { height: 44, inside: true, oneLine: true, clipped: false, overlap: false });
    });
    await step(`${w}px: shut Personal items with big figures ("Personal items · £1,000.00 off", or just "£1,000.00 off" when it won't fit) and the tick share one line, nothing cut off`, async () => {
      await page.evaluate(() => { QUICK_SPLIT = 'kim'; selectSplit('100_me'); });
      await fillAdd(page, '2345.67', 'Big');
      await page.click('#whoSeg_half');
      await page.click('#whoLeft');
      await page.fill('#personalMine', '1000');
      await page.click('#whoLeft');
      const s = await seg(page);
      assert.strictEqual(s.left, w === 344 ? '£1,000.00 off' : 'Personal items · £1,000.00 off', JSON.stringify(s));
      const fit = await lineFits(page);
      assert.deepStrictEqual(fit, { height: 44, inside: true, oneLine: true, clipped: false, overlap: false }, JSON.stringify([fit, s.tick]));
    });
    await step(`${w}px: Just me, then Half with shut figures already in the boxes: the line is measured with its chevron, nothing cut off`, async () => {
      await page.evaluate(() => { QUICK_SPLIT = 'kim'; selectSplit('100_me'); });
      await fillAdd(page, '2345.67', 'Big');
      // Just me: the Personal line and the tick are hidden. Figures left in the boxes (set directly, as a redraw could meet them)
      // must still be measured with the chevron and the line showing, or the text is cut off once Half unhides them.
      await page.evaluate(() => { document.getElementById('personalMine').value = '1000'; });
      assert.strictEqual(await page.evaluate(() => document.getElementById('whoLine').classList.contains('invisible')), true);   // (empty, but it keeps its 44px)
      await page.evaluate(() => selectSplit('half'));
      const s = await seg(page);
      assert.strictEqual(s.left, w === 344 ? '£1,000.00 off' : 'Personal items · £1,000.00 off', JSON.stringify(s));
      const fit = await lineFits(page);
      assert.deepStrictEqual(fit, { height: 44, inside: true, oneLine: true, clipped: false, overlap: false }, JSON.stringify(fit));
    });
    await page.context().close();
  }

  const page = await at(411);
  await step('£40 Tesco on Amex, half with Kim: amount, shop, Amex, Half, Save, with no other sheet in between', async () => {
    await fillAdd(page, '40', 'Tesco');
    await page.click('#acct_amex');
    await page.click('#whoSeg_half');
    assert.strictEqual(await page.evaluate(() => document.getElementById('whoListModal').classList.contains('hidden')), true);
    const p = await sendTesco(page);
    assert.deepStrictEqual([p.merchant, Number(p.grossAmount), p.account, p.splits, p.markNeed], ['Tesco', 40, 'amex', [{ person: 'kim', amount: 20, need: true }], true]);
  });

  await step('Personal items: £74.60 with £10 only mine is Kim owing £32.30, your share £42.30 (and the tick says so)', async () => {
    await fillAdd(page, '74.60', 'Waitrose');
    await page.click('#whoSeg_half');
    await page.click('#whoLeft');
    assert.strictEqual((await seg(page)).box, true);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'personalMine');
    await page.fill('#personalMine', '10');
    assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('personalShared').textContent, document.getElementById('personalYours').textContent, document.getElementById('personalTheirsLbl').textContent]),
      ['Shared £64.60 · kim owes £32.30'.replace('kim', 'Kim'), 'Your share £42.30', "Only Kim's"]);
    assert.strictEqual((await seg(page)).tick, 'Add £32.30 to Owed');
    await page.fill('#personalTheirs', '5');
    assert.strictEqual((await seg(page)).tick, 'Add £34.80 to Owed');
    assert.strictEqual(await page.textContent('#personalShared'), 'Shared £59.60 · Kim owes £34.80');
  });

  await step('Save sends Kim\'s share as a plain split, the same shape as before (only the amount differs)', async () => {
    const p = await sendTesco(page);
    assert.deepStrictEqual([p.merchant, Number(p.grossAmount), p.splits, Number(p.marcusShare), p.markNeed], ['Waitrose', 74.6, [{ person: 'kim', amount: 34.8, need: true }], 0, true]);
    assert.deepStrictEqual(Object.keys(p).filter(k => k !== 'action').sort(), ['account', 'clientId', 'grossAmount', 'isRefund', 'marcusShare', 'markNeed', 'merchant', 'sheetName', 'splits']);
  });

  await step('Clear empties both boxes; closing keeps the figures working; the odd penny halves as a plain half does', async () => {
    await fillAdd(page, '74.61', 'Odd pence');
    await page.click('#whoSeg_half');
    await page.click('#whoLeft');
    await page.fill('#personalMine', '10');
    assert.strictEqual((await seg(page)).tick, 'Add £32.30 to Owed');   // 64.61 halves as halfOf does: 32.30
    await page.click('#personalBox button[data-action="clearPersonalAmounts"]');
    assert.deepStrictEqual(await page.evaluate(() => [personalMine.value, personalTheirs.value]), ['', '']);
    assert.strictEqual((await seg(page)).tick, 'Add £37.30 to Owed');   // plain half, as halfOf always gave
    await page.fill('#personalMine', '10');
    await page.click('#whoLeft');   // shut
    const s = await seg(page);
    assert.deepStrictEqual([s.box, s.tick], [false, 'Add £32.30 to Owed']);
  });

  await step('Only mine + only Kim\'s over the amount: a plain message, and Save refuses', async () => {
    await fillAdd(page, '20', 'Too much');
    await page.click('#whoSeg_half');
    await page.click('#whoLeft');
    await page.fill('#personalMine', '15');
    await page.fill('#personalTheirs', '6');
    const msg = await page.textContent('#personalErr');
    assert.strictEqual(msg, "Only mine and only Kim's come to £21.00, more than £20.00");
    assert.strictEqual(await page.evaluate(() => !document.getElementById('personalErr').classList.contains('hidden')), true);
    await page.click('#whoLeft');   // shut the box: Save must still refuse and open it again
    const n = (await calls(page, 'addTransactionBundle')).length;
    await page.click('#btnSubmitTx');
    await page.waitForTimeout(300);
    assert.strictEqual((await calls(page, 'addTransactionBundle')).length, n, 'it was sent anyway');
    assert.strictEqual((await seg(page)).box, true);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'personalMine');
    await page.fill('#personalTheirs', '5');   // exactly the amount is fine: Kim owes just her own 5
    assert.strictEqual(await page.evaluate(() => document.getElementById('personalErr').classList.contains('hidden')), true);
    assert.strictEqual((await seg(page)).tick, 'Add £5.00 to Owed');
  });

  await step('Personal items leave nothing behind: going to Just me and back to Half starts clean', async () => {
    await page.fill('#personalMine', '3');
    await page.click('#whoSeg_me');
    assert.deepStrictEqual(await page.evaluate(() => [personalMine.value, personalTheirs.value]), ['', '']);
    await page.click('#whoSeg_half');
    const s = await seg(page);
    assert.deepStrictEqual([s.box, s.tick], [false, 'Add £10.00 to Owed']);
  });

  await step('Other... opens the list; after a choice it stays lit and a line says what ("Split with ...", "From Marcus"), a tap on it reopens the list', async () => {
    await page.click('#whoSeg_other');
    assert.strictEqual(await page.evaluate(() => !document.getElementById('whoListModal').classList.contains('hidden')), true);
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#whoListRows [role="radio"]')].map(b => b.dataset.arg)), ['100_me', 'half', 'all', 'custom', 'marcus', 'iowe']);
    await page.click('#whoListRows [data-arg="custom"]');
    let s = await seg(page);
    assert.deepStrictEqual([s.on, s.left, s.tick], [['other'], 'Split with Kim', 'Add £10.00 to Owed']);   // Kim is added to a new group split
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'whoSeg_other');
    await page.click('#whoLeft');   // a tap on the line reopens the list
    await page.click('#whoListRows [data-arg="marcus"]');
    s = await seg(page);
    assert.deepStrictEqual([s.on, s.left, s.tick], [['other'], 'From Marcus', null]);   // From Marcus has no tick: Jon's mock-up decision (savings paying it always goes in Owed)
    assert.strictEqual(await page.evaluate(() => buildSplitData().need), true);
    await page.click('#whoLeft'); await page.click('#whoListRows [data-arg="all"]');
    s = await seg(page);
    assert.deepStrictEqual([s.on, s.left, s.tick], [['other'], "All Kim's", 'Add £20.00 to Owed']);
    await page.click('#whoSeg_half');
    assert.deepStrictEqual((await seg(page)).on, ['half']);
  });

  await step('Only mine = the whole amount: no tick, nothing owed, saves as Just me (no share, markNeed false)', async () => {
    await fillAdd(page, '20', 'All mine');
    await page.click('#whoSeg_half');
    await page.click('#whoLeft');
    await page.fill('#personalMine', '20');
    assert.strictEqual((await seg(page)).tick, null, 'the tick should be hidden');
    const p = await sendTesco(page);
    assert.deepStrictEqual([p.merchant, p.splits, p.markNeed], ['All mine', [], false]);
  });

  await step('Shut, amounts still count and the line says so; the tick follows; it fits on one line', async () => {
    await fillAdd(page, '40', 'Shut box');
    await page.click('#whoSeg_half');
    await page.click('#whoLeft');
    await page.fill('#personalMine', '10');
    await page.fill('#personalTheirs', '5');
    await page.click('#whoLeft');   // shut
    const s = await seg(page);
    assert.deepStrictEqual([s.box, s.left, s.tick], [false, 'Personal items · £15.00 off', 'Add £17.50 to Owed'], JSON.stringify(s));
    const fit = await lineFits(page);
    assert.deepStrictEqual([fit.inside, fit.oneLine, fit.clipped, fit.overlap, fit.height], [true, true, false, false, 44]);
    await page.click('#whoLeft');   // open: the plain words again
    assert.strictEqual((await seg(page)).left, 'Personal items');
  });

  await step('Amount lowered below shut figures: the tick says "Add to Owed" with no figure and the box opens with the message', async () => {
    await fillAdd(page, '40', 'Lowered');
    await page.click('#whoSeg_half');
    await page.click('#whoLeft');
    await page.fill('#personalMine', '30');
    await page.click('#whoLeft');   // shut
    await page.fill('#inpAmount', '25');
    const s = await seg(page);
    assert.deepStrictEqual([s.box, s.tick], [true, 'Add to Owed']);
    assert.ok(/more than £25.00/.test(await page.textContent('#personalErr')));
    await page.fill('#personalMine', '');
  });

  await step('No quick-split person: only Just me | Other… show (no blank button), and the radios use aria-checked only', async () => {
    await page.evaluate(() => { window.__q = QUICK_SPLIT; QUICK_SPLIT = ''; closeAddModal(); openAddModal(); document.activeElement.blur(); });
    const r = await seg(page);
    assert.deepStrictEqual([r.labels, r.fits, r.oneLine], [['Just me', 'Other…'], true, true], JSON.stringify(r));
    const aria = await page.evaluate(() => ['me', 'half', 'other'].map(k => { const b = document.getElementById('whoSeg_' + k); return [b.hasAttribute('aria-pressed'), b.getAttribute('aria-checked')]; }));
    assert.deepStrictEqual(aria, [[false, 'true'], [false, 'false'], [false, 'false']]);
    await page.evaluate(() => { QUICK_SPLIT = window.__q; closeAddModal(); });
  });

  await step('C1: an unticked "Add to Owed" and "Include me" do not stay unticked for the next spend', async () => {
    await page.evaluate(() => { openAddModal(); selectSplit('custom'); });
    await page.uncheck('#chkNeed');
    await page.uncheck('#chkEqualIncludeMe');
    await page.evaluate(() => { closeAddModal(); openAddModal(); });
    assert.deepStrictEqual(await page.evaluate(() => [chkNeed.checked, chkEqualIncludeMe.checked, personalMine.value, personalTheirs.value, personalOpen]), [true, true, '', '', false]);
    await fillAdd(page, '40', 'Next one');
    await page.click('#whoSeg_half');
    assert.strictEqual((await seg(page)).tick, 'Add £20.00 to Owed');
    const p = await sendTesco(page);
    assert.strictEqual(p.splits[0].need, true, 'the spend came out not in Owed');
  });

  await step('Edit sheet keeps today\'s Who\'s paying row (no segmented control, no Personal items)', async () => {
    await page.evaluate(() => { const r = state.amex.find(x => !x.pending && x.amount < 0); openEditTxModal('amex', r.row, r.desc, r.amount); document.activeElement.blur(); });
    const e = await page.evaluate(() => ({ row: !document.getElementById('whoRow').classList.contains('hidden'), seg: !document.getElementById('whoSeg').classList.contains('hidden'),
      line: !document.getElementById('whoLine').classList.contains('hidden'), box: !document.getElementById('personalBox').classList.contains('hidden') }));
    assert.deepStrictEqual(e, { row: true, seg: false, line: false, box: false });
  });
});
