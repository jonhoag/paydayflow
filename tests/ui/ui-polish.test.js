// Screen tests, real Chrome: four small look-and-feel changes (week-ui-polish).
//   1. Home on an unfolded foldable (touch; 749x638 in a tab, about 750x790 as the installed app): Money Left is one row, label, amount and "a day" text on one baseline.
//   2. Spending sheet: both switches and Close on one row; one height for This month and Year.
//   3. Bills: the round tick (as in Owed) instead of the "Paid" pill; none in What if.
//   4. Activity: a faint day line under each spend's name, from its save time.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/ui-polish.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, settles, hitAreas } = require('../lib/ui');

const fold = { viewport: { width: 749, height: 638 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };   // Fold 7, unfolded, in a Chrome tab
const touch = (width, height) => ({ viewport: { width, height }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
const foldApp = touch(750, 800);       // the same, as the installed app (no address bar): taller
const foldWhole = touch(750, 832);     // the whole unfolded screen: the tallest it can be
const foldSideways = touch(832, 708);  // unfolded and turned sideways, installed app
const tooTall = touch(750, 880);       // just taller than 7 wide to 8 tall: stacked (pins the line between 832 and 880)
const tablets = [touch(768, 1024), touch(800, 1280)];   // tablets held upright
const foldedPhone = { viewport: { width: 411, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };
const narrow = { viewport: { width: 344, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };
const stackedShort = w => ({ viewport: { width: w, height: 400 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });   // a short landscape phone
const deskShort = { viewport: { width: 749, height: 638 }, colorScheme: 'dark' };   // a mouse: a short desktop window
const idle = page => settles(page, () => apiInflight === 0 && MOCK.calls.every(c => c.end), 10000);

// Where the text of an element sits: its baseline (a zero-size inline-block probe sits on it), and the box it fills.
const heroMeasure = page => page.evaluate(() => {
  const baseline = el => {
    const p = document.createElement('span'); p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    el.append(p); const y = p.getBoundingClientRect().bottom; p.remove(); return y;
  };
  const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height }; };
  const hero = document.getElementById('heroSection'), label = hero.querySelector('span.uppercase'), amount = document.getElementById('kpiSurplus');
  const left = document.getElementById('dailyLeft'), payday = document.getElementById('dailyPayday');
  return {
    hero: box(hero), label: box(label), amount: box(amount), left: box(left), payday: box(payday), note: getComputedStyle(document.getElementById('heroNote')).display,
    base: { label: baseline(label), amount: baseline(amount), left: baseline(left.querySelector('span')), payday: baseline(payday) },
    centre: [label, amount, left, payday].map(e => { const b = e.getBoundingClientRect(); return (b.top + b.bottom) / 2; }),
    amountSize: parseFloat(getComputedStyle(amount).fontSize), scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    stripDisplay: getComputedStyle(document.getElementById('dailyStrip')).display,
  };
});

uiSuite(async ({ open, step }) => {
  // ---- 1. Home, one-row hero ----
  await step('home unfolded (749x638 tab; 750x800, 750x832 and 832x708 installed app): Money Left is one row, label, amount and "a day" text share a baseline, nothing overflows', async () => {
    for (const opts of [fold, foldApp, foldWhole, foldSideways]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      // The words of an ordinary day, whatever today is: on payday itself the second part is empty, with no text to measure.
      await page.evaluate(() => { document.getElementById('dailyLeft').innerHTML = '<span class="font-semibold tabular-nums">£24.10</span> <span>a day</span>'; document.getElementById('dailyPayday').textContent = 'Payday Wed 30 Dec'; });
      const m = await heroMeasure(page);
      console.log('    hero ' + opts.viewport.width + 'x' + opts.viewport.height + ': height ' + m.hero.height.toFixed(1) + ', baselines ' + JSON.stringify(m.base) + ', centres ' + JSON.stringify(m.centre.map(c => +c.toFixed(1))));
      assert.ok(m.hero.height < 70, 'the hero is ' + m.hero.height + 'px tall: not one row');
      assert.strictEqual(m.note, 'none', 'the "After cards and bills" note should be gone');
      assert.strictEqual(m.amountSize, 30);
      const ys = Object.values(m.base);
      assert.ok(Math.max(...ys) - Math.min(...ys) <= 2, 'text baselines differ: ' + JSON.stringify(m.base));
      assert.ok(Math.max(...m.centre) - Math.min(...m.centre) < 8, 'text centres are far apart: ' + m.centre);
      // one row: the label and amount are left of the daily text, none of it wraps or leaves the card
      assert.ok(m.label.right <= m.left.left && m.amount.right <= m.left.left, 'the daily text is not to the right');
      for (const k of ['label', 'amount', 'left', 'payday']) {
        assert.ok(m[k].left >= m.hero.left && m[k].right <= m.hero.right && m[k].top >= m.hero.top && m[k].bottom <= m.hero.bottom, k + ' is outside the card');
      }
      assert.ok(m.left.height < 22 && m.payday.height < 22, 'the daily text wraps');
      assert.ok(m.scrollW <= m.innerW, 'the page scrolls sideways');
      // The dot between "a day" and "Payday ..." shows only when both have text.
      const dot = () => page.evaluate(() => getComputedStyle(document.getElementById('dailyPayday'), '::before').content);
      assert.ok(/00b7|·/i.test(await dot()), 'no dot between the two parts: ' + await dot());
      await page.evaluate(() => { document.getElementById('dailyPayday').textContent = ''; });
      assert.strictEqual(await dot(), 'none', 'a dot with nothing after it');
      await page.evaluate(() => { document.getElementById('dailyLeft').innerHTML = '<span class="font-semibold">Payday today</span>'; document.getElementById('dailyPayday').textContent = ''; });
      assert.strictEqual(await dot(), 'none');
      await ctx.close();
    }
  });

  await step('home unfolded (749x638): a negative four-figure Money Left and a long payday text still sit on one row, nothing wraps or overflows', async () => {
    const { ctx, page } = await open(fold);
    await idle(page);
    await page.evaluate(() => {
      document.getElementById('kpiSurplus').textContent = '\u2212\u00a31,234.56';
      document.getElementById('dailyLeft').innerHTML = '<span class="font-semibold tabular-nums">\u00a31,234.56</span> <span>over</span>';
      document.getElementById('dailyPayday').textContent = 'Payday Wednesday 30 December 2026';
    });
    const m = await heroMeasure(page);
    assert.ok(m.hero.height < 70, 'the hero wrapped: ' + m.hero.height);
    assert.ok(m.amount.height < 36 && m.left.height < 22 && m.payday.height < 22, 'a part wraps');
    assert.ok(m.amount.right <= m.left.left, 'the daily text is not to the right');
    for (const k of ['label', 'amount', 'left', 'payday']) assert.ok(m[k].left >= m.hero.left && m[k].right <= m.hero.right, k + ' is outside the card');
    assert.ok(m.scrollW <= m.innerW, 'the page scrolls sideways');
    await ctx.close();
  });

  await step('home on a short narrow touch screen (600x400, 680x400): the normal stacked hero', async () => {
    for (const w of [600, 680]) {
      const { ctx, page } = await open(stackedShort(w));
      await idle(page);
      const m = await heroMeasure(page);
      assert.ok(m.hero.height > 120 && m.note !== 'none' && m.amountSize > 32, w + ': the one-row hero took over ' + JSON.stringify([m.hero.height, m.note, m.amountSize]));
      await ctx.close();
    }
  });

  await step('home folded (411x847), tablets held upright (768x1024, 800x1280), just taller than 7:8 (750x880) and a short desktop window (749x638, mouse): the hero is as it was', async () => {
    for (const [name, opts] of [['folded', foldedPhone], ['tablet 768', tablets[0]], ['tablet 800', tablets[1]], ['750x880', tooTall], ['desktop', deskShort]]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      const m = await heroMeasure(page);
      assert.ok(m.hero.height > 120, name + ': the hero shrank to ' + m.hero.height);
      assert.notStrictEqual(m.note, 'none', name + ': the note is hidden');
      assert.ok(m.amountSize > 32, name + ': amount is ' + m.amountSize);
      assert.ok(m.centre[2] > m.centre[1] + 20, name + ': the daily strip should be below the amount');
      await ctx.close();
    }
  });

  // ---- 2. Spending sheet ----
  const spendRow = page => page.evaluate(() => {
    const dlg = document.querySelector('#spendModal [role=dialog]'), r = e => document.querySelector(e).getBoundingClientRect();
    const groups = ['#stab_month', '#sv_mine'].map(s => document.querySelector(s).parentElement.getBoundingClientRect());
    const close = r('#spendModal [data-action=closeSpendModal][aria-label=Close]');
    const buttons = ['#stab_month', '#stab_year', '#sv_mine', '#sv_total'].map(s => { const b = document.querySelector(s), rg = document.createRange(); rg.selectNodeContents(b); return { id: s, lines: new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size, h: b.getBoundingClientRect().height }; });
    const d = dlg.getBoundingClientRect();
    return { tops: [groups[0].top, groups[1].top, close.top + close.height / 2 - groups[0].height / 2], heights: groups.map(g => g.height), gl: groups[0].left, gr: groups[0].right, sl: groups[1].left, sr: groups[1].right, closeL: close.left, closeR: close.right,
      dlgL: d.left, dlgR: d.right, dlgH: d.height, over: dlg.scrollWidth > dlg.clientWidth, buttons, inner: innerWidth, docOver: document.documentElement.scrollWidth > innerWidth };
  });
  await step('spending sheet: This month | Year, Mine | Total and Close are on one row at 344 and 411, nothing wraps or overflows', async () => {
    for (const [w, opts] of [[344, narrow], [411, foldedPhone]]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      await page.evaluate(() => openSpendModal()); await idle(page);
      const m = await spendRow(page);
      assert.ok(Math.abs(m.tops[0] - m.tops[1]) <= 1, w + ': the two switches are not on one row ' + m.tops);
      assert.ok(Math.abs(m.tops[0] - m.tops[2]) <= 3, w + ': Close is not on the same row ' + m.tops);
      assert.ok(m.gr <= m.sl && m.sr <= m.closeL, w + ': the switches overlap ' + JSON.stringify(m));
      assert.ok(m.closeR <= m.dlgR && m.gl >= m.dlgL, w + ': the row leaves the sheet');
      assert.ok(m.buttons.every(b => b.lines === 1 && b.h < 34), w + ': a button wraps ' + JSON.stringify(m.buttons));
      assert.ok(!m.over && !m.docOver, w + ': the sheet scrolls sideways');
      assert.ok(m.sr - m.sl < 130 && m.gr - m.gl < 160);
      const hits = await hitAreas(page, '#spendModal [role=dialog] [role=group] button');
      assert.deepStrictEqual(hits.bad, [], w + ': ' + hits.bad.join('; '));
      // and still on one row after switching to Total and to Year (the sheet is redrawn)
      for (const sel of ['#sv_total', '#stab_year']) {
        await page.click(sel); await idle(page);
        const n = await spendRow(page);
        assert.ok(Math.abs(n.tops[0] - n.tops[1]) <= 1 && Math.abs(n.tops[0] - n.tops[2]) <= 3 && n.sr <= n.closeL && n.closeR <= n.dlgR && !n.over && !n.docOver, w + ' after ' + sel + ': ' + JSON.stringify(n));
        assert.ok(n.buttons.every(b => b.lines === 1 && b.h < 34), w + ' after ' + sel + ': a button wraps');
      }
      await ctx.close();
    }
  });

  await step('spending sheet: it keeps (nearly) one height going from This month to Year', async () => {
    // (Was 535px at 411 before.) The minimum height, min(775px, 92vh), is a little above the tallest month view at 344, 411 and 749x638.
    for (const opts of [foldedPhone, narrow, fold]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      await page.evaluate(() => openSpendModal()); await idle(page);
      const month = (await spendRow(page)).dlgH;
      await page.click('#stab_year'); await idle(page);
      await page.waitForTimeout(200);
      const year = (await spendRow(page)).dlgH;
      console.log('    sheet height at ' + opts.viewport.width + ': month ' + month.toFixed(0) + ', year ' + year.toFixed(0));
      assert.ok(Math.abs(year - month) <= 4, 'the sheet jumps from ' + month + ' to ' + year);
      await ctx.close();
    }
  });

  // ---- 3. Bills ----
  await step('bills: each bill has the round tick (no "Paid" word, 32px ring, 44px hit area), and What if shows none', async () => {
    const { ctx, page } = await open(phone);
    await idle(page);
    await page.evaluate(() => setView('budgets')); await idle(page);
    const info = await page.evaluate(() => [...document.querySelectorAll('#upcomingBudgetsList [data-action=markBudgetPaid]')].map(b => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), label: b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height), radius: getComputedStyle(b).borderTopLeftRadius, svg: !!b.querySelector('svg') }; }));
    assert.ok(info.length >= 3, 'test set-up: too few bills');
    for (const i of info) {
      assert.strictEqual(i.text, '', 'the tick has words: ' + i.text);
      assert.ok(/^Mark .+ paid$/.test(i.label), i.label);
      assert.ok(i.w >= 31 && i.w <= 33 && i.h >= 31 && i.h <= 33 && i.svg, JSON.stringify(i));
      assert.ok(parseFloat(i.radius) >= 16, 'not round: ' + i.radius);
    }
    const hits = await hitAreas(page, '#upcomingBudgetsList [data-action=markBudgetPaid]');
    assert.deepStrictEqual(hits.bad, [], hits.bad.join('; '));
    await page.click('#bfBtn'); await page.click('#bf_whatif');   // the chips are behind the filter button on the tab
    const wi = await page.evaluate(() => ({ ticks: document.querySelectorAll('#upcomingBudgetsList [data-action=markBudgetPaid]').length, words: /Paid\b/.test(document.getElementById('upcomingBudgetsList').textContent), switches: document.querySelectorAll('#upcomingBudgetsList [role=switch]').length }));
    assert.strictEqual(wi.ticks, 0, 'What if still shows the Paid tick');
    assert.ok(!wi.words && wi.switches >= 3, JSON.stringify(wi));
    await page.click('#bf_whatif');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#upcomingBudgetsList [data-action=markBudgetPaid]').length), info.length, 'the ticks did not come back');
    await ctx.close();
  });

  // ---- 4. Activity day line ----
  await step('activity: the day under each name, from the save time ("Today", "Yesterday", "Wed 2 Dec"), none without one; no wrapping at 344', async () => {
    for (const opts of [narrow, phone]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      const want = await page.evaluate(() => {
        // Give every other spend a save time (0, 1, 2, ... days ago, at noon) and leave the rest without one.
        const out = []; let n = 0, i = 0;
        for (const a of ACCTS) for (const r of state[a] || []) { if (r.desc.toLowerCase() === 'start') continue; if (i++ % 2) { r.clientTs = 0; delete r.clientTs; continue; } const d = new Date(); d.setDate(d.getDate() - n); d.setHours(12, 0, 0, 0); r.clientTs = d.getTime(); n++; }
        setView('activity'); renderTransactions();
        return n;
      });
      assert.ok(want >= 4, 'test set-up');
      const rows = await page.evaluate(() => [...document.querySelectorAll('#txListContainer .tx-row')].map(r => {
        const day = r.querySelector('.tx-day'), name = r.querySelector('.truncate');
        return { name: name.textContent, day: day && day.textContent, over: r.scrollWidth > r.clientWidth + 1, dayLines: day ? Math.round(day.getBoundingClientRect().height / 14) : 0, h: r.getBoundingClientRect().height };
      }));
      const days = rows.map(r => r.day).filter(Boolean);
      assert.strictEqual(days[0], 'Today');
      assert.strictEqual(days[1], 'Yesterday');
      assert.ok(days.slice(2).every(d => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)( \d{4})?$/.test(d)), days.join(' | '));
      assert.ok(rows.some(r => !r.day), 'rows without a save time should show no day');
      assert.ok(rows.every(r => !r.over && r.dayLines <= 1 && r.h < 60), JSON.stringify(rows.filter(r => r.over || r.dayLines > 1 || r.h >= 60)));
      // sort order is untouched: still newest save first (same list the day lines come from)
      await ctx.close();
    }
  });

  // ---- 5. Bills filters behind one button ----
  const bfState = page => page.evaluate(() => {
    const vis = s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; };
    const h2 = document.querySelector('#sec_budgets h2'), rg = document.createRange(); rg.selectNodeContents(h2);
    return { btn: vis('#bfBtn'), panel: vis('#bfPanel'), chips: vis('#bf_all'), pills: !vis('#bfActive') ? [] : [...document.querySelectorAll('#bfActive button')].map(b => ({ text: b.textContent.trim(), label: b.getAttribute('aria-label'), h: Math.round(b.getBoundingClientRect().height), lines: new Set([...document.createRange().constructor === Range ? (() => { const r = document.createRange(); r.selectNodeContents(b); return [...r.getClientRects()].map(x => Math.round(x.top)); })() : []]).size })),
      expanded: document.getElementById('bfBtn').getAttribute('aria-expanded'), titleLines: new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size, over: document.documentElement.scrollWidth > innerWidth,
      shown: [...document.querySelectorAll('#upcomingBudgetsList > div')].length, kinds: [...document.querySelectorAll('#upcomingBudgetsList svg')].length };
  });
  await step('bills: on the phone tab the chips fold away behind one filter button (like Activity), on Home and the desktop the chips stay', async () => {
    for (const opts of [narrow, foldedPhone]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      let s = await bfState(page);
      assert.ok(!s.btn && s.panel && s.chips, 'Home: the button should be hidden and the chips shown ' + JSON.stringify(s));
      await page.evaluate(() => setView('budgets')); await idle(page);
      s = await bfState(page);
      assert.ok(s.btn && !s.panel && !s.chips && s.expanded === 'false', 'tab: button shown, chips folded away ' + JSON.stringify(s));
      const hits = await hitAreas(page, '#bfBtn'); assert.deepStrictEqual(hits.bad, [], hits.bad.join('; '));
      const size = await page.evaluate(() => { const r = document.getElementById('bfBtn').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
      assert.deepStrictEqual(size, [44, 32], 'the button should match Activity\'s');
      assert.ok(await page.evaluate(() => document.getElementById('bfBtn').className === document.getElementById('txFilterBtn').className), 'not the same look as Activity\'s button');
      await page.click('#bfBtn');
      s = await bfState(page);
      assert.ok(s.panel && s.chips && s.expanded === 'true', 'tapping the button should open the chips');
      await page.click('#bfBtn');
      s = await bfState(page);
      assert.ok(!s.panel && s.expanded === 'false', 'tapping again should fold them away');
      await ctx.close();
    }
    const { ctx, page } = await open({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
    await idle(page);
    const s = await bfState(page);
    assert.ok(!s.btn && s.panel && s.chips, 'desktop: no button, chips shown ' + JSON.stringify(s));
    await page.click('#bf_recurring');
    assert.strictEqual((await bfState(page)).pills.length, 0, 'desktop shows no pill');
    await ctx.close();
  });

  await step('bills: a filter left on shows as a pill that clears it; nothing wraps or overflows at 344 and 411', async () => {
    for (const opts of [narrow, foldedPhone]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      await page.evaluate(() => setView('budgets')); await idle(page);
      const all = (await bfState(page)).shown;
      await page.click('#bfBtn'); await page.click('#bf_recurring'); await page.click('#bf_whatif');
      assert.strictEqual((await bfState(page)).pills.length, 0, 'no pills while the chips are open');
      await page.click('#bfBtn');
      const s = await bfState(page);
      assert.deepStrictEqual(s.pills.map(p => p.text), ['Monthly only✕', 'What if on✕']);
      assert.deepStrictEqual(s.pills.map(p => p.label), ['Clear filter: Monthly only', 'Clear filter: What if on']);
      assert.ok(s.pills.every(p => p.lines === 1 && p.h === 32), JSON.stringify(s.pills));
      assert.ok(s.titleLines === 1 && !s.over, 'the header wraps or the page scrolls sideways ' + JSON.stringify(s));
      const hits = await hitAreas(page, '#bfActive button'); assert.deepStrictEqual(hits.bad, [], hits.bad.join('; '));
      await page.click('#bfActive button[aria-label="Clear filter: Monthly only"]');
      assert.strictEqual(await page.evaluate(() => budFilter), 'all');
      assert.deepStrictEqual((await bfState(page)).pills.map(p => p.text), ['What if on✕']);
      await page.click('#bfActive button[aria-label="Clear filter: What if on"]');
      const e = await bfState(page);
      assert.strictEqual(await page.evaluate(() => whatIfMode), false);
      assert.strictEqual(e.pills.length, 0);
      assert.strictEqual(e.shown, all, 'clearing both should list every bill again');
      // The panel starts folded away each time the tab is opened.
      await page.click('#bfBtn');
      await page.evaluate(() => setView('home'));
      await page.evaluate(() => setView('budgets'));
      assert.strictEqual((await bfState(page)).expanded, 'false');
      await ctx.close();
    }
  });

  await step('bills: the filter chips are folded away again after leaving the Bills tab for Owed or Activity and coming back', async () => {
    const { ctx, page } = await open(foldedPhone);
    await idle(page);
    for (const other of ['pending', 'activity']) {
      await page.evaluate(() => setView('budgets')); await idle(page);
      await page.click('#bfBtn');
      assert.strictEqual(await page.evaluate(() => document.getElementById('bfBtn').getAttribute('aria-expanded')), 'true');
      await page.evaluate(o => setView(o), other);
      await page.evaluate(() => setView('budgets'));
      assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('bfBtn').getAttribute('aria-expanded'), document.getElementById('bfPanel').getClientRects().length]), ['false', 0], 'budgets > ' + other + ' > budgets');
    }
    await ctx.close();
  });

  // ---- 6. Fold arrows ----
  const foldState = page => page.evaluate(() => ['chevBudgets', 'chevPending', 'chevActivity'].map(id => {
    const b = document.getElementById(id), r = b.getBoundingClientRect(), svg = b.querySelector('svg');
    return { id, w: Math.round(r.width), h: Math.round(r.height), radius: parseFloat(getComputedStyle(b).borderTopLeftRadius), text: b.textContent.trim(), hasSvg: !!svg, expanded: b.getAttribute('aria-expanded'), transform: svg && getComputedStyle(svg).transform };
  }));
  await step('fold arrows (Bills, Owed, Activity): round 32px buttons with a chevron that points up while open and down while folded, on a phone, unfolded and desktop', async () => {
    for (const opts of [narrow, foldedPhone, fold, { viewport: { width: 1280, height: 800 }, colorScheme: 'light' }]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      const hits = await hitAreas(page, '#chevBudgets, #chevPending, #chevActivity');
      assert.deepStrictEqual(hits.bad, [], hits.bad.join('; '));
      for (const s of await foldState(page)) {
        assert.ok(s.w >= 31 && s.w <= 33 && s.h >= 31 && s.h <= 33 && s.radius >= 15 && s.text === '' && s.hasSvg && s.expanded === 'true', 'open: ' + JSON.stringify(s));
        assert.ok(s.transform === 'none' || /^matrix\(1, 0, 0, 1, 0, 0\)$/.test(s.transform), 'an open arrow should point up: ' + s.transform);
      }
      for (const id of ['chevBudgets', 'chevPending', 'chevActivity']) {
        await page.click('#' + id); await page.waitForTimeout(300);
        const s = (await foldState(page)).find(x => x.id === id);
        assert.strictEqual(s.expanded, 'false');
        assert.ok(/^matrix\(-1, [^,]+, [^,]+, -1,/.test(s.transform), 'a folded section\'s arrow should point down: ' + s.transform);
        await page.click('#' + id); await page.waitForTimeout(300);
        const t = (await foldState(page)).find(x => x.id === id);
        assert.ok(t.expanded === 'true' && (t.transform === 'none' || /^matrix\(1, 0, 0, 1,/.test(t.transform)), 'it should point up again: ' + JSON.stringify(t));
      }
      // the whole header row still folds it too
      await page.click('#sec_activity h2'); await page.waitForTimeout(300);
      assert.strictEqual((await foldState(page))[2].expanded, 'false', 'tapping the header should still fold the section');
      await ctx.close();
    }
  });
});
