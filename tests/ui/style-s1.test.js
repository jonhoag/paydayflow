// Screen tests, real Chrome: style batch S1 (2026-12-20), behaviour and words. Empty states say what is true (5.8), a
// typed amount the Owed sheet can't read says so, "Someone paid for me" never leaves focus on a hidden box, Pub mode
// hides a figure that sits in free text ("£50 cash") everywhere it is drawn, the Balance sheet's "Money out" is plain
// text, and every "tap again" button has one red look and keeps its 44px tap area.
// Uses the test page (real index.html, pretend backend); see tests/lib/ui.js. Every name and amount here is made up.
//
//   node tests/ui/style-s1.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, appSource } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });
// A figure showing: £ then a digit, or digits with pence. The made-up description "£50 cash" must never reach the screen in Pub mode.
const FIGURE = /£\s*\d|\d[\d,]*\.\d\d\b/;
// Everything a container shows or says: its text, plus the aria-labels and titles under it.
const said = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(root => [root.textContent, ...[root, ...root.querySelectorAll('*')].flatMap(e => [e.getAttribute('aria-label'), e.getAttribute('title')])].filter(Boolean).join(' | ')).join(' || '), sel);

uiSuite(async ({ open, step }) => {
  for (const width of [344, 411]) {
    const { page } = await open(at(width));
    const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));

    await step(`${width}: Activity says "Nothing matches." for a search or account filter that finds nothing, and "Loading…" while loading`, async () => {
      await page.click('nav button[data-nav="activity"]');
      await page.evaluate(() => { document.getElementById('txSearch').value = 'zzzzqqq'; renderTransactions(); });
      assert.strictEqual((await page.textContent('#txListContainer')).trim(), 'Nothing matches.');
      await page.evaluate(() => { document.getElementById('txSearch').value = ''; renderTransactions(); });
      assert.ok((await page.textContent('#txListContainer')).trim().length > 0, 'the list is blank with no search');
      // An account filter alone that finds nothing says the same.
      await page.evaluate(() => { window.keptRows = state.checking; state.checking = []; txFilter = 'checking'; renderTransactions(); });
      assert.strictEqual((await page.textContent('#txListContainer')).trim(), 'Nothing matches.');
      await page.evaluate(() => { state.checking = window.keptRows; txFilter = 'all'; renderTransactions(); });
      await page.evaluate(() => { state.loading = true; document.getElementById('txSearch').value = 'zzzzqqq'; renderTransactions(); });
      assert.strictEqual((await page.textContent('#txListContainer')).trim(), 'Loading…');
      await page.evaluate(() => { state.loading = false; document.getElementById('txSearch').value = ''; renderAll(); });
    });

    await step(`${width}: the Paid back tab with no rows says so; Bills with the filter hiding them all says "No bills match", not "All clear"`, async () => {
      await page.evaluate(() => { state.checking = []; renderAll(); });
      assert.ok(/Nothing paid back yet/.test(await page.textContent('#panel_settled')), await page.textContent('#panel_settled'));
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#panel_settled svg').length), 0, 'no green tick: nothing paid back is not "all done"');
      await page.evaluate(() => { state.budgets = [{ row: 5, name: 'Rent', amount: -500, isRecurring: true }]; budFilter = 'events'; renderAll(); });
      assert.strictEqual((await page.textContent('#upcomingBudgetsList')).trim(), 'No bills match');
      await page.evaluate(() => { budFilter = 'all'; state.budgets = [{ row: 5, name: 'Rent', amount: 0, isRecurring: true }]; renderAll(); });
      assert.strictEqual((await page.textContent('#upcomingBudgetsList')).trim(), 'All clear');
      await page.evaluate(() => { state.budgets = []; renderAll(); });
    });

    await step(`${width}: the Owed paid-back sheet says what is wrong with an amount it can't read ("12,50") and clears when it can`, async () => {
      await page.evaluate(() => { state.checking.push({ row: 150, acct: 'checking', desc: 'kim Takeaway', amount: 20, need: true, clientTs: Date.now() }); renderAll(); openOwedPay('kim'); });
      assert.ok(await page.evaluate(() => !document.getElementById('owedPayModal').classList.contains('hidden')), 'the sheet did not open');
      await page.fill('#owedPayAmount', '12,50');
      const msg = () => page.evaluate(() => { const m = document.getElementById('owedPayMsg'); return { text: m.textContent, shown: m.getClientRects().length > 0, save: document.getElementById('btnOwedPay').disabled }; });
      assert.deepStrictEqual(await msg(), { text: 'Type an amount, like 12.50', shown: true, save: true });
      await page.fill('#owedPayAmount', '12.50');
      assert.deepStrictEqual(await msg(), { text: '', shown: false, save: false });
      await page.evaluate(() => closeOwedPay());
    });

    await step(`${width}: "Someone paid for me" with nobody picked says so by the chips and focuses the first chip, not the hidden name box`, async () => {
      await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
      await page.fill('#inpAmount', '40');
      await page.click('#whoRow:not(.hidden), #whoSeg_other:not(.hidden)');
      await page.click('#whoListRows [data-arg="iowe"]');
      await page.click('#btnIOweDone');
      const r = await page.evaluate(() => {
        const a = document.activeElement, note = document.getElementById('iOweNameErr');
        return { err: note.textContent, errShown: note.getClientRects().length > 0, inChips: !!a.closest('#iOweWho'), onScreen: a.getClientRects().length > 0, nameHidden: document.getElementById('iOweName').getClientRects().length === 0 };
      });
      assert.deepStrictEqual(r, { err: 'Pick who paid', errShown: true, inChips: true, onScreen: true, nameHidden: true });
      assert.strictEqual(await page.getAttribute('#iOweWho', 'aria-describedby'), 'iOweNameErr');
      // Opened again, the step starts with no message and no link to one.
      await page.evaluate(() => { closeWhoList(); openWhoList(); });
      await page.click('#whoListRows [data-arg="iowe"]');
      const again = await page.evaluate(() => ({ shown: document.getElementById('iOweNameErr').getClientRects().length > 0, link: document.getElementById('iOweWho').getAttribute('aria-describedby') }));
      assert.deepStrictEqual(again, { shown: false, link: null });
      await page.evaluate(() => { closeWhoList(); closeAddModal(); });
    });

    await step(`${width}: Pub mode: "£50 cash" shows no figure in Not sent, Owed, Activity, Bills, the search chip, the bill form and the delete question`, async () => {
      await page.evaluate(() => {
        const now = Date.now();
        state.checking.push({ row: 151, acct: 'checking', desc: 'kim £50 cash', amount: 20, need: true, clientTs: now - 2 });
        state.checking.push({ row: 152, acct: 'checking', desc: '£50 cash', amount: -3, clientTs: now - 3 });
        state.budgets = [{ row: 6, name: '£50 gift', amount: -30, isRecurring: false }];
        saveOutbox([{ id: 'p1', payload: { sheetName: activeMonth, account: 'amex', merchant: '£50 cash', grossAmount: 8.4, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'p1' }, setAside: 'Your sheet turned down this payment.' }]);
        updateSyncUi();
        renderAll();
        openNotSentModal();
        pendingDelete = null;
        openBudgetFormForRow(6);   // open before Pub goes on: the title must be redrawn by setPub
        openDeleteAsk({ item: { desc: '£50 cash' }, plan: { stays: [{ key: 'kim', how: 'keep' }] } });
        setPub(true);
      });
      const leaks = {};
      leaks.notSent = FIGURE.test(await said(page, '#nsList'));
      leaks.owed = FIGURE.test((await said(page, '#panel_pending')).replace(/£•••/g, ''));
      leaks.activity = FIGURE.test(await page.evaluate(() => [...document.querySelectorAll('#txListContainer .tx-row')].map(b => b.textContent + (b.getAttribute('aria-label') || '')).join(' ')));
      leaks.bills = FIGURE.test(await said(page, '#upcomingBudgetsList'));
      leaks.billForm = FIGURE.test(await page.textContent('#budFormTitle'));
      leaks.deleteAsk = FIGURE.test(await page.textContent('#deleteAskTitle'));
      assert.deepStrictEqual(leaks, { notSent: false, owed: false, activity: false, bills: false, billForm: false, deleteAsk: false });
      // the words really are there (masked, not dropped)
      const masked = {};
      for (const [k, sel] of [['notSent', '#nsList'], ['owed', '#panel_pending'], ['activity', '#txListContainer'], ['bills', '#upcomingBudgetsList'], ['billForm', '#budFormTitle'], ['deleteAsk', '#deleteAskTitle']])
        masked[k] = /£•••\s*(cash|gift)/.test(await said(page, sel));
      assert.deepStrictEqual(masked, { notSent: true, owed: true, activity: true, bills: true, billForm: true, deleteAsk: true }, 'masked, not dropped');
      await page.evaluate(() => { closeDeleteAsk(); closeBudgetForm(); closeNotSentModal(); });
    });

    await step(`${width}: Pub mode: the search chip hides a figure typed in the search`, async () => {
      await page.evaluate(() => { document.getElementById('txSearch').value = '£50 cash'; renderTransactions(); });
      const chips = await page.evaluate(() => [...document.querySelectorAll('[data-action="clearTxSearch"]')].map(b => b.textContent + (b.getAttribute('aria-label') || '')).join(' '));
      assert.ok(chips.length > 0 && !FIGURE.test(chips), 'search chip: ' + chips);
      await page.evaluate(() => { document.getElementById('txSearch').value = ''; renderTransactions(); setPub(false); });
    });

    await step(`${width}: the Balance sheet's "Money out" is plain strong text, not red`, async () => {
      await page.evaluate(() => openAcctSheet('checking'));
      const c = await page.evaluate(() => document.getElementById('balOut').className);
      assert.ok(/text-slate-900/.test(c) && /dark:text-white/.test(c) && !/rose/.test(c), c);
      await page.evaluate(() => closePayModal());
    });

    await step(`${width}: tap-again buttons share one red look; Replace month keeps its 44px tap area and the hit class`, async () => {
      const ARMED = ['bg-rose-600', 'hover:bg-rose-500', 'text-white'];
      await page.evaluate(() => { document.getElementById('newMonthModal').classList.remove('hidden'); setNewMonthButton('Replace month', true); });
      const b = await page.evaluate(() => { const e = document.getElementById('nmCreateBtn'); return { cls: e.className.split(/\s+/), h: e.getBoundingClientRect().height }; });
      for (const c of [...ARMED, 'hit', 'min-h-[44px]', 'disabled:opacity-50']) assert.ok(b.cls.includes(c), c + ' missing from ' + b.cls.join(' '));
      assert.ok(b.h >= 44, 'the button is ' + b.h + 'px tall');
      await page.evaluate(() => { setNewMonthButton('Create month', false); document.getElementById('newMonthModal').classList.add('hidden'); });
      // Not sent Remove, armed
      await page.evaluate(() => { saveOutbox([{ id: 'p2', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Corner Cafe', grossAmount: 8.4, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'p2' }, setAside: 'Your sheet turned down this payment.' }]); updateSyncUi(); openNotSentModal(); });
      await page.click('#nsList [data-action="nsRemove"]');
      const ns = await page.evaluate(() => document.querySelector('#nsList [data-action="nsRemove"]').className.split(/\s+/));
      for (const c of ARMED) assert.ok(ns.includes(c), c + ' missing from the armed Remove: ' + ns.join(' '));
      await page.evaluate(() => { disarmNotSent(); closeNotSentModal(); saveOutbox([]); updateSyncUi(); });
      // the fingerprint device Remove uses the same string (its sheet needs an enrolled device list, so this one reads the code)
      assert.ok(/pkConfirmId === d\.id \? ARMED :/.test(appSource()), 'the fingerprint device Remove does not use ARMED');
    });
  }
});
