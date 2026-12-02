// Screen tests, real Chrome: small fixes from the 2026-12-02 audit (What if switches per month, Start New Month keeping
// a bill that was still saving, no Add before the first month is known, paid-back "I owe" rows in Owed, From Marcus on
// Marcus's own account, the same person twice in a split).
// Uses the test page (real index.html, pretend backend) under the app's own script policy; see tests/lib/ui.js.
//
//   node tests/ui/audit-small-fixes.test.js   (or: node tests/run-all.js screens)
const assert = require('assert');
const { uiSuite, phone, calls, sendsAndSettles, toastSays } = require('../lib/ui');

uiSuite(async ({ open, step }) => {
  const { page } = await open(phone);
  const settled = () => page.evaluate(() => apiInflight === 0);

  await step('What if switches are cleared when a different month comes on screen, and kept for the same month (M2)', async () => {
    const r = await page.evaluate(() => {
      const month = activeMonth;
      skippedBudgetRows = new Set([4]);
      applyServerState({ ...state, activeMonth: month });
      const same = skippedBudgetRows.size;
      applyServerState({ ...state, activeMonth: 'Elsewhere Payday 2031' });
      return [same, skippedBudgetRows.size];
    });
    assert.deepStrictEqual(r, [1, 0]);
    await page.evaluate(() => { forceSyncSheet(); });
    await page.waitForFunction(() => apiInflight === 0 && activeMonth !== 'Elsewhere Payday 2031');
  });

  await step('no Add and no bill form while the month is not known yet (X6)', async () => {
    await page.evaluate(() => { window.__month = activeMonth; activeMonth = ''; openAddModal(); });
    assert.ok(await page.evaluate(() => document.getElementById('addModal').classList.contains('hidden')), 'the Add sheet opened');
    await toastSays(page, /Still loading/);
    await page.evaluate(() => { openBudgetForm(); });
    assert.ok(await page.evaluate(() => document.getElementById('budgetModal').classList.contains('hidden')), 'the bill form opened');
    await page.evaluate(() => { activeMonth = window.__month; });
    await page.evaluate(() => { openAddModal(); });
    assert.ok(!(await page.evaluate(() => document.getElementById('addModal').classList.contains('hidden'))), 'Add does not open once the month is known');
    await page.evaluate(() => closeAddModal());
  });

  // A new bill whose save the test holds back (MOCK.holdNext), then the New Month sheet opened over it.
  const holdBill = async name => {
    await page.evaluate(n => {
      MOCK.holdNext = 1;
      openBudgetForm();
      document.getElementById('inpBudName').value = n;
      document.getElementById('inpBudAmt').value = '12';
      setBudFormType(true);
      submitBudgetForm();
      openNewMonthModal();
      document.getElementById('nmName').value = 'Brand New Payday 20' + (31 + Math.floor(Math.random() * 60));
      updateNewMonthName();
    }, name);
    await page.waitForFunction(() => typeof MOCK.releaseHeld === 'function' && apiInflight > 0);
    return page.evaluate(() => { const c = document.querySelector('.ro-bud-chk'); c.checked = false; return Number(c.value); });
  };
  const rowsOf = () => page.evaluate(() => state.budgets.filter(b => !b.pending).map(b => b.row));

  await step('Start New Month: a bill still saving when Create is tapped is carried, and a tick the user changed stays (X5)', async () => {
    const first = await holdBill('Gym');
    const old = await rowsOf();
    const sent = await sendsAndSettles(page, 'startNewMonth', async () => {
      await page.evaluate(() => { confirmStartNewMonth(); });
      await page.waitForFunction(() => nmBusy === true);   // waiting for the bill's save
      await page.evaluate(() => MOCK.releaseHeld());
    });
    assert.ok(sent.keepBudgetRows.some(r => !old.includes(r)), 'the new bill was left out: ' + JSON.stringify(sent.keepBudgetRows));
    assert.ok(!sent.keepBudgetRows.includes(first), 'a bill the user unticked was ticked again');
  });

  await step('Start New Month: a bill that finishes saving while the sheet is open appears ticked, and is carried (X5)', async () => {
    const first = await holdBill('Gym 2');
    const old = await rowsOf();
    await page.evaluate(() => MOCK.releaseHeld());
    await page.waitForFunction(() => [...document.querySelectorAll('.ro-bud-chk')].some(e => e.dataset.name === 'Gym 2' && e.checked));
    assert.strictEqual(await page.evaluate(f => [...document.querySelectorAll('.ro-bud-chk')].find(e => Number(e.value) === f).checked, first), false, 'the unticked bill was ticked again by the redraw');
    const sent = await sendsAndSettles(page, 'startNewMonth', () => page.evaluate(() => { confirmStartNewMonth(); }));
    assert.ok(sent.keepBudgetRows.some(r => !old.includes(r)), 'the new bill was left out: ' + JSON.stringify(sent.keepBudgetRows));
    assert.ok(!sent.keepBudgetRows.includes(first));
  });

  await step('Start New Month: a tick stays with its bill (row and name): a different bill now on that row is not carried as unticked (X5)', async () => {
    const r = await page.evaluate(() => {
      openNewMonthModal();
      const boxes = () => [...document.querySelectorAll('.ro-bud-chk')];
      const first = boxes()[0];
      const row = Number(first.value), name = first.dataset.name;
      first.checked = false;
      // The bill that was on this row is gone and another one now holds the row (rows shift up after a delete).
      const b = state.budgets.find(x => x.row === row);
      b.name = 'Someone Else'; b.isRecurring = true;
      renderRolloverChecklist(rolloverTicks());
      const now = boxes().find(e => Number(e.value) === row);
      const out = { name: now.dataset.name, checked: now.checked, was: name };
      closeNewMonthModal();
      return out;
    });
    assert.strictEqual(r.name, 'Someone Else');
    assert.strictEqual(r.checked, true, 'the tick of ' + r.was + ' moved to the bill now on its row');
  });

  await step('?go=add waits for the first month: Add stays shut and the shortcut is kept; the first read opens it (X6)', async () => {
    const r = await page.evaluate(() => {
      const month = activeMonth;
      activeMonth = '';
      launchGo = 'add';
      applyLaunchShortcut();
      const shut = document.getElementById('addModal').classList.contains('hidden'), kept = launchGo;
      activeMonth = month;
      applyServerState({ ...state, activeMonth: month });
      return [shut, kept, document.getElementById('addModal').classList.contains('hidden'), launchGo];
    });
    assert.deepStrictEqual(r, [true, 'add', false, '']);
    await page.evaluate(() => closeAddModal());
  });

  await step('Owed > Paid back lists a refund share passed on (kim, savings) but not "jo Malone" or the own savings rows (F1)', async () => {
    const out = await page.evaluate(() => {
      showAll.settled = true;
      state.amex.push({ row: 80, acct: 'amex', desc: 'Tesco', amount: 20, need: false, clientTs: 0 });
      state.checking.push({ row: 91, acct: 'checking', desc: 'kim Tesco', amount: -10, need: false, clientTs: 0 },
        { row: 92, acct: 'checking', desc: 'savings Tesco', amount: -10, need: false, clientTs: 0 },
        { row: 93, acct: 'checking', desc: 'jo Malone', amount: -30, need: false, clientTs: 0 },
        { row: 94, acct: 'checking', desc: 'Savings', amount: -500, need: false, clientTs: 0 });
      renderSplits();
      const html = document.getElementById('panel_settled').innerHTML;
      showAll.settled = false;
      return [91, 92, 93, 94].map(n => html.includes('data-row="' + n + '"'));
    });
    assert.deepStrictEqual(out, [true, true, false, false]);
    await page.evaluate(() => { forceSyncSheet(); });
    await page.waitForFunction(() => apiInflight === 0);
  });

  await step('every card payment row the page writes is skipped as a non-spend, however it is spaced (SPEND_SKIP)', async () => {
    const r = await page.evaluate(() => Object.keys(PAY_FROM).map(c => SPEND_SKIP.test(spendKey('  ' + accountCard(c).name + '  CC Payment '))));
    assert.deepStrictEqual(r, [true, true]);
  });

  await step('From Marcus is not offered when the account is Marcus, and is let go when the account changes to Marcus (F4)', async () => {
    const r = await page.evaluate(() => {
      openAddModal();
      const before = whoChoices(false).includes('marcus');
      selectSplit('marcus');
      selectAcct('marcus');
      const after = [formSplit, whoChoices(false).includes('marcus')];
      selectAcct('amex');
      const back = whoChoices(false).includes('marcus');
      return { before, after, back };
    });
    assert.deepStrictEqual(r, { before: true, after: ['100_me', false], back: true });
    const problem = await page.evaluate(() => {
      selectAcct('marcus');
      document.getElementById('inpAmount').value = '20';
      selectSplit('custom');
      customSplitEntries = [{ person: 'marcus', amount: 5 }];
      const onMarcus = splitProblem();
      selectAcct('amex');
      const onCard = splitProblem();
      closeAddModal();
      return [onMarcus, onCard];
    });
    assert.ok(/Marcus/.test(problem[0]), 'a Marcus share on the Marcus account was accepted');
    assert.strictEqual(problem[1], '');
  });

  await step('From Marcus is also left out in the Edit sheet once the spend is moved to Marcus (F4)', async () => {
    const r = await page.evaluate(() => {
      const it = state.amex.find(x => !x.pending);
      openEditTxModal('amex', it.row, it.desc, it.amount);
      selectSplit('marcus');
      selectEditTxAcct('marcus');
      const out = [formSplit, whoChoices(false).includes('marcus')];
      closeEditTxModal();
      return out;
    });
    assert.deepStrictEqual(r, ['100_me', false]);
  });

  await step('the same person twice in a group split is one share, amounts added (F9)', async () => {
    const splits = await page.evaluate(() => {
      openAddModal();
      document.getElementById('inpAmount').value = '30';
      selectSplit('custom');
      customSplitEntries = [{ person: 'Kim', amount: 5 }, { person: 'lee', amount: 2 }, { person: ' kim ', amount: 7.5 }];
      const s = buildSplitData().splits.map(x => [x.person, x.amount]);
      closeAddModal();
      return s;
    });
    assert.deepStrictEqual(splits, [['kim', 12.5], ['lee', 2]]);
    assert.ok(await settled());
  });
});
