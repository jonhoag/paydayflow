// Screen tests, real Chrome: Owed with part-paid, extra, less and refund lines, one net per person, the "<name> paid…" sheet
// (plan shown as you type, refusals, saved through owedPayment, Undo), the Send message wording, and Pub mode in the new sheet.
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
// Every name and amount here is made up.
//
//   node tests/ui/batch2-owed.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, calls, sendsAndSettles, toastParts, toastSays, lineCounts } = require('../lib/ui');

const folded = { viewport: { width: 411, height: 847 }, isMobile: true, hasTouch: true, colorScheme: 'dark', deviceScaleFactor: 2 };
const narrow = { viewport: { width: 344, height: 760 }, isMobile: true, hasTouch: true, colorScheme: 'dark', deviceScaleFactor: 2 };
const SHOTS = process.env.B2_SHOTS || '';   // set to a folder to keep screenshots

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const year = new Date().getFullYear();
const stamp = day => new Date(year, 11, day, 12, 0).getTime();
const label = day => DAYS[new Date(year, 11, day).getDay()] + ' ' + day + ' Dec';

// Amelia's story from the mock-ups: Cinema 12.50, Waitrose 32.30 with 20.00 already paid, an extra 2.50 and a refund share
// of -3.00 = 24.30 owed. Jo is only owed nothing (you owe Jo 2.00); "savings" is the month's own share, which never gets a paid button.
const SEED = () => (async () => {
  const ch = MOCK.db.checking, next = () => Math.max(...ch.map(r => r.row)) + 1;
  [['amelia Cinema', 12.5], ['amelia Waitrose (paid 20.00)', 32.3], ['amelia Waitrose extra', 2.5], ['amelia Refund Waitrose', -3],
    ['jo Pizza', -2], ['savings Dentist', 10]].forEach(([desc, amount]) => ch.push({ row: next(), desc, amount, need: true }));
  forceSyncSheet();
  await new Promise((r, no) => { const since = Date.now(); const t = setInterval(() => {
    if (apiInflight === 0) { clearInterval(t); r(); } else if (Date.now() - since > 10000) { clearInterval(t); no(new Error('seed: the read never came back')); }
  }, 20); });
})();

uiSuite(async ({ open, step, errors, dropExpectedSyncErrors }) => {
  const idle = page => page.waitForFunction(() => apiInflight === 0 && MOCK.calls.every(c => c.end), null, { timeout: 8000 });
  // Save times, on screen only (the pretend sheet keeps none for rows put in by hand): what the dates and the order read from.
  // A reply from the pretend server brings the rows back without them, so a step that reads dates puts them on again.
  const stampRows = page => page.evaluate(([a, b, c, d]) => {
    const ts = { 'amelia Cinema': a, 'amelia Waitrose (paid 20.00)': b, 'amelia Waitrose extra': c, 'amelia Refund Waitrose': d };
    state.checking.forEach(r => { if (ts[r.desc]) r.clientTs = ts[r.desc]; });
    setView('pending');
    renderAll();
  }, [stamp(6), stamp(12), stamp(13), stamp(14)]);
  const seed = async page => { await page.evaluate(SEED); await stampRows(page); };
  const amelia = page => page.evaluate(() => state.checking.filter(r => /^amelia /.test(r.desc)).map(r => [r.desc, r.amount, r.need]));
  const dbAmelia = page => page.evaluate(() => MOCK.db.checking.filter(r => /^amelia /.test(r.desc)).map(r => [r.row, r.desc, r.amount, r.need]));
  const planFor = (page, amount) => page.evaluate(a => planPayment(owedLines(state).find(g => g.key === 'amelia').lines, a, 'Amelia'), amount);
  const openSheet = async page => { await page.click('button[data-action="openOwedPay"][data-person="amelia"]'); await page.waitForSelector('#owedPayModal:not(.hidden)'); };
  // Amelia's two links share one line, the second after the first.
  const linksInRow = page => page.evaluate(() => { const [a, b] = ['openOwedPay', 'shareOwed'].map(x => document.querySelector('.owed-groups button[data-action="' + x + '"][data-person="amelia"]').getBoundingClientRect());
    return a.width > 0 && a.top === b.top && b.left >= a.right + 8; });
  const type = async (page, v) => { await page.fill('#owedPayAmount', v); };
  const sheet = page => page.evaluate(() => ({
    title: document.getElementById('owedPayTitle').textContent,
    hint: document.getElementById('owedPayHint').textContent,
    rows: [...document.querySelectorAll('#owedPayList > div')].map(d => ({ what: d.children[0].children[0].textContent, note: d.children[0].children[1] ? d.children[0].children[1].textContent : '',
      struck: d.children[0].children[0].classList.contains('line-through'), amount: d.children[1].textContent })),
    msg: document.getElementById('owedPayMsg').classList.contains('hidden') ? '' : document.getElementById('owedPayMsg').textContent,
    still: document.getElementById('owedPayAfter').classList.contains('hidden') ? null : document.getElementById('owedPayStill').textContent,
    stays: document.getElementById('owedPayStays').textContent,
    btn: document.getElementById('btnOwedPay').textContent, disabled: document.getElementById('btnOwedPay').disabled,
  }));
  const closeSheet = async page => { await page.click('#owedPayModal button[data-action="closeOwedPay"]'); await page.waitForSelector('#owedPayModal.hidden', { state: 'attached' }); };
  const shot = (page, name) => SHOTS ? page.screenshot({ path: SHOTS + '/' + name + '.png' }) : null;
  // Nothing in the sheet or the list runs wider than the screen, and no label wraps or is clipped by its own box.
  const fits = (page, root) => page.evaluate(r => {
    const out = [], W = innerWidth;
    for (const el of document.querySelectorAll(r + ' *')) {
      if (!el.getClientRects().length) continue;
      const b = el.getBoundingClientRect();
      if (b.right > W + 0.5 || b.left < -0.5) out.push((el.id || el.className.toString().slice(0, 30) || el.tagName) + ' out of the screen');
    }
    return out;
  }, root);

  // ---------------- Owed screen at 411 ----------------
  let { page } = await open(folded);
  await seed(page);
  const orig = await dbAmelia(page);

  await step('Owed: one net per person; lines newest first; a part-paid line has its own second line; refund and extra lines show', async () => {
    const view = await page.evaluate(() => {
      const g = [...document.querySelectorAll('#panel_pending .owed-groups > div')].find(d => d.textContent.includes('Amelia'));
      return { head: g.children[0].children[1].children[1].textContent.replace(/\s+/g, ' ').trim(),
        lines: [...g.querySelectorAll('.pl-11.py-1\\.5')].map(r => ({ what: r.children[0].children[0].textContent, notes: [...r.children[0].children].slice(1).map(x => x.textContent), amount: r.children[1].textContent })),
        buttons: [...g.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean) };
    });
    assert.strictEqual(view.head, '4 items · +£24.30', JSON.stringify(view));
    assert.deepStrictEqual(view.lines, [
      { what: 'Refund Waitrose', notes: [label(14)], amount: '−£3.00' },
      { what: 'Waitrose extra', notes: [label(13)], amount: '+£2.50' },
      { what: 'Waitrose', notes: [label(12), '£12.30 left · £20.00 paid'], amount: '+£12.30' },
      { what: 'Cinema', notes: [label(6)], amount: '+£12.50' }], JSON.stringify(view.lines));
    assert.deepStrictEqual(view.buttons.filter(b => /paid|Send/.test(b)), ['All paid back', 'Amelia paid…', 'Send what they owe']);
    assert.ok(await linksInRow(page), 'the two links sit side by side');
  });

  await step('Owed: the header adds each person\'s net (yours owed minus what you owe them); a minus-only person adds a "You owe" line and has no paid button', async () => {
    const head = await page.evaluate(() => ({ lines: [...document.querySelectorAll('#sumPending span.block')].map(s => s.textContent), t: owedTotals(owedLines(state)),
      pay: [...document.querySelectorAll('button[data-action="openOwedPay"]')].map(b => b.dataset.person) }));
    assert.strictEqual(head.lines.length, 2, JSON.stringify(head));
    assert.strictEqual(head.lines[1], 'You owe £2.00');
    assert.ok(head.lines[0].endsWith(' owed to you') && Math.abs(Number(head.lines[0].replace(/[^\d.]/g, '')) - head.t.toYou) < 0.005, JSON.stringify(head));
    assert.ok(!head.pay.includes('jo') && !head.pay.includes('savings') && head.pay.includes('amelia'), 'paid buttons: ' + head.pay);
    const jo = await page.evaluate(() => [...document.querySelectorAll('#panel_pending .owed-groups > div')].find(d => d.textContent.includes('Jo')).children[0].textContent.replace(/\s+/g, ' '));
    assert.ok(/you owe Jo £2\.00/.test(jo), jo);
  });
  await shot(page, 'owed-411');

  // ---------------- the payment sheet ----------------
  await step('Sheet: opens on "<Name> paid", shows what each line would do as you type (cleared struck through, part-paid, still owed)', async () => {
    await openSheet(page);
    const s0 = await sheet(page);
    assert.strictEqual(s0.title, 'Amelia paid');
    assert.ok(s0.hint.startsWith('Ticks off the oldest first.'), s0.hint);
    assert.strictEqual(s0.btn, 'Save as paid back');
    assert.strictEqual(s0.disabled, false, 'ready before anything is typed');
    assert.strictEqual(s0.still, null);
    await type(page, '20');
    const s = await sheet(page);
    // -3 comes off first, then the oldest: Cinema clears, Waitrose takes the rest (20 + 3 - 12.50 = 10.50 more: 30.50 paid, 1.80 left)
    assert.deepStrictEqual(s.rows.map(r => [r.what, r.struck]), [['Refund Waitrose', true], ['Cinema', true], ['Waitrose', false], ['Waitrose extra', false]], JSON.stringify(s.rows));
    assert.strictEqual(s.rows.find(r => r.what === 'Waitrose').note, label(12) + ' · £1.80 left');
    assert.strictEqual(s.still, '£4.30 still owed');
    assert.strictEqual(s.stays, 'Waitrose stays on the list');
    assert.strictEqual(s.btn, 'Save £20.00 as paid back');
    assert.strictEqual(s.disabled, false);
    assert.strictEqual(s.msg, '');
    await shot(page, 'sheet-411');
    assert.deepStrictEqual(await fits(page, '#owedPayModal'), [], '#owedPayModal runs off the screen');
  });

  await step('Sheet: every full payment clears every line (Nothing left owed); nothing stays', async () => {
    await type(page, '24.30');
    const s = await sheet(page);
    assert.deepStrictEqual(s.rows.map(r => r.struck), [true, true, true, true]);
    assert.strictEqual(s.still, 'Nothing left owed');
    assert.strictEqual(s.stays, '');
    assert.strictEqual(s.btn, 'Save £24.30 as paid back');
  });

  await step('Sheet: refusals say why (too much, zero) and the Save button is off', async () => {
    await type(page, '30');
    let s = await sheet(page);
    assert.strictEqual(s.msg, 'Amelia owes £24.30, so £30.00 is more than that.');
    assert.strictEqual(s.disabled, true);
    assert.strictEqual(s.still, null);
    await type(page, '0');
    s = await sheet(page);
    assert.strictEqual(s.msg, 'Type an amount, like 12.50');
    assert.strictEqual(s.disabled, true);
    await type(page, 'abc');
    s = await sheet(page);
    assert.strictEqual(s.disabled, true);
    const before = (await calls(page, 'owedPayment')).length;
    await page.click('#btnOwedPay', { force: true }).catch(() => {});
    assert.strictEqual((await calls(page, 'owedPayment')).length, before, 'a refused payment was sent');
  });

  await step('Save: the rows sent are exactly planPayment\'s; the screen changes at once; one save; Undo toast', async () => {
    await type(page, '20');
    const plan = await planFor(page, 20);
    assert.strictEqual(plan.ok, true);
    await page.evaluate(() => { MOCK.nextLatencies = [1500]; });
    const n = (await calls(page, 'owedPayment')).length;
    await page.click('#btnOwedPay');
    // optimistic: the rows are changed on screen while the request is still out
    await page.waitForFunction(() => state.checking.find(r => r.desc === 'amelia Waitrose (paid 30.50)'), null, { timeout: 3000 });
    assert.ok(await page.evaluate(() => apiInflight > 0), 'the screen changed only after the reply');
    assert.strictEqual(await page.evaluate(() => document.getElementById('owedPayModal').classList.contains('hidden')), true);
    await page.waitForFunction(k => MOCK.calls.filter(c => c.action === 'owedPayment').length > k && apiInflight === 0, n, { timeout: 8000 });
    const sent = (await calls(page, 'owedPayment')).pop();
    assert.strictEqual((await calls(page, 'owedPayment')).length, n + 1);
    assert.deepStrictEqual(sent.rows, plan.rows, 'the rows sent differ from the plan');
    assert.deepStrictEqual([sent.person, sent.amount, typeof sent.clientId, sent.sheetName === await page.evaluate(() => activeMonth)], ['amelia', 20, 'string', true]);
    assert.strictEqual(sent.rows.length, 3);
    assert.deepStrictEqual(await dbAmelia(page), orig.map(([row, desc, amount, need]) => desc === 'amelia Cinema' || desc === 'amelia Refund Waitrose' ? [row, desc, amount, false]
      : desc.startsWith('amelia Waitrose (') ? [row, 'amelia Waitrose (paid 30.50)', amount, true] : [row, desc, amount, need]));
    const view = await page.evaluate(() => { const g = [...document.querySelectorAll('#panel_pending .owed-groups > div')].find(d => d.textContent.includes('Amelia'));
      return { head: g.children[0].children[1].children[1].textContent.replace(/\s+/g, ' ').trim(), notes: [...g.querySelectorAll('.pl-11.py-1\\.5')].map(r => r.textContent.replace(/\s+/g, ' ').trim()) }; });
    assert.strictEqual(view.head, '2 items · +£4.30', JSON.stringify(view));
    assert.ok(view.notes.some(t => t.includes('£1.80 left · £30.50 paid')), JSON.stringify(view));
    assert.deepStrictEqual(await toastParts(page), ['Saved £20.00 as paid back from Amelia', 'Undo']);
    await shot(page, 'after-411');
  });

  await step('Undo: the same rows go back reversed (amount negated, fresh id) and the sheet is as it was', async () => {
    const first = (await calls(page, 'owedPayment')).pop();
    const sent = await sendsAndSettles(page, 'owedPayment', () => page.click('#toastAction'));
    assert.strictEqual(sent.amount, -20);
    assert.notStrictEqual(sent.clientId, first.clientId);
    assert.deepStrictEqual(sent.rows.map(r => r.row), first.rows.map(r => r.row));
    sent.rows.forEach((r, i) => {
      const f = first.rows[i];
      assert.deepStrictEqual(r.set, { need: f.expect.need, paid: f.expect.desc.includes('(paid ') ? Number(/\(paid ([\d.]+)\)/.exec(f.expect.desc)[1]) : 0 });
      assert.strictEqual(r.expect.need, f.set.need);
      assert.strictEqual(r.expect.amount, f.expect.amount);
    });
    assert.deepStrictEqual(await dbAmelia(page), orig, 'the sheet is not back as it was');
    assert.deepStrictEqual((await amelia(page)).map(r => r.slice(0, 3)).sort(), orig.map(([, d, a, n]) => [d, a, n]).sort());
  });

  await step('A payment the server refuses puts the screen back and says so', async () => {
    const from = errors.length;
    await openSheet(page);
    await type(page, '5');
    await page.evaluate(() => { MOCK.failNext = 1; MOCK.nextLatencies = [300]; });
    await page.click('#btnOwedPay');
    await page.waitForFunction(() => MOCK.calls.filter(c => c.action === 'owedPayment').length >= 3 && apiInflight === 0, null, { timeout: 8000 });
    await toastSays(page, /Couldn't save the payback. Refreshing/);   // it says so
    assert.deepStrictEqual(await dbAmelia(page), orig);
    assert.deepStrictEqual((await amelia(page)).map(r => r.slice(0, 3)).sort(), orig.map(([, d, a, n]) => [d, a, n]).sort());
    dropExpectedSyncErrors(from);
    await page.evaluate(() => { MOCK.failNext = 0; closeToast(); });
  });

  await step('Send message: exact words (dates, part-paid line, minus line, total); the real figures', async () => {
    await stampRows(page);
    await page.evaluate(() => { window.__shared = null; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared = d.text; } }); });
    await page.click('button[data-action="shareOwed"][data-person="amelia"]');
    await page.waitForFunction(() => window.__shared);
    assert.strictEqual(await page.evaluate(() => window.__shared),
      `Hi Amelia, here's what you owe me:\n\nRefund Waitrose · ${label(14)}  −£3.00\nWaitrose extra · ${label(13)}  £2.50\nWaitrose · ${label(12)} · £12.30 left\nCinema · ${label(6)}  £12.50\n\nTotal  £24.30\n\nThanks!`);
  });

  await step('Tick on a part-paid line still settles it like any tick (and the net drops by what was left)', async () => {
    const row = await page.evaluate(() => state.checking.find(r => r.desc === 'amelia Waitrose (paid 20.00)').row);
    await sendsAndSettles(page, 'toggleNeedFlag', () => page.click(`#panel_pending button[data-action="markPaidBack"][data-row="${row}"]`));
    assert.strictEqual(await page.evaluate(() => owedLines(state).find(g => g.key === 'amelia').net), 12);
    // put it back for the next steps
    await sendsAndSettles(page, 'toggleNeedFlag', () => page.evaluate(r => toggleSplitNeed(r, true), row));
    assert.strictEqual(await page.evaluate(() => owedLines(state).find(g => g.key === 'amelia').net), 24.3);
  });

  // ---------------- Pub mode ----------------
  await step('Pub mode: the new sheet shows no figure (lines, still owed, button, refusals); the message still has the real ones', async () => {
    await page.evaluate(() => setPub(true));
    await openSheet(page);
    await type(page, '20');
    await page.click('#owedPayModal h3');   // out of the box, so its (masked) value is not the one being typed
    const text = await page.evaluate(() => [...document.querySelectorAll('#owedPayModal *')].filter(e => e.getClientRects().length)
      .flatMap(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim())).filter(Boolean));
    const leak = text.filter(t => /£\s*\d|\d[\d,]*\.\d\d\b/.test(t));
    assert.deepStrictEqual(leak, [], 'figures on screen in Pub mode');
    assert.ok(text.includes('Save £••• as paid back'), JSON.stringify(text));
    assert.ok(text.includes('£••• still owed'), JSON.stringify(text));
    await type(page, '30');
    assert.strictEqual((await sheet(page)).msg, 'Amelia owes £•••, so £••• is more than that.');
    await closeSheet(page);
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#panel_pending .owed-groups *')].filter(e => e.getClientRects().length)
      .flatMap(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent)).filter(t => /£\s*\d|\d[\d,]*\.\d\d\b/.test(t))), []);
    await page.evaluate(() => { window.__shared = null; });
    await page.click('button[data-action="shareOwed"][data-person="amelia"]');
    await page.waitForFunction(() => window.__shared);
    assert.ok((await page.evaluate(() => window.__shared)).includes('Total  £24.30'), 'the message must carry the real figure');
    await page.evaluate(() => setPub(false));
  });

  await step('Pub mode switched off with the sheet open: the figures come back in it', async () => {
    await page.evaluate(() => setPub(true));
    await openSheet(page);
    await type(page, '20');
    await page.evaluate(() => setPub(false));
    const s = await sheet(page);
    assert.strictEqual(s.btn, 'Save £20.00 as paid back');
    await closeSheet(page);
  });

  await step('Start New Month preview: what carries over is what is LEFT (part payments off, what you owe counted minus), not the full amounts', async () => {
    // worked out from the pretend sheet's own rows, not from the page's model
    const want = await page.evaluate(() => {
      const owed = MOCK.db.checking.filter(r => r.need && !/^(start|paycheck)$/i.test(r.desc.trim()));
      const left = r => r.amount - (r.amount > 0 ? Number((/\(paid\s*£?\s*([\d.]+)\)\s*$/i.exec(r.desc) || [0, 0])[1]) : 0);
      const sum = x => Math.round(x * 100) / 100;
      return { n: owed.length, left: sum(owed.reduce((t, r) => t + left(r), 0)), full: sum(owed.reduce((t, r) => t + r.amount, 0)) };
    });
    assert.ok(Math.abs(want.full - want.left) > 19, 'the seed has no part payment to tell the two sums apart');
    await page.evaluate(() => openNewMonthModal());
    const t = await page.evaluate(() => document.getElementById('roSettle').textContent);
    assert.strictEqual(t, want.n + ' items · +£' + want.left.toFixed(2));
    await page.evaluate(() => { while (closeTopSheet()); setView('pending'); });
  });

  await step('Back closes the sheet (it is one step in the history like the others)', async () => {
    await openSheet(page);
    await page.evaluate(() => history.back());
    await page.waitForSelector('#owedPayModal.hidden', { state: 'attached' });
  });
  await page.context().close();

  // ---------------- 344: nothing wraps or clips ----------------
  ({ page } = await open(narrow));
  await seed(page);
  await step('344: Owed lines, the paid… button and the sheet fit with no wrapped labels', async () => {
    assert.deepStrictEqual(await fits(page, '#panel_pending'), [], '#panel_pending runs off the screen');
    // (the text only: the icon sits on its own baseline, so lineCounts on the whole button would see two tops)
    const counts = await page.evaluate(() => ['openOwedPay', 'shareOwed'].map(a => { const b = document.querySelector('button[data-action="' + a + '"][data-person="amelia"]');
      const t = [...b.childNodes].find(n => n.nodeType === 3), r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size + ':' + Math.round(b.getBoundingClientRect().height); }));
    assert.ok(counts.every(c => c.startsWith('1:')), 'wrapped: ' + counts);
    // every date is one line; the "left · paid" line may run on under the amount but never reaches the tick or the screen edge
    const multi = await page.evaluate(() => [...document.querySelectorAll('#panel_pending .owed-groups .pl-11.py-1\\.5')].flatMap(row => {
      const tick = row.querySelector('button').getBoundingClientRect();
      return [...row.querySelectorAll('span.text-xs')].filter(e => {
        const r = document.createRange(); r.selectNodeContents(e); const rs = [...r.getClientRects()];
        const right = Math.max(...rs.map(x => x.right)), bottom = Math.max(...rs.map(x => x.bottom));
        return new Set(rs.map(x => Math.round(x.top))).size > 1 || right > innerWidth - 8 || (bottom > tick.top && right > tick.left - 4);
      }).map(e => e.textContent);
    }));
    assert.deepStrictEqual(multi, [], 'wrapped or clipped: ' + multi);
    // (at 400 the row gets its indent back; a wider screen must never leave the links less room)
    let room = 0;
    for (const width of [344, 380, 399, 400]) {
      await page.setViewportSize({ width, height: 882 });
      assert.ok(await linksInRow(page), width + ': the two links sit side by side');
      const now = await page.evaluate(() => { const r = document.querySelector('.owed-groups button[data-action="shareOwed"]').parentElement; return r.clientWidth - parseFloat(getComputedStyle(r).paddingLeft); });
      if (width === 344) room = now;
      assert.ok(now >= room, width + ': less room (' + now + ') than at 344 (' + room + ')');
      assert.deepStrictEqual(await fits(page, '#panel_pending'), [], width + ': #panel_pending runs off the screen');
    }
    await page.setViewportSize(narrow.viewport);
    // a name too long for one line: the second link drops below the first, clear of it, and nothing runs off
    const drop = await page.evaluate(() => { const [a, b] = ['openOwedPay', 'shareOwed'].map(x => document.querySelector('.owed-groups button[data-action="' + x + '"][data-person="amelia"]'));
      a.lastChild.textContent = 'Amelia-Josephine Longname paid…';
      const [p, q] = [a, b].map(e => e.getBoundingClientRect()); return q.top >= p.bottom && q.left === p.left; });
    assert.ok(drop, 'a long name puts the second link on its own line');
    assert.deepStrictEqual(await fits(page, '#panel_pending'), [], 'long name: #panel_pending runs off the screen');
    await page.evaluate(() => renderAll());
    await shot(page, 'owed-344');
    await openSheet(page);
    await type(page, '20');
    assert.deepStrictEqual(await fits(page, '#owedPayModal'), [], '#owedPayModal runs off the screen');
    assert.deepStrictEqual(await lineCounts(page, ['#owedPayTitle', '#owedPayStill', '#btnOwedPay']), ['#owedPayTitle:1', '#owedPayStill:1', '#btnOwedPay:1'], 'sheet labels');
    const clipped = await page.evaluate(() => [...document.querySelectorAll('#owedPayList span, #owedPayAfter span')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
    assert.deepStrictEqual(clipped, [], 'clipped: ' + clipped);
    await shot(page, 'sheet-344');
    await type(page, '30');
    assert.deepStrictEqual(await fits(page, '#owedPayModal'), [], '#owedPayModal runs off the screen');
    await shot(page, 'sheet-refused-344');
  });
  await page.context().close();
});
