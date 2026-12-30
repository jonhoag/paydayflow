// Screen tests, real Chrome: month summaries for the Year view. Starting a new month saves the month just finished, in a
// few figures worked out from the sheet's own copy of it (and of the month before, for carried-over owed rows): card
// spending as charged and your share by category, what was paid back, Saved (yours and in all) and Money Left.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/year.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, desk, calls, failSavedNoState, resetFailures } = require('../lib/ui');

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  const { page } = await open(phone);
  const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });
  // The server's own copy of a month gets these rows; the page is brought up to date with it.
  const onServer = async (month, rows) => {
    await page.evaluate(([m, r]) => { Object.keys(r).forEach(acct => MOCK.dbs[m][acct].push(...r[acct])); }, [month, rows]);
    await page.evaluate(() => forceSyncSheet());
    await idle();
  };
  const startMonth = async name => {
    await page.evaluate(n => { openNewMonthModal(); document.getElementById('nmName').value = n; updateNewMonthName(); }, name);
    await page.click('#nmCreateBtn');
    await idle();
  };
  const lastSent = async () => (await calls(page, 'saveMonthSummary')).pop();

  await step('starting a new month saves the finished month\'s summary, from the sheet\'s own figures', async () => {
    const month = await page.evaluate(() => activeMonth);
    // A shared spend paid back by half, your own saving and someone else's in Marcus, and money taken out of it.
    await onServer(month, { checking: [{ row: 900, desc: 'kim Lidl', amount: 36.8, need: true }],
      marcus: [{ row: 901, desc: 'My savings', amount: 200 }, { row: 902, desc: 'kim savings', amount: 150 }, { row: 903, desc: 'Car service', amount: -80 }] });
    const was = await page.evaluate(() => {
      const sum = summariseSpend(state, loadSpendOverrides());
      return { charged: sum.charged, share: sum.share, paidBack: sum.paidBack, left: sheetFigures(state, new Set()).eomSavingsJ,
        marcus: +state.marcus.filter(r => r.desc.toLowerCase() !== 'start').reduce((t, r) => t + Number(r.amount), 0).toFixed(2),
        cats: Object.fromEntries(sum.categories.map(c => [c.cat, [c.charged, c.share]])) };
    });
    // A spend on this device only (not yet on the sheet) must not be in the summary; one the sheet has that this
    // device hasn't seen yet must be.
    await page.evaluate(m => { state.amex.push({ row: 999, desc: 'Not sent yet', amount: -500, pending: true });
      MOCK.dbs[m].amex.push({ row: 998, desc: 'Added elsewhere', amount: -40 }); }, month);
    was.charged = +(was.charged + 40).toFixed(2); was.share = +(was.share + 40).toFixed(2);
    was.cats.Other = was.cats.Other ? [+(was.cats.Other[0] + 40).toFixed(2), +(was.cats.Other[1] + 40).toFixed(2)] : [40, 40];
    was.left = +(was.left - 40).toFixed(2);
    await startMonth('Summary Payday 2027');
    const sent = await lastSent();
    assert.ok(sent, 'no summary was sent');
    assert.strictEqual(sent.sheetName, month);
    const s = sent.summary;
    assert.deepStrictEqual([s.charged, s.share, s.paidBack, s.left], [was.charged, was.share, was.paidBack, was.left]);
    assert.ok(s.paidBack > 0, 'the payback should count');
    assert.deepStrictEqual(s.cats, was.cats);
    assert.strictEqual(s.savedMine, 200, 'only your own saving rows (the config\'s words) count as yours');
    assert.strictEqual(s.savedTotal, was.marcus, 'in all: the raw change in Marcus, money taken out included');
    assert.ok(await page.evaluate(m => !!MOCK.yearSummaries[m], month), 'the pretend server (which refuses what the real one does) kept it');
  });

  await step('an owed payback carried over from the month before (fetched: this device has an out-of-date copy) is not counted again', async () => {
    // "Summary Payday 2027" is now on screen; the month before it is the one just finished. Give both the same owed row,
    // as Start New Month's carry-over does. This device's copy of the earlier month is now out of date (it hasn't the
    // row), so the sheet's copy must be fetched.
    const finished = await page.evaluate(() => monthBefore(activeMonth));
    await onServer(finished, { checking: [{ row: 910, desc: 'kim Tram', amount: 12, need: true }] });
    await onServer('Summary Payday 2027', { amex: [{ row: 911, desc: 'Tram', amount: -30 }], checking: [{ row: 912, desc: 'kim Tram', amount: 12, need: true }] });
    assert.ok(await page.evaluate(m => { const c = JSON.parse(localStorage.getItem('pf_cache_' + m) || 'null'); return !!c && !c.checking.some(r => r.desc === 'kim Tram'); }, finished),
      'this device should hold an out-of-date copy of the month before');
    const fetchedBefore = (await calls(page, 'getCachedSheetState')).filter(p => p.sheetName === finished).length;
    await startMonth('After Payday 2027');
    const sent = await lastSent();
    assert.strictEqual(sent.sheetName, 'Summary Payday 2027');
    assert.deepStrictEqual([sent.summary.cats.Other, sent.summary.paidBack], [[30, 30], 0], JSON.stringify(sent.summary));
    const fetched = (await calls(page, 'getCachedSheetState')).filter(p => p.sheetName === finished).length;
    assert.strictEqual(fetched, fetchedBefore + 1, 'the month before should have been fetched once');
  });

  await step('a month that could not be made sends no summary', async () => {
    const before = (await calls(page, 'saveMonthSummary')).length;
    const from = errors.length;
    try {
      await page.evaluate(() => { MOCK.failNext = 1; });
      await startMonth('Refused Payday 2027');
      assert.strictEqual((await calls(page, 'saveMonthSummary')).length, before);
    } finally { await page.evaluate(() => { MOCK.failNext = 0; closeNewMonthModal(); }); dropExpectedSyncErrors(from); }
  });

  await step('made, but the reply lost on the way back: the summary is still sent', async () => {
    const before = (await calls(page, 'saveMonthSummary')).length;
    const from = errors.length;
    try {
      await failSavedNoState(page);
      await startMonth('Lost Reply Payday 2027');
      assert.strictEqual(await page.evaluate(() => activeMonth), 'Lost Reply Payday 2027', 'the month made should open');
      assert.strictEqual((await calls(page, 'saveMonthSummary')).length, before + 1);
    } finally { await resetFailures(page); dropExpectedSyncErrors(from); }
  });

  await step('a backend that sends no savings words: "Saved" (yours) goes as unknown, not as £0', async () => {
    await page.evaluate(() => { window.__config = MOCK.config; MOCK.config = Object.assign({}, MOCK.config); delete MOCK.config.mySavings; forceSyncSheet(); });
    await idle();
    await startMonth('No Words Payday 2027');
    const { savedMine, pay, moneyIn, moneyOut, opened } = (await lastSent()).summary;
    assert.deepStrictEqual([savedMine, pay, moneyIn, moneyOut, opened], [null, null, null, null, null]);
    await page.evaluate(() => { MOCK.config = window.__config; forceSyncSheet(); });
    await idle();
  });

  // ---------------- The Year view ----------------
  // A made-up year of summaries (the page shows only months still in the sheet).
  const YEAR = Array.from({ length: 12 }, (_, i) => {
    const names = ['November', 'December', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October'];
    const month = names[i] + ' Payday ' + (i < 2 ? 2025 : 2026);
    const eat = i >= 9 ? 150 : 100, travel = i === 9 ? 860 : 0;
    const cats = { Groceries: [300, 160], 'Eating out': [eat, eat * 0.6] };
    if (travel) cats.Travel = [travel, travel / 2];
    const charged = 300 + eat + travel, share = 160 + eat * 0.6 + travel / 2;
    // Saved out of each month (`savedOf`): moved on the payday that ended it, so it opens the next month. March also had £20 of its
    // own saved during the month; £40 of January's money stayed in Nationwide. October's £320 is in the month still going.
    const savedOf = n => n === 9 ? 0 : 300, opened = i ? savedOf(i - 1) : 250, during = i === 4 ? 20 : 0;
    return { month, summary: { charged, share, paidBack: charged - share, savedMine: opened + during, savedTotal: i === 9 ? -200 : 450, left: 100 + i * 10, cats,
      pay: 2000, moneyIn: 50, moneyOut: 2050 - share - (i === 11 ? 320 : savedOf(i)) - during - (i === 2 ? 40 : 0), opened } };
  });
  const openYear = async (rows, current) => {
    await page.evaluate(([rows, current]) => {
      closeSpendModal();
      MOCK.yearSummaries = Object.fromEntries(rows.map(r => [r.month, r.summary]));
      state.availableMonths = [current].concat(rows.map(r => r.month).reverse());
      rows.forEach(r => { MOCK.dbs[r.month] = MOCK.dbs[r.month] || JSON.parse(JSON.stringify(MOCK.db2)); });
      MOCK.dbs[current] = JSON.parse(JSON.stringify(MOCK.db2));
      MOCK.dbs[current].marcus.push({ row: 5, desc: 'my savings', amount: 320 });   // moved when it was started: October's
      yearSavedHere.clear(); yearFillTries.clear();   // (months an earlier step had the page work out)
      yearAsked = false; yearRows = null; yearPickMonth = yearPickCat = null; yearPeriod = 'last';
      setSpendView('mine'); openSpendModal(); setSpendTab('year');
    }, [rows, current]);
    await idle();
  };
  const yearText = () => page.evaluate(() => document.getElementById('spendBody').innerText.replace(/\s+/g, ' '));
  const bars = () => page.$$eval('#yearChart button[data-action="pickYearMonth"]', els => els.map(e => e.getAttribute('aria-label')));

  await step('Year: reads the kept summaries once and draws a bar for each finished month, oldest first', async () => {
    const before = (await calls(page, 'getYearSummaries')).length;
    await openYear(YEAR, 'November Payday 2026');
    assert.strictEqual((await calls(page, 'getYearSummaries')).length, before + 1);
    const b = await bars();
    assert.strictEqual(b.length, 12);
    assert.ok(/^November 2025 /.test(b[0]) && /^October 2026 /.test(b[11]), JSON.stringify(b));
    const t = await yearText();
    assert.ok(/You saved £3,340 £278 a month · 14% of your pay/.test(t), t.slice(0, 300));
    assert.ok(/ saved £320, cards £250, mortgage and bills £1,480$/.test(b[11]) && / saved £0, cards £680, /.test(b[9]) && / saved £320, /.test(b[4]), JSON.stringify(b));
    assert.ok(/October 2026 Pay £2,000 Other money in £50 Saved on payday, 30 Oct £320 Cards, your share £250 Mortgage and bills £1,480/.test(t), t);   // the latest month until one is picked
    assert.ok(/What stood out Eating out is up .* A big month for Travel August 2026: £430\. Most months have little or none\. Most saved: March £320, 16% of your pay/.test(t), t);
    const most = await page.evaluate(list => list.map(saved => yearNotes(saved.map((v, i) => ({ month: ['June', 'July', 'August'][i] + ' Payday 2026', saved: v, summary: { share: 100, pay: 2000, cats: {} } })), true).some(n => /^Most saved/.test(n[0]))), [[0, 0, -50], [300, 300, 300], [300, 200, 300]]);
    assert.deepStrictEqual(most, [false, false, true]);   // not for £0, nor when every month saved the same
    await page.evaluate(() => setSpendTab('year'));   // opened again: from this device, not asked again
    assert.strictEqual((await calls(page, 'getYearSummaries')).length, before + 1);
  });

  await step('Year: Total shows the cards as charged and Marcus in all (a month with money taken out goes negative)', async () => {
    await page.click('#sv_total');
    const t = await yearText();
    assert.ok(/Charged £5,810 £484 a month Saved £4,750 Marcus in all/.test(t), t.slice(0, 300));
    await page.click('#sv_mine');
  });

  await step('Year: the three parts of a month add up to its money in; what they leave out has a line of its own', async () => {
    const card = () => page.evaluate(() => document.getElementById('yearMonthCard').innerText.replace(/\s+/g, ' '));
    await page.click('#yearChart button[aria-label^="January 2026"]');
    assert.ok(/^January 2026 .* Mortgage and bills £1,490 Kept in Nationwide £40$/.test(await card()), await card());
    await page.click('#yearChart button[aria-label^="March 2026"]');   // saved during the month too: not "on payday"
    assert.ok(/ Saved £320 Cards/.test(await card()) && !/Nationwide/.test(await card()), await card());
    await page.evaluate(() => { yearRows.find(r => /^March/.test(r.month)).summary.moneyOut += 100; renderSpend(); });
    assert.ok(/ Other money in £50 Already in Nationwide £100 Saved/.test(await card()), await card());
    await page.evaluate(() => { yearRows.find(r => /^March/.test(r.month)).summary.moneyOut -= 100; renderSpend(); });
  });

  await step('Year: the month after was deleted, or is not known: Saved is a dash, never a made-up £0', async () => {
    await page.evaluate(() => { window.__months = state.availableMonths; state.availableMonths = state.availableMonths.filter(m => !/^May/.test(m)); pickYearMonth('April Payday 2026'); });
    const t = await yearText(), b = await bars();
    assert.ok(/ saved —, cards £220, mortgage and bills —$/.test(b.find(x => /^April/.test(x))), JSON.stringify(b));
    assert.ok(/April 2026 Pay — Other money in — Saved — Cards, your share £220 Mortgage and bills —/.test(t), t);
    assert.ok(/You saved £2,740 £274 a month/.test(t), t.slice(0, 200));   // the ten it is known for
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#yearChart div.flex-1').length), 0, 'a deleted month leaves no slot to come (it would name a month twice)');
    await page.evaluate(() => { state.availableMonths = window.__months; renderSpend(); });
  });

  await step('Year: Total, a month tapped shows its line and a ✕; Mine, a category tapped is on its own scale', async () => {
    await page.click('#sv_total');
    await page.evaluate(() => { yearPickMonth = null; renderSpend(); });
    await page.click('#yearChart button[aria-label^="August 2026"]');
    let t = await yearText();
    assert.ok(/August 2026 £1,310 Saved −£200 · left £190 · most on Travel/.test(t), t);
    assert.ok(await page.$('button[data-action="clearYearPick"]'));
    await page.click('button[data-action="clearYearPick"]');
    await page.click('#sv_mine');
    await page.click('button[data-action="pickYearCat"][data-cat="Eating out"]');
    t = await yearText();
    assert.ok(/Eating out, month by month/.test(t) && /avg £68/.test(t), t.slice(0, 400));
    const labels = await bars();
    assert.ok(/ £60$/.test(labels[0]) && / £90$/.test(labels[11]), JSON.stringify(labels));
    await page.click('#yearChart button[aria-label^="August 2026"]');   // a month lets go of the category: back to its own card, with yours (not Marcus in all, −£200)
    t = await yearText();
    assert.ok(/Where your money went .* August 2026 Pay £2,000 .* Saved on payday, 28 Aug £0 /.test(t), t.slice(0, 500));
    assert.ok(/Where your money went/.test(await yearText()));
  });

  await step('Year: a summary from before the Nationwide figures were kept is worked out again and sent, once', async () => {
    const old = YEAR.slice(0, 3).map((r, i) => { const s = Object.assign({}, r.summary); if (i === 1) ['pay', 'moneyIn', 'moneyOut', 'opened'].forEach(k => delete s[k]); return { month: r.month, summary: s }; });
    const before = (await calls(page, 'saveMonthSummary')).length;
    await openYear(old, 'February Payday 2026');
    await page.evaluate(() => { closeSpendModal(); openSpendModal(); });
    await idle();
    const sent = (await calls(page, 'saveMonthSummary')).slice(before);
    assert.deepStrictEqual(sent.map(p => p.sheetName), [old[1].month]);
    ['pay', 'moneyIn', 'moneyOut', 'opened'].forEach(k => assert.strictEqual(typeof sent[0].summary[k], 'number', k));
  });

  await step('Year: an older backend that sends no words for them: old summaries are left alone, Saved is a dash', async () => {
    const old = YEAR.slice(0, 3).map(r => { const s = Object.assign({}, r.summary); ['pay', 'moneyIn', 'moneyOut', 'opened'].forEach(k => delete s[k]); return { month: r.month, summary: s }; });
    const before = (await calls(page, 'saveMonthSummary')).length;
    await page.evaluate(() => { window.__to = TO_SAVINGS; TO_SAVINGS = null; window.__config = MOCK.config; MOCK.config = Object.assign({}, MOCK.config); delete MOCK.config.toSavings; });
    await openYear(old, 'February Payday 2026');
    const t = await yearText();
    await page.evaluate(() => { MOCK.config = window.__config; TO_SAVINGS = window.__to; });
    assert.strictEqual((await calls(page, 'saveMonthSummary')).length, before, 'nothing to add, so nothing to send');
    assert.ok(/You saved £— Not worked out yet/.test(t) && /January 2026 Pay — .* Cards, your share £220/.test(t), t.slice(0, 500));
  });

  await step('a finished month opened while the savings words are not known: its good summary is not replaced by one without the figures', async () => {
    await openYear(YEAR.slice(-3), 'November Payday 2026');
    const before = (await calls(page, 'saveMonthSummary')).length;
    const same = await page.evaluate(m => { const was = [activeMonth, state, TO_SAVINGS]; yearResent.clear(); TO_SAVINGS = null; localStorage.setItem('pf_cache_' + monthBefore(m), JSON.stringify(MOCK.db2)); activeMonth = m; state = { ...MOCK.db2, availableMonths: was[1].availableMonths };
      checkMonthSummary(); let tried = yearResent.has(m);
      TO_SAVINGS = was[2]; const mine = MY_SAVINGS; MY_SAVINGS = null; yearRows.find(r => r.month === m).summary.pay = null; checkMonthSummary(); tried = tried || yearResent.has(m); MY_SAVINGS = mine;   // nor an older one, which would lose its Saved
      [activeMonth, state, TO_SAVINGS] = was; return tried; }, YEAR[10].month);
    assert.strictEqual(same, false);
    assert.strictEqual((await calls(page, 'saveMonthSummary')).length, before);
  });

  await step('Year: a finished month with no summary is worked out and sent once, and shows without a second read', async () => {
    const rows = YEAR.slice(-3), missing = rows[0].month;
    const sentBefore = (await calls(page, 'saveMonthSummary')).length, readBefore = (await calls(page, 'getYearSummaries')).length;
    await openYear(rows.slice(1), 'November Payday 2026');
    await page.evaluate(m => { MOCK.dbs[m] = JSON.parse(JSON.stringify(MOCK.db2)); closeSpendModal();
      state.availableMonths = ['November Payday 2026', 'October Payday 2026', 'September Payday 2026', m]; yearAsked = false; yearRows = null; openSpendModal(); setSpendTab('year'); }, missing);
    await idle();
    const sent = (await calls(page, 'saveMonthSummary')).slice(sentBefore);
    assert.deepStrictEqual(sent.map(p => p.sheetName), [missing]);
    assert.strictEqual((await calls(page, 'getYearSummaries')).length, readBefore + 2, 'no second read: each month lands in the view as it is saved');
    assert.strictEqual((await bars()).length, 3);
  });

  await step('Year: the first months: real months on the left, flat slots for the rest, a line instead of notes', async () => {
    await openYear(YEAR.slice(-2), 'November Payday 2026');
    const r = await page.evaluate(() => ({ bars: document.querySelectorAll('#yearChart button[data-action="pickYearMonth"]').length, slots: document.querySelectorAll('#yearChart div.flex-1').length }));
    assert.deepStrictEqual(r, { bars: 2, slots: 10 });
    const t = await yearText();
    assert.ok(/Since September 2026/.test(t) && /Notes start at 3 months/.test(t) && !/What stood out/.test(t), t);
  });

  await step('Year: a damaged copy on this device is ignored, not drawn', async () => {
    const r = await page.evaluate(() => { setYearRows([{ month: 'X', summary: { charged: 'lots' } }, { month: 1 }, null], false); return yearRows.length; });
    assert.strictEqual(r, 0);
  });

  await step('Year: first open on a new device (nothing kept) says it is getting your months, not that the year has not started', async () => {
    const { page: np } = await open(phone);   // a fresh page: nothing kept on this device
    assert.strictEqual(await np.evaluate(() => yearRows), null);
    await np.evaluate(rows => { MOCK.yearSummaries = Object.fromEntries(rows.map(r => [r.month, r.summary])); state.availableMonths = ['November Payday 2026'].concat(rows.map(r => r.month).reverse());
      categoriesFetchedAt = Date.now(); MOCK.nextLatencies = [1500]; openSpendModal(); setSpendTab('year'); }, YEAR.slice(-3));
    const text = () => np.evaluate(() => document.getElementById('spendBody').innerText.replace(/\s+/g, ' '));
    assert.ok(/Getting your month/.test(await text()), await text());
    await np.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });
    assert.ok(!/Getting your month/.test(await text()) && /You saved £/.test(await text()), await text());
    // An empty list kept from before (a first month): while the read is on its way it still says it is getting them.
    await np.evaluate(() => { closeSpendModal(); yearRows = []; yearAsked = false; MOCK.nextLatencies = [1500]; openSpendModal(); });
    assert.ok(/Getting your month/.test(await text()), await text());
    await np.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });
  });

  await step('Year: a failed read says so, and opening Year again tries again', async () => {
    const before = (await calls(page, 'getYearSummaries')).length;
    await page.evaluate(() => { closeSpendModal(); yearRows = null; yearAsked = false; categoriesFetchedAt = Date.now(); MOCK.dropNext = 1; openSpendModal(); setSpendTab('year'); });   // the choices are fresh, so the Year read is the one dropped
    await idle();
    assert.ok(/Couldn't get your months/.test(await yearText()), JSON.stringify(await page.evaluate(() => MOCK.calls.slice(-5).map(c => [c.action, c.aborted || '', c.payload && c.payload.sheetName]))) + await yearText());
    await page.evaluate(() => { MOCK.dropNext = 0; closeSpendModal(); openSpendModal(); });
    await idle();
    assert.ok(!/Couldn't get your months/.test(await yearText()), 'the message clears once the read works');
    assert.strictEqual((await calls(page, 'getYearSummaries')).length, before + 2, 'asked once when it failed (no loop), once more on the next open');
  });

  await step('Year: a month with nothing saved is noted (yours); in Total, a month Marcus went down', async () => {
    const plain = YEAR.slice(0, 3).map((r, i) => ({ month: r.month, summary: Object.assign({}, r.summary, { left: -10, savedMine: i === 2 ? 0 : 300, opened: i === 2 ? 0 : 300, savedTotal: i === 1 ? -50 : 300 }) }));   // nothing moved out of December when January was started
    await openYear(plain, 'February Payday 2026');
    assert.ok(/Nothing saved in December December £0\./.test(await yearText()), await yearText());
    await page.click('#sv_total');
    assert.ok(/Marcus went down in December December −£50/.test(await yearText()), await yearText());
    await page.click('#sv_mine');
  });

  await step('Year: a year can be chosen; a chosen year that is no longer in the sheet goes back to the last 12 months', async () => {
    await openYear(YEAR, 'November Payday 2026');
    await page.selectOption('#spendBody select', '2025');
    assert.deepStrictEqual((await bars()).map(b => b.split(' ').slice(0, 2).join(' ')), ['November 2025', 'December 2025']);
    await page.evaluate(() => { state.availableMonths = state.availableMonths.filter(m => !/2025/.test(m)); renderSpend(); });
    assert.strictEqual(await page.evaluate(() => yearPeriod), 'last');
    assert.strictEqual((await bars()).length, 10);
  });

  await step('a finished month opened again, with figures that no longer match its summary, is sent again (once)', async () => {
    await openYear(YEAR.slice(-3), 'November Payday 2026');
    // The server now lists August to October as well; October is the newest, so September is a finished month.
    await page.evaluate(rows => rows.forEach(r => { if (MOCK.monthList.indexOf(r.month) === -1) MOCK.monthList.push(r.month); }), YEAR.slice(-3));
    const m = YEAR[10].month;
    const count = async () => (await calls(page, 'saveMonthSummary')).filter(p => p.sheetName === m).length;
    const before = await count();
    await page.evaluate(m => { closeSpendModal(); switchMonth(m); }, YEAR[9].month); await idle();   // last month first, so this device has it
    await page.evaluate(m => switchMonth(m), m);
    await idle();
    assert.strictEqual(await count(), before + 1, 'the made-up summary differs from the month, so it is sent');
    const sent = (await calls(page, 'saveMonthSummary')).filter(p => p.sheetName === m).pop().summary;
    assert.strictEqual(await page.evaluate(([m, share]) => yearRows.find(r => r.month === m).summary.share === share, [m, sent.share]), true, 'the Year view shows the month as sent');
    await page.evaluate(m => switchMonth(m), YEAR[9].month); await idle();
    await page.evaluate(m => switchMonth(m), m); await idle();
    assert.strictEqual(await count(), before + 1, 'only once a session');
  });

  await step('This month: a bar of what is left so far (the Home screen\'s Money Left), cards, and mortgage and bills; Total has none', async () => {
    const { page: mp } = await open(phone);
    const strip = () => mp.evaluate(() => { const b = document.getElementById('spendParts'); return b && b.innerText.replace(/\s+/g, ' ').trim(); });
    await mp.evaluate(() => { state.availableMonths = [activeMonth]; state.checking = [{ row: 4, desc: 'start', amount: 0 }, { row: 5, desc: 'paycheck', amount: 2000 }, { row: 6, desc: 'me to savings', amount: -300 }, { row: 7, desc: 'Mortgage', amount: -900 }, { row: 8, desc: 'kim Mortgage', amount: 450, need: true }];
      state.marcus = [{ row: 5, desc: 'my savings', amount: 300 }]; state.amex = [{ row: 5, desc: 'Lidl', amount: -80 }]; state.barclays = []; state.budgets = [{ row: 5, name: 'Water', amount: -50, originalBudget: -50 }]; renderAll(); setSpendView('mine'); openSpendModal(); });
    assert.strictEqual(await strip(), 'Left so far £1,120 Cards £80 Mortgage and bills £500');
    assert.strictEqual(await mp.evaluate(() => document.getElementById('kpiSurplus').textContent), '£1,120.00');
    await mp.evaluate(() => { state.amex[0].amount = -2000; renderSpend(); });   // overspent: the bar has two parts, the words the minus
    assert.strictEqual(await strip(), 'Left so far −£800 Cards £2,000 Mortgage and bills £500');
    assert.strictEqual(await mp.evaluate(() => document.querySelectorAll('#spendParts > div:first-child > span').length), 2);
    await mp.click('#sv_total');
    assert.strictEqual(await strip(), null);
  });

  await step('This month, a finished month whose next month is finished too and not on this device: that one is fetched, and what was saved shows', async () => {
    const { page: mp } = await open(phone);
    const r = async () => mp.evaluate(() => document.getElementById('spendParts').innerText.replace(/\s+/g, ' ').trim());
    await mp.evaluate(() => {
      const own = n => ({ row: 5, desc: 'my savings', amount: n });
      MOCK.dbs['September Payday 2026'] = JSON.parse(JSON.stringify(MOCK.db2)); MOCK.dbs['September Payday 2026'].marcus = [own(150)];
      activeMonth = 'August Payday 2026'; state = { ...JSON.parse(JSON.stringify(MOCK.db2)), marcus: [own(90), { ...own(100), row: 9 }], availableMonths: ['October Payday 2026', 'September Payday 2026', 'August Payday 2026'], activeMonth: 'August Payday 2026' };
      yearRows = null; setSpendView('mine'); openSpendModal();
    });
    await mp.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });
    assert.ok(/^Saved £250 Cards /.test(await r()), await r());   // 100 during it + 150 on the payday that ended it
  });

  const { page: dp } = await open(desk);
  await step('desktop: the Year side is wider, with Chart | Table; the table lists each category by month', async () => {
    await dp.evaluate(rows => {
      MOCK.dbs['November Payday 2026'] = JSON.parse(JSON.stringify(MOCK.db2));
      MOCK.yearSummaries = Object.fromEntries(rows.map(r => [r.month, r.summary]));
      rows.forEach(r => { MOCK.dbs[r.month] = MOCK.dbs[r.month] || JSON.parse(JSON.stringify(MOCK.db2)); });
      state.availableMonths = ['November Payday 2026'].concat(rows.map(r => r.month).reverse());
      openSpendModal(); setSpendTab('year');
    }, YEAR);
    await dp.waitForFunction(() => apiInflight === 0 && document.querySelectorAll('#yearChart button').length >= 12, null, { timeout: 8000 });
    const w = await dp.evaluate(() => document.querySelector('#spendModal [role=dialog]').getBoundingClientRect().width);
    assert.ok(w > 900, 'width ' + w);
    await dp.click('button[data-action="setYearTable"][data-arg="table"]');
    const t = await dp.evaluate(() => document.querySelector('#spendBody table') && document.querySelector('#spendBody table').innerText.replace(/\s+/g, ' '));
    assert.ok(t && /Groceries 160 160/.test(t) && /Cards, your share 220 220 .* Saved 300 300 .* Money in 2,050 2,050/.test(t) && !/-0/.test(t) && !(await dp.$('#yearChart')), t);
  });
});
