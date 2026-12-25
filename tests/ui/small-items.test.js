// Screen tests, real Chrome: the small items Jon picked after the UI review (2026-12-24). Edit spend looks like Add spend,
// a few plainer words, boxes to type in are 44px high, "Save as paid back" is ready from the start, a month with no bills
// says so, and the left-overs from the style guide's tidy-up list.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/small-items.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, visible, lineCounts } = require('../lib/ui');

const at = width => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'light', reducedMotion: 'reduce' });
const text = (page, sel) => page.evaluate(s => document.querySelector(s).textContent.replace(/\s+/g, ' ').trim(), sel);

uiSuite(async ({ open, step }) => {
  const { page } = await open(at(344));
  const idle = () => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end));

  await step('Edit spend has the same money out / in buttons as Add spend, and a line under its title only for a card payment', async () => {
    const buttons = ids => page.evaluate(list => list.map(id => { const b = document.getElementById(id); return [b.querySelector('svg').innerHTML, b.textContent.trim()]; }), ids);
    assert.deepStrictEqual(await buttons(['etsign_neg', 'etsign_pos']), await buttons(['dir_spend', 'dir_refund']));
    const edit = desc => page.evaluate(d => openEditTxModal('amex', state.amex.find(r => r.amount < 0).row, d, -12.5), desc);
    await edit('Corner Cafe');
    assert.ok(!(await visible(page, '#editTxHint')), 'a plain spend shows a line under the title');
    await page.evaluate(() => closeEditTxModal());
    await edit('Amex payment');
    assert.ok(await visible(page, '#editTxHint'), 'a card payment lost its line');
    await page.evaluate(() => closeEditTxModal());
    await edit('Corner Cafe');
    assert.ok(!(await visible(page, '#editTxHint')), 'the payment\'s line stayed for the next spend');
    await page.evaluate(() => closeEditTxModal());
  });

  await step('plainer words: Search activity…, Tap people to include, Tap one to see it in the chart', async () => {
    assert.strictEqual(await page.getAttribute('#txSearch', 'placeholder'), 'Search activity…');
    assert.strictEqual(await text(page, '#customSplitBox span'), 'Tap people to include:');
    assert.ok(await page.evaluate(() => yearCatsHtml([], []).includes('>Tap one to see it in the chart<')));
  });

  await step('a fingerprint device\'s date reads like every other date, from the text date the backend sends', async () => {
    await page.evaluate(() => openPasskeyModal());
    await idle();   // (the real, empty device list comes back first)
    const shown = await page.evaluate(() => {
      const y = new Date().getFullYear(), added = d => { pkDevices = [{ id: 'd1', label: 'Test phone', created: d.toISOString(), lastUsed: null }]; renderPasskeyDevices(); return document.querySelector('#pkDevices div.text-xs:not(:has(*))').textContent; };
      return [added(new Date(y, 0, 5, 12)), added(new Date(2024, 10, 1, 12))];
    });
    assert.ok(/^Added (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 5 Jan$/.test(shown[0]), shown[0]);
    assert.strictEqual(shown[1], 'Added Fri 1 Nov 2024');
    await page.evaluate(() => { pkDevices = null; closePasskeyModal(); });
  });

  await step('every one-line box to type in on a sheet is at least 44px high', async () => {
    const low = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] input[type="text"]')].filter(e => {
      const hidden = []; for (let n = e; n && n !== document.body; n = n.parentElement) if (n.classList.contains('hidden')) { n.classList.remove('hidden'); hidden.push(n); }
      const h = e.getBoundingClientRect().height; hidden.forEach(n => n.classList.add('hidden'));
      return h < 44;
    }).map(e => e.id));
    assert.deepStrictEqual(low, []);
  });

  await step('"<name> paid": Save is ready before you type, and says what is missing; it dims only while the sheet says why', async () => {
    await page.evaluate(() => { state.checking.push({ row: 950, desc: 'kim Lunch', amount: 20, need: true, clientTs: Date.now() }); renderAll(); openOwedPay('kim'); });
    const now = () => page.evaluate(() => ({ off: btnOwedPay.disabled, lines: ['owedPayAmountErr', 'owedPayMsg'].filter(id => document.getElementById(id).getClientRects().length).map(id => document.getElementById(id).textContent) }));
    assert.deepStrictEqual(await now(), { off: false, lines: [] });
    await page.click('#btnOwedPay');
    assert.deepStrictEqual(await now(), { off: false, lines: ['Type an amount, like 12.50'] });
    assert.ok(await visible(page, '#owedPayModal'), 'the sheet closed');
    assert.strictEqual(await page.evaluate(() => MOCK.calls.filter(c => c.action === 'owedPayment').length), 0, 'an empty payment was sent');
    await page.fill('#owedPayAmount', '12,50');   // (one line saying so, not two)
    assert.deepStrictEqual(await now(), { off: true, lines: ['Type an amount, like 12.50'] });
    for (const [typed, line] of [['0', 'Type an amount, like 12.50'], ['999', 'Kim owes']]) {
      await page.fill('#owedPayAmount', typed);
      const s = await now();
      assert.ok(s.off && s.lines.length === 1 && s.lines[0].startsWith(line), typed + ': ' + JSON.stringify(s));
    }
    await page.fill('#owedPayAmount', '');
    await page.press('#owedPayAmount', 'Enter');   // (Enter presses the button)
    assert.deepStrictEqual(await now(), { off: false, lines: ['Type an amount, like 12.50'] });
    await page.fill('#owedPayAmount', '5');
    assert.deepStrictEqual(await now(), { off: false, lines: [] });
    await page.evaluate(() => closeOwedPay());
  });

  await step('a month with no bills says "No bills yet", with no tick and no "0 of 0 paid"; one paid bill is "All clear", with Undo', async () => {
    await page.evaluate(() => { state.budgets = []; renderAll(); setView('budgets'); });
    assert.strictEqual(await text(page, '#upcomingBudgetsList'), 'No bills yet');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#upcomingBudgetsList svg').length), 0);
    assert.ok(!(await visible(page, '#budProgress')), '"0 of 0 paid" still shows');
    // Home shows the filters under the title: no empty gap where the progress line was. (Even "reduced motion" changes take a
    // moment, so look once they have finished.)
    await page.evaluate(() => setView('home'));
    await page.waitForTimeout(100);
    await page.waitForFunction(() => bfPanel.getAnimations().length === 0);
    assert.strictEqual(await page.evaluate(() => getComputedStyle(bfPanel).marginTop), '0px', 'an empty gap above the filters');
    await page.evaluate(() => setView('budgets'));
    await page.evaluate(() => { state.loading = true; renderAll(); });
    assert.strictEqual(await text(page, '#upcomingBudgetsList'), 'Loading…');
    await page.evaluate(() => { state.loading = false; state.budgets = [{ row: 5, name: 'Rent', amount: 0, originalBudget: -500, isRecurring: true }]; renderAll(); paidFold.open = true; });
    assert.strictEqual(await text(page, '#upcomingBudgetsList'), 'All clear');
    assert.strictEqual(await text(page, '#budProgress'), '1 of 1 paid');
    assert.strictEqual(await text(page, '#clearedBudgetsList [data-action="restoreBudget"]'), 'Undo');
  });

  await step('tidy-up: the Paid fold has the thin arrow and it turns; no indigo; sheets share one spacing; the delete title is the usual size', async () => {
    const turn = () => page.evaluate(() => { const s = document.querySelector('#paidFold summary svg'); return s && getComputedStyle(s).transform; });
    await page.evaluate(() => { paidFold.open = false; });
    await page.waitForFunction(() => document.querySelector('#paidFold summary svg').getAnimations().length === 0);
    const shut = await turn();
    await page.evaluate(() => { paidFold.open = true; });
    await page.waitForFunction(() => document.querySelector('#paidFold summary svg').getAnimations().length === 0);
    assert.notStrictEqual(await turn(), shut, 'the arrow does not turn');
    const r = await page.evaluate(() => ({ kinds: [billKindTone({ isRecurring: true }), billKindTone({ isRecurring: false })].join(' '),
      sheets: [...document.querySelectorAll('.kb-sheet > [role="dialog"]')].filter(d => [...d.classList].some(c => /^space-y-/.test(c) && c !== 'space-y-3.5')).map(d => d.parentElement.id),
      close: [...document.querySelectorAll('.kb-sheet [aria-label="Close"]')].filter(b => !b.classList.contains('dark:hover:text-slate-200')).length,
      title: getComputedStyle(deleteAskTitle).fontSize }));
    assert.ok(!/indigo/.test(r.kinds) && !(await page.$('[class*="indigo"]')), 'indigo is back');
    assert.deepStrictEqual([r.sheets, r.close, r.title], [[], 0, '14px']);
  });

  await step('What if in dark mode: the icon on a switch that is on is clear on its white knob, and fainter when off', async () => {
    const { ctx, page: dark } = await open({ ...at(411), colorScheme: 'dark' });
    await dark.evaluate(() => { state.budgets = [{ row: 5, name: 'Rent', amount: -500, isRecurring: true }, { row: 6, name: 'Gift', amount: -20, isRecurring: false }, { row: 7, name: 'Gas', amount: -30, isRecurring: true }];
      renderAll(); setView('budgets'); bf_whatif.click(); toggleWhatIf(7); });
    await dark.waitForTimeout(100);
    const [monthly, oneOff, off] = await dark.evaluate(() => [...document.querySelectorAll('#upcomingBudgetsList [role="switch"] svg')].map(s => {
      const lum = c => c.match(/[\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      return (lum(getComputedStyle(s.parentElement).backgroundColor) + 0.05) / (lum(getComputedStyle(s).color) + 0.05);
    }));
    assert.ok(monthly >= 3 && oneOff >= 3, 'too faint on the knob: ' + monthly.toFixed(2) + ', ' + oneOff.toFixed(2));
    assert.ok(off < monthly - 1, 'on and off look the same: ' + off.toFixed(2));
    await ctx.close();
  });

  await step('344: the changed words stay on one line', async () => {
    await page.evaluate(() => openSignOutModal());
    assert.deepStrictEqual(await lineCounts(page, ['#soEverywhereBtn']), ['#soEverywhereBtn:1']);
    await page.evaluate(() => { closeSignOutModal(); openEditTxModal('amex', state.amex.find(r => r.amount < 0).row, 'Corner Cafe', -12.5); });
    assert.deepStrictEqual(await lineCounts(page, ['#editTxTitle']), ['#editTxTitle:1']);
    await page.evaluate(() => closeEditTxModal());
  });
});
