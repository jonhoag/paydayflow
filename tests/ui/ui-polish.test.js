// Screen tests, real Chrome: four small look-and-feel changes (week-ui-polish).
//   1. Home on an unfolded foldable (749x638, touch): Money Left is one row, label, amount and "a day" text on one baseline.
//   2. Spending sheet: both switches and Close on one row; one height for This month and Year.
//   3. Bills: the round tick (as in Owed) instead of the "Paid" pill; none in What if.
//   4. Activity: a faint day line under each spend's name, from its save time.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/ui-polish.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, settles, hitAreas } = require('../lib/ui');

const fold = { viewport: { width: 749, height: 638 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };   // Fold 7, unfolded
const foldedPhone = { viewport: { width: 411, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };
const narrow = { viewport: { width: 344, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };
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
  await step('home unfolded (749x638): Money Left is one row, label, amount and "a day" text share a baseline, nothing overflows', async () => {
    const { ctx, page } = await open(fold);
    await idle(page);
    const m = await heroMeasure(page);
    console.log('    hero 749x638: height ' + m.hero.height.toFixed(1) + ', baselines ' + JSON.stringify(m.base) + ', centres ' + JSON.stringify(m.centre.map(c => +c.toFixed(1))));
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
    await ctx.close();
  });

  await step('home folded (411x847) and a short desktop window (749x638, mouse): the hero is as it was', async () => {
    for (const [name, opts] of [['folded', foldedPhone], ['desktop', deskShort]]) {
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
      assert.ok(m.gr <= m.sl && m.sr <= m.closeL + 12, w + ': the switches overlap ' + JSON.stringify(m));
      assert.ok(m.closeR <= m.dlgR + 12 && m.gl >= m.dlgL, w + ': the row leaves the sheet');
      assert.ok(m.buttons.every(b => b.lines === 1 && b.h < 34), w + ': a button wraps ' + JSON.stringify(m.buttons));
      assert.ok(!m.over && !m.docOver, w + ': the sheet scrolls sideways');
      assert.ok(m.sr - m.sl < 130 && m.gr - m.gl < 160);
      const hits = await hitAreas(page, '#spendModal [role=dialog] [role=group] button');
      assert.deepStrictEqual(hits.bad, [], w + ': ' + hits.bad.join('; '));
      await ctx.close();
    }
  });

  await step('spending sheet: it keeps (nearly) one height going from This month to Year', async () => {
    // (Was 535px at 411 before. At 344 the month list wraps a little taller than the minimum, so it still shrinks by about 20px; on a screen under about 830px tall a little more.)
    for (const opts of [foldedPhone, narrow]) {
      const { ctx, page } = await open(opts);
      await idle(page);
      await page.evaluate(() => openSpendModal()); await idle(page);
      const month = (await spendRow(page)).dlgH;
      await page.click('#stab_year'); await idle(page);
      await page.waitForTimeout(200);
      const year = (await spendRow(page)).dlgH;
      console.log('    sheet height at ' + opts.viewport.width + ': month ' + month.toFixed(0) + ', year ' + year.toFixed(0));
      assert.ok(Math.abs(year - month) <= 24, 'the sheet jumps from ' + month + ' to ' + year);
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
      assert.ok(i.w === 32 && i.h === 32 && i.svg, JSON.stringify(i));
      assert.ok(parseFloat(i.radius) >= 16, 'not round: ' + i.radius);
    }
    const hits = await hitAreas(page, '#upcomingBudgetsList [data-action=markBudgetPaid]');
    assert.deepStrictEqual(hits.bad, [], hits.bad.join('; '));
    await page.click('#bf_whatif');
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
});
