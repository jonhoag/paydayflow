// Screen tests, real Chrome: style batch S3 (2026-12-21), looks. One amber, grey secondary buttons, two pill looks, the
// Who's paying list as pick-one rows, plain Marcus chip, one select look, steady Pay sheet height, dim saving bill rows,
// "tap again" buttons on the one ARMED look, and no raw hex copies of the greys. Each shared look is a constant in app.js
// (CAREFUL, SECONDARY, PILL_GO, PILL_QUIET, SELECT_BOX, ARMED); where index.html draws a copy it must carry the same classes.
// Uses the test page (real index.html, pretend backend); see tests/lib/ui.js. Every name and amount here is made up.
//
//   node tests/ui/style-s3.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { uiSuite, root, lineCounts } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
// The classes of the element with this id in the markup.
const markup = id => { const m = html.match(new RegExp('<[a-z]+[^>]*\\sid="' + id + '"[^>]*>')); assert.ok(m, id + ' is not in index.html'); const c = m[0].match(/\sclass="([^"]*)"/); return { tag: m[0], classes: c ? c[1].split(/\s+/) : [] }; };
const tokens = s => s.split(/\s+/).filter(Boolean);

uiSuite(async ({ open, step }) => {
  // ---- the source ----
  await step('index.html copies carry the same classes as the constants in app.js (amber, grey, pill, select, armed)', async () => {
    const { page, ctx } = await open(at(411));
    const K = await page.evaluate(() => ({ CAREFUL, CAREFUL_BOX, SECONDARY, SECONDARY_INSET, PILL_GO, PILL_QUIET, SELECT_BOX, ARMED }));
    const needs = (id, want, what) => { const c = markup(id).classes; for (const t of tokens(want)) assert.ok(c.includes(t), `${id} lacks ${t} (${what})`); };
    for (const id of ['simBadge', 'soWaiting', 'nmWaiting', 'bankAsk', 'nmSavings']) needs(id, K.CAREFUL, 'CAREFUL');
    for (const id of ['btnBankNo', 'pkTestBtn', 'btnAddBill']) needs(id, K.SECONDARY, 'SECONDARY');
    needs('btnHalf', K.SECONDARY_INSET, 'SECONDARY_INSET');   // (it sits on the Half card, an inset panel)
    needs('btnSettleAll', K.PILL_GO, 'PILL_GO');
    needs('monthSelector', K.SELECT_BOX, 'SELECT_BOX');
    for (const id of ['soSendBtn', 'nmSendBtn']) { needs(id, 'bg-amber-500 hover:bg-amber-400 text-slate-950', 'Send now'); assert.ok(!/style=/.test(markup(id).tag), id + ' keeps an inline style'); }
    needs('pkOffBtn', 'bg-rose-500/10 text-rose-700 dark:text-rose-400', 'Turn off');
    for (const id of ['soForgetBtn', 'soEverywhereBtn']) needs(id, 'bg-rose-500/10 text-rose-700 dark:text-rose-400', 'Sign out');
    needs('chkEqualIncludeMe', 'w-5 h-5 accent-emerald-500', 'checkbox');
    assert.ok(markup('chkEqualIncludeMe').tag.includes('type="checkbox"'));
    assert.ok(!/text-emerald-500/.test(markup('chkEqualIncludeMe').tag));
    // the bottom bar's Home tab starts on the same green setView gives the active tab
    assert.ok(/data-nav="home"[^>]*text-emerald-600 dark:text-emerald-400/.test(html), 'Home tab colour');
    assert.ok(!/F59E0B/i.test(html), 'Send now hex is back');
    await ctx.close();
  });

  await step('no raw hex in index.html except the lock screen, the sidebar, the sync button and the page backgrounds', async () => {
    const lines = html.split('\n'), start = lines.findIndex(l => /id="authLockScreen"/.test(l)), end = lines.findIndex(l => /DESKTOP LEFT SIDEBAR/.test(l));
    assert.ok(start > 0 && end > start);
    const bad = [];
    lines.forEach((l, i) => {
      if (i >= start && i < end) return;
      if (/\.sidebar\b|#syncBtn\[|<body |id="heroSection"/.test(l)) return;
      const m = l.match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b(?![-\w])/g);
      if (m && !/&#|href="#|url\(#/.test(l.replace(/#[0-9A-Fa-f]{3,6}\b/g, m => m))) bad.push((i + 1) + ': ' + l.trim().slice(0, 90));
    });
    assert.deepStrictEqual(bad, []);
    assert.ok(!/'#[0-9A-Fa-f]{6}'/.test(app.slice(app.indexOf('function setLockMsg'), app.indexOf('function showLockScreen'))), 'setLockMsg has hex colours');
  });

  await step('amber: no other amber recipe is left in app.js or index.html (no /15, no /40 border, no amber chip)', async () => {
    const all = html + app;
    assert.ok(!/bg-amber-500\/15|border-amber-500\/40/.test(all), 'an old amber recipe');
    assert.ok(!/'text-amber-400'|text-amber-400'/.test(app.replace(/dark:text-amber-400/g, '')), 'a bare amber-400 icon');
  });

  for (const scheme of ['dark', 'light']) for (const width of [344, 411]) {
    const { page } = await open(at(width, scheme));
    const tag = `${width} ${scheme}`;
    const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
    // Does the element have every class of the constant (read from the page)?
    const uses = async (sel, name, extra = '') => {
      const r = await page.evaluate(([s, n, x]) => { const el = document.querySelector(s); if (!el) return { missing: true }; const want = (eval(n) + ' ' + x).split(/\s+/).filter(Boolean);
        return { lacks: want.filter(t => !el.classList.contains(t)) }; }, [sel, name, extra]);
      assert.ok(!r.missing, sel + ' is not on screen');
      assert.deepStrictEqual(r.lacks, [], sel + ' lacks ' + r.lacks + ' of ' + name);
    };
    const noOverflow = async () => assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'the page scrolls sideways');

    await step(`${tag}: What if is amber everywhere (badge, chip, hint box); Stop is a quiet pill`, async () => {
      await page.evaluate(() => setView('budgets'));
      if (await page.evaluate(() => document.getElementById('bfPanel').classList.contains('hidden'))) await page.click('#bfBtn');
      const chipSize = () => page.evaluate(() => { const r = document.getElementById('bf_whatif').getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); });
      const offSize = await chipSize();
      await page.click('#bf_whatif');
      assert.strictEqual(await chipSize(), offSize, 'the What if chip changes size when it turns amber');
      await page.click('#upcomingBudgetsList button[role="switch"]');
      await uses('#simBadge', 'CAREFUL');
      await uses('#whatIfHint', 'CAREFUL_BOX');
      await uses('#whatIfHint button[data-action="toggleWhatIfMode"]', 'PILL_QUIET');
      await uses('#bf_whatif', 'CAREFUL');
      assert.deepStrictEqual((await lineCounts(page, ['#whatIfHint button[data-action="toggleWhatIfMode"]'])), ['#whatIfHint button[data-action="toggleWhatIfMode"]:1']);
      await page.click('#whatIfHint button[data-action="toggleWhatIfMode"]');
      assert.strictEqual(await chipSize(), offSize, 'the What if chip changes size when it turns off again');
      await page.evaluate(() => setView('home'));
      await noOverflow();
    });

    await step(`${tag}: the Marcus chip is plain like the others`, async () => {
      await page.evaluate(() => { openAddModal(); selectSplit('custom'); });
      const c = await page.$$eval('#personChips button', bs => bs.map(b => b.id + ':' + [...b.classList].filter(x => /amber/.test(x)).length));
      assert.ok(c.length > 3 && c.every(x => /:0$/.test(x)), c.join(' '));
      assert.strictEqual(await page.getAttribute('#chip_marcus', 'class'), await page.getAttribute('#chip_lee', 'class'), 'Marcus chip differs from a person chip');
      await page.evaluate(() => closeAddModal());
    });

    await step(`${tag}: Who's paying rows are pick-one rows with the tick circle on the right (roles and keys kept)`, async () => {
      await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
      await page.fill('#inpAmount', '40');
      await page.click('#whoRow:not(.hidden), #whoSeg_other:not(.hidden)');
      const rows = await page.evaluate(() => { const on = PICK_ON.split(' '), off = PICK_OFF.split(' ');
        return [...document.querySelectorAll('#whoListRows [role="radio"]')].map(r => { const kids = [...r.children], last = kids[kids.length - 1].getBoundingClientRect(), txt = kids[0].getBoundingClientRect(), box = r.getBoundingClientRect();
          const checked = r.getAttribute('aria-checked') === 'true';
          return { checked, look: (checked ? on : off).every(c => r.classList.contains(c)), tickRight: last.left > txt.right - 1 && box.right - last.right < 20, tag: r.tagName, h: Math.round(box.height), w: Math.round(box.width) }; }); });
      assert.ok(rows.length >= 4, JSON.stringify(rows));
      assert.ok(rows.every(r => r.look && r.tickRight && r.tag === 'BUTTON' && r.h >= 44), JSON.stringify(rows));
      assert.strictEqual(rows.filter(r => r.checked).length, 1);
      assert.ok(await page.evaluate(() => document.getElementById('whoListRows').className.includes('space-y-2') && !document.getElementById('whoListRows').className.includes('divide')), 'list is not a plain stack');
      assert.strictEqual(await page.evaluate(() => document.querySelector('#whoListRows [aria-checked="true"]') === document.activeElement), true, 'the picked row takes focus');
      await noOverflow();
      await page.evaluate(() => { closeWhoList(); closeAddModal(); });
    });

    await step(`${tag}: pills and grey buttons: All paid back, Details, Undo; Check it, Test it now, Add, Half, Send again`, async () => {
      await page.evaluate(() => { setView('pending'); });
      await uses('.owed-groups [data-action="handleSettlePerson"]', 'PILL_GO');
      await uses('#btnSettleAll', 'PILL_GO');
      await page.evaluate(() => { setView('budgets'); document.getElementById('paidFold').open = true; });
      await uses('#btnAddBill', 'SECONDARY');
      // a paid bill's Undo, and a paid-back line's: the quiet pill
      await page.evaluate(() => { const b = state.budgets.find(x => !x.pending && Number(x.amount)); window.__paid = [b, b.amount]; b.originalBudget = b.amount; b.amount = 0; renderAll(); document.getElementById('paidFold').open = true; });
      await uses('[data-action="restoreBudget"]', 'PILL_QUIET');
      await page.evaluate(() => { const [b, a] = window.__paid; b.amount = a; renderAll(); setView('pending'); setSplitPanel('settled'); });
      await uses('[data-action="undoPaidBack"]', 'PILL_QUIET');
      await page.evaluate(() => setSplitPanel('pending'));
      await page.evaluate(() => { setView('home'); });
      await uses('#pkTestBtn', 'SECONDARY');
      await uses('#btnBankNo', 'SECONDARY');
      await uses('#btnHalf', 'SECONDARY_INSET');
      assert.deepStrictEqual(await lineCounts(page, ['#btnAddBill']), ['#btnAddBill:1']);
      await page.evaluate(() => { saveOutbox([{ id: 'ns1', setAside: 'Your sheet turned down this payment.', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Corner Cafe', grossAmount: 8.4, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'ns1' } }]); updateSyncUi(); });
      await page.click('#syncStatus');
      const ns = await page.evaluate(() => { const b = document.querySelector('[data-action="nsSend"]'); return b ? SECONDARY_INSET.split(' ').filter(t => !b.classList.contains(t)) : 'none'; });
      assert.deepStrictEqual(ns, [], 'Send again');
      await page.click('#notSentModal [aria-label="Close"]');
      await page.evaluate(() => { saveOutbox([]); updateSyncUi(); });
      await noOverflow();
    });

    await step(`${tag}: Activity Details, Undo and filter chips take the pill looks`, async () => {
      await page.evaluate(() => { setView('activity'); renderAll(); });
      const det = await page.evaluate(() => { const b = document.querySelector('#actSpend [data-action="openSpendModal"]'); return b ? PILL_QUIET.split(' ').filter(t => !b.classList.contains(t)) : 'none'; });
      assert.deepStrictEqual(det, [], 'Details');
      await page.evaluate(() => { if (!txFiltersOpen) toggleTxFilters(); });
      await page.fill('#txSearch', 'a');
      await page.evaluate(() => { toggleTxFilters(); });
      const chip = await page.evaluate(() => { const b = document.querySelector('#txActive button'); return b ? PILL_GO.split(' ').filter(t => !b.classList.contains(t)) : 'none'; });
      assert.deepStrictEqual(chip, [], 'the search chip');
      await page.evaluate(() => { clearTxSearch(); setView('home'); });
    });

    await step(`${tag}: bill rows while saving are dim and say "saving…" instead of Undo`, async () => {
      await page.evaluate(() => { state.budgets.push({ row: 98, name: 'Gym', amount: -10, originalBudget: -10, isRecurring: true, pending: true }, { row: 99, name: 'Cable', amount: 0, originalBudget: -20, isRecurring: true, pending: true }); setView('budgets'); renderAll(); document.getElementById('paidFold').open = true; });
      const r = await page.evaluate(() => { const rows = [...document.querySelectorAll('#upcomingBudgetsList > div, #clearedBudgetsList > div')].filter(d => /Gym|Cable/.test(d.textContent));
        return rows.map(d => ({ dim: d.classList.contains('opacity-60'), saving: /saving…/.test(d.textContent), restore: !!d.querySelector('[data-action="restoreBudget"]') })); });
      assert.strictEqual(r.length, 2, JSON.stringify(r));
      assert.ok(r.every(x => x.dim && x.saving && !x.restore), JSON.stringify(r));
      await page.evaluate(() => { state.budgets = state.budgets.filter(b => b.row < 98); setView('home'); renderAll(); });
    });

    await step(`${tag}: Pay sheet keeps one height on every tab, and the button stays in the foot`, async () => {
      const heights = [];
      for (const [id, tab] of [['Amex', 'main'], ['Amex', 'bank'], ['Barclays', 'main'], ['Barclays', 'bank'], ['Checking', 'main'], ['Checking', 'bank'], ['Marcus', 'main'], ['Marcus', 'bank']]) {
        await page.evaluate(() => { if (!document.getElementById('payModal').classList.contains('hidden')) closePayModal(); });
        await page.click('#payTile' + id);
        if (tab === 'bank') await page.click('#payTab_bank'); else await page.click('#payTab_main');
        heights.push(id + tab + ':' + await page.evaluate(() => Math.round(document.querySelector('#payModal [role="dialog"]').getBoundingClientRect().height)));
      }
      const hs = new Set(heights.map(x => x.split(':')[1]));
      assert.strictEqual(hs.size, 1, heights.join(' '));
      assert.ok(await page.evaluate(() => !!document.querySelector('#payModal [role="dialog"] > .sheet-foot') ), 'the Pay / correction button strip is a direct child');
      // the button sits at the bottom on the shorter tab too, not part way up with a gap below it
      await page.evaluate(() => closePayModal()); await page.click('#payTileAmex'); await page.click('#payTab_main');
      const gap = await page.evaluate(() => { const d = document.querySelector('#payModal [role="dialog"]'), f = d.querySelector(':scope > .sheet-foot'); return Math.round(d.getBoundingClientRect().bottom - f.getBoundingClientRect().bottom); });
      assert.ok(gap <= 24, 'gap under the Pay button: ' + gap);
      // With the keyboard up (as followKeyboard sets --kb), the sheet must fit above it: its top stays on screen.
      const kb = await page.evaluate(() => {
        document.documentElement.style.setProperty('--kb', '360px');
        const d = document.querySelector('#payModal [role="dialog"]').getBoundingClientRect(), box = document.getElementById('payModal').getBoundingClientRect();
        document.documentElement.style.removeProperty('--kb');
        return { top: Math.round(d.top), boxTop: Math.round(box.top), bottom: Math.round(d.bottom), boxBottom: Math.round(box.bottom) };
      });
      assert.ok(kb.top >= kb.boxTop && kb.bottom <= kb.boxBottom, 'the sheet is taller than the room above the keyboard: ' + JSON.stringify(kb));
      await page.evaluate(() => closePayModal());
      await noOverflow();
    });

    await step(`${tag}: drop-downs share the month box's look (Spending shop, Year period), wrapped with the arrow`, async () => {
      await page.evaluate(() => openSpendModal());
      await page.click('#spendBody [data-action="toggleSpendCat"]');
      await uses('#spendBody select', 'SELECT_BOX', 'text-xs');
      let r = await page.evaluate(() => { const s = document.querySelector('#spendBody select'), w = s.parentElement; return { rel: getComputedStyle(w).position, arrow: /▼/.test(w.textContent), h: s.getBoundingClientRect().height, right: s.getBoundingClientRect().right <= innerWidth }; });
      assert.ok(r.rel === 'relative' && r.arrow && r.h >= 44 && r.right, JSON.stringify(r));
      await page.evaluate(() => {
        yearRows = ['November', 'December'].map(m => m + ' Payday 2025').concat(['January', 'February'].map(m => m + ' Payday 2026')).map((m, i) => ({ month: m, summary: { charged: 420 + i, share: 230 + i, cats: { Groceries: 100 }, shares: {}, shops: {} } }));
        yearAsked = true; yearPeriod = 'last'; state.availableMonths = yearRows.map(r => r.month).concat(activeMonth);
        setSpendTab('year'); renderSpend();
      });
      await uses('#spendBody select', 'SELECT_BOX', 'text-xs');
      r = await page.evaluate(() => { const s = document.querySelector('#spendBody select'), w = s.parentElement; return { rel: getComputedStyle(w).position, arrow: /▼/.test(w.textContent), right: s.getBoundingClientRect().right <= innerWidth }; });
      assert.ok(r.rel === 'relative' && r.arrow && r.right, JSON.stringify(r));
      await page.evaluate(() => { setSpendTab('month'); closeSpendModal(); });
      await noOverflow();
    });

    await step(`${tag}: tick box is emerald; the active bottom tab is the 600/400 green`, async () => {
      await page.evaluate(() => { openAddModal(); document.getElementById('customSplitBox').classList.remove('hidden'); });
      assert.notStrictEqual(await page.$eval('#chkEqualIncludeMe', e => getComputedStyle(e).accentColor), 'auto');
      assert.deepStrictEqual(await page.$eval('#chkEqualIncludeMe', e => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]), [20, 20]);
      await page.evaluate(() => { closeAddModal(); setView('pending'); });
      const c = await page.evaluate(() => [...document.querySelectorAll('[data-nav]')].map(b => b.dataset.nav + ':' + b.classList.contains('text-emerald-600') + b.classList.contains('dark:text-emerald-400') + b.classList.contains('text-emerald-500')));
      assert.deepStrictEqual(c.filter(x => /true/.test(x)), ['pending:truetruefalse'], JSON.stringify(c));
      assert.ok(c.every(x => !/true$/.test(x)), 'text-emerald-500 left over');
      await page.evaluate(() => setView('home'));
    });

    await step(`${tag}: fingerprint sheet: Turn off tint, "Tap again to turn off" is ARMED, Test it now grey, nothing wraps`, async () => {
      await page.evaluate(() => { localStorage.setItem('pf_passkey_cid', 'dev1'); openPasskeyModal(); });
      await idle();   // (the real, empty device list comes back first)
      await page.evaluate(() => { pkDevices = [{ id: 'dev1', label: 'Amelia phone', created: Date.now(), lastUsed: 0 }]; renderPasskeyModal(); });
      await uses('#pkTestBtn', 'SECONDARY');
      const off = await page.evaluate(() => 'bg-rose-500/10 text-rose-700 dark:text-rose-400'.split(' ').filter(t => !document.getElementById('pkOffBtn').classList.contains(t)));
      assert.deepStrictEqual(off, []);
      await page.evaluate(() => { pkConfirmId = 'dev1'; renderPasskeyModal(); });
      assert.strictEqual(await page.textContent('#pkOffBtn'), 'Tap again to turn off');
      await uses('#pkOffBtn', 'ARMED');
      assert.ok(!(await page.evaluate(() => document.getElementById('pkOffBtn').className.includes('bg-rose-500/10'))));
      assert.deepStrictEqual(await lineCounts(page, ['#pkOffBtn', '#pkTestBtn']), ['#pkOffBtn:1', '#pkTestBtn:1']);
      assert.strictEqual(await page.evaluate(() => document.querySelector('#passkeyModal [role="dialog"]').scrollWidth > document.querySelector('#passkeyModal [role="dialog"]').clientWidth), false);
      await page.evaluate(() => { pkConfirmId = null; renderPasskeyModal(); });
      assert.ok(await page.evaluate(() => !document.getElementById('pkOffBtn').className.includes('bg-rose-600')), 'still armed');
      await page.evaluate(() => { closePasskeyModal(); localStorage.removeItem('pf_passkey_cid'); pkDevices = null; });
    });

    await step(`${tag}: Sign out's three tap-again buttons use ARMED, keep their words, Send now is solid amber`, async () => {
      await page.evaluate(() => { // set aside, so flushOutbox never sends it in the background mid-test (it still counts as waiting)
        saveOutbox([{ id: 'w1', setAside: 'Your sheet turned down this payment.', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Corner Cafe', grossAmount: 8.4, isRecurring: false, splits: [], marcusShare: 0, markNeed: false } }]);
        localStorage.setItem('pf_passkey_cid', 'dev1'); openSignOutModal(); });
      await uses('#soWaiting', 'CAREFUL');
      assert.deepStrictEqual(await page.evaluate(() => ['bg-amber-500', 'text-slate-950'].filter(t => !document.getElementById('soSendBtn').classList.contains(t))), [], 'Send now is solid amber');
      for (const [id, words] of [['soBtn', 'Tap again to sign out anyway'], ['soForgetBtn', 'Tap again to sign out anyway'], ['soEverywhereBtn', 'Tap again to sign out everywhere']]) {
        if (id === 'soEverywhereBtn') await page.evaluate(() => { saveOutbox([]); updateSyncUi(); renderSignOutModal(); });   // (it will not arm while spends wait)
        const was = await page.textContent('#' + id);
        await idle();   // Sign out first waits for any save still going, and only then arms
        await page.click('#' + id);
        await page.waitForFunction(([i, w]) => document.getElementById(i).textContent === w, [id, words], { timeout: 5000 }).catch(() => {});
        assert.strictEqual(await page.textContent('#' + id), words, id);
        await uses('#' + id, 'ARMED');
        assert.deepStrictEqual(await lineCounts(page, ['#' + id]), ['#' + id + ':1']);
        await page.evaluate(() => { soArmed = null; renderSignOutModal(); });
        assert.strictEqual(await page.textContent('#' + id), was);
        assert.ok(!(await page.evaluate(i => document.getElementById(i).classList.contains('bg-rose-600'), id)), id + ' stays armed');
      }
      await page.evaluate(() => { closeSignOutModal(); saveOutbox([]); updateSyncUi(); localStorage.removeItem('pf_passkey_cid'); });
      await noOverflow();
    });

    await step(`${tag}: the over-£100 question and Start new month wear the one amber, and nothing wraps or overflows`, async () => {
      await page.evaluate(() => openNewMonthModal());
      await uses('#nmSavings', 'CAREFUL');
      await page.evaluate(() => closeNewMonthModal());
      await page.evaluate(() => { document.getElementById('bankAsk').classList.remove('hidden'); });
      await uses('#bankAsk', 'CAREFUL');
      await page.evaluate(() => { document.getElementById('bankAsk').classList.add('hidden'); });
      await noOverflow();
    });
  }
});
