// Screen tests, real Chrome: style batch S2 (2026-12-21), touch, keyboard and screen reader. Phone buttons and boxes
// are 44px (or a hit area that reaches them), the delete question focuses Cancel, edit and review sheets focus no box
// (so no keypad) but take focus themselves, on a desktop Tab stays inside the open sheet and closing it gives focus
// back, every button has a type and a name, every pick-one track is a labelled group, labels and figures do not
// wrap, and the form boxes have the focus border, the Enter key and the 0.00 hint.
// Uses the test page (real index.html, pretend backend); see tests/lib/ui.js. Every name and amount here is made up.
//
//   node tests/ui/style-s2.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { uiSuite, root, hitAreas, lineCounts, desk } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });
// hitAreas, with every area it found checked: at least `min` px each way (44, or 32 for a tight chip that keeps clear of its
// neighbours), and every part of it reaches the control. Returns the problems.
async function tapProblems(page, sel, count, min = 44, boxes = false) {
  const h = await hitAreas(page, sel);
  const out = h.count >= count ? [] : [sel + ': expected at least ' + count + ', found ' + h.count];
  for (const b of h.bad) {
    if (boxes && / misses at /.test(b)) continue;   // a rounded box: its corners are not the control
    const m = b.match(/ is (\d+)x(\d+)$/);
    if (!m || +m[1] < min || +m[2] < min) out.push(b);
  }
  return out;
}
const none = list => assert.ok(!list.length, JSON.stringify(list));
const inDialog = (page, id) => page.evaluate(i => { const a = document.activeElement, d = document.querySelector('#' + i + ' [role="dialog"]'); return { inside: d.contains(a), box: /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName), dialog: a === d }; }, id);

uiSuite(async ({ open, step, browser, watch, PORT }) => {
  // ---- the source: nothing without a type ----
  await step('every <button> in index.html, app.js and net.js has a type (the rule is 5.2 / 7.8)', async () => {
    const bad = [];
    for (const f of ['index.html', 'app.js', 'net.js']) {
      const s = fs.readFileSync(path.join(root, f), 'utf8');
      for (const m of s.matchAll(/<button\b(?![^>]*\btype=)/g)) bad.push(f + ':' + s.slice(0, m.index).split('\n').length);
    }
    none(bad);
  });

  for (const width of [344, 411]) {
    const { page } = await open(at(width));
    const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));

    await step(`${width}: 44px: the month box, sync and menu buttons, the fingerprint offer and the sync words`, async () => {
      await page.evaluate(() => { for (const id of ['passkeyOffer', 'syncStatus']) document.getElementById(id).classList.remove('hidden'); });
      const bad = [].concat(await tapProblems(page, '#monthSelector', 1, 44, true), await tapProblems(page, '#syncBtn, #menuBtn', 2),
        await tapProblems(page, '#passkeyOffer button', 2), await tapProblems(page, '#syncStatus', 1, 44, true));
      await page.evaluate(() => { for (const id of ['passkeyOffer', 'syncStatus']) document.getElementById(id).classList.add('hidden'); });
      none(bad);
    });

    await step(`${width}: 44px: Bills names (and the one name that says its figure), Paid fold and its Undo; Owed links and Undo; Details; the search box`, async () => {
      await page.evaluate(() => {
        state.budgets.push({ row: 99, name: 'Phone', amount: 0, originalBudget: -20, isRecurring: true });
        state.checking.push({ row: 161, acct: 'checking', desc: 'kim Cafe', amount: 5, need: false, clientTs: Date.now() - 5 });
        renderAll();
        document.getElementById('paidFold').open = true;
      });
      none(await tapProblems(page, '#upcomingBudgetsList [data-action="openBudgetFormForRow"]', 5));
      none(await tapProblems(page, '#clearedBudgetsList [data-action="openBudgetFormForRow"], #clearedBudgetsList [data-action="restoreBudget"]', 2));
      none(await tapProblems(page, '#paidFold summary', 1));
      const labels = await page.evaluate(() => [...document.querySelectorAll('#upcomingBudgetsList [data-action="openBudgetFormForRow"], #clearedBudgetsList [data-action="openBudgetFormForRow"]')].map(b => b.getAttribute('aria-label')));
      assert.ok(labels.every(l => /^Edit .+, [−-]?£\d/.test(l)), 'a bill name says its figure: ' + labels.join(' | '));
      // Pub mode hides that figure like every other
      await page.evaluate(() => setPub(true));
      const masked = await page.evaluate(() => [...document.querySelectorAll('#upcomingBudgetsList [data-action="openBudgetFormForRow"]')].map(b => b.getAttribute('aria-label')).join(' | '));
      await page.evaluate(() => setPub(false));
      assert.ok(!/£\d/.test(masked) && /£•••/.test(masked), 'Pub mode: ' + masked);
      await page.evaluate(() => setView('pending'));
      none(await tapProblems(page, '.owed-groups [data-action="openOwedPay"], .owed-groups [data-action="shareOwed"]', 2));
      await page.evaluate(() => setSplitPanel('settled'));
      none(await tapProblems(page, '#panel_settled [data-action="undoPaidBack"]', 1));
      await page.evaluate(() => { setSplitPanel('pending'); setView('activity'); });
      await idle();   // opening Activity asks for more, and the reply redraws the spending box
      none(await tapProblems(page, '#actSpend [data-action="openSpendModal"]', 1));
      await page.evaluate(() => { if (!txFiltersOpen) toggleTxFilters(); });
      none(await tapProblems(page, '#txSearch', 1, 44, true));
      await page.evaluate(() => { if (txFiltersOpen) toggleTxFilters(); setView('home'); });
    });

    await step(`${width}: 44px: Spending selects, fingerprint Remove, Sign out buttons and Send now, split boxes, person chips (28px, clear of each other)`, async () => {
      // Spending: a shop's category box, and the Year period box
      await page.evaluate(() => openSpendModal());
      await idle();   // (its reply redraws the list)
      await page.click('#spendBody [data-action="toggleSpendCat"]');
      none(await tapProblems(page, '#spendBody select', 1, 44, true));
      await page.evaluate(() => {
        yearRows = ['November', 'December'].map(m => m + ' Payday 2025').concat(['January', 'February'].map(m => m + ' Payday 2026')).map((m, i) => ({ month: m, summary: { charged: 420 + i, share: 230 + i, paidBack: 190, savedMine: 300, savedTotal: 450, left: 100, cats: { Groceries: [300, 160] } } }));
        yearAsked = true; yearPeriod = 'last';
        state.availableMonths = yearRows.map(r => r.month).concat(activeMonth);
        setSpendTab('year'); renderSpend();
      });
      none(await tapProblems(page, '#spendBody select', 1, 44, true));
      await page.evaluate(() => { setSpendTab('month'); closeSpendModal(); });
      // Fingerprint: Remove names its device, does not wrap, 44px
      await page.evaluate(() => openPasskeyModal());
      await idle();   // (the real, empty device list comes back first, or it would replace these)
      await page.evaluate(() => { pkDevices = [{ id: 'd1', label: 'Amelia phone', created: Date.now(), lastUsed: 0 }, { id: 'd2', label: 'Desk', created: Date.now(), lastUsed: 0 }]; renderPasskeyDevices(); });
      none(await tapProblems(page, '#pkDevices [data-action="removePasskeyDevice"]', 2));
      assert.deepStrictEqual(await page.$$eval('#pkDevices [data-action="removePasskeyDevice"]', bs => bs.map(b => b.getAttribute('aria-label'))), ['Remove Amelia phone', 'Remove Desk']);
      await page.evaluate(() => { pkConfirmId = 'd1'; renderPasskeyDevices(); });
      assert.strictEqual(await page.getAttribute('#pkDevices [data-id="d1"]', 'aria-label'), 'Tap again to remove Amelia phone');
      assert.deepStrictEqual(await lineCounts(page, ['#pkDevices [data-id="d1"]', '#pkDevices [data-id="d2"]']), ['#pkDevices [data-id="d1"]:1', '#pkDevices [data-id="d2"]:1']);
      await page.evaluate(() => { pkConfirmId = null; closePasskeyModal(); });
      // Sign out
      // (with a spend waiting to send, so the Send now box shows as it does for real)
      await page.evaluate(() => { saveOutbox([{ id: 'w1', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Corner Cafe', grossAmount: 8.4, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'w1' } }]); updateSyncUi(); openSignOutModal(); });
      none(await tapProblems(page, '#soSendBtn', 1));
      none(await tapProblems(page, '#signOutModal button:not([aria-label="Close"]):not(#soSendBtn)', 2, 44, true));
      await page.evaluate(() => { closeSignOutModal(); });
      // Start new month: Send now
      await page.evaluate(() => openNewMonthModal());
      none(await tapProblems(page, '#nmSendBtn', 1));
      await page.evaluate(() => { closeNewMonthModal(); saveOutbox([]); updateSyncUi(); });
      // Add: person chips and split rows
      await page.evaluate(() => { openAddModal(); document.getElementById('customSplitBox').classList.remove('hidden'); customSplitEntries = [{ person: 'kim', amount: 5 }, { person: 'lee', amount: 3 }]; renderDynamicSplitRows(); });
      // (tight chips: a 28px area each way, every corner of it reaching its own chip; 3px in from the very edge, where a neighbour's invisible area may just touch)
      none(await page.evaluate(() => [...document.querySelectorAll('#personChips button')].flatMap(el => {
        const b = el.getBoundingClientRect(), a = getComputedStyle(el, '::after'), w = Math.max(b.width, parseFloat(a.width) || 0), h = Math.max(b.height, parseFloat(a.height) || 0), cx = b.left + b.width / 2, cy = b.top + b.height / 2, out = [];
        if (w < 28 || h < 28) out.push(el.id + ' is ' + Math.round(w) + 'x' + Math.round(h));
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const hit = document.elementFromPoint(cx + dx * (w / 2 - 3), cy + dy * (h / 2 - 3)); if (!hit || !el.contains(hit)) out.push(el.id + ' misses at ' + dx + ',' + dy); }
        return out;
      })));
      const boxes = await page.$$eval('#dynamicSplitRows input', els => els.map(e => Math.round(e.getBoundingClientRect().height)));
      assert.strictEqual(boxes.length, 4);
      assert.ok(boxes.every(h => h >= 44), 'split boxes: ' + boxes);
      assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'scrolls sideways');
      await page.evaluate(() => { customSplitEntries = []; closeAddModal(); });
      // Someone paid for me: its chips have room, so they keep the 32px area (hit-28 is only for the split row)
      await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
      await page.fill('#inpAmount', '40');
      await page.click('#whoRow:not(.hidden), #whoSeg_other:not(.hidden)');
      await page.click('#whoListRows [data-arg="iowe"]');
      const iowe = await page.$$eval('#iOweWho button, #iOweShare button', els => els.map(el => { const a = getComputedStyle(el, '::after'); return Math.min(parseFloat(a.width) || 0, parseFloat(a.height) || 0); }));
      assert.ok(iowe.length > 2 && iowe.every(v => v >= 32), 'Someone paid for me chips: ' + iowe);
      await page.evaluate(() => { closeWhoList(); closeAddModal(); });
    });

    await step(`${width}: person chips say whether they are on (aria-pressed follows the split)`, async () => {
      await page.evaluate(() => { openAddModal(); document.getElementById('customSplitBox').classList.remove('hidden'); customSplitEntries = []; renderDynamicSplitRows(); });
      const pressed = () => page.$$eval('#personChips [data-action="togglePersonChip"]', bs => bs.map(b => b.id + ':' + b.getAttribute('aria-pressed')));
      assert.ok((await pressed()).length >= 3 && (await pressed()).every(x => /:false$/.test(x)), (await pressed()).join(' '));
      await page.evaluate(() => { document.getElementById('chip_kim').click(); });
      const after = await pressed();
      assert.ok(after.includes('chip_kim:true') && after.filter(x => /:true$/.test(x)).length === 1, after.join(' '));
      await page.evaluate(() => { document.getElementById('chip_kim').click(); });
      assert.ok((await pressed()).every(x => /:false$/.test(x)));
      await page.evaluate(() => { customSplitEntries = []; closeAddModal(); });
    });

    await step(`${width}: the delete question focuses Cancel, not "Delete anyway"`, async () => {
      await page.evaluate(() => openDeleteAsk({ item: { desc: 'Corner Cafe' }, plan: { stays: [{ key: 'kim', how: 'keep' }] } }));
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'btnDeleteCancel');
      assert.strictEqual(await page.evaluate(() => document.activeElement.textContent.trim()), 'Cancel');
      await page.evaluate(() => closeDeleteAsk());
    });

    await step(`${width}: edit and review sheets focus no box (no keypad) but take focus inside themselves; new things still focus their amount`, async () => {
      const r = {};
      await page.evaluate(() => { const x = state.amex.find(q => !q.pending && q.desc !== 'start') || state.checking.find(q => !q.pending && q.desc !== 'start'); openEditTxModal(state.amex.includes(x) ? 'amex' : 'checking', x.row, x.desc, x.amount); });
      r.edit = await inDialog(page, 'editTxModal'); await page.evaluate(() => closeEditTxModal());
      await page.evaluate(() => openBudgetFormForRow(state.budgets.find(b => !b.pending && b.amount).row));
      r.billOld = await inDialog(page, 'budgetModal'); await page.evaluate(() => closeBudgetForm());
      // an existing bill at £0 with no amount remembered is still an edit: no keypad
      await page.evaluate(() => { const b = state.budgets.find(x => !x.pending); openBudgetForm(b.row, b.name, 0, b.isRecurring, 0); });
      r.billZero = await inDialog(page, 'budgetModal'); await page.evaluate(() => closeBudgetForm());
      await page.evaluate(() => openNewMonthModal());
      r.newMonth = await inDialog(page, 'newMonthModal'); await page.evaluate(() => closeNewMonthModal());
      await page.evaluate(() => openSpendModal());
      r.spending = await inDialog(page, 'spendModal'); await page.evaluate(() => closeSpendModal());
      await page.evaluate(() => openPasskeyModal());
      r.fingerprint = await inDialog(page, 'passkeyModal'); await page.evaluate(() => closePasskeyModal());
      await page.evaluate(() => openSignOutModal());
      r.signOut = await inDialog(page, 'signOutModal'); await page.evaluate(() => closeSignOutModal());
      await page.evaluate(() => { saveOutbox([{ id: 'q1', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Corner Cafe', grossAmount: 8.4, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'q1' }, setAside: 'Your sheet turned down this payment.' }]); updateSyncUi(); openNotSentModal(); });
      r.notSent = await inDialog(page, 'notSentModal'); await page.evaluate(() => { closeNotSentModal(); saveOutbox([]); updateSyncUi(); });
      const want = { inside: true, box: false, dialog: true };
      assert.deepStrictEqual(r, { edit: want, billOld: want, billZero: want, newMonth: want, spending: want, fingerprint: want, signOut: want, notSent: want });
      // a new bill and an Add spend keep their amount box
      await page.evaluate(() => openBudgetForm());
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'inpBudAmt'); await page.evaluate(() => closeBudgetForm());
      await page.evaluate(() => openAddModal());
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'inpAmount'); await page.evaluate(() => closeAddModal());
    });

    await step(`${width}: every button has a type and a name, and every pick-one track is a labelled group`, async () => {
      // visit the screens and open each sheet that the page can open from here, so what is drawn later is checked too
      await page.evaluate(() => {
        state.budgets.push({ row: 98, name: 'Phone', amount: 0, originalBudget: -20, isRecurring: true });
        renderAll(); openAddModal(); closeAddModal(); openBudgetForm(); closeBudgetForm(); openSpendModal(); closeSpendModal(); openPasskeyModal(); closePasskeyModal();
        openSignOutModal(); closeSignOutModal(); openNewMonthModal(); closeNewMonthModal(); openAcctSheet('checking'); closePayModal(); openAddModal();
        document.getElementById('customSplitBox').classList.remove('hidden'); openWhoList();
      });
      for (const v of ['pending', 'budgets', 'activity', 'home']) await page.evaluate(x => setView(x), v);
      const r = await page.evaluate(() => {
        const out = { untyped: [], unnamed: [], tracks: [] };
        document.querySelectorAll('button:not([type])').forEach(b => out.untyped.push(b.id || b.textContent.trim().slice(0, 20)));
        document.querySelectorAll('button').forEach(b => {
          const text = [...b.childNodes].map(n => n.textContent).join('').replace(/\s+/g, '');
          // (four buttons get their words from code when they are shown: the sync words, Who's paying, Half, Refund's third option)
          if (!b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby') && !text && !['syncStatus', 'whoLeft', 'btnHalf', 'rfw_theirs'].includes(b.id)) out.unnamed.push(b.id || b.dataset.action);
        });
        // a track = the grey, padded, rounded box that holds the options
        document.querySelectorAll('div[class*="bg-slate-100"][class*="p-1"][class*="rounded-xl"]').forEach(t => {
          if (!t.querySelector('button')) return;
          if (!/^(group|radiogroup)$/.test(t.getAttribute('role') || '') || !(t.getAttribute('aria-label') || t.getAttribute('aria-labelledby'))) out.tracks.push(t.id || t.querySelector('button').id || t.querySelector('button').textContent.trim().slice(0, 20));
        });
        return out;
      });
      assert.deepStrictEqual(r, { untyped: [], unnamed: [], tracks: [] }, JSON.stringify(r));
      await page.evaluate(() => { closeWhoList(); closeAddModal(); });
    });

    await step(`${width}: the pick-one buttons keep their words on one line, so a longer word cannot make a track jump (HTML and drawn classes)`, async () => {
      await page.evaluate(() => { openAddModal(); selectAcct('amex'); });
      const group = ids => page.evaluate(i => i.map(id => { const c = document.getElementById(id).className; return id + ':' + (/\bwhitespace-nowrap\b|\btruncate\b/.test(c)); }), ids);
      const all = [];
      all.push(...await group(['acct_amex', 'acct_barclays', 'acct_checking', 'acct_marcus']));
      await page.evaluate(() => { closeAddModal(); openSpendModal(); renderSpend(); });
      all.push(...await group(['stab_month', 'stab_year', 'sv_mine', 'sv_total']));
      await page.evaluate(() => { closeSpendModal(); setView('pending'); setSplitPanel('pending'); });
      all.push(...await group(['pill_pending', 'pill_settled']));
      await page.evaluate(() => { setSplitPanel('pending'); setView('home'); openPayCard('amex'); });
      all.push(...await group(['payHow_whole', 'payHow_part']));
      await page.evaluate(() => closePayModal());
      await page.evaluate(() => { const r = state.amex.find(q => !q.pending && q.amount < 0); openEditTxModal('amex', r.row, r.desc, r.amount); });
      all.push(...await group(['etx_amex', 'etx_barclays', 'etx_checking', 'etx_marcus']));
      await page.evaluate(() => { openRefund(); });
      all.push(...await group(['rfx_amex', 'rfx_barclays', 'rfx_checking']));
      await page.evaluate(() => { closeRefundModal(); closeEditTxModal(); });
      assert.deepStrictEqual(all.filter(x => !/:true$/.test(x)), []);
    });

    await step(`${width}: the form boxes have the green focus border, an Enter step, and "0.00" where money goes`, async () => {
      const r = await page.evaluate(() => {
        const bad = [];
        const boxes = ['nmName', 'nmPaycheck', 'nmSavings', 'personalMine', 'personalTheirs', 'iOweName', 'iOweAmt', 'editTxAmt', 'editTxDesc', 'refundAmt', 'refundDesc'];
        for (const id of boxes) {
          const e = document.getElementById(id);
          if (!/focus:border-emerald-500/.test(e.className)) bad.push(id + ': no focus border');
          if (id === 'nmSavings') { if (e.dataset.enter) bad.push('nmSavings: Enter must not press Create (the list below it is still to check)'); }
          else if (!e.dataset.enter || !document.getElementById(e.dataset.enter)) bad.push(id + ': Enter goes nowhere (' + e.dataset.enter + ')');
          if (!e.getAttribute('enterkeyhint')) bad.push(id + ': no enterkeyhint');
          if (e.getAttribute('inputmode') === 'decimal' && !e.getAttribute('placeholder')) bad.push(id + ': no placeholder');
        }
        for (const id of ['editTxAmt', 'refundAmt']) if (document.getElementById(id).placeholder !== '0.00') bad.push(id + ' placeholder');
        // every money box, wherever it is
        document.querySelectorAll('[inputmode="decimal"]').forEach(e => { if (!e.placeholder) bad.push((e.id || e.className.slice(0, 20)) + ': a money box without a hint'); });
        return bad;
      });
      assert.deepStrictEqual(r, []);
      // the custom split rows too, and the Enter keys move on
      await page.evaluate(() => { openAddModal(); document.getElementById('customSplitBox').classList.remove('hidden'); customSplitEntries = [{ person: 'kim', amount: 5 }, { person: 'lee', amount: 3 }]; renderDynamicSplitRows(); });
      const rows = await page.$$eval('#dynamicSplitRows input', els => els.map(e => [e.id, e.dataset.enter, /focus:border-emerald-500/.test(e.className), e.getAttribute('enterkeyhint')]));
      assert.deepStrictEqual(rows, [
        ['splitName_0', 'splitAmt_0', true, 'next'], ['splitAmt_0', 'splitName_1', true, 'next'],
        ['splitName_1', 'splitAmt_1', true, 'next'], ['splitAmt_1', 'btnSubmitTx', true, 'done']]);
      await page.focus('#splitName_0'); await page.keyboard.press('Enter');
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'splitAmt_0');
      await page.keyboard.press('Enter');
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'splitName_1');
      await page.evaluate(() => { customSplitEntries = []; closeAddModal(); });
      // Start new month: name -> pay -> savings
      await page.evaluate(() => openNewMonthModal());
      await page.focus('#nmName'); await page.keyboard.press('Enter');
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'nmPaycheck');
      await page.keyboard.press('Enter');
      assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'nmSavings');
      await page.keyboard.press('Enter');   // the last box: nothing is created, the sheet stays
      assert.deepStrictEqual(await page.evaluate(() => [document.activeElement.id, sheetOpen('newMonthModal'), MOCK.calls.some(c => c.action === 'startNewMonth')]), ['nmSavings', true, false]);
      await page.evaluate(() => closeNewMonthModal());
    });

    if (width === 344) {
      await step('344: the fingerprint buttons keep one line and one height when "Turn off" is armed', async () => {
        await page.evaluate(() => { lsSet(PASSKEY_ID_KEY, 'dev1'); openPasskeyModal(); });
        await idle();   // (the real, empty device list comes back first)
        await page.evaluate(() => { pkDevices = [{ id: 'dev1', label: 'Amelia phone', created: Date.now(), lastUsed: 0 }]; renderPasskeyModal(); renderPasskeyDevices(); });
        const read = () => page.evaluate(() => ['pkTestBtn', 'pkOffBtn'].map(id => { const b = document.getElementById(id), r = b.getBoundingClientRect(); return { id, h: Math.round(r.height), text: b.textContent, lines: new Set([...(() => { const g = document.createRange(); g.selectNodeContents(b); return g.getClientRects(); })()].map(x => Math.round(x.top))).size, right: Math.round(r.right) }; }));
        const before = await read();
        await page.evaluate(() => { pkConfirmId = 'dev1'; renderPasskeyModal(); });
        const armed = await read();
        assert.strictEqual(armed[1].text, 'Tap again to turn off');
        assert.deepStrictEqual(armed.map(b => [b.h, b.lines]), before.map(b => [b.h, b.lines]).map(() => [44, 1]), JSON.stringify([before, armed]));
        assert.deepStrictEqual(before.map(b => b.h), [44, 44]);
        assert.ok(armed.every(b => b.right <= 344 - 20), 'spills out of the sheet: ' + JSON.stringify(armed));
        await page.evaluate(() => { pkConfirmId = null; lsSet(PASSKEY_ID_KEY, ''); closePasskeyModal(); });
      });

      await step('344: Refund "Just <name>\'s" cuts a 20-letter name short instead of wrapping or widening the sheet', async () => {
        const { page: rp } = await open(at(344));
        await rp.evaluate(() => {
          for (const a of ACCTS) for (const r of state[a] || []) {
            if (r.pending) continue;
            openEditTxModal(a, r.row, r.desc, r.amount);
            if (editTxExpect && canRefund(findEditedTx(a, r.row, editTxExpect), a)) { openRefund(); if (refundCtx) return; }
            closeEditTxModal();
          }
        });
        await rp.evaluate(() => { refundCtx.people = ['abcdefghijklmnopqrst']; refundCtx.shares = { abcdefghijklmnopqrst: 5 }; refundCtx.whose = 'shared'; renderRefundSheet(); });
        const m = await rp.evaluate(() => {
          const t = document.getElementById('rfw_theirs'), d = document.querySelector('#refundModal [role="dialog"]'), row = t.parentElement;
          const hs = ['rfw_shared', 'rfw_mine', 'rfw_theirs'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().height));
          return { text: t.textContent, hs, cut: t.scrollWidth > t.clientWidth, within: t.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.5 && d.scrollWidth <= d.clientWidth, over: document.documentElement.scrollWidth > innerWidth };
        });
        assert.strictEqual(m.text, "Just Abcdefghijklmnopqrst's");
        assert.deepStrictEqual(m.hs, [44, 44, 44]);
        assert.deepStrictEqual([m.cut, m.within, m.over], [true, true, false], JSON.stringify(m));
        await rp.evaluate(() => { closeRefundModal(); closeEditTxModal(); });
      });
    }
  }

  // ---- a desktop: Tab stays in the sheet, and closing gives focus back ----
  const dctx = await browser.newContext(desk), dpage = watch(await dctx.newPage());
  await dpage.goto(`http://localhost:${PORT}/tests/harness.html?demo=1&s2desk=1&latency=50`);
  await dpage.waitForFunction(() => document.getElementById('kpiNCA') && /£\d/.test(document.getElementById('kpiNCA').textContent) && window.MOCK && MOCK.calls.length > 0);
  await dpage.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
  const where = () => dpage.evaluate(() => { const a = document.activeElement; return { id: a.id, text: (a.textContent || '').trim().slice(0, 20), tag: a.tagName, inAdd: !!a.closest('#addModal'), inWho: !!a.closest('#whoListModal'), body: a === document.body }; });
  const tabAround = async (sheetSel, n) => {
    const seen = [];
    for (let i = 0; i < n; i++) { await dpage.keyboard.press('Tab'); seen.push(await dpage.evaluate(s => !!document.activeElement.closest(s), sheetSel)); }
    return seen;
  };

  await step('desktop: Tab and Shift+Tab stay inside the open sheet, wrapping at both ends', async () => {
    await dpage.click('aside button[data-action="openAddModal"]');
    assert.strictEqual((await where()).inAdd, true);
    const forward = await tabAround('#addModal', 40);
    assert.ok(forward.every(Boolean), 'Tab left the sheet: ' + forward.map(Number).join(''));
    const back = [];
    for (let i = 0; i < 40; i++) { await dpage.keyboard.press('Shift+Tab'); back.push(await dpage.evaluate(() => !!document.activeElement.closest('#addModal'))); }
    assert.ok(back.every(Boolean), 'Shift+Tab left the sheet: ' + back.map(Number).join(''));
    // from the first stop, Shift+Tab goes to the last; from the last, Tab goes to the first
    const stops = await dpage.evaluate(() => { const s = [...document.querySelectorAll('#addModal a[href], #addModal button, #addModal input, #addModal select, #addModal textarea, #addModal summary')].filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length); return [s[0].id || s[0].textContent.trim(), s[s.length - 1].id || s[s.length - 1].textContent.trim()]; });
    await dpage.evaluate(() => { const s = [...document.querySelectorAll('#addModal button, #addModal input')].filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length); s[0].focus(); });
    await dpage.keyboard.press('Shift+Tab');
    const wrapLast = await dpage.evaluate(() => { const s = [...document.querySelectorAll('#addModal a[href], #addModal button, #addModal input, #addModal select, #addModal textarea, #addModal summary')].filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length); return document.activeElement === s[s.length - 1]; });
    assert.strictEqual(wrapLast, true, 'Shift+Tab from the first did not reach the last ' + stops);
    await dpage.keyboard.press('Tab');
    const wrapFirst = await dpage.evaluate(() => { const s = [...document.querySelectorAll('#addModal a[href], #addModal button, #addModal input, #addModal select, #addModal textarea, #addModal summary')].filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length); return document.activeElement === s[0]; });
    assert.strictEqual(wrapFirst, true, 'Tab from the last did not reach the first');
  });

  await step('desktop: a sheet over a sheet (Who\'s paying over Add): Tab stays in the top one; closing it returns inside Add; closing Add returns to the button that opened it', async () => {
    await dpage.click('#whoSeg_other');
    assert.strictEqual((await where()).inWho, true);
    const seen = await tabAround('#whoListModal', 25);
    assert.ok(seen.every(Boolean), 'Tab left the list: ' + seen.map(Number).join(''));
    await dpage.keyboard.press('Escape');
    const w1 = await where();
    assert.deepStrictEqual([w1.inAdd, w1.inWho], [true, false], JSON.stringify(w1));
    await dpage.keyboard.press('Escape');
    const w2 = await dpage.evaluate(() => { const a = document.activeElement; return { open: !document.getElementById('addModal').classList.contains('hidden'), side: !!a.closest('aside'), action: a.dataset && a.dataset.action }; });
    assert.deepStrictEqual(w2, { open: false, side: true, action: 'openAddModal' });
  });

  await step('desktop: closing other sheets gives focus back to what opened them (Edit from its row, Spending from the sidebar)', async () => {
    await dpage.click('aside button[data-action="openSpendModal"]');
    assert.strictEqual(await dpage.evaluate(() => document.activeElement === document.querySelector('#spendModal [role="dialog"]')), true, 'Spending takes focus itself');
    await dpage.keyboard.press('Escape');
    assert.strictEqual(await dpage.evaluate(() => document.activeElement.dataset.action), 'openSpendModal');
    const row = dpage.locator('#txListContainer [data-action="openEditTxForRow"]').first();
    await row.click();
    assert.strictEqual(await dpage.evaluate(() => !document.getElementById('editTxModal').classList.contains('hidden')), true);
    await dpage.keyboard.press('Escape');
    assert.strictEqual(await dpage.evaluate(() => document.activeElement.dataset.action), 'openEditTxForRow');
  });

  await step('desktop: a sheet opened with nothing focused returns focus nowhere (no made-up target)', async () => {
    await dpage.evaluate(() => { document.activeElement.blur(); openSpendModal(); });
    await dpage.keyboard.press('Escape');
    // (a hidden focused box stays the active element until the next paint, then it is the page)
    await dpage.waitForFunction(() => document.activeElement === document.body, null, { timeout: 2000 }).catch(async () => { throw new Error('focus went to ' + await dpage.evaluate(() => document.activeElement.tagName + '#' + document.activeElement.id)); });
  });

  await step('desktop: the lock screen over an open sheet: Tab reaches the lock screen, not the sheet under it', async () => {
    await dpage.click('aside button[data-action="openAddModal"]');
    // (as on a device set up for fingerprint sign-in: the Google button can't load on the test page, so this is the one stop)
    await dpage.evaluate(() => { showLockScreen(); document.getElementById('passkeyUnlockBtn').style.display = 'block'; });
    const reached = [];
    for (let i = 0; i < 30; i++) { await dpage.keyboard.press('Tab'); reached.push(await dpage.evaluate(() => !!document.activeElement.closest('#authLockScreen'))); }
    await dpage.evaluate(() => { document.getElementById('passkeyUnlockBtn').style.display = 'none'; hideLockScreen(); closeAddModal(); });
    assert.ok(reached.some(Boolean), 'Tab never reached the lock screen');
  });

  await step('a held-down Enter counts once: it cannot arm and then confirm a tap-again button', async () => {
    const pressed = await dpage.evaluate(() => {
      const box = document.getElementById('iOweAmt'), btn = document.getElementById(box.dataset.enter);
      let n = 0; const count = e => { n++; e.stopImmediatePropagation(); };
      btn.addEventListener('click', count, true);
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
      const afterRepeat = n;
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      btn.removeEventListener('click', count, true);
      return [afterRepeat, n];
    });
    assert.deepStrictEqual(pressed, [0, 1], 'a repeated Enter pressed the button (or a plain one did not)');
  });

  await step('a phone gets neither the Tab trap nor the focus return', async () => {
    const { page: ph } = await open(at(411));
    await ph.evaluate(() => { document.getElementById('menuBtn').focus(); });
    await ph.evaluate(() => openSpendModal());
    await ph.evaluate(() => closeSpendModal());
    assert.notStrictEqual(await ph.evaluate(() => document.activeElement.id), 'menuBtn', 'a phone put focus back');
    await ph.evaluate(() => openSpendModal());
    await ph.keyboard.press('Shift+Tab');   // from the sheet itself, a trap would wrap round to its last control
    assert.strictEqual(await ph.evaluate(() => !!document.activeElement.closest('#spendModal')), false, 'a phone kept Tab inside the sheet');
    await ph.evaluate(() => closeSpendModal());
  });
  await dctx.close();
});
