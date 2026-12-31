// Screen tests, real Chrome: dates on Owed lines and in the message you send, and Pub mode (hides every £ figure).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/batch1-owed-pub.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { uiSuite, desk, appSource, lineCounts, settles, toastParts } = require('../lib/ui');

const folded = { viewport: { width: 411, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark', deviceScaleFactor: 2 };
const narrow = { viewport: { width: 344, height: 760 }, isMobile: true, hasTouch: true, colorScheme: 'dark', deviceScaleFactor: 2 };
const SHOTS = process.env.B1_SHOTS || '';   // set to a folder to keep screenshots

// The day label the page should show for 5 Dec / 7 Dec / 11 Dec of this year (the page adds a year only for another year).
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const year = new Date().getFullYear();
const stamp = day => new Date(year, 11, day, 12, 0).getTime();
const label = day => DAYS[new Date(year, 11, day).getDay()] + ' ' + day + ' Dec';

// Every figure still showing, anywhere on screen: the text of each visible element, plus the words a screen reader reads
// (aria-label, title, alt), chart text included. A box's value is not text: boxLeaks looks at those. A "figure" is
// £ then a digit, or digits with pence ("12.40").
const LEAK = /£\s*\d|\d[\d,]*\.\d\d\b/;
const leaks = page => page.evaluate(re => {
  const rx = new RegExp(re), out = [];
  const shown = el => el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : el.getClientRects().length > 0;
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('script, style, template') || !shown(el)) continue;
    for (const n of el.childNodes) if (n.nodeType === 3 && rx.test(n.textContent)) out.push(el.tagName + '#' + el.id + ': ' + n.textContent.trim().slice(0, 40));
    for (const a of ['aria-label', 'title', 'alt']) if (el.hasAttribute(a) && rx.test(el.getAttribute(a))) out.push(el.tagName + '#' + el.id + '[' + a + ']: ' + el.getAttribute(a).slice(0, 40));
  }
  return out;
}, LEAK.source);
// Money boxes with a figure in them that are neither dotted out nor being typed in (Pub mode hides them by CSS).
// Every visible input or box holding a money-looking value, whatever its inputmode (the CSS rule names inputmode="decimal",
// so a money box without it would leak and a search on the same selector would not see it).
const boxLeaks = page => page.evaluate(() => [...document.querySelectorAll('input, textarea')]
  .filter(el => el.getClientRects().length && !/^(checkbox|radio|hidden)$/.test(el.type) && /^\s*£?\d[\d,]*(\.\d+)?\s*$/.test(el.value) && el !== document.activeElement && getComputedStyle(el).webkitTextSecurity !== 'disc')
  .map(el => el.id || el.className));
// Six made-up months of Year summaries on the page, the Year view showing.
const SEED_YEAR = () => {
  const cats = { Groceries: [300, 160], 'Eating out': [120, 70] };
  const names = ['June', 'July', 'August', 'September', 'October', 'November'];
  yearRows = names.map((m, i) => ({ month: m + ' Payday 2026', summary: { charged: 420 + i, share: 230 + i, paidBack: 190, savedMine: 300, savedTotal: 450, left: 100 + i * 10, cats } }));
  yearAsked = true; yearPickMonth = yearPickCat = null; yearPeriod = 'last';
  state.availableMonths = yearRows.map(r => r.month).concat(activeMonth);
  setSpendView('mine'); openSpendModal(); setSpendTab('year'); renderSpend();
};
const storageDump = page => page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));

uiSuite(async ({ open, step, errors }) => {
  const idle = page => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });
  const menu = async page => { await page.click('#menuBtn'); };
  const pubItem = page => page.evaluate(() => { const b = document.querySelector('#menuPanel [data-action="togglePub"]'); return { text: b.textContent.trim(), first: b === document.querySelector('#menuPanel').firstElementChild, icon: b.querySelector('svg') ? b.querySelector('svg').innerHTML.length : 0 }; });

  // ---------------- Owed: dates ----------------
  let { page } = await open(folded);
  // Kim's three items are added (two with a save time, "Cinema" without, as if typed into the sheet); Robin's Lunch gets one.
  await page.evaluate(([a, b, c]) => {
    state.checking.push({ row: 901, desc: 'kim Tesco', amount: 23.4, need: true, clientTs: a }, { row: 902, desc: 'kim Pret', amount: 6.85, need: true, clientTs: b },
      { row: 903, desc: 'kim Cinema', amount: 17.95, need: true });
    state.checking.find(r => r.desc === 'robin Lunch').clientTs = c;
    state.checking.filter(r => !r.need && r.amount > 0 && !/^(start|paycheck)/i.test(r.desc)).forEach(r => { r.clientTs = 0; });
    setView('pending');
  }, [stamp(5), stamp(7), stamp(11)]);
  const owedLines = () => page.evaluate(() => [...document.querySelectorAll('#panel_pending .owed-groups .pl-11.py-1\\.5')].map(row => ({
    what: row.children[0].children[0].textContent, date: row.children[0].children[1] ? row.children[0].children[1].textContent : null, amount: row.children[1].textContent })));

  await step('Owed: a line saved by the app shows its date under its name; a line typed in the sheet shows none', async () => {
    const lines = await owedLines();
    const dated = lines.filter(l => l.date), plain = lines.filter(l => !l.date);
    assert.deepStrictEqual(dated.map(l => l.date).sort(), [label(5), label(7), label(11)].sort(), JSON.stringify(lines));
    assert.ok(plain.length >= 1, 'a line with no save time must exist: ' + JSON.stringify(lines));
    // Each date sits in the same box as its name (a second line), and a plain line is just the name, as today.
    assert.ok(plain.every(l => l.what && l.date === null));
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#panel_pending .owed-groups .pl-11.py-1\\.5 > span:first-child > span').length),
      lines.length + dated.length, 'one line for every name, one more for every date');
  });

  await step('Owed: the header says "£X owed to you" (and still "You owe" apart when you owe too)', async () => {
    const head = await page.evaluate(() => document.getElementById('sumPending').textContent);
    assert.ok(/^£[\d,]+\.\d\d owed to you$/.test(head), head);
  });

  await step('Owed: a line saved today or yesterday still shows its date (never "Today")', async () => {
    await page.evaluate(() => { const f = d => state.checking.find(x => x.desc === d); f('kim Tesco').clientTs = Date.now(); f('kim Pret').clientTs = Date.now() - 864e5; renderAll(); });
    const dates = (await owedLines()).map(l => l.date).filter(Boolean);
    assert.strictEqual(dates.length, 3);
    assert.ok(dates.every(d => /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}( \d{4})?$/.test(d)), JSON.stringify(dates));
    await page.evaluate(([a, b]) => { const f = d => state.checking.find(x => x.desc === d); f('kim Tesco').clientTs = a; f('kim Pret').clientTs = b; renderAll(); }, [stamp(5), stamp(7)]);
  });

  await step('Paid back tab: a settled line shows its date, and one with no save time shows none', async () => {
    await page.evaluate(([a]) => {
      const s = state.checking.filter(r => !r.need && r.amount > 0 && !/^(start|paycheck)/i.test(r.desc));
      s.forEach(r => { r.clientTs = 0; }); s[0].clientTs = a;
      setSplitPanel('settled'); renderAll();
    }, [stamp(5)]);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#panel_settled .divide-y > div')].map(r => ({ name: r.querySelector('.truncate').textContent.trim(), date: r.querySelector('.truncate').nextElementSibling ? r.querySelector('.truncate').nextElementSibling.textContent : null })));
    assert.ok(rows.length >= 1, 'no Paid back rows in the test data');
    assert.strictEqual(rows[0].date, label(5), JSON.stringify(rows));
    assert.ok(rows.slice(1).every(r => r.date === null), JSON.stringify(rows));
    await page.evaluate(() => setSplitPanel('pending'));
  });

  await step('Owed at 411 and 344: no wrap, nothing clipped, nothing spilling sideways', async () => {
    for (const [name, opts] of [['411', folded], ['344', narrow]]) {
      const p = name === '411' ? page : (await open(narrow)).page;
      if (name === '344') await p.evaluate(([a, b, c]) => {
        state.checking.push({ row: 901, desc: 'kim Tesco', amount: 23.4, need: true, clientTs: a }, { row: 902, desc: 'kim Annabelle Marks and Spencer food hall lunch', amount: 1234.56, need: true, clientTs: b },
          { row: 903, desc: 'kim Cinema', amount: 17.95, need: true });
        state.checking.find(r => r.desc === 'robin Lunch').clientTs = c;
        setView('pending');
      }, [stamp(5), stamp(7), stamp(11)]);
      const bad = await p.evaluate(() => {
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth);
        document.querySelectorAll('#panel_pending .owed-groups .pl-11.py-1\\.5').forEach(row => {
          const box = row.getBoundingClientRect();
          row.querySelectorAll(':scope > span:first-child > span').forEach(s => {
            const r = s.getBoundingClientRect();
            if (r.height > 22) out.push('wraps: ' + s.textContent);
            if (r.right > box.right + 0.5) out.push('spills: ' + s.textContent);
          });
          row.querySelectorAll('.tabular-nums, button').forEach(s => { if (s.getBoundingClientRect().right > innerWidth - 8) out.push('clipped: ' + s.textContent.trim().slice(0, 20)); });
        });
        if (document.getElementById('sumPending').getBoundingClientRect().right > innerWidth - 8) out.push('header clipped');
        const head = document.querySelector('#sec_pending .sec-head');
        if (head.getBoundingClientRect().height > 70) out.push('header too tall');
        return out;
      });
      assert.deepStrictEqual(bad, [], name + ': ' + JSON.stringify(bad));
      assert.deepStrictEqual(await lineCounts(p, ['#sumPending', '#btnSettleAll']), ['#sumPending:1', '#btnSettleAll:1']);
      if (SHOTS) await p.screenshot({ path: SHOTS + '/owed-dates-' + name + '.png' });
    }
  });

  // ---------------- The message ----------------
  const shareText = async personKey => {
    await page.evaluate(() => { window.__shared = null; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared = d.text; } }); });
    await page.click(`button[data-action="shareOwed"][data-person="${personKey}"]`);
    await page.waitForFunction(() => window.__shared);
    return page.evaluate(() => window.__shared);
  };
  await step('Send message: each line has its date when known; a line with no save time stays as before; the figures are real', async () => {
    await page.bringToFront();
    await page.evaluate(() => renderAll());
    const text = await shareText('kim');
    const lines = text.split('\n'), items = await page.evaluate(() => owedLines(state).find(g => g.key === 'kim').lines.map(l => [l.what, l.amount, l.ts]));
    assert.strictEqual(lines[0], "Hi Kim, here's what you owe me:");
    const want = items.map(([what, amount, ts]) => what + (ts ? ' · ' + (ts === stamp(5) ? label(5) : label(7)) : '') + '  £' + amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
    assert.deepStrictEqual(lines.slice(2, 2 + items.length), want);
    assert.ok(/^Total {2}£[\d,]+\.\d\d$/.test(lines[3 + items.length]), text);
    assert.strictEqual(lines[lines.length - 1], 'Thanks!');
    assert.ok(want.some(l => / {2}£/.test(l) && !/ · [A-Z][a-z]{2} \d/.test(l)), 'a line with no date should exist');
  });

  await step('Send message: a line you owe them reads sensibly, and a net you owe never says "what you owe me"', async () => {
    const msg = await page.evaluate(([a]) => {
      const line = (what, amount, ts) => ({ what, amount, ts, paid: 0, owed: amount });
      const g = { name: 'Robin', lines: [line('Cinema', 7.5, a), line('Pizza', -10, 0)], net: -2.5 };
      const g2 = { name: 'Robin', lines: [line('Pizza', -12, a)], net: -12 };
      return [owedMessage(g), owedMessage(g2)];
    }, [stamp(11)]);
    assert.strictEqual(msg[0], `Hi Robin, here's where we stand:\n\nCinema · ${label(11)}  £7.50\nPizza  I owe you £10.00\n\nNet  I owe you £2.50\n\nThanks!`);
    assert.strictEqual(msg[1], `Hi Robin, here's where we stand:\n\nPizza · ${label(11)}  I owe you £12.00\n\nNet  I owe you £12.00\n\nThanks!`);
  });

  // ---------------- Pub mode ----------------
  await step('the ⋯ menu has "Hide figures" (eye icon) as its top item; tapping it turns Pub mode on and the menu closes', async () => {
    await page.evaluate(() => setView('home'));
    await menu(page);
    const it = await pubItem(page);
    assert.deepStrictEqual([it.text, it.first, it.icon > 0], ['Hide figures', true, true]);
    await page.click('#menuPanel [data-action="togglePub"]');
    assert.ok(await page.evaluate(() => document.getElementById('menuPanel').classList.contains('hidden')));
    await menu(page);
    assert.strictEqual((await pubItem(page)).text, 'Show figures');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/pub-menu-411.png' });
    await page.keyboard.press('Escape');
  });

  const screens = {
    Home: async () => { await page.evaluate(() => setView('home')); },
    Bills: async () => { await page.evaluate(() => setView('budgets')); },
    Owed: async () => { await page.evaluate(() => { setSplitPanel('pending'); setView('pending'); }); },
    'Owed, Paid back': async () => { await page.evaluate(() => { setView('pending'); setSplitPanel('settled'); }); },
    Activity: async () => { await page.evaluate(() => setView('activity')); },
    'Spending, this month (mine)': async () => { await page.evaluate(() => { setView('home'); setSpendTab('month'); setSpendView('mine'); openSpendModal(); }); },
    'Spending, this month (total)': async () => { await page.evaluate(() => { setSpendView('total'); }); },
    'Spending, year': async () => { await page.evaluate(SEED_YEAR); },
    'Add sheet (with an amount typed)': async () => { await page.evaluate(() => { closeSpendModal(); openAddModal(); document.activeElement.blur(); }); await page.fill('#inpAmount', '40'); await page.fill('#inpMerchant', 'Grocer'); await page.evaluate(() => selectSplit('half')); await page.click('#whoLeft'); await page.fill('#personalMine', '5'); },
    'Who is paying list': async () => { await page.evaluate(() => openWhoList()); },
    'I owe step (Someone paid for me)': async () => { await page.evaluate(() => { closeWhoList(); closeAddModal(); openAddModal(); document.activeElement.blur(); }); await page.fill('#inpAmount', '40'); await page.evaluate(() => openWhoList()); await page.click('#whoListRows [data-arg="iowe"]'); },
    'Edit sheet': async () => { await page.evaluate(() => { closeWhoList(); closeAddModal(); const r = state.amex.find(x => !x.pending && x.amount < 0); openEditTxModal('amex', r.row, r.desc, r.amount); }); },
    'Pay off a card': async () => { await page.evaluate(() => { closeEditTxModal(); openPayCard('amex'); }); },
    'Bill form': async () => { await page.evaluate(() => { closePayModal(); const b = state.budgets.find(x => !x.pending); openBudgetForm(b.row, b.name, b.amount, b.isRecurring, 0); }); },
    'Start new month': async () => { await page.evaluate(() => { closeBudgetForm(); openNewMonthModal(); }); },
    'Not sent': async () => {
      await page.evaluate(() => {
        closeNewMonthModal();
        saveOutbox([{ id: 'ns1', payload: { sheetName: activeMonth, account: 'amex', merchant: 'Corner Cafe', grossAmount: 8.4, isRefund: false, splits: [], marcusShare: 0, markNeed: false, clientId: 'ns1' }, setAside: 'Your sheet turned down this payment.' }]);
        updateSyncUi(); openNotSentModal();
      });
    },
    'a toast with a figure in it': async () => { await page.evaluate(() => { closeNotSentModal(); showToast('Moved £1,234.56 to savings, then £5 back', { kind: 'info' }); }); },
  };
  const closers = ['closeSpendModal', 'closeAddModal', 'closeEditTxModal', 'closePayModal', 'closeBudgetForm', 'closeNewMonthModal', 'closeNotSentModal'];
  const closeAll = () => page.evaluate(c => { c.forEach(f => { try { window[f] && window[f](); } catch (e) {} }); document.getElementById('whoListModal').classList.add('hidden'); }, closers);

  await step('Pub mode on: no £ figure is left on any screen or sheet (text, aria-labels, titles), at 411', async () => {
    const found = {};
    for (const [name, go] of Object.entries(screens)) {
      await go();
      await page.waitForTimeout(60);
      const l = (await leaks(page)).concat((await boxLeaks(page)).map(x => 'box ' + x));
      if (l.length) found[name] = l.slice(0, 4);
      if (SHOTS && name === 'Home') await page.screenshot({ path: SHOTS + '/pub-home-411.png' });
    }
    await closeAll();
    assert.deepStrictEqual(found, {}, JSON.stringify(found));
  });

  await step('the same screens DO show figures with Pub mode off (so the scan really can see them)', async () => {
    await page.evaluate(() => togglePub());
    let seen = 0;
    for (const name of ['Home', 'Bills', 'Owed', 'Activity', 'Spending, this month (mine)', 'Add sheet (with an amount typed)', 'Edit sheet', 'Pay off a card', 'Not sent', 'a toast with a figure in it']) {
      await screens[name]();
      await page.waitForTimeout(60);
      if ((await leaks(page)).length) seen++;
    }
    await closeAll();
    assert.strictEqual(seen, 10, 'only ' + seen + ' of 10 screens showed a figure with Pub mode off');
    await page.evaluate(() => togglePub());
  });

  await step('the amount you type stays visible (the Add box and the Edit box)', async () => {
    await screens['Add sheet (with an amount typed)']();
    assert.strictEqual(await page.inputValue('#inpAmount'), '40');
    assert.ok(await page.evaluate(() => /£•••/.test(document.getElementById('btnSubmitTx').textContent + document.getElementById('addModal').textContent)));
    await page.evaluate(() => closeAddModal());
    await screens['Edit sheet']();
    assert.ok(/^\d+(\.\d+)?$/.test(await page.inputValue('#editTxAmt')), 'the edit box keeps its number');
    await closeAll();
  });

  await step('money boxes the app filled in show dots (Edit amount, bill form, new month, pay-card part amount, group shares); the box you type in shows its figure', async () => {
    const dots = id => page.evaluate(i => getComputedStyle(document.getElementById(i)).webkitTextSecurity, id);
    await screens['Edit sheet']();
    // Whatever the sheet focused on opening is the box being typed in: it shows its figure (by design), any other box is dotted.
    const focusedAtOpen = await page.evaluate(() => document.activeElement.id);
    assert.strictEqual(await dots('editTxAmt'), focusedAtOpen === 'editTxAmt' ? 'none' : 'disc', 'Edit amount: focus is on ' + focusedAtOpen);
    await page.evaluate(() => document.getElementById('editTxAmt').blur());
    assert.strictEqual(await dots('editTxAmt'), 'disc', 'Edit amount is readable');
    await page.focus('#editTxAmt');
    assert.strictEqual(await dots('editTxAmt'), 'none', 'the box in use should show its figure');
    await page.evaluate(() => closeEditTxModal());
    await screens['Bill form']();
    await page.evaluate(() => document.getElementById('inpBudAmt').blur());
    assert.strictEqual(await dots('inpBudAmt'), 'disc', 'bill amount is readable');
    await page.evaluate(() => closeBudgetForm());
    await screens['Start new month']();
    assert.deepStrictEqual([await dots('nmPaycheck'), await dots('nmSavings')], ['disc', 'disc'], 'paycheck/savings readable');
    await page.evaluate(() => closeNewMonthModal());
    await page.evaluate(() => { openPayCard('amex'); payWhole = false; renderPaySheet(); document.getElementById('payAmount').value = '12.50'; document.getElementById('payAmount').blur(); });
    assert.strictEqual(await dots('payAmount'), 'disc', 'pay-card amount is readable');
    await page.evaluate(() => closePayModal());
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); selectSplit('custom'); customSplitEntries.length = 0; });
    await page.fill('#inpAmount', '30');
    await page.evaluate(() => { document.activeElement.blur(); togglePersonChip('kim'); });
    assert.ok(await page.evaluate(() => !!document.querySelector('#dynamicSplitRows .split-amt').value), 'the share box should be filled in');
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('#dynamicSplitRows .split-amt')).webkitTextSecurity), 'disc');
    await page.evaluate(() => closeAddModal());
  });

  await step('a switch-off with sheets open redraws them: Add/Edit figures, the Who list, the pay sheet, the new-month sheet (its bill ticks kept)', async () => {
    const seen = () => page.evaluate(() => ['needText', 'whoLeftText'].map(id => document.getElementById(id).textContent).join(' | '));
    await page.evaluate(() => { closeWhoList(); closeAddModal(); openAddModal(); document.activeElement.blur(); });
    await page.fill('#inpAmount', '40');
    await page.evaluate(() => selectSplit('half'));
    assert.ok(/£•••/.test(await seen()), await seen());
    await page.evaluate(() => setPub(false));
    assert.ok(/Add £20.00 to Owed/.test(await seen()) && !/•/.test(await seen()), 'Add sheet still masked: ' + await seen());
    await page.evaluate(() => setPub(true)); assert.ok(/£•••/.test(await seen()));
    // the Edit sheet too (its summary line is drawn from the same figures)
    await page.evaluate(() => { closeAddModal(); const r = state.amex.find(x => !x.pending && x.amount < 0); openEditTxModal('amex', r.row, r.desc, r.amount); selectSplit('half'); });
    const editSeen = () => page.evaluate(() => document.getElementById('whoSub').textContent);
    assert.ok(/£•••/.test(await editSeen()), 'Edit not masked: ' + await editSeen());
    await page.evaluate(() => setPub(false));
    assert.ok(/£\d/.test(await editSeen()) && !/•/.test(await editSeen()), 'Edit sheet not redrawn: ' + await editSeen());
    await page.evaluate(() => { closeEditTxModal(); setPub(true); openAddModal(); document.activeElement.blur(); });
    await page.fill('#inpAmount', '40');
    await page.evaluate(() => selectSplit('half'));
    await page.evaluate(() => openWhoList());
    await page.evaluate(() => setPub(false));
    assert.ok((await page.textContent('#whoListRows')).includes('£20.00') && !(await page.textContent('#whoListRows')).includes('•'), 'the Who list was not redrawn');
    await page.evaluate(() => { setPub(true); });
    await page.click('#whoListRows [data-arg="iowe"]');
    await page.evaluate(() => setPub(false));
    assert.ok((await page.textContent('#lblIOweShare')).includes('£40.00'), 'the I-owe step was not redrawn');
    await page.evaluate(() => { saveOutbox([]); setPub(true); closeWhoList(); closeAddModal(); openPayCard('amex'); });   // (the set-aside spend an earlier step left would now block Pay off for the card: F5)
    await page.evaluate(() => setPub(false));
    assert.ok(!(await page.textContent('#payWholeAmt')).includes('•'), 'the pay sheet was not redrawn');
    await page.evaluate(() => { closePayModal(); setPub(true); openNewMonthModal(); });
    const tick = await page.evaluate(() => { const c = document.querySelector('.ro-bud-chk'); c.checked = !c.checked; return c.checked; });
    await page.evaluate(() => setPub(false));
    assert.strictEqual(await page.evaluate(() => document.querySelector('.ro-bud-chk').checked), tick, 'a bill tick was reset');
    assert.ok(!(await page.textContent('#roBudgetChecklist')).includes('•'), 'the bill list was not redrawn');
    await page.evaluate(() => { closeNewMonthModal(); setPub(true); });
  });

  await step('a toast written while figures were hidden goes when they come back (it cannot show the real figure)', async () => {
    await page.evaluate(() => { closeToast(); showToast('Paid ' + fmtGBP(12.5), { kind: 'info' }); });
    assert.deepStrictEqual(await toastParts(page), ['Paid £•••', null]);
    await page.evaluate(() => setPub(false));
    assert.ok(await page.evaluate(() => document.getElementById('toast').classList.contains('hidden')), 'a masked toast stayed');
    await page.evaluate(() => setPub(true));
  });

  await step('a toast with an Undo, or an error, written while figures were hidden stays (still masked) when they come back', async () => {
    await page.evaluate(() => { closeToast(); showToast('Deleted ' + fmtGBP(45), { kind: 'info', actionLabel: 'Undo', onAction() {}, duration: 9000, keep: true }); });
    assert.deepStrictEqual(await toastParts(page), ['Deleted £•••', 'Undo']);
    await page.evaluate(() => setPub(false));
    assert.deepStrictEqual(await toastParts(page), ['Deleted £•••', 'Undo'], 'the Undo was lost by switching Pub mode off');
    await page.evaluate(() => { closeToast(); setPub(true); showToast('Could not save ' + fmtGBP(45), { kind: 'error' }); setPub(false); });
    assert.ok(await page.evaluate(() => !document.getElementById('toast').classList.contains('hidden')), 'an error toast was closed');
    await page.evaluate(() => { closeToast(); setPub(true); });
  });

  await step('Firefox has no -webkit-text-security: the page hides the boxes by colour there (CSS fallback)', async () => {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
    assert.ok(/@supports not \(-webkit-text-security: disc\) \{ \.pub input\[inputmode="decimal"\]:not\(:focus\) \{ color: transparent/.test(html), 'no fallback for browsers without -webkit-text-security');
  });

  await step('a toast already showing when Pub mode goes on is hidden at once (the Undo stays)', async () => {
    assert.ok(await page.evaluate(() => pubOn));
    await page.evaluate(() => { showToast('Saved £45.00 to Amex', { actionLabel: 'Undo', onAction() {}, duration: 9000 }); });
    assert.deepStrictEqual(await toastParts(page), ['Saved £••• to Amex', 'Undo']);
    await page.evaluate(() => { togglePub(); });   // off: the toast is drawn again with its real figure
    assert.deepStrictEqual(await toastParts(page), ['Saved £45.00 to Amex', 'Undo']);
    await page.evaluate(() => { togglePub(); });
    assert.deepStrictEqual(await toastParts(page), ['Saved £••• to Amex', 'Undo']);
  });

  await step('it stays on while the page redraws (new figures from the sheet, a sync, a tab change)', async () => {
    await page.evaluate(() => { forceSyncSheet(); });
    await idle(page);
    await page.evaluate(() => { setView('budgets'); setView('home'); });
    assert.deepStrictEqual(await leaks(page), [], 'leaks');
    assert.ok(await page.evaluate(() => pubOn));
  });

  // A row typed into the sheet as "£50 taxi" has the amount where a person's name goes (first owed to you, then owed by you).
  await step('an amount where a name goes is hidden in Owed, on Home and in the "paid…" sheet, and shows with Pub mode off', async () => {
    const seen = where => page.evaluate(ss => ss.map(s => { const el = document.querySelector(s); return el.innerHTML.replace(/data-person="[^"]*"/g, '').includes('£50'); }), where);
    for (const amount of [12, -12]) {
      const paidSheet = amount > 0, where = ['.owed-groups', '.owed-summary', ...(paidSheet ? ['#owedPayModal'] : [])];   // (the sheet only opens for someone who owes you)
      await page.evaluate(a => {
        if (!pubOn) togglePub();
        state.checking = state.checking.filter(r => !/^£50 /.test(r.desc)).concat([{ row: 951, desc: '£50 taxi', amount: a, need: true }, { row: 952, desc: '£50 refund', amount: -2, need: true }]);
        renderAll(); setSplitPanel('pending'); setView('pending');
        if (a > 0) openOwedPay('£50');
      }, amount);
      if (paidSheet) {   // more than is owed: the red line names them
        await page.fill('#owedPayAmount', '900');
        assert.match(await page.textContent('#owedPayMsg'), /^£••• owes £•••, so £••• is more than that/);
      }
      assert.deepStrictEqual(await seen(where), where.map(() => false), 'Pub mode on, ' + amount);
      assert.deepStrictEqual(await leaks(page), [], 'leaks, ' + amount);
      await page.evaluate(() => togglePub());
      assert.deepStrictEqual(await seen(where), where.map(() => true), 'Pub mode off, ' + amount);
      if (paidSheet) {
        assert.strictEqual(await page.textContent('#owedPayTitle'), '£50 paid');
        await page.evaluate(() => togglePub());   // on again while the sheet is open
        assert.strictEqual(await page.textContent('#owedPayTitle'), '£••• paid');
        await page.evaluate(() => closeOwedPay());
      }
    }
    await page.evaluate(() => { state.checking = state.checking.filter(r => !/^£50 /.test(r.desc)); if (!pubOn) togglePub(); renderAll(); });
  });

  await step('the Send message still carries the real figures while Pub mode is on', async () => {
    await page.evaluate(([a]) => {
      if (!state.checking.some(r => r.desc === 'kim Tesco')) state.checking.push({ row: 901, desc: 'kim Tesco', amount: 23.4, need: true, clientTs: a });
      closeToast(); setView('pending');
    }, [stamp(5)]);
    assert.deepStrictEqual(await leaks(page), [], 'leaks');
    const text = await shareText('kim');
    assert.ok(/£\d/.test(text) && !text.includes('•'), text);
  });

  await step('nothing is saved: no storage entry changes or appears when Pub mode goes on or off, and the source never stores it', async () => {
    await page.evaluate(() => { if (pubOn) togglePub(); });
    const before = await storageDump(page);
    await page.evaluate(() => { togglePub(); });
    const during = await storageDump(page);
    await page.evaluate(() => { togglePub(); });
    assert.strictEqual(during, before);
    assert.strictEqual(await storageDump(page), before);
    const src = appSource();
    assert.ok(!/(?:ls|ss)Set\([^)]*pub/i.test(src) && !/(?:local|session)Storage\.setItem\([^)]*pub/i.test(src), 'Pub mode must not be stored');
  });

  await step('a reload starts with it off', async () => {
    await page.evaluate(() => { if (!pubOn) togglePub(); });
    await page.reload();
    await page.waitForFunction(() => document.getElementById('kpiNCA') && /£\d/.test(document.getElementById('kpiNCA').textContent));
    assert.strictEqual(await page.evaluate(() => pubOn), false);
    await menu(page);
    assert.strictEqual((await pubItem(page)).text, 'Hide figures');
    await page.keyboard.press('Escape');
  });

  await step('hidden for over an hour (fake clock) it switches itself off; under an hour it stays on', async () => {
    await page.evaluate(() => {
      window.__skew = 0; const real = Date.now.bind(Date); Date.now = () => real() + window.__skew;
      let vs = 'visible'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vs });
      window.__vis = s => { vs = s; document.dispatchEvent(new Event('visibilitychange')); };
      togglePub();
    });
    const goAway = async minutes => {
      await page.evaluate(() => window.__vis('hidden'));
      await page.evaluate(m => { window.__skew += m * 60000; }, minutes);
      await page.evaluate(() => window.__vis('visible'));
      await idle(page).catch(() => {});
      return page.evaluate(() => pubOn);
    };
    assert.strictEqual(await goAway(59), true, 'still on after 59 minutes');
    assert.strictEqual(await goAway(2), true, 'two short trips do not add up');
    assert.strictEqual(await goAway(61), false, 'off after 61 minutes');
    await settles(page, () => /£\d/.test(document.getElementById('kpiNCA').textContent));
    assert.deepStrictEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => /pub/i.test(k))), []);
    // Switched off by hand it stays off, and a long absence while it is off changes nothing.
    assert.strictEqual(await goAway(120), false);
    await page.close();
  });

  // ---------------- 344 and desktop ----------------
  await step('at 344: the menu item fits on one line, Home figures show £••• without clipping, no sideways scroll', async () => {
    const p = (await open(narrow)).page;
    await p.evaluate(() => { togglePub(); setView('home'); });
    await p.click('#menuBtn');
    assert.deepStrictEqual(await lineCounts(p, ['#pubMenuLabel']), ['#pubMenuLabel:1']);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/pub-menu-344.png' });
    await p.keyboard.press('Escape');
    const bad = await p.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
      for (const id of ['kpiSurplus', 'kpiAmex', 'kpiBarclays', 'kpiNCA', 'kpiMarcus', 'budLeftVal', 'sumPending']) {
        const el = document.getElementById(id), r = el.getBoundingClientRect();
        if (el.getClientRects().length && (r.right > innerWidth || el.scrollWidth > el.clientWidth + 1)) out.push(id + ' clipped');
      }
      return out;
    });
    assert.deepStrictEqual(bad, []);
    assert.deepStrictEqual(await leaks(p), []);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/pub-home-344.png' });
    await p.evaluate(() => setView('pending'));
    assert.deepStrictEqual(await leaks(p), []);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/pub-owed-344.png' });
  });

  await step('desktop: the sidebar has the same switch, and the whole page hides its figures', async () => {
    const p = (await open(desk)).page;
    assert.ok(/Hide figures/.test(await p.textContent('.sidebar')));
    await p.click('.sidebar [data-action="togglePub"]');
    assert.ok(/Show figures/.test(await p.textContent('.sidebar')));
    assert.deepStrictEqual(await leaks(p), []);
    await p.click('.sidebar [data-action="togglePub"]');
    assert.ok((await leaks(p)).length > 5, 'figures are back');
    // Year's table (wide screens): whole-pound cells carry no £, so they need their own check.
    await p.click('.sidebar [data-action="togglePub"]');
    await p.evaluate(SEED_YEAR);
    await p.click('#spendBody [data-action="setYearTable"][data-arg="table"]');
    const cells = await p.evaluate(() => [...document.querySelectorAll('#spendBody td')].map(td => td.textContent.trim()).filter(t => t && !/^[A-Za-z]/.test(t)));
    assert.ok(cells.length > 10 && cells.every(t => /^(£?•••|–|—)$/.test(t)), JSON.stringify(cells.slice(0, 8)));
    assert.deepStrictEqual(await leaks(p), [], 'year table leaks');
    await p.evaluate(() => togglePub());
    assert.ok((await p.evaluate(() => [...document.querySelectorAll('#spendBody td')].some(td => /^\d[\d,]*$/.test(td.textContent.trim())))), 'real numbers come back when Pub mode goes off');
  });

  await step('nothing in the source builds a £ figure by hand (only fmtGBP0 and fmtGBPReal do; fmtGBP is a layer over fmtGBPReal)', async () => {
    const src = appSource();
    // "'£' + number" or "`£${...}`": a figure for the screen made outside fmtGBP / fmtGBP0 / fmtGBPReal.
    const hits = src.split('\n').filter(l => /'£'\s*\+|`£\$\{|"£"\s*\+/.test(l));
    assert.strictEqual(hits.length, 2, 'expected only fmtGBP0 and fmtGBPReal (each with its own £; fmtGBP is built on fmtGBPReal): ' + JSON.stringify(hits.map(h => h.trim().slice(0, 90))));
    assert.ok(hits.every(h => /fmtGBP|PUB_MASK|NUM_PENCE|NUM_WHOLE/.test(h)), JSON.stringify(hits));
    assert.strictEqual(errors.length, 0, JSON.stringify(errors));
  });
});
