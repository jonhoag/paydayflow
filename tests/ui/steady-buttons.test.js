// Screen tests, real Chrome: the Add sheet stays put when Who's paying (or Money in/out) changes (the line under it keeps
// its space, the three choices are equal width, the long-name fallback never shows an ellipsis), and every "pick one"
// control has the one look (grey track, bare options, the chosen one soft green with a green ring and green text; solid
// green only on action buttons). The pick-one markup in index.html carries the same classes as app.js draws.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/steady-buttons.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { uiSuite } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });

uiSuite(async ({ open, step }) => {
  const tops = page => page.evaluate(() => {
    const top = id => Math.round(document.getElementById(id).getBoundingClientRect().top * 10) / 10;
    const widths = ['me', 'half', 'other'].map(k => Math.round(document.getElementById('whoSeg_' + k).getBoundingClientRect().width * 10) / 10);
    return { seg: top('whoSeg'), title: top('addModalTitle'), acct: top('addAcctBlock'), widths };
  });
  // The three choices stay equal width and side by side, and no label is clipped (the half label is measured in its own
  // unpadded span, since the button's padding hides a clip).
  const wholeRow = page => page.evaluate(() => {
    const b = k => document.getElementById('whoSeg_' + k), t = b('half').firstElementChild;
    const w = ['me', 'half', 'other'].map(k => b(k).getBoundingClientRect().width);
    return { equal: w.every(x => Math.abs(x - w[0]) < 0.6) && w[0] < 200, text: t.scrollWidth <= t.clientWidth + 1 && b('me').scrollWidth <= b('me').clientWidth + 1 && b('other').scrollWidth <= b('other').clientWidth + 1 };
  });
  for (const width of [344, 411]) {
    await step(`${width}px: Just me, Half, Other, Just me, Money in, Money out: nothing above or in the control moves or resizes`, async () => {
      const { page, ctx } = await open(at(width));
      await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
      await page.fill('#inpAmount', '30');
      await page.fill('#inpMerchant', 'Tesco');
      await page.click('#whoSeg_me');
      const first = await tops(page);
      const moves = [
        ['Half', () => page.click('#whoSeg_half')],
        ['Just me', () => page.click('#whoSeg_me')],
        ['Other, list closed again', async () => { await page.click('#whoSeg_other'); await page.evaluate(() => closeWhoList()); }],
        ['Just me', () => page.click('#whoSeg_me')],
        ['a person picked in Other (so "Add to Owed" shows)', async () => { await page.click('#whoSeg_other'); await page.click('#whoListRows [data-arg="all"]'); await page.evaluate(() => document.activeElement.blur()); }],
        ['Just me', () => page.click('#whoSeg_me')],
        ['Money in', () => page.click('#dir_refund')],
        ['Money out', () => page.click('#dir_spend')],
      ];
      for (const [name, go] of moves) {
        await go();
        const now = await tops(page);
        assert.deepStrictEqual(now, first, `${name}: ${JSON.stringify(now)} vs ${JSON.stringify(first)}`);
        const row = await wholeRow(page);
        assert.deepStrictEqual(row, { equal: true, text: true }, `${name}: ${JSON.stringify(row)}`);
      }
      // The empty line is still there (44px, not drawn) on Just me.
      await page.click('#whoSeg_me');
      const line = await page.evaluate(() => { const l = document.getElementById('whoLine'); return { h: Math.round(l.getBoundingClientRect().height), vis: getComputedStyle(l).visibility }; });
      assert.deepStrictEqual(line, { h: 44, vis: 'hidden' });
      await ctx.close();
    });
  }

  await step('344px: a short name stays "Half with X", a long one becomes "½ X" whole (only an extreme name is cut short, inside its third)', async () => {
    const { page, ctx } = await open(at(344));
    await page.evaluate(() => { PEOPLE.push('annabelle', 'wilhelmina-rose'); openAddModal(); document.activeElement.blur(); });
    const label = name => page.evaluate(name => {
      QUICK_SPLIT = name; selectSplit('half');
      const t = document.getElementById('whoSeg_half').firstElementChild;
      return { text: t.textContent, whole: t.scrollWidth <= t.clientWidth + 1 };
    }, name);
    const k = await label('kim'); assert.deepStrictEqual(k, { text: 'Half with Kim', whole: true }, JSON.stringify(k));
    const a = await label('annabelle');
    assert.deepStrictEqual(a, { text: '\u00BD Annabelle', whole: true });
    // (too long even as "\u00BD <name>" for a third: only then is it cut with an ellipsis, inside its own button)
    assert.strictEqual((await label('wilhelmina-rose')).text, '\u00BD Wilhelmina-Rose');
    await ctx.close();
  });

  await step('the Edit sheet keeps no empty line under Who\'s paying', async () => {
    const { page, ctx } = await open(at(411));
    await page.evaluate(() => { const r = state.checking.find(x => !x.pending); openEditTxModal('checking', r.row, r.desc, r.amount); document.activeElement.blur(); });
    assert.strictEqual(await page.evaluate(() => document.getElementById('whoLine').getClientRects().length), 0);
    await ctx.close();
  });

  await step('344px: ticking a person chip changes no chip\'s size or place (same border and weight on and off)', async () => {
    const { page, ctx } = await open(at(344));
    await page.evaluate(() => { openAddModal(); document.activeElement.blur(); selectSplit('custom'); });
    // (measured from the chip row's own corner: the sheet itself grows when a person is added)
    const boxes = () => page.$eval('#personChips', row => { const o = row.getBoundingClientRect(); return [...row.querySelectorAll('button[id^="chip_"]')].map(x => { const r = x.getBoundingClientRect(); return [x.id, Math.round((r.left - o.left) * 10), Math.round((r.top - o.top) * 10), Math.round(r.width * 10), Math.round(r.height * 10)]; }); });
    const before = await boxes();
    assert.ok(before.length >= 3, 'chips: ' + before.length);
    await page.evaluate(() => { togglePersonChip('lee'); document.activeElement.blur(); });
    assert.ok(await page.evaluate(() => /ring-emerald/.test(document.getElementById('chip_lee').className)), 'lee not ticked');
    assert.deepStrictEqual(await boxes(), before);
    await ctx.close();
  });

  // [name, opens the sheet (returns true once it is on screen), ids of one group]
  const openEdit = () => { const r = state.checking.find(x => !x.pending); openEditTxModal('checking', r.row, r.desc, r.amount); return true; };
  const groups = [
    ['Money out/in', () => { openAddModal(); return true; }, ['dir_spend', 'dir_refund']],
    ['Add card', () => { openAddModal(); return true; }, ['acct_amex', 'acct_barclays', 'acct_checking', 'acct_marcus']],
    ['Who\'s paying', () => { openAddModal(); return true; }, ['whoSeg_me', 'whoSeg_half', 'whoSeg_other']],
    ['Edit card', openEdit, ['etx_amex', 'etx_barclays', 'etx_checking', 'etx_marcus']],
    ['Edit sign', openEdit, ['etsign_neg', 'etsign_pos']],
    ['Bill type', () => { openBudgetForm(); return true; }, ['btype_event', 'btype_bill']],
    ['Bill sign', () => { openBudgetForm(); return true; }, ['bsign_neg', 'bsign_pos']],
    ['Spending Mine/Total', () => { openSpendModal(); return true; }, ['sv_mine', 'sv_total']],
    ['Spending This month/Year', () => { openSpendModal(); return true; }, ['stab_month', 'stab_year']],
    ['Owed tabs', () => { setView('pending'); setSplitPanel('pending'); return true; }, ['pill_pending', 'pill_settled']],
    ['Activity cards', () => { setView('activity'); if (!txFiltersOpen) toggleTxFilters(); setTxFilter('all'); return true; }, ['txf_all', 'txf_amex', 'txf_barclays', 'txf_checking', 'txf_marcus']],
    ['Bills filter', () => { setView('budgets'); if (!bfOpen) toggleBudFilters(); setBudFilter('all'); return true; }, ['bf_all', 'bf_recurring', 'bf_events']],
    ['Pay off how much', () => { openPayCard('amex'); return isCardSheet(); }, ['payHow_whole', 'payHow_part']],
    ['Refund card', () => {
      for (const a of ACCTS) for (const r of state[a] || []) {
        if (r.pending) continue;
        openEditTxModal(a, r.row, r.desc, r.amount);
        if (editTxExpect && canRefund(findEditedTx(a, r.row, editTxExpect), a)) { openRefund(); if (refundCtx) return true; }
        closeEditTxModal();
      }
      return false;
    }, ['rfx_amex', 'rfx_barclays', 'rfx_checking', 'rfx_marcus']],
    ['Refund whose', () => {
      for (const a of ACCTS) for (const r of state[a] || []) {
        if (r.pending) continue;
        openEditTxModal(a, r.row, r.desc, r.amount);
        if (editTxExpect && canRefund(findEditedTx(a, r.row, editTxExpect), a)) { openRefund(); if (refundCtx) { refundCtx.people = ['kim']; refundCtx.shares = { kim: 5 }; refundCtx.whose = 'shared'; renderRefundSheet(); return true; } }
        closeEditTxModal();
      }
      return false;
    }, ['rfw_shared', 'rfw_mine', 'rfw_theirs']],
  ];
  const TRACK = { dark: 'rgb(30, 41, 59)', light: 'rgb(241, 245, 249)' };
  const GREEN_TEXT = { dark: 'rgb(110, 231, 183)', light: 'rgb(6, 95, 70)' };
  const BARE_TEXT = { dark: 'rgb(148, 163, 184)', light: 'rgb(71, 85, 105)' };
  for (const scheme of ['dark', 'light']) {
    await step(`${scheme}: every pick-one group (${groups.length}) has one look: grey track, bare options, the chosen one soft green + ring + green text, exactly one chosen`, async () => {
      for (const [name, opener, ids] of groups) {
        const { page, ctx } = await open(at(411, scheme));
        assert.strictEqual(await page.evaluate(opener), true, name + ': the sheet did not open');
        await page.evaluate(() => document.activeElement.blur());
        const rows = await page.evaluate(ids => ids.map(id => {
          const el = document.getElementById(id), cs = getComputedStyle(el), track = getComputedStyle(el.parentElement);
          return { id, shown: el.getClientRects().length > 0, bg: cs.backgroundColor, ring: cs.boxShadow, color: cs.color, track: track.backgroundColor,
            on: el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true' };
        }), ids);
        const shown = rows.filter(r => r.shown);
        assert.ok(shown.length >= Math.min(2, ids.length) && shown.length >= ids.length - 1, `${name}: only ${shown.map(r => r.id)} on screen`);
        assert.strictEqual(shown.filter(r => r.on).length, 1, `${name}: not exactly one chosen: ${JSON.stringify(shown.map(r => [r.id, r.on]))}`);
        for (const r of shown) {
          assert.strictEqual(r.track, TRACK[scheme], `${r.id}: its parent is not the grey track (${r.track})`);
          assert.notStrictEqual(r.bg, 'rgb(16, 185, 129)', r.id + ' is solid green');
          if (r.on) {
            assert.ok(r.bg === 'rgba(16, 185, 129, 0.15)', `${r.id} chosen but not soft green: ${r.bg}`);
            assert.ok(/rgba\(16, 185, 129, 0\.7\)/.test(r.ring) && /inset/.test(r.ring), `${r.id} chosen without the inset green ring: ${r.ring}`);
            assert.strictEqual(r.color, GREEN_TEXT[scheme], `${r.id} chosen: green text expected, got ${r.color}`);
          } else {
            assert.ok(r.bg === 'rgba(0, 0, 0, 0)' && r.ring === 'none', `${r.id} not chosen but styled: ${r.bg} ${r.ring}`);
            assert.strictEqual(r.color, BARE_TEXT[scheme], `${r.id} bare text colour ${r.color}`);
          }
        }
        await ctx.close();
      }
    });
  }

  // index.html draws each group before app.js touches it (and in the Apps Script page, where nothing re-marks it until used):
  // the picked / bare class strings there must be the ones app.js uses.
  await step('the pick-one markup in index.html carries the same PICKED / UNPICKED classes as app.js', async () => {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
    const { page, ctx } = await open(at(411));
    const { PICKED, UNPICKED } = await page.evaluate(() => ({ PICKED, UNPICKED }));
    const ids = groups.flatMap(g => g[2]).filter(id => !/^(payHow|rfx|rfw|whoSeg)_/.test(id));   // (drawn by app.js, none in the markup)
    for (const id of ids) {
      const m = html.match(new RegExp('<button[^>]*\\sid="' + id + '"[^>]*\\sclass="([^"]*)"'));
      assert.ok(m, id + ' is not in index.html');
      const classes = m[1].split(/\s+/);
      const want = classes.includes('ring-inset') ? PICKED : UNPICKED;
      assert.ok(want.split(' ').every(c => classes.includes(c)), `${id}: index.html has "${m[1]}", app.js wants ${want}`);
      if (want === UNPICKED) assert.ok(!classes.some(c => /^bg-/.test(c)), id + ': a bare option carries a background');
    }
    await ctx.close();
  });
});
