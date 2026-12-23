// Screen tests, real Chrome: Who's paying as one row and a list (Add and Edit sheets), "Someone paid for me" (an I owe),
// changing who's paying on a saved spend, and Owed showing what you owe apart from what you are owed.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/who-pays.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, sendsAndSettles, toastSays, lineCounts } = require('../lib/ui');

// The control that opens the list: the Add sheet's Other... segment, or the Edit sheet's row (the Add sheet hides the row).
const WHO_OPEN = '#whoRow:not(.hidden), #whoSeg_other:not(.hidden)';

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  const { page } = await open(phone);
  // What the person sees of Who's paying in the open sheet. On Edit that is the row; on Add the row stays hidden and the
  // segmented control (or the line under it) says it. A part that is not drawn reads as null, so a check on a hidden part
  // fails instead of passing on text nobody can see. tick = the words of the "Add to Owed" tick when it is on screen.
  const row = () => page.evaluate(() => {
    const g = id => document.getElementById(id), vis = id => g(id).getClientRects().length > 0, txt = id => vis(id) ? g(id).textContent.trim() : null;
    const add = !vis('whoRow') && vis('whoSeg');
    const seg = ['me', 'half', 'other'].find(k => g('whoSeg_' + k).getAttribute('aria-checked') === 'true' && vis('whoSeg_' + k));
    return {
      label: txt('lblWho'),
      main: add ? (seg === 'other' ? txt('whoLeftText') : txt('whoSeg_' + seg)) : txt('whoMain'),
      sub: add ? null : txt('whoSub'),
      right: add ? null : txt('whoRight'),
      disabled: add ? null : g('whoRow').disabled,
      note: vis('whoNote') ? g('whoNote').textContent : '',
      tick: txt('needText'),
    };
  });
  const list = () => page.evaluate(() => ({
    open: !document.getElementById('whoListModal').classList.contains('hidden'),
    title: document.getElementById('whoListTitle').textContent,
    rows: [...document.querySelectorAll('#whoListRows [role="radio"]')].filter(b => b.getClientRects().length)
      .map(b => b.dataset.arg + (b.getAttribute('aria-checked') === 'true' ? '*' : '')),
  }));
  const fillAdd = async (amount, where, dir = 'spend') => {
    await page.evaluate(d => { openAddModal(); setTxDirection(d); document.activeElement.blur(); }, dir);
    await page.fill('#inpAmount', amount);
    await page.fill('#inpMerchant', where);
  };
  const pick = async kind => { await page.click(WHO_OPEN); await page.click(`#whoListRows [data-arg="${kind}"]`); };
  const rowOf = (acct, desc) => page.evaluate(([a, d]) => { const r = state[a].find(x => x.desc === d && !x.pending); return r && { row: r.row, amount: r.amount, need: r.need }; }, [acct, desc]);
  const openEdit = (acct, desc) => page.evaluate(([a, d]) => { const r = state[a].find(x => x.desc === d && !x.pending); openEditTxModal(a, r.row, r.desc, r.amount); document.activeElement.blur(); }, [acct, desc]);

  await step('Add: the segmented control says Just me, no tick; no old chips or summary box', async () => {
    await fillAdd('40', 'Grocer');
    const r0 = await row();
    assert.deepStrictEqual(r0, { label: "Who's paying?", main: 'Just me', sub: null, right: null, disabled: null, note: '', tick: null }, JSON.stringify(r0));
    assert.strictEqual(await page.evaluate(() => !!document.getElementById('sp_half') || !!document.getElementById('cleanSplitPill')), false);
  });

  await step('a tap on the row opens the list (six choices for money out); one tap picks Half and closes it', async () => {
    await page.click(WHO_OPEN);
    assert.deepStrictEqual(await list(), { open: true, title: "Who's paying?", rows: ['100_me*', 'half', 'all', 'custom', 'marcus', 'iowe'] });
    await page.click('#whoListRows [data-arg="half"]');
    assert.strictEqual((await list()).open, false);
    const r = await row();
    assert.deepStrictEqual([r.main, r.tick], ['Half with Kim', 'Add £20.00 to Owed']);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'whoSeg_other', 'the focus did not go back to Other...');
  });

  await step('Save sends the spend with Kim\'s half, in Owed (as before)', async () => {
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    assert.deepStrictEqual([p.merchant, Number(p.grossAmount), p.isRefund, p.splits, Number(p.marcusShare)],
      ['Grocer', 40, false, [{ person: 'kim', amount: 20, need: true }], 0]);
    assert.deepStrictEqual(await rowOf('checking', 'kim Grocer'), { row: (await rowOf('checking', 'kim Grocer')).row, amount: 20, need: true });
  });

  await step('Split with others shows the group box under the row; From Marcus says savings pays it', async () => {
    await fillAdd('40', 'Grocer 2');
    await pick('custom');
    await page.click('#chip_lee');
    let r = await row();
    assert.deepStrictEqual([r.main, r.tick], ['Split with 2 people', 'Add £26.66 to Owed']);
    assert.ok(await page.evaluate(() => !document.getElementById('customSplitBox').classList.contains('hidden')));
    await pick('marcus');
    r = await row();
    assert.deepStrictEqual([r.main, r.tick], ['From Marcus', null]);   // no tick: savings paying it always goes in Owed
    assert.ok(await page.evaluate(() => document.getElementById('customSplitBox').classList.contains('hidden')));
    await page.evaluate(() => closeAddModal());
  });

  await step('money in: "Whose money is it?", its own five choices (no "Someone paid for me"), Half to Kim', async () => {
    await fillAdd('40', 'Refund', 'refund');
    let r = await row();
    assert.deepStrictEqual([r.main, r.tick], ['All mine', null]);
    assert.strictEqual(await page.textContent('#lblWho'), 'Whose money is it?', 'the refund label (the row is hidden on Add, so read as text)');
    await page.click(WHO_OPEN);
    assert.deepStrictEqual(await list(), { open: true, title: 'Whose money is it?', rows: ['100_me*', 'half', 'all', 'custom', 'marcus'] });
    await page.click('#whoListRows [data-arg="half"]');
    r = await row();
    assert.deepStrictEqual([r.main, r.tick], ['Half to Kim', 'Add £20.00 to Owed']);
    await page.evaluate(() => closeAddModal());
  });

  await step('Back (Escape) closes the list first, then the sheet', async () => {
    await fillAdd('10', 'x');
    await page.click(WHO_OPEN);
    await page.keyboard.press('Escape');
    assert.deepStrictEqual([(await list()).open, await page.evaluate(() => !document.getElementById('addModal').classList.contains('hidden'))], [false, true]);
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.evaluate(() => !document.getElementById('addModal').classList.contains('hidden')), false);
  });

  await step('Someone paid for me: Done needs who paid; then no card, "Whole bill", "Save: I owe Kim £20.00"', async () => {
    await fillAdd('40', 'Dinner');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    assert.deepStrictEqual([(await list()).title, await page.textContent('#lblIOweShare')], ['Someone paid for me', 'Your share of £40.00']);
    await page.click('#btnIOweDone');
    assert.strictEqual(await page.textContent('#iOweNameErr'), 'Pick who paid');
    await page.click('#iOweWho [data-person="kim"]');
    await page.click('#btnIOweDone');
    assert.strictEqual((await list()).open, false);
    const r = await row();
    assert.deepStrictEqual([r.main, r.tick], ['Kim paid', null]);
    assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('addAcctBlock').classList.contains('hidden'),
      document.querySelector('label[for="inpAmount"]').textContent, document.getElementById('btnSubmitTx').textContent]), [true, 'Whole bill (£)', 'Save: I owe Kim £20.00']);
  });

  await step('Save sends addIOwe (your share only, no card); Owed nets it against what Kim owes you', async () => {
    const sentBundles = (await calls(page, 'addTransactionBundle')).length;
    const p = await sendsAndSettles(page, 'addIOwe', () => page.click('#btnSubmitTx'));
    assert.deepStrictEqual([p.iOwe, p.person, p.merchant, Number(p.grossAmount), !!p.clientId], [true, 'kim', 'Dinner', 20, true]);
    assert.strictEqual((await calls(page, 'addTransactionBundle')).length, sentBundles, 'an ordinary spend was sent too');
    assert.deepStrictEqual(await rowOf('checking', 'kim Dinner'), { row: (await rowOf('checking', 'kim Dinner')).row, amount: -20, need: true });
    const owed = await page.evaluate(() => ({
      head: document.getElementById('sumPending').textContent.trim(),
      kim: [...document.querySelectorAll('.owed-groups > div')].map(g => g.textContent.replace(/\s+/g, ' ')).find(t => / Kim /.test(' ' + t + ' ')),
    }));
    // Batch 2: Owed nets per person. Kim owes you £20 (Grocer) and you owe Kim £20 (Dinner): she nets to nothing, so the
    // header has no "You owe" line and her £20 isn't in what you are owed.
    assert.ok(/ owed to you$/.test(owed.head) && !/You owe/.test(owed.head), owed.head);
    // Kim is owed by you £20 for Dinner, and owes you £20 for Grocer: the line says the net in words.
    assert.ok(owed.kim, 'no Kim in Owed');
  });

  await step('Someone paid: a typed name and amount ("Mary Jane", £12.50); money in puts it back to All mine', async () => {
    await fillAdd('30', 'Taxi');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    await page.click('#iOweWho [data-person=""]');
    await page.fill('#iOweName', 'Mary Jane');
    await page.click('#iOweShare [data-arg="other"]');
    await page.fill('#iOweAmt', '12.50');
    await page.click('#btnIOweDone');
    assert.strictEqual(await page.textContent('#btnSubmitTx'), 'Save: I owe Mary-Jane £12.50');
    await page.click('#dir_refund');
    assert.deepStrictEqual([(await row()).main, await page.evaluate(() => document.getElementById('addAcctBlock').classList.contains('hidden'))], ['All mine', false]);
    await page.click('#dir_spend');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    await page.click('#btnIOweDone');   // the step remembers the name and amount
    const p = await sendsAndSettles(page, 'addIOwe', () => page.click('#btnSubmitTx'));
    assert.deepStrictEqual([p.person, Number(p.grossAmount)], ['mary-jane', 12.5]);
    // Someone you only owe: their line in Owed says so, in words.
    const mj = await page.evaluate(() => [...document.querySelectorAll('.owed-groups > div')].map(g => g.textContent.replace(/\s+/g, ' ')).find(t => /Mary-Jane/.test(t)));
    assert.ok(/1 item · you owe Mary-Jane £12\.50/.test(mj), mj);
  });

  await step('the step\'s choices count only on Done: closing it keeps Kim; the next Add starts with an empty name box', async () => {
    await fillAdd('40', 'Lunch');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    assert.strictEqual(await page.evaluate(() => [document.getElementById('iOweName').value, document.getElementById('iOweName').classList.contains('hidden')].join('|')), '|true',
      'the last name typed is still there');
    await page.click('#iOweWho [data-person="kim"]');
    await page.click('#btnIOweDone');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    await page.click('#iOweWho [data-person=""]');
    await page.fill('#iOweName', 'savings');
    await page.click('#iOweShare [data-arg="other"]');
    await page.click('[data-action="closeWhoList"]');
    assert.strictEqual(await page.textContent('#btnSubmitTx'), 'Save: I owe Kim £20.00');
    const p = await sendsAndSettles(page, 'addIOwe', () => page.click('#btnSubmitTx'));
    assert.deepStrictEqual([p.person, Number(p.grossAmount)], ['kim', 20]);
  });

  await step('a group split can\'t give a share to "savings" (that row is the Marcus share\'s)', async () => {
    await fillAdd('30', 'Cinema');
    await pick('custom');
    await page.click('#personChips button:has-text("Other")');
    await page.fill('#dynamicSplitRows .split-name >> nth=1', 'Savings');
    await page.fill('#dynamicSplitRows .split-amt >> nth=1', '5');
    const before = (await calls(page, 'addTransactionBundle')).length;
    await page.click('#btnSubmitTx');
    assert.ok(/kept for Marcus/.test(await page.textContent('#dynamicSplitRowsErr')));
    assert.strictEqual((await calls(page, 'addTransactionBundle')).length, before);
    await page.evaluate(() => closeAddModal());
  });

  await step('a share bigger than the whole bill is refused on the sheet', async () => {
    await fillAdd('10', 'Cab');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    await page.click('#iOweWho [data-person="lee"]');
    await page.click('#iOweShare [data-arg="other"]');
    await page.fill('#iOweAmt', '12');
    await page.click('#btnIOweDone');
    const before = (await calls(page, 'addIOwe')).length;
    await page.click('#btnSubmitTx');
    assert.ok(/more than the whole bill/.test(await page.textContent('#inpAmountErr')));
    assert.strictEqual((await calls(page, 'addIOwe')).length, before);
    await page.evaluate(() => closeAddModal());
  });

  await step('Edit: the saved Half shows in the same row; picking Just me says what saving does to Owed', async () => {
    await openEdit('amex', 'Grocer');
    let r = await row();
    assert.deepStrictEqual([r.main, r.sub, r.right, r.note], ['Half with Kim', 'Kim owes £20.00', 'Change', '']);
    await page.click(WHO_OPEN);
    assert.deepStrictEqual((await list()).rows, ['100_me', 'half*', 'all', 'custom', 'marcus'], 'Edit offers "Someone paid for me"');
    await page.click('#whoListRows [data-arg="100_me"]');
    r = await row();
    assert.deepStrictEqual([r.main, r.note], ['Just me', "Was Half with Kim. Saving takes Kim's £20.00 off Owed."]);
  });

  await step('Save sends editSpendSplit with the old share as it was; Kim\'s share leaves Owed', async () => {
    const kim = await rowOf('checking', 'kim Grocer');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual([p.oldShares, p.splits, Number(p.marcusShare)],
      [[{ acct: 'checking', row: kim.row, expect: { desc: 'kim Grocer', amount: 20, need: true } }], [], 0]);
    assert.strictEqual(await rowOf('checking', 'kim Grocer'), undefined);
  });

  await step('Edit: Just me back to Half, then the amount changed: Kim\'s share follows it', async () => {
    await openEdit('amex', 'Grocer');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="half"]');
    assert.strictEqual((await row()).note, "Saving adds Kim's £20.00 to Owed.");
    assert.strictEqual((await row()).tick, null, 'Edit shows no "Add to Owed" tick (an edit always puts new shares in Owed)');
    await page.fill('#editTxAmt', '60');
    assert.deepStrictEqual([(await row()).sub, (await row()).note], ['Kim owes £30.00', "Saving adds Kim's £30.00 to Owed."]);
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual([p.oldShares, p.splits, Number(p.newAmount)], [[], [{ person: 'kim', amount: 30, need: true }], -60]);
    assert.deepStrictEqual(await rowOf('checking', 'kim Grocer'), { row: (await rowOf('checking', 'kim Grocer')).row, amount: 30, need: true });
    await openEdit('amex', 'Grocer');
    await page.fill('#editTxAmt', '50');
    // The amount changed on a spend shared with one person: her share stays (the "Amount went down" card offers half of the change).
    assert.deepStrictEqual([(await row()).main, (await row()).note], ['Half with Kim', '']);
    await page.click('#btnHalf');
    assert.deepStrictEqual([(await row()).main, (await row()).note], ['Half with Kim', "Saving makes Kim's share £25.00."]);
    await page.evaluate(() => closeEditTxModal());
  });

  await step('Edit: moving a spend that has shares to Marcus keeps Who\'s paying (without From Marcus), the split, and its shares', async () => {
    const hidden = () => page.evaluate(() => document.getElementById('whoBlock').classList.contains('hidden'));
    await fillAdd('20', 'Pantry');
    await pick('half');
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    await openEdit('amex', 'Pantry');
    const before = await row();
    assert.strictEqual(before.main, 'Half with Kim');
    await page.click('#etx_marcus');
    assert.strictEqual(await hidden(), false, "Who's paying was hidden although the spend has shares");
    assert.strictEqual(await page.evaluate(() => formSplit), 'half', 'the split was reset on Marcus');
    await page.click(WHO_OPEN);
    assert.deepStrictEqual((await list()).rows, ['100_me', 'half*', 'all', 'custom'], 'From Marcus was offered on Marcus');
    await page.click('#whoListRows [data-arg="half"]');
    await page.click('#etx_amex');
    assert.strictEqual(await hidden(), false);
    assert.deepStrictEqual(await row(), before, 'leaving Marcus changed the split');
    await page.click('#etx_marcus');
    const kim = await rowOf('checking', 'kim Pantry');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.strictEqual(p.newAcct, 'marcus');
    assert.deepStrictEqual([p.oldShares.length, p.splits, Number(p.marcusShare)], [1, [{ person: 'kim', amount: 10, need: true }], 0],
      'the shares were dropped or changed: ' + JSON.stringify(p));
    assert.strictEqual(p.oldShares[0].row, kim.row);
    assert.ok(await rowOf('checking', 'kim Pantry'), "Kim's share was lost");
  });

  await step('Edit: a custom split moved to Marcus and the amount lowered below the shares shows the error where it can be seen, and saves nothing', async () => {
    await fillAdd('30', 'Quartz');
    await pick('custom');
    await page.evaluate(() => { customSplitEntries.splice(0, customSplitEntries.length, { person: 'kim', amount: 8 }, { person: 'lee', amount: 7 }); renderDynamicSplitRows(); updateSplitSummary(); });
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    await openEdit('amex', 'Quartz');
    assert.strictEqual((await row()).main, 'Split with others');
    await page.click('#etx_marcus');
    assert.strictEqual(await page.evaluate(() => document.getElementById('whoBlock').classList.contains('hidden')), false);
    await page.fill('#editTxAmt', '10');
    const before = (await calls(page, 'editSpendSplit')).length + (await calls(page, 'editOrMoveTransaction')).length;
    await page.click('#btnSaveEditTx');
    const err = await page.evaluate(() => { const n = document.getElementById('dynamicSplitRowsErr'); return n.classList.contains('hidden') ? '' : n.textContent; });
    assert.ok(/more than/.test(err), 'no visible error: ' + err);
    assert.strictEqual(await page.evaluate(() => document.getElementById('editTxModal').classList.contains('hidden')), false, 'the sheet closed');
    assert.strictEqual((await calls(page, 'editSpendSplit')).length + (await calls(page, 'editOrMoveTransaction')).length, before, 'something was saved');
    await page.evaluate(() => closeEditTxModal());
  });

  await step('showSplitProblem with Who\'s paying hidden puts the words under the amount', async () => {
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
    await page.fill('#inpAmount', '10');
    await page.evaluate(() => {
      selectSplit('custom');
      customSplitEntries.splice(0, customSplitEntries.length, { person: 'kim', amount: 8 }, { person: 'lee', amount: 7 });
      document.getElementById('whoBlock').classList.add('hidden');
      document.getElementById('inpAmountErr').textContent = '';
      showSplitProblem();
    });
    assert.ok(/more than/.test(await page.textContent('#inpAmountErr')) && await page.isVisible('#inpAmountErr'), 'no visible error under the amount');
    await page.evaluate(() => closeAddModal());
  });

  await step('a share paid back locks the row (no list; the note says to untick it in Owed); Save changes only the spend', async () => {
    const kim = await rowOf('checking', 'kim Grocer');
    await page.evaluate(r => toggleSplitNeed(r, false), kim.row);
    await page.waitForFunction(() => apiInflight === 0);
    await openEdit('amex', 'Grocer');
    const r = await row();
    assert.deepStrictEqual([r.main, r.sub, r.right, r.disabled], ['Half with Kim', '', 'Paid back', true]);
    assert.strictEqual(r.note, "Kim's share has been paid back. To change who's paying, untick it under Paid back in Owed first.");
    await page.click(WHO_OPEN, { force: true });
    assert.strictEqual((await list()).open, false);
    const splits = (await calls(page, 'editSpendSplit')).length;
    await page.fill('#editTxAmt', '55');
    await sendsAndSettles(page, 'editOrMoveTransaction', () => page.click('#btnSaveEditTx'));
    assert.strictEqual((await calls(page, 'editSpendSplit')).length, splits);
    assert.deepStrictEqual(await rowOf('checking', 'kim Grocer'), { row: kim.row, amount: 30, need: false });
  });

  await step('locked: a group split\'s box stays shut; moved (and renamed), the shares go with it just as they are', async () => {
    await openEdit('amex', 'Grocer');
    assert.deepStrictEqual([(await row()).main, (await row()).right, await page.evaluate(() => document.getElementById('customSplitBox').classList.contains('hidden'))],
      ['Split with others', 'Paid back', true], 'the group box of a locked split is open');
    await page.click('#etx_barclays');
    await page.fill('#editTxDesc', 'Grocers');   // renamed too: the shares keep their own words
    const kim = await rowOf('checking', 'kim Grocer');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual([p.oldAcct, p.newAcct, p.newDesc, p.oldShares, p.keepShares, p.splits],
      ['amex', 'barclays', 'Grocers', [{ acct: 'checking', row: kim.row, expect: { desc: 'kim Grocer', amount: 30, need: false } }], true, undefined]);
    assert.deepStrictEqual(await rowOf('checking', 'kim Grocer'), { row: kim.row, amount: 30, need: false }, 'the paid-back share changed');
    await openEdit('barclays', 'Grocers');   // found again by the new time
    assert.deepStrictEqual([(await row()).main, (await row()).right], ['Split with others', 'Paid back']);
    await page.evaluate(() => closeEditTxModal());
  });

  await step('the server refusing a paid-back change (another device) says so, and the screen goes back', async () => {
    await fillAdd('20', 'Bakery');
    await pick('half');
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    await openEdit('amex', 'Bakery');
    await pick('100_me');
    const from = errors.length;
    await page.evaluate(() => { MOCK.failWith = { code: 'SHARE_PAID_BACK', error: "A share of this spend has been paid back, so who's paying can't be changed. Untick it under Paid back in Owed first." }; MOCK.failNext = 1; });
    await page.click('#btnSaveEditTx');
    await toastSays(page, /has been paid back, so who's paying can't be changed/);
    await page.waitForFunction(() => apiInflight === 0);
    await page.evaluate(() => { MOCK.failWith = 'Mock server failure'; });
    assert.deepStrictEqual(await rowOf('checking', 'kim Bakery'), { row: (await rowOf('checking', 'kim Bakery')).row, amount: 10, need: true });
    dropExpectedSyncErrors(from);
    for (let i = errors.length - 1; i >= from; i--) if (/paid back/.test(errors[i])) errors.splice(i, 1);
  });

  await step('an "I owe" or a share itself has no Who\'s paying in Edit', async () => {
    await openEdit('checking', 'kim Dinner');
    assert.strictEqual(await page.evaluate(() => document.getElementById('whoBlock').classList.contains('hidden')), true);
    await page.evaluate(() => closeEditTxModal());
    await page.evaluate(() => openAddModal());
    assert.strictEqual(await page.evaluate(() => !document.getElementById('whoBlock').classList.contains('hidden') && document.getElementById('addModal').contains(document.getElementById('whoBlock'))), true,
      'the row did not go back to the Add sheet');
    await page.evaluate(() => closeAddModal());
  });

  await step('each sheet starts Who\'s paying clean: "Someone paid for me" or a group split left open never leaks into Edit or the next Add', async () => {
    const mem = () => page.evaluate(() => ({ iOwe, entries: customSplitEntries.length, auto: autoEqualActive, split: formSplit, sheet: whoSheet }));
    await fillAdd('30', 'Halved');
    await pick('half');
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    // Then an Add left with "Someone paid for me" chosen, closed, and straight into Edit (no Add opened in between to clear it).
    await fillAdd('40', 'Leaky');
    await page.click(WHO_OPEN);
    await page.click('#whoListRows [data-arg="iowe"]');
    await page.click('#iOweWho [data-person="kim"]');
    await page.click('#btnIOweDone');
    assert.strictEqual((await mem()).iOwe.person, 'kim');
    await page.evaluate(() => closeAddModal());
    await openEdit('amex', 'Halved');
    assert.deepStrictEqual(await mem(), { iOwe: { person: '', share: 'half', amount: 0 }, entries: 0, auto: false, split: 'half', sheet: 'edit' }, 'Edit opened with the Add sheet\'s "I owe" left in it');
    await pick('custom');
    assert.ok((await mem()).entries > 0, 'a group split should have entries to leave behind');
    await page.evaluate(() => closeEditTxModal());
    assert.deepStrictEqual(await mem(), { iOwe: { person: '', share: 'half', amount: 0 }, entries: 0, auto: false, split: '100_me', sheet: 'add' }, 'closing Edit left its group split behind');
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
    assert.deepStrictEqual(await mem(), { iOwe: { person: '', share: 'half', amount: 0 }, entries: 0, auto: false, split: '100_me', sheet: 'add' }, 'Add opened with Edit\'s group split left in it');
    assert.deepStrictEqual((await row()).main, 'Just me');
    await page.evaluate(() => closeAddModal());
  });

  await step('at 344px the Add sheet\'s Who\'s paying words never wrap or spill (each choice, money out and in)', async () => {
    await page.setViewportSize({ width: 344, height: 847 });
    const lines = [];
    for (const [dir, kinds] of [['spend', ['100_me', 'half', 'all', 'marcus', 'custom']], ['refund', ['100_me', 'half', 'all', 'marcus', 'custom']]]) {
      await fillAdd('1234.56', 'A long shop name');
      await page.evaluate(d => setTxDirection(d), dir);
      for (const k of kinds) {
        await page.evaluate(x => { selectSplit(x); if (x === 'custom') { togglePersonChip('lee'); togglePersonChip('robin'); } }, k);
        // (the Add sheet draws the segmented control; the row it replaced is hidden there, so its words count 0 lines)
        lines.push(...(await lineCounts(page, ['#whoSeg_me', '#whoSeg_half', '#whoSeg_other', '#whoLeftText', '#needText', '#lblWho'])).filter(x => !/:0$/.test(x)).map(x => dir + ' ' + k + ' ' + x));
        const fits = await page.evaluate(() => { const s = document.getElementById('whoSeg'), t = document.getElementById('whoLeftText'); return s.scrollWidth <= s.clientWidth + 1 && t.scrollWidth <= t.clientWidth + 1; });
        if (!fits) lines.push(dir + ' ' + k + ' Who\'s paying:cut off');
      }
      await page.evaluate(() => closeAddModal());
    }
    assert.deepStrictEqual(lines.filter(l => !/:1$/.test(l)), [], JSON.stringify(lines.filter(l => !/:1$/.test(l))));
    await page.setViewportSize(phone.viewport);
  });
  await step('editSpendSplit clientId: an identical retry reuses it; any change, or a repeat after a success, gets a new one; a real save sends one', async () => {
    const r = await page.evaluate(async () => {
      const real = apiCall, seen = [];
      let fail = true;
      apiCall = async (a, p) => { seen.push(p.clientId); if (fail) throw new Error('lost'); return {}; };
      const base = { sheetName: 'M', oldAcct: 'amex', newAcct: 'amex', row: 5, newDesc: 'Shop', newAmount: -20, expect: { desc: 'Shop', amount: -10 }, oldShares: [], splits: [{ person: 'kim', amount: 10, need: true }], marcusShare: 0, markNeed: true };
      const go = p => sendEditSplit(p).catch(() => {});
      await go(base); await go({ ...base });                     // failed twice, identical
      await go({ ...base, newAmount: -22 });                    // changed
      await go({ ...base });                                    // back to the first content
      fail = false;
      await go({ ...base });                                    // succeeds (same content as the last try)
      await go({ ...base });                                    // the same content after a success
      apiCall = real;
      return seen;
    });
    assert.strictEqual(r[0], r[1], 'an identical retry got a new id');
    assert.notStrictEqual(r[2], r[0], 'a changed save reused the id');
    assert.notStrictEqual(r[3], r[2], 'the first content reused the changed save id');
    assert.strictEqual(r[4], r[3], 'the retry that worked got a new id');
    assert.notStrictEqual(r[5], r[4], 'the same content after a success reused its id');
    const spend = await page.evaluate(() => { const x = state.amex.find(y => !y.pending && y.amount < 0 && y.desc.toLowerCase() !== 'start' && !/^(kim|savings)/i.test(y.desc)); return x.desc; });
    await openEdit('amex', spend);
    await pick('half');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.ok(typeof p.clientId === 'string' && p.clientId.length > 8, 'the real save sent no clientId');
  });
  await step('editSpendSplit through the real Save button: a resend after a dropped reply reuses the clientId; a different edit gets a new one', async () => {
    const from = errors.length;
    const spend = await page.evaluate(() => { const x = state.amex.find(y => !y.pending && y.amount < 0 && y.desc.toLowerCase() !== 'start' && !/^(kim|savings)/i.test(y.desc)); return x.desc; });
    const saveHalf = async (amount, drop) => {
      await openEdit('amex', spend);
      await pick('half');
      if (amount) await page.fill('#editTxAmt', amount);
      if (drop) await page.evaluate(() => { MOCK.dropNext = 1; });
      return (await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'))).clientId;
    };
    const first = await saveHalf('', true);       // no reply: the server never saw it
    const again = await saveHalf('', true);       // the same save again, lost again
    const resent = await saveHalf('', false);     // and once more, which works
    assert.strictEqual(again, first, 'a resend of the same save got a new id');
    assert.strictEqual(resent, first, 'the resend that worked got a new id');
    const lost = await saveHalf('77', true);
    const changed = await saveHalf('78', false);   // a different edit while the last is unsure
    assert.notStrictEqual(changed, lost, 'a different edit reused the id of the lost one');
    dropExpectedSyncErrors(from);
  });
  await step('a Nationwide spend at a shop that starts with a friend\'s name ("Jo Malone") can be split, changed and deleted with its share', async () => {
    await page.evaluate(() => { openAddModal(); selectAcct('checking'); document.activeElement.blur(); });
    await page.fill('#inpAmount', '45');
    await page.fill('#inpMerchant', 'Jo Malone');
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    await openEdit('checking', 'Jo Malone');
    assert.strictEqual((await row()).main, 'Just me');
    await pick('half');
    let p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual([p.oldShares, p.splits], [[], [{ person: 'kim', amount: 22.5, need: true }]]);
    await openEdit('checking', 'Jo Malone');
    assert.strictEqual((await row()).main, 'Half with Kim');
    p = await sendsAndSettles(page, 'deleteSpend', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.deepStrictEqual(p.shares.map(x => [x.expect.desc, x.how]), [['kim Jo Malone', 'clear']]);
    assert.strictEqual(await rowOf('checking', 'kim Jo Malone'), undefined);
  });
  await step('a share typed in the sheet with the same words as a split spend stays put when that spend is changed or deleted', async () => {
    await fillAdd('40', 'Typed Shop');
    await page.evaluate(() => selectAcct('amex'));
    await pick('half');
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnSubmitTx'));
    await page.evaluate(() => {
      MOCK.db.checking.push({ row: Math.max(...MOCK.db.checking.map(r => r.row)) + 1, desc: 'sam typed shop', amount: 10, need: true });
      forceSyncSheet();
    });
    await page.waitForFunction(() => apiInflight === 0 && state.checking.some(r => r.desc === 'sam typed shop'));
    const typed = await rowOf('checking', 'sam typed shop');
    await openEdit('amex', 'Typed Shop');
    assert.strictEqual((await row()).main, 'Half with Kim');
    await pick('100_me');
    const p = await sendsAndSettles(page, 'editSpendSplit', () => page.click('#btnSaveEditTx'));
    assert.deepStrictEqual(p.oldShares.map(x => x.expect.desc), ['kim Typed Shop']);
    await openEdit('amex', 'Typed Shop');
    assert.strictEqual((await row()).main, 'Just me', 'the typed row was taken for its share');
    await sendsAndSettles(page, 'deleteTransactionRow', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
    assert.deepStrictEqual(await rowOf('checking', 'sam typed shop'), typed);
  });
  await step('a settled "Jo Dinner" with other carried-over rows where its shares would be: no Who\'s paying, and Delete takes only that row', async () => {
    // A month made before 2026-12-22, with the row at T-1 since deleted. restoreSpend writes the rows with these save times.
    for (const older of [[['lee Gig', 22, 3], ['kim Lunch', 15, 4]], [['savings Bus', 8, 2], ['lee Gig', 22, 3]]]) {
      await page.evaluate(async rows => {
        await apiCall('restoreSpend', { sheetName: activeMonth, spend: { acct: 'checking', desc: 'Jo Dinner', amount: -20 }, keepTs: Date.now() - 60000,
          rows: rows.map(([desc, amount, tsBack]) => ({ acct: 'checking', desc, amount, need: true, tsBack })), untrim: [] });
        forceSyncSheet();
      }, older);
      await page.waitForFunction(() => apiInflight === 0 && state.checking.some(r => r.desc === 'Jo Dinner' && !r.pending));
      const before = await Promise.all(older.map(([desc]) => rowOf('checking', desc)));
      assert.ok(before.every(Boolean));
      await openEdit('checking', 'Jo Dinner');
      assert.strictEqual(await page.evaluate(() => document.getElementById('whoBlock').classList.contains('hidden')), true, 'Edit took them for its shares');
      await sendsAndSettles(page, 'deleteTransactionRow', () => page.click('#editTxModal [data-action="deleteCurrentTx"]'));
      assert.strictEqual(await rowOf('checking', 'Jo Dinner'), undefined);
      assert.deepStrictEqual(await Promise.all(older.map(([desc]) => rowOf('checking', desc))), before);
      // tidy up (straight to the pretend server: no toast left over the next sheet)
      await page.evaluate(async rows => {
        for (const [desc, amount] of rows) await apiCall('deleteTransactionRow', { sheetName: activeMonth, acct: 'checking', row: state.checking.find(r => r.desc === desc).row, expect: { desc, amount } });
      }, older);
    }
  });
  await step('editSpendSplit clientId: an id older than ten minutes is not reused (the real clock stays as it was)', async () => {
    const r = await page.evaluate(async () => {
      const real = apiCall, realNow = Date.now, seen = [];
      try {
        apiCall = async (a, p) => { seen.push(p.clientId); throw new Error('lost'); };
        const base = { sheetName: 'M', oldAcct: 'amex', newAcct: 'amex', row: 5, newDesc: 'Shop', newAmount: -20, expect: { desc: 'Shop', amount: -10 }, oldShares: [], splits: [{ person: 'kim', amount: 10, need: true }], marcusShare: 0, markNeed: true };
        const go = () => sendEditSplit({ ...base }).catch(() => {});
        await go(); await go();
        const t = realNow.call(Date);
        Date.now = () => t + 11 * 60 * 1000;
        await go();
      } finally { apiCall = real; Date.now = realNow; }
      return seen;
    });
    assert.strictEqual(r[0], r[1], 'a quick retry got a new id');
    assert.notStrictEqual(r[2], r[1], 'an id eleven minutes old was reused');
  });
});
