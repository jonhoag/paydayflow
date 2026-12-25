// Screen tests, real Chrome: batch 3 month end. Part 1: Start new month is a bottom sheet (balances, still owed, bills).
// Part 2: after a money-out spend is saved whose words are an unpaid bill's whole name, "Tick <bill> paid?".
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/batch3-month-end.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, calls, sendsAndSettles, lineCounts, toastParts } = require('../lib/ui');

const phone = w => ({ viewport: { width: w, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
const LONG_BILL = 'Council tax instalment 2026 long name for the stress test';

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  // ================= Part 1: Start new month as a bottom sheet =================
  const a = await open(phone(400));
  const page = a.page;
  const idle = p => p.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));
  const shown = p => p.evaluate(() => !document.getElementById('newMonthModal').classList.contains('hidden'));
  const text = (p, sel) => p.evaluate(s => document.querySelector(s).textContent.replace(/\s+/g, ' ').trim(), sel);
  const back = p => p.evaluate(() => new Promise(r => { addEventListener('popstate', () => setTimeout(r, 0), { once: true }); history.back(); }));

  await step('Start new month opens as a bottom sheet (stuck to the bottom, rounded on top), titled "Start new month"', async () => {
    await page.evaluate(() => openNewMonthModal());
    assert.ok(await shown(page), 'the sheet did not open');
    const look = await page.evaluate(() => {
      const m = document.getElementById('newMonthModal'), d = m.firstElementChild, r = d.getBoundingClientRect();
      return { align: getComputedStyle(m).alignItems, radius: getComputedStyle(d).borderTopLeftRadius, bottom: Math.round(innerHeight - r.bottom), top: Math.round(r.top),
        title: document.getElementById('nmTitle').textContent };
    });
    assert.ok(['flex-end', 'flow-end', 'end'].includes(look.align), 'not a bottom sheet: ' + look.align);
    assert.strictEqual(look.radius, '24px');
    assert.ok(look.bottom <= 1, 'does not sit on the bottom: ' + look.bottom);
    assert.strictEqual(look.title, 'Start new month');
    assert.strictEqual((await text(page, '#nmCreateBtn')), 'Create month');
  });

  await step('a tap on the dark area does not close it or lose the typed pay and savings (like the Add sheet); X closes it', async () => {
    await page.fill('#nmPaycheck', '3141.59');
    await page.fill('#nmSavings', '271.82');
    await page.mouse.click(200, 8);   // the dark area above the sheet
    await page.waitForTimeout(150);
    assert.ok(await shown(page), 'a tap on the dark area closed the sheet');
    assert.deepStrictEqual(await page.evaluate(() => [nmPaycheck.value, nmSavings.value]), ['3141.59', '271.82']);
    await page.click('#newMonthModal [aria-label="Close"]');
    assert.ok(!(await shown(page)), 'X did not close it');
    await page.evaluate(() => openNewMonthModal());
  });

  await step('Back closes it (one step in the history, like the other sheets)', async () => {
    await back(page);
    await page.waitForSelector('#newMonthModal.hidden', { state: 'attached' });
    await page.evaluate(() => openNewMonthModal());
    await page.keyboard.press('Escape');
    assert.ok(!(await shown(page)), 'Escape did not close it');
  });

  await step('it lists the four balances, what is still owed (a plain list, no boxes to tick) and the bills in their own groups', async () => {
    await page.evaluate(() => openNewMonthModal());
    const want = await page.evaluate(() => {
      const s = sheetFigures(state, skippedBudgetRows), lines = owedGroupsNow().flatMap(g => g.lines.map(l => [g.name, l.what, fmtSigned(l.owed)]));
      return { bal: [s.nCA, s.mSAV, s.amex, s.barclays].map(fmtGBP), lines, sum: fmtSigned(money2(lines.length && owedGroupsNow().flatMap(g => g.lines).reduce((t, l) => t + l.owed, 0))) };
    });
    assert.ok(want.lines.length >= 3, 'the demo has no owed lines');
    const got = await page.evaluate(() => ({
      heads: [...document.querySelectorAll('#newMonthModal h4')].map(h => h.textContent.trim()),
      bal: ['roNCA', 'roMarcus', 'roAmex', 'roBarclays'].map(id => document.getElementById(id).textContent),
      lines: [...document.querySelectorAll('#roOwedList > div')].map(r => [...r.children].map(c => c.textContent.trim())),
      owedBoxes: document.querySelectorAll('#roOwedList input').length,
      settle: document.getElementById('roSettle').textContent,
      note: ['roOwedNote'].map(id => document.getElementById(id).textContent)
    }));
    assert.deepStrictEqual(got.heads, ['Balances carrying over', 'Still owed, carrying over', 'Bills coming in']);
    assert.deepStrictEqual(got.bal, want.bal);
    assert.deepStrictEqual(got.lines, want.lines);
    assert.strictEqual(got.owedBoxes, 0, 'owed lines have nothing to tick');
    assert.strictEqual(got.settle, want.lines.length + ' items · ' + want.sum);
  });

  await step('bills: monthly ones are ticked, one-offs are not, and the count says how many', async () => {
    const bills = await page.evaluate(() => [...document.querySelectorAll('#roBudgetChecklist .ro-bud-chk')].map(c => {
      const b = state.budgets.find(x => String(x.row) === c.value);
      return { name: b.name, monthly: b.isRecurring, ticked: c.checked };
    }));
    assert.ok(bills.some(b => b.monthly) && bills.some(b => !b.monthly), 'the demo needs both kinds');
    bills.forEach(b => assert.strictEqual(b.ticked, b.monthly, b.name));
    assert.strictEqual(await text(page, '#roBudCount'), String(bills.filter(b => b.ticked).length));
    // the visible ring/tick follows the box, and tapping a row changes it and the count
    const row = await page.evaluate(() => { const c = [...document.querySelectorAll('.ro-bud-chk')].find(x => !x.checked); return c.value; });
    await page.click(`#roBudgetChecklist label:has(.ro-bud-chk[value="${row}"])`);
    assert.strictEqual(await page.evaluate(r => document.querySelector(`.ro-bud-chk[value="${r}"]`).checked, row), true);
    assert.strictEqual(await text(page, '#roBudCount'), String(bills.filter(b => b.ticked).length + 1));
    const marks = await page.evaluate(r => { const l = document.querySelector(`.ro-bud-chk[value="${r}"]`).closest('label'); return [...l.querySelectorAll('span.rounded-full')].map(s => s.getClientRects().length > 0); }, row);
    assert.deepStrictEqual(marks, [false, true], 'a ticked bill should show the filled tick, not the empty ring');
    await page.click(`#roBudgetChecklist label:has(.ro-bud-chk[value="${row}"])`);
  });

  await step('Create month sends the same request as before (name, pay, savings, ticked bills, no replace)', async () => {
    const ticked = await page.evaluate(() => [...document.querySelectorAll('.ro-bud-chk:checked')].map(c => Number(c.value)));
    await page.fill('#nmName', 'Sheet Payday 2027');
    const c = await sendsAndSettles(page, 'startNewMonth', () => page.click('#nmCreateBtn'));
    assert.deepStrictEqual(Object.keys(c).sort(), ['keepBudgetRows', 'newMonthName', 'paycheck', 'replaceExisting', 'savingsAmount', 'sourceSheetName']);
    assert.strictEqual(c.newMonthName, 'Sheet Payday 2027');
    assert.strictEqual(c.replaceExisting, false);
    assert.deepStrictEqual(c.keepBudgetRows, ticked);
    assert.ok(c.paycheck === 2600 && c.savingsAmount === 500, JSON.stringify(c));
    assert.ok(!(await shown(page)), 'the sheet stays open after Create month');
    await page.waitForFunction(() => activeMonth === 'Sheet Payday 2027' && apiInflight === 0, null, { timeout: 6000 });
  });

  await step('a month that already exists still needs a second tap, and only then replaces it', async () => {
    await page.evaluate(() => openNewMonthModal());
    await page.fill('#nmName', 'Sheet Payday 2027');
    assert.strictEqual(await text(page, '#nmCreateBtn'), 'Replace month');
    const before = (await calls(page, 'startNewMonth')).length;
    await page.click('#nmCreateBtn');
    assert.strictEqual((await calls(page, 'startNewMonth')).length, before, 'the first tap sent');
    assert.ok(await shown(page), 'the sheet should stay open for the second tap');
    const c = await sendsAndSettles(page, 'startNewMonth', () => page.click('#nmCreateBtn'));
    assert.strictEqual(c.replaceExisting, true);
    await idle(page);
  });

  await step('Pub mode: no £ figure shows in the sheet (balances, owed lines, bills), and they come back when it is off', async () => {
    await page.evaluate(() => {
      while (closeTopSheet());
      state.budgets.push({ row: 70, name: 'Top up £50', amount: -50, originalBudget: -50, isRecurring: false });
      state.checking.push({ row: 71, desc: 'annabelle Parking £5.50 fee', amount: 550, need: true, clientTs: 1 });
      openNewMonthModal();
    });
    const shownOff = await text(page, '#newMonthModal');
    assert.ok(shownOff.includes('Top up £50') && shownOff.includes('£5.50 fee'), 'the test lines are not in the sheet: ' + shownOff);
    await page.evaluate(() => setPub(true));
    const hidden = await page.evaluate(() => document.getElementById('newMonthModal').textContent.replace(/\s+/g, ' '));
    assert.ok(!/£\s?\d/.test(hidden), 'a figure shows in Pub mode: ' + hidden.match(/£\s?\d[^ ]*/));
    assert.ok(/£•••/.test(hidden));
    assert.ok(/Top up £•••/.test(hidden) && /Parking £••• fee/.test(hidden), 'a figure in a bill name or owed words is not masked: ' + hidden);
    await page.evaluate(() => setPub(false));
    assert.ok(/£\d/.test(await text(page, '#roNCA')) && /£\d/.test(await text(page, '#roSettle')) && /£\d/.test(await text(page, '#roBudgetChecklist')));
    await page.evaluate(() => { while (closeTopSheet()); state.budgets = state.budgets.filter(b => b.row !== 70); state.checking = state.checking.filter(r => r.row !== 71); });
  });

  // ---- 344 px with a long owed list ----
  await a.ctx.close();
  const narrow = await open(phone(344));
  await step('at 344 px a long still-owed list does not wrap or collide (counts and amounts stay on one line, long words are cut)', async () => {
    const p = narrow.page;
    await p.evaluate(() => {
      for (let i = 0; i < 12; i++) state.checking.push({ row: 60 + i, desc: 'annabelle-with-a-very-long-name Shop number ' + i + ' with a very long description', amount: i === 11 ? 125000 : 100 + i, need: true, clientTs: 1 + i });
      openNewMonthModal();
    });
    const t = await text(p, '#roSettle');
    assert.ok(/^\d+ items · \+£[\d,]+\.\d\d$/.test(t) && t.length > 14, t);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#roOwedList > div')].map(r => {
      const [who, what, amt] = r.children, b = x => x.getBoundingClientRect();
      return { lines: new Set([...r.querySelectorAll('strong')].map(s => { const g = document.createRange(); g.selectNodeContents(s); return [...g.getClientRects()].length; })).size,
        amtOne: (() => { const g = document.createRange(); g.selectNodeContents(amt); return [...g.getClientRects()].length === 1; })(),
        apart: b(who).right <= b(what).left + 0.5 && b(what).right <= b(amt).left + 0.5, tall: Math.round(r.getBoundingClientRect().height) };
    }));
    assert.ok(rows.length >= 12);
    rows.forEach((r, i) => { assert.ok(r.amtOne && r.apart, 'row ' + i + ' collides: ' + JSON.stringify(r)); assert.ok(r.tall < 40, 'row ' + i + ' wraps: ' + r.tall); });
    assert.deepStrictEqual(await lineCounts(p, ['#roBalHead', '#roOwedHead', '#roSettle', '#roBillsHead', '#roBudCount']), ['#roBalHead:1', '#roOwedHead:1', '#roSettle:1', '#roBillsHead:1', '#roBudCount:1']);
    const clash = await p.evaluate(() => { const h = document.getElementById('roOwedHead').getBoundingClientRect(), s = document.getElementById('roSettle').getBoundingClientRect(); return { gap: Math.round(s.left - h.right), over: document.querySelector('#newMonthModal > div').scrollWidth - document.querySelector('#newMonthModal > div').clientWidth }; });
    assert.ok(clash.gap >= 0, 'the heading runs into the count: ' + JSON.stringify(clash));
    assert.ok(clash.over <= 0, 'the sheet scrolls sideways: ' + clash.over);
    // what keeps them so: the amount may not wrap (nowrap) and the heading is cut with an ellipsis, not pushed over the count
    const keep = await p.evaluate(() => ({ amt: getComputedStyle(document.querySelector('#roOwedList strong')).whiteSpace, head: getComputedStyle(document.getElementById('roOwedHead')).textOverflow, headMin: getComputedStyle(document.getElementById('roOwedHead')).minWidth,
      box: [...document.querySelectorAll('.ro-bud-chk')].every(c => getComputedStyle(c.closest('label')).position === 'relative') }));
    assert.strictEqual(keep.amt, 'nowrap', 'an owed amount may wrap');
    assert.strictEqual(keep.head, 'ellipsis', 'the owed heading is not cut short with an ellipsis');
    assert.ok(keep.box, 'a hidden tick box has no positioned row round it (it could land elsewhere on the page)');
    // labels above the two boxes, the button and every other label stay on one line too
    assert.deepStrictEqual((await lineCounts(p, ['label[for="nmPaycheck"]', 'label[for="nmSavings"]', '#nmCreateBtn', '#nmTitle'])).map(x => x.split(':')[1]), ['1', '1', '1', '1']);
    await p.evaluate(() => { while (closeTopSheet()); });
  });
  await narrow.ctx.close();

  // ================= Part 2: Also tick the bill? =================
  const b = await open(phone(411));
  const pg = b.page;
  const toastText = () => pg.evaluate(() => document.getElementById('toast').classList.contains('hidden') ? '' : document.getElementById('toast').textContent.replace(/\s+/g, ' ').trim());
  const addSpend = async (words, { refund = false, amount = '12.00' } = {}) => {
    await pg.evaluate(() => { closeToast(); openAddModal(); });
    await pg.fill('#inpAmount', amount);
    await pg.fill('#inpMerchant', words);
    if (refund) await pg.evaluate(() => setTxDirection('refund'));
    await pg.click('#btnSubmitTx');
    await pg.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end) && loadOutbox().length === 0);
    await pg.waitForTimeout(150);
  };
  const bill = name => pg.evaluate(n => { const x = state.budgets.find(y => y.name === n); return x && { row: x.row, amount: x.amount, original: x.originalBudget }; }, name);

  await step('a saved spend named exactly like an unpaid bill (any capitals, extra spaces) offers "Tick <bill> paid?" with a Tick button', async () => {
    await addSpend('  MUSIC   sub ');
    assert.deepStrictEqual(await toastParts(pg), ['Tick Music sub paid?', 'Tick']);
    assert.ok(await pg.evaluate(() => !document.getElementById('toast').classList.contains('hidden')));
  });

  await step('Tick does the bill\'s own tick: the same updateBudgetRow request as the tick button, the bill is paid, bill amount unchanged', async () => {
    const orig = await bill('Music sub'), other = await bill('Fuel wk 2');
    // what the bill's own button sends, from another bill (the request's shape)
    const own = await sendsAndSettles(pg, 'updateBudgetRow', () => pg.click(`[data-action="markBudgetPaid"][data-row="${other.row}"]`));
    const c = await sendsAndSettles(pg, 'updateBudgetRow', () => pg.click('#toastAction'));
    assert.deepStrictEqual(Object.keys(c).sort(), Object.keys(own).sort());
    assert.deepStrictEqual({ ...c, row: 0, expect: null, originalBudget: 0 }, { ...own, row: 0, expect: null, originalBudget: 0 });
    assert.strictEqual(c.row, orig.row);
    assert.strictEqual(c.newAmount, 0);
    assert.strictEqual(c.originalBudget, orig.amount);
    assert.deepStrictEqual(c.expect, { name: 'Music sub', amount: orig.amount });
    await idle(pg);
    const now = await bill('Music sub');
    assert.strictEqual(now.amount, 0);
    assert.strictEqual(now.original, orig.amount, 'the bill amount must be kept for Undo');
  });

  await step('Undo after Tick puts the bill back unpaid (the same request as Undo on a paid bill)', async () => {
    assert.deepStrictEqual(await toastParts(pg), ['Ticked Music sub paid', 'Undo']);
    const c = await sendsAndSettles(pg, 'updateBudgetRow', () => pg.click('#toastAction'));
    assert.strictEqual(c.newAmount, -12);
    await idle(pg);
    assert.strictEqual((await bill('Music sub')).amount, -12);
  });

  await step('each bill is offered once a month: saving the same name again (even after Tick and Undo) offers nothing', async () => {
    await addSpend('music sub');
    assert.ok(!/Tick/.test(await toastText()), await toastText());
  });

  await step('no offer for a part of a name, a longer phrase, money in, a ticked bill, or words that are no bill', async () => {
    await addSpend('Music');
    assert.ok(!/Tick/.test(await toastText()), 'a partial word: ' + await toastText());
    await addSpend('TV pack');
    assert.ok(!/Tick/.test(await toastText()), 'a partial phrase');
    await addSpend('TV package 2');
    assert.ok(!/Tick/.test(await toastText()), 'a longer phrase');
    await addSpend('Pre TV package');
    assert.ok(!/Tick/.test(await toastText()), 'a longer phrase (before)');
    await addSpend('TV package', { refund: true });
    assert.ok(!/Tick/.test(await toastText()), 'money in');
    await addSpend('Waitrose');
    assert.ok(!/Tick/.test(await toastText()), 'no bill');
    await pg.evaluate(() => markBudgetPaid(state.budgets.find(x => x.name === 'Broadband').row));
    await idle(pg);
    await addSpend('broadband');
    assert.ok(!/Tick/.test(await toastText()), 'a bill already ticked');
    // and money in did not use up the one offer: TV package is still offered the first time it is a money-out spend
    await addSpend('tv package');
    assert.ok(/Tick TV package paid\?/.test(await toastText()), 'the offer was used up by money in: ' + await toastText());
  });

  await step('a spend that could only be kept offline is not offered until it has really saved (nothing is offered for the outbox)', async () => {
    await pg.evaluate(() => closeToast());
    await b.ctx.setOffline(true);
    await pg.evaluate(() => openAddModal());
    await pg.fill('#inpAmount', '9.00');
    await pg.fill('#inpMerchant', 'Account fee');
    await pg.click('#btnSubmitTx');
    await pg.waitForFunction(() => loadOutbox().length === 1);
    assert.ok(!/Tick Account fee/.test(await toastText()), 'offered while offline: ' + await toastText());
    await b.ctx.setOffline(false);
    await pg.evaluate(() => { dispatchEvent(new Event('online')); });
    await pg.waitForFunction(() => loadOutbox().length === 0 && apiInflight === 0, null, { timeout: 8000 });
    assert.ok(!/Tick Account fee/.test(await toastText()), 'offered after the outbox sent it: ' + await toastText());
    dropExpectedSyncErrors(0);
  });

  const addBill = (row, name, amount) => pg.evaluate(a => { MOCK.db.budgets.push({ row: a[0], name: a[1], amount: a[2], originalBudget: a[2], isRecurring: true }); forceSyncSheet(); }, [row, name, amount]);
  const noTick = async why => assert.ok(!/Tick/.test(await toastText()), why + ': ' + await toastText());
  const updates = () => calls(pg, 'updateBudgetRow').then(c => c.length);

  await step('What if mode: no offer (the bills have no tick there); and one already offered is not ticked if What if is turned on before Tick', async () => {
    await pg.evaluate(() => setWhatIfMode(true));
    await addSpend('Optician');
    await noTick('offered in What if mode');
    await pg.evaluate(() => setWhatIfMode(false));
    await addSpend('optician');
    assert.ok(/Tick Optician paid\?/.test(await toastText()), 'the What if refusal used up the offer: ' + await toastText());
    // an offer on screen, then What if is turned on: Tick does nothing
    await addSpend('Energy');
    assert.ok(/Tick Energy paid\?/.test(await toastText()));
    const before = await updates();
    await pg.evaluate(() => setWhatIfMode(true));
    await pg.click('#toastAction');
    await pg.waitForTimeout(300);
    assert.strictEqual(await updates(), before, 'Tick ticked a bill in What if mode');
    await pg.evaluate(() => setWhatIfMode(false));
  });

  await step('a bill that comes in (money in, above 0) is never offered', async () => {
    await addBill(40, 'Cashback bonus', 30);
    await pg.waitForFunction(() => state.budgets.some(x => x.name === 'Cashback bonus') && apiInflight === 0);
    await addSpend('cashback bonus');
    await noTick('money-in bill');
  });

  await step('two bills with the same name: no offer (it could tick the wrong one)', async () => {
    await addBill(41, 'Gym', -20); await addBill(42, 'gym', -25);
    await pg.waitForFunction(() => state.budgets.filter(x => /^gym$/i.test(x.name)).length === 2 && apiInflight === 0);
    await addSpend('Gym');
    await noTick('duplicate names');
  });

  await step('"once a month" survives a reload (kept on this device, pruned to the newest 3 months), and Start new month wipes the new month\'s', async () => {
    const saved = await pg.evaluate(() => JSON.parse(localStorage.getItem('pf_bill_offered')));
    assert.ok(saved && saved[Object.keys(saved)[0]].includes('tv package'), JSON.stringify(saved));
    await pg.goto(pg.url() + "&keep=1");   // opened again with what this device saved (the test page otherwise starts it empty)
    await pg.waitForFunction(() => document.getElementById('kpiNCA') && /£\d/.test(document.getElementById('kpiNCA').textContent) && window.MOCK && apiInflight === 0 && MOCK.calls.every(c => c.end));
    await addSpend('TV package');
    await noTick('offered again after a reload');
    // only the newest 3 months are kept
    const kept = await pg.evaluate(() => { ['A 1', 'B 2', 'C 3', 'D 4'].forEach(m => markBillOffered(m, { name: 'Rent' })); return Object.keys(JSON.parse(localStorage.getItem('pf_bill_offered'))); });
    assert.deepStrictEqual(kept, ['B 2', 'C 3', 'D 4']);
  });

  await step('Undo after Tick does nothing if the bill is no longer that bill, or is no longer ticked', async () => {
    await addSpend('Fuel wk 2');
    await pg.click('#toastAction');
    await idle(pg);
    assert.deepStrictEqual(await toastParts(pg), ['Ticked Fuel wk 2 paid', 'Undo']);
    const before = await updates();
    await pg.evaluate(() => { state.budgets.find(x => x.name === 'Fuel wk 2').name = 'Renamed since'; });   // as if it was edited meanwhile
    await pg.click('#toastAction');
    await pg.waitForTimeout(300);
    assert.strictEqual(await updates(), before, 'Undo restored a bill that is no longer the one that was ticked');
    // and a bill that is not paid any more (restored by hand meanwhile)
    await addSpend('Groceries wk 3');
    await pg.click('#toastAction');
    await idle(pg);
    const row = await pg.evaluate(() => state.budgets.find(x => x.name === 'Groceries wk 3').row);
    await pg.evaluate(r => { const b = findBudget(r); b.amount = b.originalBudget; }, row);
    const before2 = await updates();
    await pg.click('#toastAction');
    await pg.waitForTimeout(300);
    assert.strictEqual(await updates(), before2, 'Undo sent a restore for a bill that is not paid');
  });

  await step('a long bill name is cut in the middle of the toast; "Tick", "paid?" and the button stay on one line at 344', async () => {
    await pg.setViewportSize({ width: 344, height: 847 });
    await pg.evaluate(name => { MOCK.db.budgets.push({ row: 30, name, amount: -42, originalBudget: -42, isRecurring: true }); forceSyncSheet(); }, LONG_BILL);
    await pg.waitForFunction(n => state.budgets.some(x => x.name === n) && apiInflight === 0, LONG_BILL);
    await addSpend(LONG_BILL.toUpperCase());
    assert.ok(/^Tick .* paid\?Tick$/.test(await pg.evaluate(() => document.getElementById('toast').textContent)), await toastText());
    const m = await pg.evaluate(() => {
      const t = document.getElementById('toast'), [pre, mid, post] = t.firstChild.children, btn = document.getElementById('toastAction'), r = x => x.getBoundingClientRect();
      const one = el => { const g = document.createRange(); g.selectNodeContents(el.id === 'toastAction' ? el.lastChild : el); return new Set([...g.getClientRects()].map(q => Math.round(q.top))).size; };
      return { lines: [one(pre), one(mid), one(post), one(btn)], cut: mid.scrollWidth > mid.clientWidth, order: r(pre).right <= r(mid).left + 1 && r(mid).right <= r(post).left + 1 && r(post).right <= r(btn).left + 1,
        inside: r(btn).right <= r(t).right && r(btn).left >= r(t).left, h: Math.round(r(t).height), ellipsis: getComputedStyle(mid).textOverflow, name: mid.textContent };
    });
    assert.deepStrictEqual(m.lines, [1, 1, 1, 1], JSON.stringify(m));
    assert.ok(m.cut && m.ellipsis === 'ellipsis', 'the name is not cut with an ellipsis: ' + JSON.stringify(m));
    assert.ok(m.order && m.inside, JSON.stringify(m));
    assert.ok(m.h < 50, 'the toast is more than one line tall: ' + m.h);
    assert.strictEqual(m.name, LONG_BILL, 'the whole name is in the page, only cut by the screen');
  });

  await step('Pub mode: a figure in a bill name is masked in the toast', async () => {
    await pg.evaluate(() => { MOCK.db.budgets.push({ row: 31, name: 'Top up £50', amount: -50, originalBudget: -50, isRecurring: false }); forceSyncSheet(); });
    await pg.waitForFunction(() => state.budgets.some(x => x.name === 'Top up £50') && apiInflight === 0);
    await pg.evaluate(() => setPub(true));
    await addSpend('Top up £50');
    assert.ok(!/£\s?\d/.test(await toastText()) && /Tick Top up £••• paid\?/.test(await toastText()), await toastText());
    await pg.evaluate(() => setPub(false));
  });
  await step('a month made by Start new month starts with no bill offered (the other months keep theirs)', async () => {
    await pg.setViewportSize({ width: 411, height: 847 });
    await pg.evaluate(() => { markBillOffered('Fresh Payday 2027', { name: 'Mortgage' }); openNewMonthModal(); document.getElementById('nmName').value = 'Fresh Payday 2027'; updateNewMonthName(); });
    await pg.click('#nmCreateBtn');
    await pg.waitForFunction(() => activeMonth === 'Fresh Payday 2027' && apiInflight === 0, null, { timeout: 6000 });
    const after = await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('pf_bill_offered') || '{}')));
    assert.ok(!after.includes('Fresh Payday 2027') && after.includes('D 4'), JSON.stringify(after));
    await addSpend('Mortgage');
    assert.ok(/Tick Mortgage paid\?/.test(await toastText()), 'the new month did not start with its bills offered: ' + await toastText());
  });
  await step('a damaged stored offer list (not a list) counts as none and breaks nothing', async () => {
    await pg.evaluate(() => { const o = JSON.parse(localStorage.getItem('pf_bill_offered') || '{}'); o[activeMonth] = 7; localStorage.setItem('pf_bill_offered', JSON.stringify(o)); });
    await addSpend('Broadband');
    assert.ok(/Tick Broadband paid\?/.test(await toastText()), await toastText());
    assert.ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('pf_bill_offered'))[activeMonth].includes('broadband')));
  });
  await b.ctx.close();
});
