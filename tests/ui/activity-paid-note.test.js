// Screen tests, real Chrome: a part-paid share in Activity (Jon's pick "A", 2026-12-20). The row shows the share's words
// without the "(paid X.XX)" marker, and the day line says how much has been paid back ("Today · £10.00 paid back"),
// masked in Pub mode. The sheet keeps the marker (Owed and My bank says read it). Any other row keeps its words.
// Uses the test page (real index.html, pretend backend); see tests/lib/ui.js. Every name and amount here is made up.
//
//   node tests/ui/activity-paid-note.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite } = require('../lib/ui');

const at = (width, scheme = 'dark') => ({ viewport: { width, height: 847 }, isMobile: true, hasTouch: true, colorScheme: scheme });

uiSuite(async ({ open, step }) => {
  for (const width of [344, 411]) {
    const { page } = await open(at(width));
    const add = rows => page.evaluate(rs => {
      const now = Date.now();
      rs.forEach((r, i) => state.checking.push({ row: 150 + i, acct: 'checking', clientTs: now - i, ...r }));   // now - i: never tomorrow, even at midnight
      renderAll();
    }, rows);
    // Each Activity row's words and day line, by its words.
    const rowOf = words => page.evaluate(w => {
      const row = [...document.querySelectorAll('#txListContainer .tx-row')].find(b => b.querySelector('.font-medium').textContent === w);
      if (!row) return null;
      const day = row.querySelector('.tx-day'), name = row.querySelector('.font-medium');
      const paid = day && day.querySelector('.shrink-0');
      return { words: name.textContent, day: day ? day.textContent : '', label: row.getAttribute('aria-label') || '',
        paidWhole: !!paid && paid.scrollWidth <= paid.clientWidth + 1 && paid.getBoundingClientRect().right <= day.getBoundingClientRect().right + 1, rowFits: row.scrollWidth <= row.clientWidth + 1,
        gap: paid && paid.previousElementSibling ? Math.round(paid.firstChild.length && (() => { const g = document.createRange(); g.setStart(paid.firstChild, 0); g.setEnd(paid.firstChild, 1); return g.getBoundingClientRect().width * 10; })()) : null,
        dayOneLine: !day || day.getBoundingClientRect().height <= 16, wordsOneLine: name.getBoundingClientRect().height <= 22 };
    }, words);

    await step(`${width}: a part-paid share shows its words without the marker and "Today · £10.00 paid back"`, async () => {
      await add([
        { desc: 'amelia Tesco big shop (paid 10.00)', amount: 24, need: true },
        { desc: 'amelia Takeaway', amount: 12.5, need: true },
        { desc: 'kim Overpaid (paid 30)', amount: 8, need: true },
        { desc: 'Cash (paid 5)', amount: 5, need: false },
      ]);
      await page.click('nav button[data-nav="activity"]');
      const r = await rowOf('Amelia Tesco big shop');
      assert.ok(r, 'no Activity row "Amelia Tesco big shop" (marker still in the words?)');
      assert.strictEqual(r.day, 'Today · £10.00 paid back');
      assert.ok(/^Edit Amelia Tesco big shop, \+£24\.00, £10\.00 paid back, /.test(r.label), r.label);
      assert.ok(r.dayOneLine && r.wordsOneLine, 'a line wraps at ' + width);
      assert.ok(r.gap >= 15, "the space before the dot is lost (" + r.gap / 10 + "px wide)");
    });

    await step(`${width}: an unpaid share shows only the day; more paid than the share says the share; a row that isn't owed keeps its words`, async () => {
      assert.strictEqual((await rowOf('Amelia Takeaway')).day, 'Today');
      assert.strictEqual((await rowOf('Kim Overpaid')).day, 'Today · £8.00 paid back');
      const cash = await rowOf('Cash (paid 5)');
      assert.ok(cash && cash.day === 'Today', JSON.stringify(cash));
    });

    await step(`${width}: no save time shows just the figure; an old date with a big figure keeps "paid back" whole`, async () => {
      await page.evaluate(() => {
        state.checking.push({ row: 170, acct: 'checking', need: true, amount: 30, desc: 'amelia Typed in (paid 10)' });
        state.checking.push({ row: 171, acct: 'checking', need: true, amount: 1234.56, clientTs: new Date(new Date().getFullYear() - 1, 8, 30, 12).getTime(), desc: 'amelia Weekend away with everyone (paid 1000.00)' });
        renderAll();
      });
      assert.strictEqual((await rowOf('Amelia Typed in')).day, '£10.00 paid back');
      const old = await rowOf('Amelia Weekend away with everyone');
      assert.ok(/ · £1,000\.00 paid back$/.test(old.day), old.day);
      assert.ok(old.paidWhole && old.rowFits && old.dayOneLine, JSON.stringify(old));
    });

    await step(`${width}: Pub mode hides the paid-back figure`, async () => {
      await page.evaluate(() => setPub(true));
      const r = await rowOf('Amelia Tesco big shop');
      assert.strictEqual(r.day, 'Today · £••• paid back');
      assert.ok(/^Edit Amelia Tesco big shop, \+£•••, £••• paid back, /.test(r.label) && !/\d/.test(r.label), r.label);
      await page.evaluate(() => setPub(false));
    });
  }
});
