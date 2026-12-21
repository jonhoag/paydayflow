// Screen tests, real Chrome: "My bank says" (batch 3 part 3). The Amex and Barclays sheets get a second tab, Nationwide and
// Marcus get a sheet of their own (Balance | My bank says); typing what the bank shows gives the gap, and one tap adds it as
// an ordinary "Bank correction" row on that account (no shares, nothing in Owed), with Undo.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up (the demo figures: Amex -429.19, Barclays -1,240.15, Nationwide 3,735.30, Marcus 3,550.00).
//
//   node tests/ui/bank-says.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, calls, sendsAndSettles, toastParts, visible } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });

uiSuite(async ({ open, step }) => {
  const { page } = await open(at(400));
  // The demo's three Owed rows are not in the bank yet, so My bank says leaves them out (tests/ui/flight-fixes.test.js covers that). These
  // tests are about the gap maths, so they start with them paid: the figures below are the whole balance.
  await page.evaluate(() => { [MOCK.db.checking, state.checking].forEach(l => l.forEach(r => { r.need = false; })); renderAll(); });
  const idle = p => p.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
  const text = (p, sel) => p.evaluate(s => document.querySelector(s).textContent.replace(/\s+/g, ' ').trim(), sel);
  const shown = p => p.evaluate(() => !document.getElementById('payModal').classList.contains('hidden'));
  const back = p => p.evaluate(() => new Promise(r => { addEventListener('popstate', () => setTimeout(r, 0), { once: true }); history.back(); }));
  // Opens a tile's sheet by a real tap, then taps the tab given (none given: the tab it opened on is left alone).
  const openTile = async (p, id, tab) => {
    await p.evaluate(() => { if (!document.getElementById('payModal').classList.contains('hidden')) closePayModal(); });   // (a step that failed leaves it open)
    await p.click('#payTile' + id);
    if (tab === 'bank') await p.click('#payTab_bank');
    else if (tab === 'main') await p.click('#payTab_main');
  };
  const openTab = p => p.evaluate(() => payTab_bank.getAttribute('aria-pressed') === 'true' ? 'bank' : 'main');
  const type = (p, v) => p.fill('#bankAmount', v);
  // What the My bank says tab shows now.
  const bank = p => p.evaluate(() => ({
    label: document.getElementById('bankLbl').textContent, pf: bankPf.textContent, says: bankSays.textContent, gap: bankGapText.textContent.trim(),
    note: bankNote.textContent, btn: document.getElementById('btnBank').textContent, button: !document.getElementById('bankFoot').classList.contains('hidden'),
    ask: !document.getElementById('bankAsk').classList.contains('hidden'), askText: bankAskText.textContent,
  }));
  const closeSheet = p => p.evaluate(() => closePayModal());
  const fixes = p => calls(p, 'addTransactionBundle').then(l => l.filter(x => x.merchant === 'Bank correction'));
  const rowsOf = (p, acct) => p.evaluate(a => state[a].filter(r => r.desc === 'Bank correction').map(r => [r.amount, !!r.pending, !!r.need]), acct);

  await step('the card sheet has two tabs, Pay off first; My bank says opens its box and is where a card at £0 starts', async () => {
    await openTile(page, 'Amex', 'main');
    assert.deepStrictEqual(await page.evaluate(() => [payTab_main.textContent, payTab_main.getAttribute('aria-pressed'), payTab_bank.textContent, payTab_bank.getAttribute('aria-pressed'), payTitle.textContent]),
      ['Pay off', 'true', 'My bank says', 'false', 'Amex']);
    assert.ok(await visible(page, '#btnPay') && !(await visible(page, '#bankAmount')));
    await page.click('#payTab_bank');
    assert.ok(!(await visible(page, '#btnPay')) && await visible(page, '#bankAmount'));
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'bankAmount');
    assert.deepStrictEqual(await page.evaluate(() => [payTab_main.getAttribute('aria-pressed'), payTab_bank.getAttribute('aria-pressed')]), ['false', 'true']);
    await closeSheet(page);
  });

  await step('Nationwide and Marcus open a sheet too: Balance | My bank says', async () => {
    for (const [id, name] of [['Checking', 'Nationwide'], ['Marcus', 'Marcus']]) {
      await openTile(page, id, 'main');
      assert.deepStrictEqual(await page.evaluate(() => [payTab_main.textContent, payTab_bank.textContent, isCardSheet()]), ['Balance', 'My bank says', false]);
      assert.strictEqual(await text(page, '#payTitle'), name);
      assert.ok(await visible(page, '#balTotal') && !(await visible(page, '#btnPay')) && !(await visible(page, '#bankAmount')));
      await closeSheet(page);
    }
  });

  await step('the Balance tab: the balance, what the month started with, money in and money out, from the figures on screen', async () => {
    await openTile(page, 'Checking', 'main');
    assert.deepStrictEqual(await page.evaluate(() => [balTotal.textContent, balStart.textContent, balIn.textContent, balOut.textContent]), ['£3,735.30', '£1,850.00', '£2,685.30', '−£800.00']);
    await closeSheet(page);
    await openTile(page, 'Marcus', 'main');
    assert.deepStrictEqual(await page.evaluate(() => [balTotal.textContent, balStart.textContent, balIn.textContent, balOut.textContent]), ['£3,550.00', '£2,750.00', '£800.00', '£0.00']);
    // in + out + start is always the balance (to the penny)
    const sums = await page.evaluate(() => ['checking', 'marcus', 'amex', 'barclays'].map(a => [balanceOf(a), +(sumAmounts(state[a].filter(isStartRow)) + sumAmounts(state[a].filter(r => !isStartRow(r)))).toFixed(2)]));
    sums.forEach(([a, b]) => assert.strictEqual(a, b));
    await closeSheet(page);
  });

  await step('a tap opens the right tab by itself: Pay off for a card that owes, My bank says for a card at £0 or in credit, Balance for Nationwide and Marcus', async () => {
    await openTile(page, 'Amex');
    assert.strictEqual(await openTab(page), 'main');
    assert.ok(await visible(page, '#btnPay'));
    await closeSheet(page);
    for (const bal of [0, 25]) {   // at £0, then in credit
      await page.evaluate(b => { state.amex = [{ row: 4, desc: 'Start', amount: b }]; renderAll(); }, bal);
      await openTile(page, 'Amex');
      assert.strictEqual(await openTab(page), 'bank', 'a card at ' + bal + ' did not open on My bank says');
      assert.ok(await visible(page, '#bankAmount') && !(await visible(page, '#btnPay')));
      await closeSheet(page);
    }
    for (const id of ['Checking', 'Marcus']) {
      await openTile(page, id);
      assert.strictEqual(await openTab(page), 'main');
      assert.ok(await visible(page, '#balTotal'));
      await closeSheet(page);
    }
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('the gap, card: owe 426.88 against 429.19 is £2.31 less at the bank, so money IN on the card', async () => {
    await openTile(page, 'Amex', 'bank');
    assert.deepStrictEqual((await bank(page)).label, 'My bank says I owe (£)');
    let b = await bank(page);
    assert.deepStrictEqual([b.pf, b.says, b.gap, b.note, b.button], ['£429.19', '—', '—', 'Type what your bank shows.', true]);
    await type(page, '426.88');
    b = await bank(page);
    assert.deepStrictEqual([b.pf, b.says, b.gap, b.note, b.btn, b.button], ['£429.19', '£426.88', '£2.31 less at the bank', 'Records £2.31 money in on Amex.', 'Add a £2.31 correction', true]);
    await type(page, '431');
    b = await bank(page);
    assert.deepStrictEqual([b.gap, b.note, b.btn], ['£1.81 more at the bank', 'Records £1.81 money out on Amex.', 'Add a £1.81 correction']);
    await closeSheet(page);
  });

  await step('the gap, accounts: I have 3,737.61 against 3,735.30 is £2.31 more at the bank, so money IN; Marcus with a thousands comma', async () => {
    await openTile(page, 'Checking', 'bank');
    let b = await bank(page);
    assert.strictEqual(b.label, 'My bank says I have (£)');
    await type(page, '3737.61');
    b = await bank(page);
    assert.deepStrictEqual([b.pf, b.says, b.gap, b.note, b.btn], ['£3,735.30', '£3,737.61', '£2.31 more at the bank', 'Records £2.31 money in on Nationwide.', 'Add a £2.31 correction']);
    await closeSheet(page);
    await openTile(page, 'Marcus', 'bank');
    await type(page, '3,549.99');
    b = await bank(page);
    assert.deepStrictEqual([b.pf, b.says, b.gap, b.note], ['£3,550.00', '£3,549.99', '£0.01 less at the bank', 'Records £0.01 money out on Marcus.']);
    await closeSheet(page);
  });

  await step('pence: a typed third decimal rounds once; sums that float (0.1 + 0.2) still match the bank at 0.30', async () => {
    await openTile(page, 'Amex', 'bank');
    await type(page, '426.884');
    assert.strictEqual((await bank(page)).says, '£426.88');
    await type(page, '426.886');
    assert.deepStrictEqual([(await bank(page)).says, (await bank(page)).gap], ['£426.89', '£2.30 less at the bank']);
    await closeSheet(page);
    await page.evaluate(() => { state.marcus = [{ row: 4, desc: 'start', amount: 0.1 }, { row: 5, desc: 'x', amount: 0.2 }]; renderAll(); });
    await openTile(page, 'Marcus', 'bank');
    await type(page, '0.30');
    const b = await bank(page);
    assert.deepStrictEqual([b.gap, b.button], ['All matches', false]);
    await closeSheet(page);
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('a gap of 0.00 says "All matches" in green and has no button', async () => {
    await openTile(page, 'Amex', 'bank');
    await type(page, '429.19');
    const b = await bank(page);
    assert.deepStrictEqual([b.gap, b.note, b.button, b.ask], ['All matches', '', false, false]);
    assert.ok(!(await visible(page, '#btnBank')));
    assert.ok(/emerald/.test(await page.getAttribute('#bankGapText', 'class')));
    await page.press('#bankAmount', 'Enter');   // Enter finds no button to press: nothing is sent
    assert.deepStrictEqual(await fixes(page), []);
    await closeSheet(page);
  });

  await step('empty, junk and over-large input: a red line, the sheet stays, nothing is sent', async () => {
    await openTile(page, 'Checking', 'bank');
    const err = () => page.evaluate(() => document.getElementById('bankAmountErr').classList.contains('hidden') ? null : document.getElementById('bankAmountErr').textContent);
    await page.click('#btnBank');
    assert.strictEqual(await err(), 'Add what your bank says');
    for (const junk of ['abc', '12.5.5', '-', '--5', '1,0.2', '£']) {
      await type(page, junk);
      assert.strictEqual(await err(), null, 'the red line stayed while typing ' + junk);
      await page.click('#btnBank');
      assert.ok(/^(Type an amount, like 426\.88|Add what your bank says)$/.test(await err()), junk + ' -> ' + await err());
      assert.ok(await shown(page));
    }
    await type(page, '2000000');
    await page.click('#btnBank');
    assert.ok(/£1,000,000/.test(await err()), await err());
    assert.deepStrictEqual(await fixes(page), []);
    assert.deepStrictEqual(await page.evaluate(() => MOCK.calls.filter(c => c.action === 'addTransactionBundle').length), 0);
    await closeSheet(page);
  });

  await step('a minus turns it round (a card in credit, an account overdrawn): worked out in pence, and the words say so', async () => {
    const r = await page.evaluate(() => ({
      credit: bankGap(-429.19, -25, true), owing: bankGap(-429.19, 429.19, true), over: bankGap(3735.3, -50, false), same: bankGap(3735.3, 3735.3, false),
      signs: ['-5', '−5', '–5', ' - 5.50 ', '-£5', '5', '£5', '', '  ', 'x', '-', '1,234.5'].map(parseSigned),
    }));
    assert.deepStrictEqual(r.credit, { pf: 429.19, bank: -25, gap: -454.19, fix: 454.19 });   // owes less than it says, by a lot: money in
    assert.deepStrictEqual(r.owing, { pf: 429.19, bank: 429.19, gap: 0, fix: 0 });
    assert.deepStrictEqual(r.over, { pf: 3735.3, bank: -50, gap: -3785.3, fix: -3785.3 });
    assert.deepStrictEqual(r.same, { pf: 3735.3, bank: 3735.3, gap: 0, fix: 0 });
    assert.deepStrictEqual(r.signs, [-5, -5, -5, -5.5, -5, 5, 5, null, null, NaN, NaN, 1234.5]);
    // on screen: Nationwide overdrawn, and Amex in credit
    await openTile(page, 'Checking', 'bank');
    await type(page, '-50');
    let b = await bank(page);
    assert.deepStrictEqual([b.says, b.gap, b.note], ['−£50.00', '£3,785.30 less at the bank', 'Records £3,785.30 money out on Nationwide.']);
    assert.ok(/overdrawn/.test(await text(page, '#bankHint')));
    await closeSheet(page);
    await openTile(page, 'Amex', 'bank');
    await type(page, '-25');
    b = await bank(page);
    assert.deepStrictEqual([b.says, b.gap, b.note], ['−£25.00', '£454.19 less at the bank', 'Records £454.19 money in on Amex.']);
    assert.ok(/in credit/.test(await text(page, '#bankHint')));
    await closeSheet(page);
  });

  await step('Add a correction (card): one row on that card, money in, "Bank correction", just me: nothing in Owed; the balance then matches', async () => {
    const owedBefore = await page.evaluate(() => [state.checking.length, state.checking.filter(r => r.need).length]);
    await openTile(page, 'Amex', 'bank');
    await type(page, '426.88');
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    assert.deepStrictEqual([p.account, p.merchant, Number(p.grossAmount), p.isRefund, p.splits, Number(p.marcusShare), p.markNeed], ['amex', 'Bank correction', 2.31, true, [], 0, false]);
    assert.ok(p.clientId, 'no clientId, so a resend could save it twice');
    assert.ok(!(await shown(page)), 'the sheet closes');
    assert.deepStrictEqual(await rowsOf(page, 'amex'), [[2.31, false, false]]);
    assert.strictEqual(await page.evaluate(() => balanceOf('amex')), -426.88);
    assert.strictEqual(await text(page, '#kpiAmex'), '−£426.88');
    assert.deepStrictEqual(await page.evaluate(() => [state.checking.length, state.checking.filter(r => r.need).length]), owedBefore, 'the correction touched Nationwide or Owed');
    assert.deepStrictEqual(await rowsOf(page, 'checking'), []);
    assert.strictEqual((await fixes(page)).length, 1);
    await openTile(page, 'Amex', 'bank');
    await type(page, '426.88');
    assert.strictEqual((await bank(page)).gap, 'All matches');
    await closeSheet(page);
  });

  await step('the toast says what was added and offers Undo, which takes the row out again (one delete, on the right row)', async () => {
    assert.deepStrictEqual(await toastParts(page), ['Added a £2.31 correction', 'Undo']);
    const row = await page.evaluate(() => state.amex.find(r => r.desc === 'Bank correction').row);
    const d = await sendsAndSettles(page, 'deleteTransactionRow', () => page.click('#toastAction'));
    assert.deepStrictEqual([d.acct, d.row, d.expect], ['amex', row, { desc: 'Bank correction', amount: 2.31 }]);
    assert.deepStrictEqual(await rowsOf(page, 'amex'), []);
    assert.strictEqual(await page.evaluate(() => balanceOf('amex')), -429.19);
    assert.strictEqual(await text(page, '#kpiAmex'), '−£429.19');
  });

  await step('Add a correction (Nationwide, money out): the other sign, on checking; Marcus too', async () => {
    await openTile(page, 'Checking', 'bank');
    await type(page, '3730.30');   // £5.00 less at the bank
    assert.strictEqual((await bank(page)).note, 'Records £5.00 money out on Nationwide.');
    let p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    assert.deepStrictEqual([p.account, p.merchant, Number(p.grossAmount), p.isRefund, p.markNeed], ['checking', 'Bank correction', 5, false, false]);
    assert.deepStrictEqual(await rowsOf(page, 'checking'), [[-5, false, false]]);
    assert.strictEqual(await page.evaluate(() => balanceOf('checking')), 3730.3);
    await openTile(page, 'Marcus', 'bank');
    await type(page, '3551.5');
    p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    assert.deepStrictEqual([p.account, Number(p.grossAmount), p.isRefund], ['marcus', 1.5, true]);
    assert.strictEqual(await page.evaluate(() => balanceOf('marcus')), 3551.5);
    // a correction is no spending: it stays out of Spending's real figures (the month's charged and each category's)
    const spend = await page.evaluate(() => {
      const sum = st => { const r = summariseSpend(st, {}, null); return [+r.charged.toFixed(2), JSON.stringify(r.categories.map(c => [c.cat, c.charged]))]; };
      const withFix = sum({ ...state, amex: state.amex.concat([{ row: 90, desc: 'Bank correction', amount: -40 }, { row: 91, desc: 'bank  CORRECTION', amount: 7 }]) });
      return { plain: sum(state), withFix, viaSpendFor: spendFor(activeMonth, {}, { field: 'charged' }).sum.charged };
    });
    assert.ok(spend.plain[0] > 0, 'no spending in the test month to compare');
    assert.deepStrictEqual(spend.withFix, spend.plain);
    assert.strictEqual(spend.viaSpendFor, spend.plain[0]);
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('over £100 asks "Is that right?" first: Check it saves nothing, closing saves nothing, Yes saves one; exactly £100.00 does not ask', async () => {
    const before = (await fixes(page)).length;
    await openTile(page, 'Marcus', 'bank');
    await type(page, '3000');   // £551.50 less at the bank
    await page.click('#btnBank');
    let b = await bank(page);
    assert.ok(b.ask && !b.button && /^That is £551\.50 away from what PaydayFlow says\. Is that right\?$/.test(b.askText), JSON.stringify(b));
    assert.strictEqual((await fixes(page)).length, before, 'sent before the question was answered');
    await page.click('#btnBankNo');
    b = await bank(page);
    assert.ok(!b.ask && b.button);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'bankAmount');
    assert.strictEqual((await fixes(page)).length, before);
    await page.click('#btnBank');   // asked again, then the sheet is closed instead of answering
    assert.ok((await bank(page)).ask);
    await page.keyboard.press('Escape');
    assert.ok(!(await shown(page)));
    assert.strictEqual((await fixes(page)).length, before, 'closing the question saved something');
    await openTile(page, 'Marcus', 'bank');
    assert.ok(!(await bank(page)).ask, 'the question is still up after the sheet was reopened');
    await type(page, '3000');
    await page.click('#btnBank');
    await type(page, '3001');   // typing again drops the question, as it is a different figure now
    assert.ok(!(await bank(page)).ask);
    await page.click('#btnBank');
    await page.waitForTimeout(450);   // (a tap on Yes straight away is ignored, see the next steps)
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBankYes'));
    assert.deepStrictEqual([p.account, Number(p.grossAmount), p.isRefund], ['marcus', 550.5, false]);
    assert.strictEqual((await fixes(page)).length, before + 1, 'more than one row saved');
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
    // exactly £100.00 away: no question
    await openTile(page, 'Checking', 'bank');
    await type(page, String(await page.evaluate(() => balanceOf('checking') + 100)));
    assert.strictEqual((await bank(page)).note.slice(0, 22), 'Records £100.00 money ');
    const q = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    assert.strictEqual(Number(q.grossAmount), 100);
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('Back and Escape close the sheet on either tab (one step in the history)', async () => {
    for (const tab of ['main', 'bank']) {
      await openTile(page, 'Barclays', tab);
      assert.ok(await shown(page));
      await back(page);
      await page.waitForSelector('#payModal.hidden', { state: 'attached' });
    }
    await openTile(page, 'Checking', 'bank');
    await page.keyboard.press('Escape');
    assert.ok(!(await shown(page)));
    assert.strictEqual(await page.evaluate(() => history.state && history.state.pfDepth || 0), 0, 'a step of the history was left behind');
  });

  await step('Pub mode: every £ figure in the sheets is masked (the amount being typed stays; it is masked when not in focus), toasts too', async () => {
    await page.evaluate(() => setPub(true));
    await openTile(page, 'Checking', 'main');
    assert.deepStrictEqual(await page.evaluate(() => [balTotal.textContent, balStart.textContent, balIn.textContent, balOut.textContent]), ['£•••', '£•••', '£•••', '−£•••']);
    await page.click('#payTab_bank');
    const want = await page.evaluate(() => +(balanceOf('checking') + 2.31).toFixed(2));
    await type(page, String(want));
    const all = await page.evaluate(() => [...document.querySelectorAll('#payModal [role="dialog"] *')].filter(e => !e.children.length && e.tagName !== 'INPUT' && e.getClientRects().length).map(e => e.textContent).join('|'));
    assert.ok(!/\d/.test(all), 'a figure shows in Pub mode: ' + all);
    assert.strictEqual(await page.inputValue('#bankAmount'), String(want));   // what is typed is still there to edit
    assert.deepStrictEqual((await bank(page)).gap, '£••• more at the bank');
    await page.evaluate(() => document.activeElement.blur());
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById('bankAmount')).webkitTextSecurity), 'disc', 'the unfocused box shows its figure');
    await page.evaluate(() => document.getElementById('bankAmount').focus());
    assert.notStrictEqual(await page.evaluate(() => getComputedStyle(document.getElementById('bankAmount')).webkitTextSecurity), 'disc', 'the box being typed in is masked');
    await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    assert.deepStrictEqual(await toastParts(page), ['Added a £••• correction', 'Undo']);
    await page.evaluate(() => setPub(false));
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('offline: the correction is kept on this device like a spend and sent when back online', async () => {
    await page.evaluate(() => { setPub(false); saveOutbox([]); });
    const ctxPage = page.context();
    await openTile(page, 'Amex', 'bank');
    const want = await page.evaluate(() => balanceOf('amex'));
    await type(page, (-want - 1.25).toFixed(2));   // owes £1.25 less than shown: money in £1.25
    assert.strictEqual((await bank(page)).note, 'Records £1.25 money in on Amex.');
    await ctxPage.setOffline(true);
    try {
      await page.click('#btnBank');
      const queued = await page.evaluate(() => loadOutbox().map(x => [x.payload.merchant, x.payload.account, x.payload.grossAmount, x.payload.isRefund]));
      assert.deepStrictEqual(queued, [['Bank correction', 'amex', 1.25, true]]);
      assert.deepStrictEqual(await rowsOf(page, 'amex'), [[1.25, true, false]]);   // shown at once, "saving…"
      assert.ok(/[Ss]aved on this device/.test(await text(page, '#toast')), await text(page, '#toast'));
    } finally { await ctxPage.setOffline(false); }
    await page.evaluate(() => { flushOutbox(); });
    await page.waitForFunction(() => loadOutbox().length === 0 && apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 15000 });
    assert.strictEqual((await fixes(page)).filter(x => x.account === 'amex' && Number(x.grossAmount) === 1.25).length, 1, 'sent more or less than once');
  });

  // ---- fixes after the reviews (K1-K6) ----
  await step('K1: while something for the account waits in the queue (sent or set aside) My bank says refuses, in plain words; Balance still shows', async () => {
    const ctxPage = page.context();
    await ctxPage.setOffline(true);   // (nothing waiting is sent meanwhile)
    try {
      // What each kind of waiting item touches: [payload, the accounts it is on]
      const kinds = await page.evaluate(() => {
        const base = { sheetName: activeMonth, merchant: 'Test item', grossAmount: 5, isRefund: false, splits: [], marcusShare: 0 };
        const table = [
          ['a spend on Amex', { ...base, account: 'amex' }, ['amex']],
          ['a refund on Nationwide', { ...base, account: 'checking', isRefund: true }, ['checking']],
          ['a correction on Marcus', { ...base, account: 'marcus', merchant: 'Bank correction' }, ['marcus']],
          ['a payment of Amex from Barclays', { ...base, account: 'amex', payFrom: 'barclays', isRefund: true }, ['amex', 'barclays']],
          ['a payment of Barclays from Nationwide', { ...base, account: 'barclays', payFrom: 'checking', isRefund: true }, ['barclays', 'checking']],
          ['a card spend with a share (lands on Nationwide)', { ...base, account: 'amex', splits: [{ person: 'Amelia', amount: 2, need: true }] }, ['amex', 'checking']],
          ['a card spend with a savings share', { ...base, account: 'barclays', marcusShare: 2 }, ['barclays', 'checking', 'marcus']],
          ['an I owe', { sheetName: activeMonth, merchant: 'Test item', person: 'Amelia', grossAmount: 5, iOwe: true }, ['checking']],
          ['an Undo of a delete (puts rows back)', { sheetName: activeMonth, restore: true, spend: { acct: 'barclays' }, rows: [{ acct: 'checking' }] }, ['barclays', 'checking']],
          ['an Undo of a delete that puts a part-paid share back (on Nationwide)', { sheetName: activeMonth, restore: true, spend: { acct: 'barclays' }, rows: [], untrim: [{ row: 5 }] }, ['barclays', 'checking']],
        ];
        return table.map(([name, p, accts]) => {
          saveOutbox([]);
          queueSpend({ ...p, clientId: newClientId() });
          const set = ['amex', 'barclays', 'checking', 'marcus'].filter(a => queuedFor(a));
          saveOutbox([]);
          return [name, set, accts];
        });
      });
      kinds.forEach(([name, set, accts]) => assert.deepStrictEqual(set, ['amex', 'barclays', 'checking', 'marcus'].filter(a => accts.includes(a)), name));
      // on screen: a spend waiting for Nationwide
      await page.evaluate(() => queueSpend({ sheetName: activeMonth, merchant: 'Test item', grossAmount: 5, isRefund: false, account: 'checking', splits: [], marcusShare: 0, clientId: newClientId() }));
      await openTile(page, 'Checking', 'main');
      assert.ok(await visible(page, '#balTotal'), 'the Balance tab is not shown');
      await page.click('#payTab_bank');
      assert.ok(await visible(page, '#bankBlock') && !(await visible(page, '#bankForm')) && !(await visible(page, '#bankAmount')) && !(await visible(page, '#btnBank')));
      assert.strictEqual(await text(page, '#bankBlock'), 'Something for Nationwide is still waiting to send. Check against your bank once it has gone.');
      const sentBefore = (await fixes(page)).length, rowsBefore = await rowsOf(page, 'checking');
      await page.evaluate(() => { bankAmount.value = '9999'; submitBank(); });   // (a press that gets past the hidden button)
      assert.strictEqual((await fixes(page)).length, sentBefore);
      assert.deepStrictEqual(await rowsOf(page, 'checking'), rowsBefore);
      // set aside: its own words
      await page.evaluate(() => { const x = loadOutbox()[0]; updateOutboxItem(x.id, { setAside: 'Mock refusal', asideKind: 'refused' }); renderAll(); });
      assert.ok(/set aside.*Not sent/.test(await text(page, '#bankBlock')), await text(page, '#bankBlock'));
      // an item for another account does not stop it; once the queue is empty it works again
      await page.evaluate(() => { saveOutbox([]); queueSpend({ sheetName: activeMonth, merchant: 'Test item', grossAmount: 5, isRefund: false, account: 'amex', splits: [], marcusShare: 0, clientId: newClientId() }); renderAll(); });
      assert.ok(await visible(page, '#bankForm') && !(await visible(page, '#bankBlock')), 'an Amex item stopped Nationwide');
      await page.evaluate(() => { saveOutbox([]); updateSyncUi(); renderAll(); });
      assert.ok(await visible(page, '#bankForm'));
    } finally { await page.evaluate(() => { saveOutbox([]); updateSyncUi(); }); await ctxPage.setOffline(false); }
    await closeSheet(page);
  });

  await step('K2: a Nationwide money-in correction is not in Owed (Paid back) and counts as no payback', async () => {
    await page.evaluate(() => { setSplitPanel('settled'); });
    const before = await page.evaluate(() => document.getElementById('panel_settled').innerHTML);
    const rowsBefore = await page.evaluate(() => state.checking.length);
    await openTile(page, 'Checking', 'bank');
    await type(page, String(await page.evaluate(() => +(balanceOf('checking') + 2.31).toFixed(2))));
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    assert.deepStrictEqual([p.account, Number(p.grossAmount), p.isRefund], ['checking', 2.31, true]);
    assert.strictEqual(await page.evaluate(() => state.checking.length), rowsBefore + 1);
    assert.strictEqual(await page.evaluate(() => document.getElementById('panel_settled').innerHTML), before, 'Paid back changed');
    assert.ok(!/bank correction/i.test(await page.evaluate(() => document.getElementById('panel_settled').textContent)));
    // as the shop-by-shop payback: not a payback for a card shop called "Correction" either (the words end with its name)
    assert.strictEqual(await page.evaluate(() => paybacksByShop(state, ['correction', 'lidl'], null)['correction']), undefined);
    await page.evaluate(() => { setSplitPanel('pending'); forceSyncSheet(); });
    await idle(page);
  });

  await step('K3: the over-£100 question belongs to the gap it showed: a sync that moves the gap drops it for good; Yes right after it appears does nothing; focus is on Check it', async () => {
    const before = (await fixes(page)).length;
    await openTile(page, 'Marcus', 'bank');
    await type(page, '2000');   // about £1,000 less than PaydayFlow says
    await page.click('#btnBank');
    assert.ok((await bank(page)).ask);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'btnBankNo', 'the focus is not on Check it');
    // a sync lands and the gap is different (still over £100): the question goes, the button is back, and nothing is saved
    await page.evaluate(() => { state.marcus = state.marcus.concat([{ row: 90, desc: 'extra', amount: 60 }]); renderAll(); });
    let b = await bank(page);
    assert.ok(!b.ask && b.button, 'the question stayed up for a gap it did not ask about: ' + JSON.stringify(b));
    await page.evaluate(() => bankAskYes());   // (a late tap on a Yes that is no longer there)
    assert.strictEqual((await fixes(page)).length, before);
    // the gap comes back to the one it asked about: the old question stays gone (it would have Yes live at once)
    await page.evaluate(() => { state.marcus = state.marcus.filter(r => r.row !== 90); renderAll(); });
    b = await bank(page);
    assert.ok(!b.ask && b.button, 'the old question came back with the gap: ' + JSON.stringify(b));
    await page.evaluate(() => bankAskYes());
    assert.strictEqual((await fixes(page)).length, before, 'a Yes on the old question saved');
    await page.evaluate(() => { state.marcus = state.marcus.concat([{ row: 90, desc: 'extra', amount: 60 }]); renderAll(); });
    // a double tap: the second tap lands on Yes within the guard time and is ignored
    await page.evaluate(() => { document.getElementById('btnBank').click(); document.getElementById('btnBankYes').click(); });
    assert.ok((await bank(page)).ask, 'the question went away');
    await page.waitForTimeout(100);
    assert.strictEqual((await fixes(page)).length, before, 'a double tap saved the correction');
    // the same gap, after the guard: Yes saves one, for the figure that was asked about
    await page.waitForTimeout(400);
    const want = await page.evaluate(() => +(balanceOf('marcus') - 2000).toFixed(2));   // (the balance as the sync left it)
    const p = await sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBankYes'));
    assert.deepStrictEqual([p.account, Number(p.grossAmount), p.isRefund], ['marcus', want, false]);
    assert.strictEqual((await fixes(page)).length, before + 1);
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('K4: Undo takes out the NEW row, not an older identical correction in a higher row', async () => {
    // two identical corrections on Amex (£2.31 each); the first is then deleted, so the third goes into the first one's row, below the second
    const fix231 = async () => {
      const want = await page.evaluate(() => +(-balanceOf('amex') - 2.31).toFixed(2));
      await openTile(page, 'Amex', 'bank');
      await type(page, String(want));
      return sendsAndSettles(page, 'addTransactionBundle', () => page.click('#btnBank'));
    };
    await fix231();
    await fix231();
    const rows = await page.evaluate(() => state.amex.filter(r => r.desc === 'Bank correction' && r.amount === 2.31).map(r => r.row).sort((a, b) => a - b));
    assert.strictEqual(rows.length, 2);
    await page.evaluate(r => apiCall('deleteTransactionRow', { sheetName: activeMonth, acct: 'amex', row: r, expect: { desc: 'Bank correction', amount: 2.31 } }).then(() => forceSyncSheet()), rows[0]);
    await idle(page);
    await fix231();
    const now = await page.evaluate(() => state.amex.filter(r => r.desc === 'Bank correction' && r.amount === 2.31).map(r => r.row).sort((a, b) => a - b));
    assert.deepStrictEqual(now, rows, 'the new correction should be in the freed lower row');
    assert.deepStrictEqual(await toastParts(page), ['Added a £2.31 correction', 'Undo']);
    const d = await sendsAndSettles(page, 'deleteTransactionRow', () => page.click('#toastAction'));
    assert.strictEqual(d.row, rows[0], 'Undo deleted row ' + d.row + ', the older correction, not the new one in row ' + rows[0]);
    assert.deepStrictEqual(await page.evaluate(() => state.amex.filter(r => r.desc === 'Bank correction' && r.amount === 2.31).map(r => r.row)), [rows[1]]);
    // no Undo when the new row cannot be told: two new matching rows at once (offerUndo is watched for the call)
    const offered = await page.evaluate(() => {
      const known = new Set(state.amex.filter(r => !r.pending).map(r => r.row)), real = offerUndo;
      let n = 0;
      offerUndo = (...a) => { n++; return real(...a); };
      try {
        state.amex.push({ row: 150, desc: 'Bank correction', amount: 2.31 }, { row: 151, desc: 'Bank correction', amount: 2.31 });
        offerBankUndo(activeMonth, 'amex', 2.31, known);
        const two = n;
        state.amex.pop();   // one new row only: Undo is offered
        offerBankUndo(activeMonth, 'amex', 2.31, known);
        return [two, n];
      } finally { offerUndo = real; }
    });
    assert.deepStrictEqual(offered, [0, 1], 'Undo offered for a row it could not pick out, or not for a clear one');
    await page.evaluate(() => forceSyncSheet());
    await idle(page);
  });

  await step('K5: in an older month My bank says is a plain note, no box and no button', async () => {
    await openTile(page, 'Checking', 'bank');
    assert.ok(await visible(page, '#bankAmount'));
    await page.evaluate(() => { window.__newest = activeMonth; activeMonth = 'Other Payday 2026'; renderAll(); });
    try {
      assert.ok(await visible(page, '#bankBlock') && !(await visible(page, '#bankAmount')) && !(await visible(page, '#btnBank')));
      assert.strictEqual(await text(page, '#bankBlock'), 'Check against your bank in the newest month.');
      await page.click('#payTab_main');   // the Balance tab still shows
      assert.ok(await visible(page, '#balTotal'));
    } finally { await page.evaluate(() => { activeMonth = window.__newest; renderAll(); }); }
    await page.click('#payTab_bank');
    assert.ok(await visible(page, '#bankAmount') && !(await visible(page, '#bankBlock')));
    await closeSheet(page);
  });

  await step('K6: the sign switch gives what a typed minus gives (card: I owe | In credit; account: I have | Overdrawn), both ways round', async () => {
    const same = async (id, figure, labels) => {
      await openTile(page, id, 'bank');
      assert.deepStrictEqual(await page.evaluate(() => [bankSign_pos.textContent, bankSign_neg.textContent, bankSign_pos.getAttribute('aria-pressed')]), [labels[0], labels[1], 'true']);
      await type(page, '-' + figure);
      const minus = await bank(page);
      await type(page, figure);
      assert.notDeepStrictEqual((await bank(page)).gap, minus.gap, 'plus and minus gave the same gap');
      await page.click('#bankSign_neg');
      const sw = await bank(page);
      assert.strictEqual(await page.getAttribute('#bankSign_neg', 'aria-pressed'), 'true');
      assert.deepStrictEqual([sw.says, sw.gap, sw.note, sw.btn], [minus.says, minus.gap, minus.note, minus.btn]);
      await type(page, '-' + figure);   // a typed minus on top of the switch stays negative (F2: the two do not cancel out)
      assert.deepStrictEqual([(await bank(page)).says, (await bank(page)).gap], [minus.says, minus.gap]);
      await page.click('#bankSign_pos');   // the switch back to the plain side: the typed minus alone still makes it negative
      assert.deepStrictEqual((await bank(page)).gap, minus.gap);
      await type(page, figure);
      const box = await page.evaluate(() => [bankSign_pos, bankSign_neg].map(b => b.getBoundingClientRect().height));
      box.forEach(h => assert.ok(h >= 44, 'a switch button is ' + h + 'px high'));
      await closeSheet(page);
    };
    await same('Amex', '25', ['I owe', 'In credit']);
    await same('Checking', '50', ['I have', 'Overdrawn']);
    // the switch saves the same row a minus does, and a gap that was asked about is dropped when it is tapped
    await openTile(page, 'Amex', 'bank');
    await type(page, '25');
    await page.click('#bankSign_neg');
    await page.click('#btnBank');
    assert.ok((await bank(page)).ask);
    await page.click('#bankSign_pos');
    assert.ok(!(await bank(page)).ask, 'the question outlived a change of sign');
    await closeSheet(page);
    // it starts at I owe / I have each time the sheet opens
    await openTile(page, 'Amex', 'bank');
    assert.strictEqual(await page.getAttribute('#bankSign_pos', 'aria-pressed'), 'true');
    await closeSheet(page);
  });

  // ---- widths and both colour schemes: nothing wraps or spills at 344 ----
  for (const scheme of ['dark', 'light']) {
    await step(`${scheme}, 344 px: no label, figure, tab or button wraps, and nothing spills sideways, on any tab of any sheet (even the widest gap)`, async () => {
      const { ctx, page: p } = await open(at(344, scheme));
      try {
        const wraps = () => p.evaluate(() => {
          const bad = [], d = document.querySelector('#payModal [role="dialog"]');
          if (d.scrollWidth > d.clientWidth) bad.push('the sheet scrolls sideways');
          [...d.querySelectorAll('button, label, .whitespace-nowrap, #bankNote, #bankHint')].filter(e => e.getClientRects().length && !e.closest('#payFromList')).forEach(e => {
            const r = document.createRange(); r.selectNodeContents(e);
            const lines = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size;
            const b = e.getBoundingClientRect();
            if (lines > 1 && !/^(bankNote|bankHint|payNothing)$/.test(e.id)) bad.push((e.id || e.textContent.trim()).slice(0, 30) + ' wraps');
            if (b.right > innerWidth + 0.5 || b.left < -0.5) bad.push((e.id || e.textContent.trim()).slice(0, 30) + ' is off screen');
          });
          return bad;
        });
        for (const [id, typed] of [['Amex', '12345.67'], ['Barclays', '-1,234.50'], ['Checking', '12,345.67'], ['Marcus', '0.01']]) {
          await p.evaluate(() => { document.getElementById('bankAmount').value = ''; });
          await p.click('#payTile' + id);
          assert.deepStrictEqual(await wraps(), [], id + ' first tab');
          await p.click('#payTab_bank');
          await p.fill('#bankAmount', typed);
          assert.deepStrictEqual(await wraps(), [], id + ' bank tab, ' + typed);
          await p.click('#bankSign_neg');
          assert.deepStrictEqual(await wraps(), [], id + ' sign switch on the other side');
          await p.click('#bankSign_pos');
          if (typed.length > 4) {   // over £100 away: the question, then the long button text
            await p.click('#btnBank');
            assert.ok((await bank(p)).ask);
            assert.deepStrictEqual(await wraps(), [], id + ' the question');
          }
          await p.evaluate(() => closePayModal());
        }
        await p.evaluate(() => { setPub(true); });
        await p.click('#payTileChecking');
        await p.click('#payTab_bank');
        await p.fill('#bankAmount', '12345.67');
        assert.deepStrictEqual(await wraps(), [], 'Pub mode');
      } finally { await ctx.close(); }
    });
  }

  await step('the sheet follows the unfolded Fold (749 px wide) and a wide desktop: centred, nothing spills', async () => {
    for (const opts of [at(749), { viewport: { width: 1280, height: 800 }, colorScheme: 'light' }]) {
      const { ctx, page: p } = await open(opts);
      try {
        await p.click('#payTileMarcus');
        await p.click('#payTab_bank');
        await p.fill('#bankAmount', '3000');
        const r = await p.evaluate(() => { const d = document.querySelector('#payModal [role="dialog"]'), b = d.getBoundingClientRect(); return { sideways: d.scrollWidth > d.clientWidth, within: b.left >= 0 && b.right <= innerWidth, top: b.top >= 0 }; });
        assert.deepStrictEqual(r, { sideways: false, within: true, top: true });
      } finally { await ctx.close(); }
    }
  });
});
