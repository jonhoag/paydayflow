// Screen tests, real Chrome: the Add sheet stays put when Who's paying changes (the line under it keeps its space, the
// three choices are equal width), and every "pick one" control has the one look (grey track, bare options, the chosen one
// soft green with a green ring; solid green only on action buttons).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/steady-buttons.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });

uiSuite(async ({ open, step }) => {
  const tops = page => page.evaluate(() => {
    const top = id => Math.round(document.getElementById(id).getBoundingClientRect().top * 10) / 10;
    return { seg: top('whoSeg'), title: top('addModalTitle'), acct: top('addAcctBlock') };
  });
  for (const width of [344, 411]) {
    await step(`${width}px: Just me, Half, Just me, Other (list closed again), Just me: nothing above or in the control moves`, async () => {
      const { page, ctx } = await open(at(width));
      await page.evaluate(() => { openAddModal(); document.activeElement.blur(); });
      await page.click('#whoSeg_me');
      const first = await tops(page);
      const seen = [];
      for (const k of ['half', 'me', 'other', 'me']) {
        if (k === 'other') { await page.click('#whoSeg_other'); await page.evaluate(() => closeWhoList()); }
        else await page.click('#whoSeg_' + k);
        seen.push(k + ' ' + JSON.stringify(await tops(page)));
        assert.deepStrictEqual(await tops(page), first, `${k}: ${JSON.stringify(await tops(page))} vs ${JSON.stringify(first)}`);
      }
      // The three choices are equal width, and the chosen one never changes size.
      const widths = await page.evaluate(() => ['me', 'half', 'other'].map(k => Math.round(document.getElementById('whoSeg_' + k).getBoundingClientRect().width * 10) / 10));
      assert.ok(widths.every(w => Math.abs(w - widths[0]) < 0.6 && w < 200), 'unequal widths, or not side by side: ' + widths);
      // Labels fit their buttons.
      const clipped = await page.evaluate(() => ['me', 'half', 'other'].filter(k => { const b = document.getElementById('whoSeg_' + k); return b.scrollWidth > b.clientWidth + 1; }));
      assert.deepStrictEqual(clipped, []);
      // The empty line is still there (44px, not drawn) on Just me.
      const line = await page.evaluate(() => { const l = document.getElementById('whoLine'); return { h: Math.round(l.getBoundingClientRect().height), vis: getComputedStyle(l).visibility }; });
      assert.deepStrictEqual(line, { h: 44, vis: 'hidden' });
      await ctx.close();
    });
  }

  await step('the Edit sheet keeps no empty line under Who\'s paying', async () => {
    const { page, ctx } = await open(at(411));
    await page.evaluate(() => { const r = state.checking.find(x => !x.pending); openEditTxModal('checking', r.row, r.desc, r.amount); document.activeElement.blur(); });
    assert.strictEqual(await page.evaluate(() => document.getElementById('whoLine').getClientRects().length), 0);
    await ctx.close();
  });

  for (const scheme of ['dark', 'light']) {
    await step(`${scheme}: every pick-one control has one look (track, bare options, soft green + ring + green text); no solid green option`, async () => {
      const { page, ctx } = await open(at(411, scheme));
      // [open the sheet, ids of one group]
      const groups = [
        ['openAddModal()', ['dir_spend', 'dir_refund']],
        ['openAddModal()', ['acct_amex', 'acct_barclays', 'acct_checking', 'acct_marcus']],
        ['openAddModal()', ['whoSeg_me', 'whoSeg_half', 'whoSeg_other']],
        ['openEditTxModal("checking", state.checking.find(x => !x.pending).row, "x", 1)', ['etx_amex', 'etx_barclays', 'etx_checking', 'etx_marcus']],
        ['openEditTxModal("checking", state.checking.find(x => !x.pending).row, "x", 1)', ['etsign_neg', 'etsign_pos']],
        ['openBudgetForm()', ['btype_event', 'btype_bill', 'bsign_neg', 'bsign_pos']],
        ['openSpendModal()', ['sv_mine', 'sv_total', 'stab_month', 'stab_year']],
        ['setView("pending"); setSplitPanel("pending")', ['pill_pending', 'pill_settled']],
      ];
      const look = ids => page.evaluate(ids => ids.map(id => {
        const el = document.getElementById(id); const cs = getComputedStyle(el);
        return { id, shown: el.getClientRects().length > 0, bg: cs.backgroundColor, ring: cs.boxShadow, color: cs.color, on: el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true' };
      }), ids);
      let checked = 0;
      for (const [openIt, ids] of groups) {
        await page.evaluate(code => { try { eval(code); } catch (e) {} document.activeElement.blur(); }, openIt);
        const rows = (await look(ids)).filter(r => r.shown);
        if (!rows.length) continue;   // a sheet this test page does not open from here
        for (const r of rows) {
          checked++;
          const solid = /^rgb\(16, 185, 129\)$/.test(r.bg);   // emerald-500 at full strength
          assert.ok(!solid, r.id + ' is solid green');
          if (r.on) assert.ok(/rgba?\(16, 185, 129/.test(r.bg) && r.ring !== 'none', r.id + ' chosen but not tinted + ringed: ' + r.bg + ' ' + r.ring);
          else assert.ok(r.bg === 'rgba(0, 0, 0, 0)' && r.ring === 'none', r.id + ' not chosen but styled: ' + r.bg + ' ' + r.ring);
        }
      }
      assert.ok(checked >= 20, 'only ' + checked + ' options were on screen to check');
      await ctx.close();
    });
  }
});
