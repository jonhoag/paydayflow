// Unit tests for small pieces of page logic in app.js that need no screen: reading an amount, equal split shares,
// the next month's name, what a failed request means, when a read is sent again, what a fingerprint failure says, and the month's figures. Each is read out of app.js by its name (appPart), so the
// tests check the code the page runs, wherever it sits in the file. (The spending maths is one block between markers
// instead, tested by spending.test.js; these helpers are spread through the file, and moving them together just for
// the tests would be churn.) To test another function: add its name to UNDER_TEST, and anything it needs to NEEDS.
// Run: node tests/page-logic.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { step: test, finish } = require('./lib/steps').makeSteps();

const UNDER_TEST = ['parseAmount', 'equalShares', 'getNextMonthName', 'failureKind', 'serverError', 'describePasskeyError', 'sheetFigures', 'usableMonth', 'splitPersonKey', 'owedPerson', 'sharesOf', 'monthBefore', 'SPEND_SKIP', 'spendKey', 'isShareOfRefund', 'syncFailure', 'handleSaveError', 'NUM_WHOLE', 'NUM_PENCE', 'fmtGBP', 'fmtGBP0', 'waitForOnlineOr', 'addBudgetOptimistic', 'yearTableHtml', 'dayLabel', 'spendFor', 'spendMonthTotals', 'askForMonth', 'isStartRow', 'isPayRow', 'fmtGBPReal', 'maskMoney', 'owedMessage', 'halfSharePence', 'halfOf', 'partPaid', 'owedLines', 'owedTotals', 'planPayment', 'refundLeft', 'isPassedOn', 'paybacksByShop', 'spendLineKind', 'spendLineKindOf', 'personShareOfSpend', 'billToTick', 'parseSigned', 'bankGap', 'isBankFix', 'activityPaidNote', 'cardPaymentPair', 'nationwideMoney', 'openingSavings'];
const NEEDS = ['displayName', 'payOrder', 'MONTHS', 'isConnectionError', 'ACCTS', 'MONTH_LISTS', 'sumAmounts', 'fmtWhole', 'SHARE_ROWS_MAX', 'parentSpendOf', 'monthSortValue', 'newestFirst', 'SHEET_READS', 'LATE_LANDING_MS', 'lateReadTimer', 'summariseSpend', 'PAID_MARKER', 'EXTRA_LESS', 'extraLess', 'money2', 'yearSum', 'numberRows', 'monthsAsked', 'fetchedMonths', 'pubOn', 'PUB_MASK', 'billPhrase', 'isTickableBill', 'BANK_FIX_KEY', 'REFUND_WORDS', 'refundShopOf', 'passedOnWords', 'isFriendNamedShop', 'isOwedLine', 'AMOUNT_HINT', 'CARD_PAYMENT', 'PAY_FROM', 'paymentName', 'accountCard', 'monthCopy', 'OPENING_DAYS'];

// The app's scripts (APP_SCRIPTS: net.js, app.js), which share one scope.
const app = require('../build-sw').APP_SCRIPTS.map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n')).join('\n');
// One part of the page's scripts by its name, as written there: a function on one line, a function over several lines
// (from "function name(" to the closing brace at the same indent), or a const (or let) on one line. A one-line function
// is taken as its one line (its braces balance there): the several-line pattern would run on to the next closing brace
// and take what follows too. There must be exactly one, so the test can't pick up the wrong one.
function appPart(name) {
  const balanced = line => (line.match(/\{/g) || []).length === (line.match(/\}/g) || []).length;
  const oneLine = [...app.matchAll(new RegExp('^ *(?:async )?function ' + name + '\\(.*\\) \\{.*\\}(?: *//.*)?$', 'gm'))]
    .filter(m => balanced(m[0].replace(/ *\/\/[^'"]*$/, '')));
  const several = [...app.matchAll(new RegExp('^( *)(?:async )?function ' + name + '\\(.*\\n[\\s\\S]*?^\\1\\}$', 'gm'))]
    .filter(m => !oneLine.some(o => o.index === m.index));
  const found = [...oneLine, ...several, ...app.matchAll(new RegExp('^ *(?:const|let) ' + name + ' = .*;(?: *//.*)?$', 'gm'))];
  if (found.length !== 1) throw new Error('found ' + name + ' ' + found.length + ' times in net.js + app.js (expected once)');
  return found[0][0];
}
const sandbox = { setTimeout0: f => setImmediate(f),  DOMException, window: { listeners: [], addEventListener(t, f) { this.listeners.push([t, f]); }, removeEventListener(t, f) { this.listeners = this.listeners.filter(l => l[0] !== t || l[1] !== f); }, fire(t) { this.listeners.filter(l => l[0] === t).forEach(l => l[1]()); } } };
vm.createContext(sandbox);
// sharesOf reads the names the backend sent (applyConfig): here, the test page's.
// monthBefore reads the page's month list (state); handleSaveError shows a toast and refreshes: stand-ins that count.
const stubs = { toasts: [], kinds: [], refreshes: 0, laterRefreshes: [] };
sandbox.stubs = stubs;
vm.runInContext("let activeMonth = 'M1'; function setTimeout(fn, ms) { const t = { fn, ms, cleared: false }; stubs.laterRefreshes.push(t); return t; } function clearTimeout(t) { if (t) t.cleared = true; } let state = { availableMonths: [] }; function showToast(t, o) { stubs.toasts.push(t); stubs.kinds.push(o && o.kind); } function refreshFromSheet() { stubs.refreshes++; } function setMonths(m) { state = { availableMonths: m }; } this.setMonths = setMonths;", sandbox);
// spendFor and askForMonth read the device's saved months, the Year summaries, the page's live month and the network:
// stand-ins (asked = the months requested from the sheet; reply(i, s) answers the i-th request; token = signed in).
vm.runInContext("const asked = [], pending = [], savedToDevice = []; const saved = {}; let yearRows = null, token = true; const savedMonth = m => saved[m] || null; const hasValidToken = () => token; const apiCall = (a, p) => { asked.push(p.sheetName); return new Promise(res => pending.push(res)); }; const savePhoneCache = (name) => savedToDevice.push(name); const document = { getElementById: () => ({ classList: { contains: () => true } }) }; const renderSpend = () => {}, renderActSpend = () => {}; const categoryFor = () => 'Other'; this.spendWorld = { asked, pending, saved, savedToDevice, reply(i, s) { pending[i](s); return new Promise(r => setTimeout0(r)); }, setToken(t) { token = t; }, setYear(r) { yearRows = r; }, setLive(name, st) { activeMonth = name; state = { ...st, availableMonths: state.availableMonths }; } };", sandbox);
vm.runInContext("const MUTED = 'm', STRONG = 's'; const esc = x => String(x); const monthLabel = m => m; const catAmt = (r, c) => r.cats[c];", sandbox);
vm.runInContext("const ACCOUNT_CARDS = { amex: { name: 'Amex' }, barclays: { name: 'Barclays' }, checking: { name: 'Nationwide' }, marcus: { name: 'Marcus' } }; let QUICK_SPLIT = 'kim', SETTLED_PREFIX = /^(kim|lee|robin|sam|jo|savings)\\b/i;\n" + NEEDS.concat(UNDER_TEST).map(appPart).join('\n') + '\nthis.api = { ' + UNDER_TEST.join(', ') + ', summariseSpend, LATE_LANDING_MS };', sandbox);
const { spendFor, spendMonthTotals } = sandbox.api;
vm.runInContext('this.spendWorld.resetAsked = () => { monthsAsked.clear(); fetchedMonths.clear(); };', sandbox);
const { NUM_WHOLE, fmtGBP, fmtGBP0, waitForOnlineOr, addBudgetOptimistic, yearTableHtml } = sandbox.api;
const { parseAmount, equalShares, getNextMonthName, failureKind, serverError, describePasskeyError, sheetFigures, usableMonth, splitPersonKey, owedPerson, sharesOf, monthBefore, SPEND_SKIP, spendKey, isShareOfRefund, syncFailure, handleSaveError, dayLabel, fmtGBPReal, maskMoney, owedMessage, halfSharePence, halfOf, partPaid, owedLines, owedTotals, planPayment, refundLeft, isPassedOn, paybacksByShop, spendLineKind, spendLineKindOf, personShareOfSpend, billToTick, parseSigned, bankGap, isBankFix, activityPaidNote, cardPaymentPair, nationwideMoney, openingSavings } = sandbox.api;

const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);   // arrays made inside the sandbox

// ---- parseAmount: what is typed in an amount box ----
const amounts = { '12.50': 12.5, '12.556': 12.56, '0.004': 0, '0.005': 0.01, '£1,234.50': 1234.5, '£ 3': 3, ' 7 ': 7, '.5': 0.5, '12.': 12, '0': 0, '1,234,567.89': 1234567.89,
  '': 0, '   ': 0, '£': 0 };   // a lone £ is an empty box
Object.keys(amounts).forEach(t => test(`amount "${t}" is ${amounts[t]}`, () => assert.strictEqual(parseAmount(t), amounts[t])));
test('no amount at all is 0', () => { assert.strictEqual(parseAmount(null), 0); assert.strictEqual(parseAmount(undefined), 0); });
['12,50', '-4', '12.5e3', '1,23', '1,2345', 'abc', '1.2.3', '0x10', '1 000', '+5', 'Infinity'].forEach(t =>
  test(`amount "${t}" is not an amount (NaN, never some other number)`, () => assert.ok(Number.isNaN(parseAmount(t)), String(parseAmount(t)))));

// ---- isBankFix: the row My bank says adds is neither spending nor a payback ----
test('a Bank correction row is told by its words (case and spacing ignored), and SPEND_SKIP keeps it out of Spending', () => {
  ['Bank correction', ' bank  CORRECTION ', 'BANK CORRECTION'].forEach(d => { assert.ok(isBankFix({ desc: d }), d); assert.ok(SPEND_SKIP.test(spendKey(d)), d); });
  ['Bank correction fee', 'correction', 'kim bank correction', '', undefined].forEach(d => assert.ok(!isBankFix({ desc: d }), String(d)));
});

// ---- halfSharePence: the other person's share of a half split with Personal items ("Only mine" / "Only theirs"), in pence ----
test('no personal items: plain half (74.60 -> 37.30)', () => assert.strictEqual(halfSharePence(7460, 0, 0), 3730));
test('74.60 with 10.00 only mine: they owe 32.30', () => assert.strictEqual(halfSharePence(7460, 1000, 0), 3230));
test('74.60 with 10.00 mine and 5.00 theirs: they owe 34.80', () => assert.strictEqual(halfSharePence(7460, 1000, 500), 3480));
test('only theirs: they owe their items plus half of the rest (20.00 with 6.00 theirs -> 13.00)', () => assert.strictEqual(halfSharePence(2000, 0, 600), 1300));
test('the odd penny follows halfOf, as a plain half does (their items added on top; nothing typed = halfOf exactly)', () => {
  for (let g = 1; g <= 1500; g++) {
    assert.strictEqual(halfSharePence(g, 0, 0), Math.round(halfOf(g / 100) * 100), 'plain ' + g);
    if (g > 40) assert.strictEqual(halfSharePence(g, 10, 20), 20 + Math.round(halfOf((g - 30) / 100) * 100), 'with items ' + g);
  }
  assert.strictEqual(halfSharePence(1003, 0, 0), 501, '10.03 halves to 5.01, as a plain half does');
  assert.strictEqual(halfSharePence(2, 1, 0), 1);
});
test('everything is theirs: they owe it all; everything is mine: they owe nothing', () => { assert.strictEqual(halfSharePence(2000, 0, 2000), 2000); assert.strictEqual(halfSharePence(2000, 2000, 0), 0); });
test('whole pence out, whatever the sums (no float drift: 0.1 + 0.2 style amounts)', () => {
  for (const [g, m, t] of [[1010, 10, 0], [30, 10, 20], [1999, 333, 111], [999999, 1, 1]]) assert.ok(Number.isInteger(halfSharePence(g, m, t)), [g, m, t].join());
});

// ---- equalShares: a group split shared equally, in pence ----
test('£10 between three, you included: 250p each (your share is the rest)', () => same(equalShares(1000, 3, true), [250, 250, 250]));
test('£10 between three, you not included: the last takes the odd penny', () => same(equalShares(1000, 3, false), [333, 333, 334]));
test('a few pence between many: no share below 0', () => {
  same(equalShares(2, 4, false), [0, 0, 0, 2]);
  same(equalShares(1, 3, false), [0, 0, 1]);
  same(equalShares(5, 4, false), [1, 1, 1, 2]);
});
test('nobody to share with: no shares', () => { same(equalShares(1000, 0, false), []); same(equalShares(1000, 0, true), []); });
test('without you, the shares always add up to the amount and none is below 0', () => {
  for (let pence = 0; pence <= 600; pence++) for (let n = 1; n <= 6; n++) {
    const s = equalShares(pence, n, false);
    assert.strictEqual(s.length, n);
    assert.strictEqual(s.reduce((a, b) => a + b, 0), pence, `${pence}p between ${n}`);
    assert.ok(s.every(x => x >= 0 && Number.isInteger(x)), `${pence}p between ${n}: ${s}`);
  }
});
test('with you, everyone has the same share, within half a penny of a fair one', () => {
  for (let pence = 0; pence <= 600; pence++) for (let n = 1; n <= 6; n++) {
    const s = equalShares(pence, n, true);
    assert.ok(s.length === n && s.every(x => x === s[0]), `${pence}p between ${n}: ${s}`);
    assert.ok(Math.abs(s[0] - pence / (n + 1)) <= 0.5, `${pence}p between ${n}: ${s}`);
  }
});

// ---- getNextMonthName: the name Start New Month suggests ----
const months = {
  'November Payday 2026': 'December Payday 2026', 'December Payday 2026': 'January Payday 2027',
  'january payday 2027': 'February Payday 2027', '  May Payday 2030 ': 'June Payday 2030',
  'Payday': 'Payday (Next)', '': 'New Payday Month', 'Nov Payday 2026': 'Nov Payday 2026 (Next)'
};
Object.keys(months).forEach(m => test(`after "${m}" comes "${months[m]}"`, () => assert.strictEqual(getNextMonthName(m), months[m])));
test('a month with no year gets this year (December: next year)', () => {
  const y = new Date().getFullYear();
  assert.strictEqual(getNextMonthName('March'), 'April Payday ' + y);
  assert.strictEqual(getNextMonthName('December'), 'January Payday ' + (y + 1));
});
test('no month name at all', () => { assert.strictEqual(getNextMonthName(null), 'New Payday Month'); assert.strictEqual(getNextMonthName(undefined), 'New Payday Month'); });

// ---- failureKind: what a failed request means ----
const coded = (code, text) => Object.assign(new Error(text), { code });
const kinds = [
  ['a sign-in problem', { needsSignIn: true }, 'signin'], ['a sign-in problem (auth)', { auth: true }, 'signin'],
  ['no error at all', null, 'reach'], ['no connection', { network: true }, 'reach'], ['a reply that could not be read', { badReply: true }, 'reach'],
  ['a server that could not check the sign-in', { unavailable: true }, 'reach'],
  // The server's code decides, never its words (audit 3.2).
  ['the sheet busy with another save', coded('BUSY', 'Lock timeout: another process was holding the lock for too long.'), 'busy'],
  ['the sheet busy, in other words', coded('BUSY', 'Another save is under way.'), 'busy'],
  ['saved, figures not read back', coded('SAVED_NO_STATE', 'SAVED_NO_STATE: saved, but the figures could not be read just now.'), 'saved'],
  ['saved, in other words', coded('SAVED_NO_STATE', 'Saved; the figures will follow.'), 'saved'],
  ['the row changed elsewhere', coded('STALE', 'STALE: This entry was changed on another device.'), 'refused'],
  ['any other refusal', coded('ERROR', 'Invalid amount.'), 'refused'],
  ['busy words with no code', new Error('Lock timeout: another process was holding the lock for too long.'), 'refused'],
  ['saved words with another code', coded('ERROR', 'SAVED_NO_STATE: saved, but the figures could not be read just now.'), 'refused'],
  ['a browser error with a number for its code', Object.assign(new Error('x'), { code: 18 }), 'refused'],
  ['a sign-in problem that is also a connection error', { needsSignIn: true, network: true }, 'signin'],
  // A resent save whose first try got no reply (batch 4b): the first may have saved it, whatever the second reply said.
  ['a resent save that was turned down', Object.assign(coded('ERROR', 'Invalid amount.'), { unsure: true }), 'reach'],
  ['a resent save the sheet was busy for', Object.assign(coded('BUSY', 'Another save is under way.'), { unsure: true }), 'reach'],
  ['a resent save with no reply', { network: true, timedOut: true, unsure: true }, 'reach'],
  ['a resent save, then saved without its figures', Object.assign(coded('SAVED_NO_STATE', 'Saved.'), { unsure: true }), 'saved'],
  ['a resent save that ended in a sign-in problem', { auth: true, unsure: true }, 'signin']
];
kinds.forEach(([what, err, kind]) => test(`${what} is '${kind}'`, () => assert.strictEqual(failureKind(err), kind)));

// ---- serverError and the fingerprint messages: the server's code decides, never its words (audit 3.2) ----
test('a refused reply keeps its code and words', () => {
  const e = serverError({ ok: false, code: 'STALE', error: 'STALE: changed' }, 'fallback');
  assert.deepStrictEqual([e.code, e.message], ['STALE', 'STALE: changed']);
});
test('a refused reply with no code is ERROR, with the fallback words if it has none', () => {
  const e = serverError({ ok: false }, 'Sign-in failed');
  assert.deepStrictEqual([e.code, e.message], ['ERROR', 'Sign-in failed']);
});
const pk = (code, error) => describePasskeyError(serverError({ ok: false, code, error }, 'Sign-in failed'), false);
test('an unknown fingerprint device is forgotten, whatever the words', () => assert.strictEqual(pk('AUTH_PASSKEY_UNKNOWN', 'Not set up here.').forget, true));
test('the unknown-device words with no code are not acted on', () => assert.ok(!pk(undefined, 'AUTH_PASSKEY_UNKNOWN: This device is not set up for fingerprint sign-in.').forget));
test('too many tries says it is paused, whatever the words', () => assert.ok(/paused/.test(pk('AUTH_THROTTLED', 'Slow down.').text)));
test('the too-many-tries words with no code are not taken for a pause', () => assert.ok(!/paused/.test(pk(undefined, 'AUTH_THROTTLED: Too many attempts.').text)));

// ---- sheetFigures: every figure on the screen, from the rows (audit 3.3) ----
const month = {
  checking: [{ row: 4, amount: 1000 }, { row: 5, amount: -12.34 }, { row: 6, amount: 0.1 }, { row: 7, amount: 0.2 }],
  marcus: [{ row: 4, amount: 500 }], amex: [{ row: 4, amount: -100 }, { row: 5, amount: -2.5, pending: true }],
  barclays: [{ row: 4, amount: -50.05 }],
  budgets: [{ row: 4, amount: -40 }, { row: 5, amount: -35.5 }, { row: 6, amount: 0 }, { row: 7, amount: '' }],
  summary: { nCA: 9999, mSAV: 9999, amex: 9999, barclays: 9999, budgetRem: 9999, checkingExpected: 9999, eomSavingsJ: 9999 }
};
test("the figures are the rows' sums; the server's summary is not used", () => same(sheetFigures(month, new Set()),
  { nCA: 987.96, mSAV: 500, amex: -102.5, barclays: -50.05, budgetRem: -75.5, checkingExpected: 912.46, eomSavingsJ: 759.91 }));
test('a bill switched off in the what-if view is left out of bills and Money Left only', () => same(sheetFigures(month, new Set([5])),
  { nCA: 987.96, mSAV: 500, amex: -102.5, barclays: -50.05, budgetRem: -40, checkingExpected: 947.96, eomSavingsJ: 795.41 }));
test('no rows at all: every figure is 0', () => same(sheetFigures({}, new Set()),
  { nCA: 0, mSAV: 0, amex: 0, barclays: 0, budgetRem: 0, checkingExpected: 0, eomSavingsJ: 0 }));
const lists = { budgets: [], checking: [], amex: [{ row: 4, amount: -1 }], barclays: [], marcus: [] };
test('a saved month with every list but no summary can be shown (the figures come from the rows)', () =>
  assert.strictEqual(usableMonth({ activeMonth: 'X', ...lists }), true));
test('a cut-short saved month (a list missing, or nothing at all) is passed over, not shown as £0.00', () => {
  assert.strictEqual(usableMonth({ activeMonth: 'X' }), false);
  assert.strictEqual(usableMonth({}), false);
  assert.strictEqual(usableMonth({ ...lists, marcus: undefined }), false);
});
test('a saved month with a row whose amount is not a number is passed over', () =>
  assert.strictEqual(usableMonth({ activeMonth: 'X', ...lists, amex: [{ row: 4, amount: 'lots' }] }), false));
test('a damaged saved month is passed over', () => {
  assert.strictEqual(usableMonth(null), false);
  assert.strictEqual(usableMonth({ budgets: 'damaged' }), false);
  assert.strictEqual(usableMonth({ checking: [null] }), false);
  assert.strictEqual(usableMonth({ availableMonths: 'x' }), false);
});

// ---- splitPersonKey: a name typed for a share, as the sheet keeps it (Owed reads the first word as the person) ----
test('a two-word name is kept as one person on Owed', () => {
  assert.strictEqual(splitPersonKey('  Mary   Jane '), 'mary-jane');
  same(owedPerson(splitPersonKey('Mary Jane') + ' Tesco'), { key: 'mary-jane', name: 'Mary-Jane', what: 'Tesco' });
});
test('a one-word name is just lower-cased; nothing typed is nothing', () => {
  assert.strictEqual(splitPersonKey(' Sam '), 'sam');
  assert.strictEqual(splitPersonKey(''), '');
  assert.strictEqual(splitPersonKey(undefined), '');
});

// ---- sharesOf: which rows are a saved spend's shares (the Edit sheet's Who's paying) ----
// A month as the page holds it: rows with their account, and the server's save times (clientTs) where it has them.
const shareMonth = rows => {
  const st = { checking: [], amex: [], barclays: [], marcus: [], budgets: [] };
  rows.forEach(([acct, row, desc, amount, clientTs, need]) => st[acct].push({ acct, row, desc, amount, clientTs: clientTs || 0, need: !!need }));
  return st;
};
const pizza = ['amex', 9, 'Pizza night', -36, 5000];
const kindOf = (st, item) => { const r = sharesOf(st, { acct: item[0], row: item[1], desc: item[2], amount: item[3], clientTs: item[4] || 0 }); return r && (r.unknown ? 'unknown' : r.kind); };
const itemOf = item => ({ acct: item[0], row: item[1], desc: item[2], amount: item[3], clientTs: item[4] || 0 });
test('a spend with no shares is Just me, with nothing to replace', () => {
  const r = sharesOf(shareMonth([pizza]), itemOf(pizza));
  assert.strictEqual(r.kind, '100_me');
  same(r.olds, []);
});
test('found by save time: half with the quick-split person', () => {
  const r = sharesOf(shareMonth([pizza, ['checking', 14, 'kim Pizza night', 18, 4997, true]]), itemOf(pizza));
  assert.strictEqual(r.kind, 'half');
  same(r.olds, [{ acct: 'checking', row: 14, desc: 'kim Pizza night', amount: 18, need: true }]);
  assert.strictEqual(r.locked, false);
});
test('found by save time: all of it, From Marcus, and a group (with savings) as custom', () => {
  assert.strictEqual(kindOf(shareMonth([pizza, ['checking', 14, 'kim Pizza night', 36, 4997, true]]), pizza), 'all');
  assert.strictEqual(kindOf(shareMonth([pizza, ['marcus', 6, 'Pizza night', -36, 4999], ['checking', 15, 'savings Pizza night', 36, 4998, true]]), pizza), 'marcus');
  const r = sharesOf(shareMonth([pizza, ['marcus', 6, 'Pizza night', -6, 4999], ['checking', 15, 'savings Pizza night', 6, 4998, true],
    ['checking', 14, 'kim Pizza night', 10, 4997, true], ['checking', 16, 'lee Pizza night', 10, 4996, true]]), itemOf(pizza));
  assert.strictEqual(r.kind, 'custom');
  same(r.entries, [{ person: 'kim', amount: 10 }, { person: 'lee', amount: 10 }, { person: 'marcus', amount: 6 }]);
  assert.strictEqual(r.olds.length, 4);
});
test('by save time, a share of another spend with the same words is not taken', () => {
  const st = shareMonth([pizza, ['amex', 10, 'Pizza night', -20, 7000], ['checking', 14, 'kim Pizza night', 10, 6997, true]]);
  assert.strictEqual(kindOf(st, pizza), '100_me');   // pizza (T 5000) has none; the share is T-3 of the other spend
  assert.strictEqual(kindOf(st, ['amex', 10, 'Pizza night', -20, 7000]), 'half');
});
test('no save times: found by words, with the right sign', () => {
  const st = shareMonth([['amex', 9, 'Pizza night', -36], ['checking', 14, 'kim Pizza night', 18, 0, true], ['checking', 15, 'lee Pizza night', -5, 0, true]]);
  const r = sharesOf(st, itemOf(['amex', 9, 'Pizza night', -36]));
  assert.strictEqual(r.kind, 'half');   // lee's minus row is not a share of a spend (it would be on money in)
  assert.strictEqual(r.olds.length, 1);
});
test("no save times and another spend with the same words: can't tell (unknown), never a guess", () => {
  const st = shareMonth([['amex', 9, 'Tesco', -36], ['barclays', 4, 'Tesco', -10], ['checking', 14, 'kim Tesco', 18, 0, true]]);
  assert.strictEqual(kindOf(st, ['amex', 9, 'Tesco', -36]), 'unknown');
  const twice = shareMonth([['amex', 9, 'Tesco', -36], ['checking', 14, 'kim Tesco', 18, 0, true], ['checking', 15, 'kim Tesco', 5, 0, true]]);
  assert.strictEqual(kindOf(twice, ['amex', 9, 'Tesco', -36]), 'unknown');
});
test('a From Marcus share has the same words as its spend, which is no reason to give up', () => {
  const st = shareMonth([['amex', 9, 'Tesco', -36], ['marcus', 6, 'Tesco', -36], ['checking', 15, 'savings Tesco', 36, 0, true]]);
  assert.strictEqual(kindOf(st, ['amex', 9, 'Tesco', -36]), 'marcus');
});
test('a share paid back (or never put in Owed) locks it', () => {
  const r = sharesOf(shareMonth([pizza, ['checking', 14, 'kim Pizza night', 18, 4997, false]]), itemOf(pizza));
  assert.strictEqual(r.locked, true);
});
test('money in: shares are minus rows ("Pay Kim"), half to the quick-split person', () => {
  const refund = ['amex', 9, 'Refund', 40, 5000];
  assert.strictEqual(kindOf(shareMonth([refund, ['checking', 14, 'kim Refund', -20, 4997, true]]), refund), 'half');
});
test('an entry that is itself a share, an "I owe", or a Marcus row has no Who\'s paying (null)', () => {
  const st = shareMonth([['checking', 14, 'kim Pizza night', 18, 4997, true], ['checking', 20, 'kim Dinner', -20, 0, true], ['marcus', 6, 'Tesco', -36]]);
  assert.strictEqual(sharesOf(st, itemOf(['checking', 14, 'kim Pizza night', 18, 4997])), null);
  assert.strictEqual(sharesOf(st, { ...itemOf(['checking', 20, 'kim Dinner', -20]), need: true }), null);
  assert.strictEqual(sharesOf(st, itemOf(['marcus', 6, 'Tesco', -36])), null);
});
test('a Nationwide spend of its own can be split', () => {
  const nw = ['checking', 22, 'Chemist', -12, 8000];
  assert.strictEqual(kindOf(shareMonth([nw, ['checking', 23, 'kim Chemist', 6, 7997, true]]), nw), 'half');
});
test('rows still saving are not shares', () => {
  const st = shareMonth([pizza]);
  st.checking.push({ acct: 'checking', row: 102, desc: 'kim Pizza night', amount: 18, clientTs: 4997, need: true, pending: true });
  assert.strictEqual(kindOf(st, pizza), '100_me');
});

test('by save time the words don\'t matter: a spend renamed since keeps its shares (locked one too)', () => {
  const st = shareMonth([['amex', 9, 'Pizza', -36, 5000], ['checking', 14, 'kim Pizza night', 18, 4997, false]]);
  const r = sharesOf(st, itemOf(['amex', 9, 'Pizza', -36, 5000]));
  assert.deepStrictEqual([r.kind, r.locked, r.olds.length], ['half', true, 1]);
});
test('a share deleted from the middle: the others are still found (no stop at the gap)', () => {
  const r = sharesOf(shareMonth([pizza, ['checking', 16, 'lee Pizza night', 10, 4996, true]]), itemOf(pizza));
  same(r.entries, [{ person: 'lee', amount: 10 }]);
});
// A spend the app saved finds its shares by their save times only.
test('a saved spend does not take a share typed in the sheet with the same words, whether or not it has shares of its own', () => {
  const own = ['checking', 14, 'kim Pizza night', 18, 4997, true];
  [['sam pizza night', 10, true], ['sam Pizza night', 10, false], ['kim Pizza night', 18, true], ['savings Pizza night', 5, true]].forEach(([desc, amount, need]) => {
    const r = sharesOf(shareMonth([pizza, own, ['checking', 16, desc, amount, 0, need]]), itemOf(pizza));
    assert.deepStrictEqual([r.kind, r.locked, r.olds && r.olds.map(o => o.row).join()], ['half', false, '14'], desc);
    assert.strictEqual(kindOf(shareMonth([pizza, ['checking', 16, desc, amount, 0, need]]), pizza), '100_me', desc);
  });
  // Nor does a second spend with the same words stop its own shares being told.
  assert.strictEqual(kindOf(shareMonth([pizza, own, ['checking', 16, 'sam Pizza night', 10, 0, true], ['barclays', 4, 'Pizza night', -20, 0]]), pizza), 'half');
});
test('a spend typed in the sheet still finds the share typed with it', () => {
  const spend = ['amex', 9, 'Pizza night', -36, 0];
  same(sharesOf(shareMonth([spend, ['checking', 16, 'sam Pizza night', 10, 0, true]]), itemOf(spend)).entries, [{ person: 'sam', amount: 10 }]);
});
test('a split change that could not clear its old rows: the spend keeps its new share, and each old row left can be deleted alone', () => {
  const st = shareMonth([['barclays', 4, 'Pizza night', -36, 5000], ['checking', 17, 'lee Pizza night', 18, 4997, true], ['amex', 9, 'Pizza night', -36, 0], ['checking', 14, 'kim Pizza night', 18, 0, true]]);
  same(sharesOf(st, itemOf(['barclays', 4, 'Pizza night', -36, 5000])).olds.map(o => o.row), [17]);
  assert.strictEqual(sharesOf(st, itemOf(['amex', 9, 'Pizza night', -36, 0])).unknown, true);   // plain delete: only its own row goes
  assert.strictEqual(sharesOf(st, { ...itemOf(['checking', 14, 'kim Pizza night', 18, 0]), need: true }), null);
});

// A Nationwide spend at a shop whose name starts with a friend's ("Jo Malone": jo is on the test page's list).
test("a shop that starts with a friend's name can be split, and its shares are found again", () => {
  const jo = ['checking', 22, 'Jo Malone', -45, 8000];
  assert.strictEqual(kindOf(shareMonth([jo]), jo), '100_me');
  assert.strictEqual(kindOf(shareMonth([jo, ['checking', 23, 'kim Jo Malone', 22.5, 7997, true]]), jo), 'half');
  assert.strictEqual(kindOf(shareMonth([['checking', 22, 'Jo Malone', -45, 0]]), ['checking', 22, 'Jo Malone', -45, 0]), '100_me');
  assert.strictEqual(kindOf(shareMonth([]), ['checking', 22, "Jo's Cafe", -45, 0]), '100_me');
});
test('and found again when part paid, paid back, for savings, or for several people', () => {
  const jo = ['checking', 22, 'Jo Malone', -45, 8000], found = (...rows) => sharesOf(shareMonth([jo, ...rows]), itemOf(jo));
  const part = found(['checking', 23, 'kim Jo Malone (paid 10.00)', 22.5, 7997, true]);
  assert.deepStrictEqual([part.kind, part.locked, part.olds.length], ['half', true, 1]);
  assert.strictEqual(found(['checking', 23, 'kim jo malone', 22.5, 7997, false]).locked, true);
  assert.strictEqual(found(['marcus', 5, 'Jo Malone', -45, 7999], ['checking', 23, 'savings Jo Malone', 45, 7998, true]).kind, 'marcus');
  assert.strictEqual(found(['checking', 23, 'kim Jo Malone', 15, 7997, true], ['checking', 24, 'lee Jo Malone', 15, 7996, true]).olds.length, 2);
});
// A month made before 2026-12-22 holds its carried-over rows 1 ms apart: beside a settled "Jo Dinner" typed by hand, with the row
// just under it since deleted, the older ones sit where a spend's shares do. Delete would take them with it.
test("a settled \"I owe\" typed with a capital never takes other carried-over rows for its shares", () => {
  const jo = ['checking', 9, 'Jo Dinner', -20, 904], older = [['checking', 5, 'kim Lunch', 15, 900, true], ['checking', 6, 'lee Gig', 22, 901, true]];
  const bus = ['checking', 7, 'savings Bus', 8, 902, true], of = (...rows) => sharesOf(shareMonth([...rows, jo]), itemOf(jo));
  assert.strictEqual(of(...older), null, 'nothing at T-2');
  assert.strictEqual(of(...older, bus), null, 'savings at T-2');
  assert.strictEqual(of(bus), null, 'savings alone');
  assert.strictEqual(of(['checking', 5, 'kim Lunch', 15, 900, false]), null, 'a settled one');
  assert.strictEqual(of(...older, ['checking', 8, 'sam Tea', 5, 903, true]), null, 'the row just under it still there');
  assert.strictEqual(of(...older, ['checking', 7, 'sam Tea', 5, 902, true]), null, 'and at T-2');
  assert.strictEqual(of(['marcus', 5, 'Bus', -8, 903]), null, 'a Marcus row');
  assert.strictEqual(of(['checking', 6, 'kim Jo Dinner', 10, 901, true], older[0]), null, 'one that fits and one that does not');
});
test("a shop with a friend's name renamed after its share was paid back: nothing to split (its share keeps the old words)", () => {
  const jo = ['checking', 22, 'Jo Malone London', -45, 8000];
  assert.strictEqual(kindOf(shareMonth([jo, ['checking', 23, 'kim Jo Malone', 22.5, 7997, false]]), jo), null);
});
test('lines of Owed, still owed or settled, have nothing to split', () => {
  [['jo Dinner', -20, 6000], ['jo Dinner', -20, 0], ['jo malone', -45, 0],   // an "I owe": the app writes the person in small letters
    ['kim Dinner', 20, 6000], ['Kim Dinner', 20, 0],
    ['jo Tesco less', -5, 6000], ['Jo Tesco less', -5, 0], ['jo Refund Tesco', -5, 6000], ['Jo Refund Tesco', -5, 0],
    ['savings Bus', -5, 6000], ['Savings', -200, 0], ['SAVINGS Bus', -5, 0],
    ['Jo', -50, 0], ['Jo Dinner (paid 10.00)', -20, 0]].forEach(([desc, amount, ts]) =>
    assert.strictEqual(sharesOf(shareMonth([]), itemOf(['checking', 22, desc, amount, ts])), null, desc));
  assert.strictEqual(sharesOf(shareMonth([]), { ...itemOf(['checking', 22, 'Jo Malone', -45, 0]), need: true }), null);
  // Beside their spend, whatever the capitals: a share of a refund typed by hand, and one found by its time.
  assert.strictEqual(kindOf(shareMonth([['amex', 9, 'Tesco', 20]]), ['checking', 22, 'Jo Tesco', -10]), null);
  assert.strictEqual(kindOf(shareMonth([['amex', 9, 'Tesco', 20, 5000]]), ['checking', 22, 'Jo Asda', -10, 4997]), null);
});
test('a timed share with no spend stamped just above it: not a spend with its own time\'s (it may be carried over); beside one with no time, can\'t tell', () => {
  const st = shareMonth([['barclays', 4, 'Pizza night', -36, 9000], ['checking', 14, 'kim Pizza night', 18, 4997, false]]);
  assert.strictEqual(kindOf(st, ['barclays', 4, 'Pizza night', -36, 9000]), '100_me');
  const untimed = shareMonth([['barclays', 4, 'Pizza night', -36, 0], ['checking', 14, 'kim Pizza night', 18, 4997, false]]);
  assert.strictEqual(kindOf(untimed, ['barclays', 4, 'Pizza night', -36, 0]), 'unknown');
});
test('money in beside an "I owe" with its words (saved on its own, no spend above it): not a share of it', () => {
  const st = shareMonth([['amex', 9, 'Dinner', 40], ['checking', 20, 'kim Dinner', -20, 6000, true]]);
  assert.strictEqual(kindOf(st, ['amex', 9, 'Dinner', 40]), '100_me');
});
test('a Nationwide spend whose last words are another spend\'s ("Iced Coffee" beside "Coffee", both money out) can be split', () => {
  const st = shareMonth([['amex', 9, 'Coffee', -3, 5000], ['checking', 22, 'Iced Coffee', -4, 8000]]);
  assert.strictEqual(kindOf(st, ['checking', 22, 'Iced Coffee', -4, 8000]), '100_me');
});
test('a share of a spend renamed since is still a share (by its time): no Who\'s paying on it', () => {
  const st = shareMonth([['amex', 9, 'Pizza Hut', -36, 5000], ['checking', 14, 'dave Pizza', 18, 4997, false]]);
  assert.strictEqual(sharesOf(st, { ...itemOf(['checking', 14, 'dave Pizza', 18, 4997]), need: false }), null);
});
test('another "Tesco" beside the share of a "Tesco" renamed since: that share is the renamed one\'s, not stray', () => {
  const st = shareMonth([['amex', 9, 'Tesco Express', -36, 1000], ['checking', 14, 'kim Tesco', 18, 997, false], ['amex', 10, 'Tesco', -20, 2000]]);
  assert.strictEqual(kindOf(st, ['amex', 10, 'Tesco', -20, 2000]), '100_me');
});
test('a card payment, and a share for a name not in the list ("dave Pizza night" beside "Pizza night"), have no Who\'s paying', () => {
  const st = shareMonth([pizza, ['checking', 30, 'dave Pizza night', 10, 0, false], ['amex', 11, 'Amex CC Payment', 100, 8000], ['checking', 31, 'Amex CC Payment', -100, 7999]]);
  assert.strictEqual(sharesOf(st, itemOf(['checking', 30, 'dave Pizza night', 10])), null);
  assert.strictEqual(sharesOf(st, itemOf(['amex', 11, 'Amex CC Payment', 100, 8000])), null);
  assert.strictEqual(sharesOf(st, itemOf(['checking', 31, 'Amex CC Payment', -100, 7999])), null);
});

// ---- cardPaymentPair: the two rows of a card payment, or null when they can't be told for certain ----
const PC = ['amex', 11, 'Amex CC Payment', 100, 8000], PF = ['checking', 31, 'Amex CC Payment', -100, 7999];
const pairOf = (rows, item) => { const p = cardPaymentPair(shareMonth(rows), itemOf(item)); return p && [p.card.acct + p.card.row, p.from.acct + p.from.row]; };
test('a card payment is found from either side, whichever account paid (Marcus too)', () => {
  same([pairOf([PC, PF], PC), pairOf([PC, PF], PF)], [['amex11', 'checking31'], ['amex11', 'checking31']]);
  const b = ['barclays', 5, 'Barclays CC Payment', 40, 9000], m = ['marcus', 6, 'Barclays CC Payment', -40, 8999];
  same([pairOf([b, m], b), pairOf([b, m], m)], [['barclays5', 'marcus6'], ['barclays5', 'marcus6']]);
  const fb = ['barclays', 7, 'Amex CC Payment', -100, 7999];
  same(pairOf([PC, fb], fb), ['amex11', 'barclays7']);
});
test('two equal payments moments apart each keep their own other side', () => {
  const c2 = ['amex', 12, 'Amex CC Payment', 100, 8002], f2 = ['checking', 32, 'Amex CC Payment', -100, 8001];
  same([PC, PF, c2, f2].map(r => pairOf([PC, PF, c2, f2], r)), [['amex11', 'checking31'], ['amex11', 'checking31'], ['amex12', 'checking32'], ['amex12', 'checking32']]);
});
[
  ['no save times', [[...PC.slice(0, 4), 0], [...PF.slice(0, 4), 0]]],
  ['another amount on one side', [PC, ['checking', 31, 'Amex CC Payment', -90, 7999]]],
  ['another name on one side', [PC, ['checking', 31, 'Amex', -100, 7999]]],
  ['another time on one side', [PC, ['checking', 31, 'Amex CC Payment', -100, 7998]]],
  ['the other side gone', [PC]],
  ['the other side ticked as owed', [PC, [...PF, true]]],
  ['two rows that could be the other side', [PC, PF, ['marcus', 9, 'Amex CC Payment', -100, 7999]]],
  ['a refund with a Marcus share (money in on both)', [PC, ['marcus', 31, 'Amex CC Payment', 100, 7999]]],
].forEach(([what, rows]) => test('a card payment with ' + what + ' has no pair', () => rows.forEach(r => assert.strictEqual(pairOf(rows, r), null))));
test('a spend and its savings share are never a card payment', () => {
  const rows = [['amex', 9, 'Sofa', -80, 5000], ['marcus', 9, 'Sofa', -80, 4999], ['checking', 9, 'savings Sofa', 80, 4998, true], ['barclays', 9, 'Refund Sofa', 80, 6000], ['marcus', 10, 'Refund Sofa', -80, 5999]];
  rows.forEach(r => assert.strictEqual(pairOf(rows, r), null));
});

// ---- monthBefore (X1): a dated month with nothing older has no month before it, whatever the tab order ----
test('the sheets tabs can be out of order (Dec, Nov, Sep, Oct): September has nothing before it, not October', () => {
  sandbox.setMonths(['December Payday 2026', 'November Payday 2026', 'September Payday 2026', 'October Payday 2026']);
  assert.strictEqual(monthBefore('September Payday 2026'), null);
  assert.strictEqual(monthBefore('October Payday 2026'), 'September Payday 2026');
  assert.strictEqual(monthBefore('December Payday 2026'), 'November Payday 2026');
});
test('a name with no date still goes by the tab order', () => {
  sandbox.setMonths(['Sheet2', 'Old sheet']);
  assert.strictEqual(monthBefore('Sheet2'), 'Old sheet');
});

// ---- spendFor: a month's Mine figure needs the month before it (an owed row Start New Month carried over was counted there) ----
// Invented data: a £10 Amex spend "tea shop" in October, owed £10 by a friend; November carries the owed row over (the
// friend's £10 shows as a positive Nationwide row) and has its own £20 spend in the same shop.
const spendRows = (amex, checking) => ({ amex: amex.map(([desc, amount]) => ({ desc, amount })), barclays: [], checking: checking.map(([desc, amount, need]) => ({ desc, amount, need })) });
const oct = spendRows([['tea shop', -10]], [['ann tea shop', 10, true]]);
const nov = spendRows([['tea shop', -20]], [['ann tea shop', 10, true]]);
const SEP_OCT_NOV = ['November Payday 2026', 'October Payday 2026', 'September Payday 2026'];
const world = sandbox.spendWorld;
const OCT = 'October Payday 2026', NOV = 'November Payday 2026', SEP = 'September Payday 2026';
const setWorld = ({ saved, year, live, on }) => {
  sandbox.setMonths(SEP_OCT_NOV);
  Object.keys(world.saved).forEach(k => delete world.saved[k]);
  Object.assign(world.saved, saved || {});
  world.asked.length = 0; world.pending.length = 0; world.savedToDevice.length = 0;
  world.resetAsked();
  world.setToken(true);
  world.setYear(year || null);
  world.setLive(on || NOV, live || nov);
};
const whole = (st, name) => ({ budgets: [], checking: [], amex: [], barclays: [], marcus: [], ...st, activeMonth: name, availableMonths: SEP_OCT_NOV });   // a reply the page accepts
const yearOf = (month, share, cats) => ({ month, summary: { charged: share, share, paidBack: 0, cats: cats || { Other: [share, share] } } });
test('with last month on the device, the carried-over owed row is not counted twice', () => {
  setWorld({ saved: { [OCT]: oct } });
  const r = spendFor(NOV, {});
  assert.strictEqual(r.exact, true);
  assert.strictEqual(r.sum.share, 20);   // the £10 the friend owes was counted in October, so it comes off nothing here
});
test('without last month the Mine figure is not given (a guess only if asked for, and asked for from the sheet)', () => {
  setWorld({});
  assert.strictEqual(spendFor(NOV, {}), null);
  const guess = spendFor(NOV, {}, { guess: true });
  assert.strictEqual(guess.exact, false);
  assert.strictEqual(guess.sum.share, 10);   // the owed £10 counted a second time: why it must not be shown as a figure
  same(world.asked, []);
  spendFor(NOV, {}, { ask: true });
  same(world.asked, [OCT]);
});
test('Total view: the month is exact without last month, and nothing is fetched for it', () => {
  setWorld({});
  const r = spendFor(NOV, {}, { ask: true, field: 'charged' });
  assert.strictEqual(r.exact, true);
  assert.strictEqual(r.sum.charged, 20);
  same(world.asked, []);
});
test('the bars: a month known only from a Year row is a bar, with the summary\'s share', () => {
  setWorld({ saved: { [OCT]: oct }, year: [yearOf(OCT, 7)] });   // October is saved here too, but its month before is not: the row stands in
  const bars = spendMonthTotals({}, 'share');
  same(bars.map(m => m.name), [NOV, OCT]);
  assert.strictEqual(bars[1].total, 7);
  setWorld({ year: [yearOf(OCT, 7)] });   // no device copy at all
  same(spendMonthTotals({}, 'share').map(m => [m.name, m.total]).slice(1), [[OCT, 7]]);
  same(world.asked, []);   // bars never fetch
});
test('the bars leave out a month whose month before is missing (no Year row), and stop there', () => {
  setWorld({ saved: { [OCT]: oct } });   // September is not here: October can't be shown, and nothing older follows it
  same(spendMonthTotals({}, 'share').map(m => m.name), [NOV]);
  setWorld({ saved: { [SEP]: oct } });   // October missing altogether: September, though showable, is not shown past the gap
  same(spendMonthTotals({}, 'share').map(m => m.name), [NOV]);
  setWorld({ saved: { [OCT]: oct, [SEP]: oct } });
  same(spendMonthTotals({}, 'share').map(m => m.name), [NOV, OCT, SEP]);
});
test('the bars are anchored on the month on screen: newer months are not shown, and a gap ends the list', () => {
  setWorld({ saved: { [NOV]: nov, [SEP]: oct }, live: oct, on: OCT });   // viewing October (live); November newer; September older
  same(spendMonthTotals({}, 'share').map(m => m.name), [OCT, SEP]);
  setWorld({ saved: { [NOV]: nov }, live: oct, on: OCT });   // viewing October, September missing: October alone
  same(spendMonthTotals({}, 'share').map(m => m.name), [OCT]);
});
test('a Year row is not used for the previous month where categories are shown (prevSum)', () => {
  // October's own figures are on the device, but September isn't; the Year row has other categories
  setWorld({ saved: { [OCT]: oct }, year: [yearOf(OCT, 7, { Groceries: [7, 7] })] });
  assert.strictEqual(spendFor(OCT, { 'tea shop': 'Eating out' }, { ask: true, field: 'share' }), null);
  same(world.asked, [SEP]);
});
test('with its own month before on the device the previous month is exact, with its real categories', () => {
  setWorld({ saved: { [OCT]: oct, [SEP]: oct } });
  const r = spendFor(OCT, { 'tea shop': 'Eating out' }, { ask: true, field: 'share' });
  assert.strictEqual(r.exact, true);
  same(r.sum.categories.map(c => c.cat), ['Other']);   // (categoryFor is a stand-in here: the point is the figures are the month's own)
});
test('the month on screen ignores a Year summary: its live figures win', () => {
  setWorld({ saved: { [OCT]: oct }, year: [yearOf(NOV, 1)] });
  assert.strictEqual(spendFor(NOV, {}, { totalsOnly: true }).sum.charged, 20);
});
test('the oldest month, with no month before it, is exact on its own', () => {
  setWorld({ saved: { [SEP]: oct } });
  assert.strictEqual(spendFor(SEP, {}).exact, true);
});
test('a month with no figures at all gives nothing (and is asked for)', () => {
  setWorld({});
  assert.strictEqual(spendFor(OCT, {}, { ask: true }), null);
  same(world.asked, [OCT]);
});

sandbox.setMonths([]); world.setLive('M1', {});   // the page as the next tests expect it

// ---- SPEND_SKIP (X4): the sheet's card payment rows are skipped, a spend that says "payment" is not ----
['Payment', 'Amex payment', 'Barclays CC Payment', 'Amex CC Payment', 'cc payment', 'balance', 'start', 'bank correction'].forEach(w =>
  test(`"${w}" is not a spend`, () => assert.ok(SPEND_SKIP.test(w.toLowerCase()))));
['holiday payment', 'parking payment', 'payment plan', 'tesco'].forEach(w =>
  test(`"${w}" is a spend`, () => assert.ok(!SPEND_SKIP.test(w))));

// ---- sharesOf (X2): a row Start New Month carried over is not a stray share ----
test('a carried-over owed row ("kim Tesco", timed, no spend beside it) does not lock a new "Tesco" spend', () => {
  const st = shareMonth([['checking', 14, 'kim Tesco', 18, 900, true], ['amex', 10, 'Tesco', -20, 2000]]);
  assert.strictEqual(kindOf(st, ['amex', 10, 'Tesco', -20, 2000]), '100_me');
});
test('the same row once paid back still does not lock a spend with a time of its own', () => {
  const st = shareMonth([['checking', 14, 'kim Tesco', 18, 900, false], ['amex', 10, 'Tesco', -20, 2000]]);
  assert.strictEqual(kindOf(st, ['amex', 10, 'Tesco', -20, 2000]), '100_me');
});
test('a spend typed in the sheet (no time) beside a timed orphan share is still "unknown"', () => {
  const st = shareMonth([['checking', 14, 'kim Tesco', 18, 900, true], ['amex', 10, 'Tesco', -20, 0]]);
  assert.strictEqual(kindOf(st, ['amex', 10, 'Tesco', -20, 0]), 'unknown');
});

// Months made before 2026-12-21 hold their carried rows 1 ms apart, the gaps a spend's shares have.
test('carried-over rows stamped 1 ms apart are not the shares of the newest one', () => {
  // The newest owed to you, or owed by you; with one of the two rows just under it (8, 7) since deleted; or moved to a card (a move keeps its time).
  [[12], [-12], [12, 8], [-12, 8], [12, 7], [-12, 0, 'amex']].forEach(([amount, gone, acct = 'checking']) => {
    const rows = [['checking', 5, 'savings Bus', 8, 900, true], ['checking', 6, 'kim Lunch', 15, 901, true], ['checking', 7, 'ann Tea', 5, 902, true], ['checking', 8, 'lee Gig', 22, 903, true], [acct, 9, 'zoe Cinema', amount, 904, false]];
    const r = sharesOf(shareMonth(rows.filter(x => x[1] !== gone)), itemOf(rows[4]));
    assert.strictEqual(r.olds.map(o => o.desc).join(), '', acct + ' ' + amount + (gone ? ', row ' + gone + ' deleted' : ''));
    assert.strictEqual(r.kind, '100_me');
  });
});

test('a spend turned into money in after a payback keeps its settled share (so Delete still asks)', () => {
  const r = sharesOf(shareMonth([['amex', 9, 'Pizza night', 36, 5000], ['checking', 14, 'kim Pizza night', 18, 4997, false]]), itemOf(['amex', 9, 'Pizza night', 36, 5000]));
  assert.strictEqual(r.olds.length, 1);
  assert.strictEqual(r.locked, true);
});

// ---- isShareOfRefund: which minus rows are a refund's share passed on (Owed > Paid back) ----
const refundMonth = rows => shareMonth(rows).checking.concat(shareMonth(rows).amex).map(r => ({ ...r }));
test('"kim Tesco -10" beside a "Tesco +20" refund is a share of it; "savings Tesco -10" too', () => {
  const spends = refundMonth([['amex', 9, 'Tesco', 20], ['checking', 14, 'kim Tesco', -10], ['checking', 15, 'savings Tesco', -10]]);
  assert.strictEqual(isShareOfRefund(spends, spends.find(r => r.row === 14)), true);
  assert.strictEqual(isShareOfRefund(spends, spends.find(r => r.row === 15)), true);
});
test('an ordinary spend that starts with a name ("jo Malone -30"), and the months own savings rows, are not', () => {
  const spends = refundMonth([['amex', 9, 'Tesco', 20], ['checking', 14, 'jo Malone', -30], ['checking', 15, 'Savings', -500], ['checking', 16, 'jon to savings', -500]]);
  [14, 15, 16].forEach(n => assert.strictEqual(isShareOfRefund(spends, spends.find(r => r.row === n)), false, 'row ' + n));
});
test('a share is found by its time too: stamped just under a money-in spend', () => {
  const spends = refundMonth([['amex', 9, 'Renamed', 20, 5000], ['checking', 14, 'kim Whatever', -10, 4997]]);
  assert.strictEqual(isShareOfRefund(spends, spends.find(r => r.row === 14)), true);
  // as the Owed list passes it: the row as the sheet gave it, with no account on it
  const { acct, ...asListed } = spends.find(r => r.row === 14);
  assert.strictEqual(isShareOfRefund(spends, asListed), true);
});

// ---- isStartRow / isPayRow: the sheet's fixed rows, whatever the case or spacing ----
test('isStartRow and isPayRow match only their own word', () => {
  const { isStartRow, isPayRow } = sandbox.api;
  assert.ok(isStartRow({ desc: 'start' }) && isStartRow({ desc: ' Start ' }) && isStartRow({ desc: 'START' }));
  assert.ok(isPayRow({ desc: 'paycheck' }) && isPayRow({ desc: ' PayCheck ' }));
  assert.ok(!isStartRow({ desc: 'paycheck' }) && !isPayRow({ desc: 'start' }));
  assert.ok(!isStartRow({ desc: 'starting' }) && !isPayRow({ desc: 'paycheck bonus' }) && !isStartRow({ desc: '' }) && !isStartRow({}));
});

// ---- SPEND_SKIP through spendKey: odd spacing and capitals ----
test('"  Amex   CC Payment " and "Credit Card Payment" are skipped; "Gym payment" is a spend', () => {
  assert.ok(SPEND_SKIP.test(spendKey('  Amex   CC Payment ')));
  assert.ok(SPEND_SKIP.test(spendKey('Card payment')) && SPEND_SKIP.test(spendKey('Credit card payment')));
  assert.ok(!SPEND_SKIP.test(spendKey('Gym payment')));
});

// ---- dayLabel: the faint day under a spend's name in Activity ----
// "now" is Thursday 3 December 2026, 15:30 in this machine's own time (the function works in the device's time).
const NOW = new Date(2026, 11, 3, 15, 30);
const at = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
test('a spend saved today reads "Today", whatever the hour, and one from just after midnight too', () => {
  assert.strictEqual(dayLabel(at(2026, 12, 3, 0, 5), NOW), 'Today');
  assert.strictEqual(dayLabel(at(2026, 12, 3, 15, 29), NOW), 'Today');
});
test('the day before reads "Yesterday", even 23:59 against a 00:01 clock', () => {
  assert.strictEqual(dayLabel(at(2026, 12, 2, 23, 59), NOW), 'Yesterday');
  assert.strictEqual(dayLabel(at(2026, 12, 2, 0, 1), new Date(2026, 11, 3, 0, 1)), 'Yesterday');
});
test('older days read like "Wed 2 Dec": three-letter weekday, day without a leading 0, three-letter month', () => {
  assert.strictEqual(dayLabel(at(2026, 12, 1), NOW), 'Tue 1 Dec');
  assert.strictEqual(dayLabel(at(2026, 11, 20), NOW), 'Fri 20 Nov');
});
test('September is "Sep", never "Sept"', () => assert.strictEqual(dayLabel(at(2026, 9, 9), NOW), 'Wed 9 Sep'));
test('a day in an earlier year says the year; this year does not', () => {
  assert.strictEqual(dayLabel(at(2025, 12, 30), NOW), 'Tue 30 Dec 2025');
  assert.strictEqual(dayLabel(at(2026, 1, 1), NOW), 'Thu 1 Jan');
  assert.strictEqual(dayLabel(at(2025, 12, 3), NOW), 'Wed 3 Dec 2025', 'a year ago to the day is not "this year"');
});
test('across New Year: 31 Dec is "Yesterday" on 1 Jan', () => assert.strictEqual(dayLabel(at(2026, 12, 31), new Date(2027, 0, 1, 9, 0)), 'Yesterday'));
test('the very edge of midnight: 23:59 on 2 Dec seen at 00:01 on 3 Dec is "Yesterday"', () => assert.strictEqual(dayLabel(at(2026, 12, 2, 23, 59), new Date(2026, 11, 3, 0, 1)), 'Yesterday'));
test('no usable save time shows no day: nothing is made up', () => {
  for (const v of [0, null, undefined, NaN, '', ' ', true, false, -5000, 1e20, Infinity, {}, [], '12abc', '-5', '1.5']) assert.strictEqual(dayLabel(v, NOW), '', String(v));
});
test('a save time that arrives as a string of digits (milliseconds) is read', () => {
  assert.strictEqual(dayLabel(String(at(2026, 12, 2)), NOW), 'Yesterday');
  assert.ok(/^(Tue|Wed) 1[45] Nov 2023$/.test(dayLabel('1700000000000', NOW)), dayLabel('1700000000000', NOW));
});

// ---- net.js: a failed Year read (F10), and a sign-in failure on a save (F5) ----
test('a failed getYearSummaries is a read: "reach", never "refused" (turned down the last change)', () => {
  assert.strictEqual(syncFailure('getYearSummaries', { code: 'ERROR' }), 'reach');
  assert.strictEqual(syncFailure('addSpend', { code: 'ERROR' }), 'refused');
});
test('a save that failed on sign-in neither refreshes nor toasts (the lock screen has its message)', () => {
  stubs.toasts.length = 0; stubs.refreshes = 0;
  handleSaveError('the spend', { needsSignIn: true });
  assert.deepStrictEqual([stubs.toasts.length, stubs.refreshes], [0, 0]);
  handleSaveError('the spend', { code: 'ERROR' });
  assert.deepStrictEqual([stubs.toasts.length, stubs.refreshes], [1, 1]);
});
test('a save that may have been sent and got no usable reply says it may still have saved, refreshes now and once more later; a refusal says it did not', () => {
  stubs.toasts.length = 0; stubs.kinds.length = 0; stubs.refreshes = 0; stubs.laterRefreshes.length = 0;
  handleSaveError('the bill', { network: true, timedOut: true, unsure: true });
  assert.deepStrictEqual(stubs.toasts, ['No reply from your sheet, so the bill may still have saved. Showing the latest.']);
  assert.deepStrictEqual(stubs.kinds, ['info'], 'may still have saved is a note, not a failure');
  assert.strictEqual(stubs.refreshes, 1);
  assert.deepStrictEqual(stubs.laterRefreshes.map(x => x.ms), [sandbox.api.LATE_LANDING_MS]);
  stubs.laterRefreshes[0].fn();
  assert.strictEqual(stubs.refreshes, 2, 'the later refresh');
  stubs.toasts.length = 0; stubs.kinds.length = 0; stubs.laterRefreshes.length = 0;
  handleSaveError('the bill', { code: 'ERROR' });
  assert.deepStrictEqual([stubs.toasts, stubs.kinds, stubs.laterRefreshes.length], [["Couldn't save the bill. Refreshing from your sheet."], ['error'], 0]);
});
test('a plain failure to connect (nothing was sent) says it could not save, with no late read', () => {
  stubs.toasts.length = 0; stubs.refreshes = 0; stubs.laterRefreshes.length = 0;
  handleSaveError('the bill', { network: true, timedOut: false });
  assert.deepStrictEqual([stubs.toasts, stubs.refreshes, stubs.laterRefreshes.length], [["Couldn't save the bill. Refreshing from your sheet."], 1, 0]);
});
test('the late read is for the own month of the save, only if it is still on screen, and a newer failure replaces a waiting one', () => {
  stubs.refreshes = 0; stubs.laterRefreshes.length = 0;
  const lost = { network: true, timedOut: true };
  handleSaveError('the bill', lost, 'M1');
  handleSaveError('the bill', lost, 'M2');
  assert.deepStrictEqual(stubs.laterRefreshes.map(t => t.cleared), [true, false], 'the first timer is replaced');
  stubs.refreshes = 0;
  stubs.laterRefreshes[1].fn();   // M2 is not on screen (M1 is)
  assert.strictEqual(stubs.refreshes, 0, 'read a month that is not on screen');
  handleSaveError('the bill', lost, 'M1');
  stubs.refreshes = 0;
  stubs.laterRefreshes[2].fn();
  assert.strictEqual(stubs.refreshes, 1);
});

// ---- postResendingToServer: a read with no reply in time is sent once more (a stuck request at Google, 2026-11-20) ----
// Runs the real function against a stand-in postToServer that plays back the given outcomes in turn, on a pretend
// clock: a try that got no reply in time uses up its whole time limit, plus `lateMs` if its limit ran out late (a
// negative lateMs: the phone's clock was put back meanwhile).
// A pretend clock for the sandbox: `Date` to hand it, `at(ms)` / `advance(ms)` to move it.
function fakeClock() {
  const c = { now: 1e6 };
  return { Date: { now: () => c.now }, at: ms => { c.now = 1e6 + ms; }, advance: ms => { c.now += ms; } };
}
function readWith(outcomes) {
  const tries = [];
  const clock = fakeClock();
  const box = { tries, outcomes: outcomes.slice(), Date: clock.Date, advance: clock.advance };
  vm.createContext(box);
  vm.runInContext(['REQUEST_TIMEOUT_MS', 'READ_FIRST_TRY_MS', 'postResendingToServer'].map(appPart).join('\n') + `
    async function postToServer(body, opts) {
      tries.push({ body, timeoutMs: opts && opts.timeoutMs });
      const { result, lateMs } = outcomes.shift();
      if (Object.prototype.toString.call(result) === '[object Error]') {   // made outside this sandbox
        if (result.timedOut) advance(opts.timeoutMs + (lateMs || 0));
        throw result;
      }
      return result;
    }
    this.run = (body, info) => postResendingToServer(body, info);
    this.limits = { first: READ_FIRST_TRY_MS, all: REQUEST_TIMEOUT_MS };`, box);
  return { run: box.run, tries, limits: box.limits };
}
const noReplyInTime = (afterSleep, lateMs) => ({ lateMs, result: Object.assign(new Error('The server took too long to respond.'), { network: true, timedOut: true, afterSleep: !!afterSleep }) });
const reply = { ok: true, data: { activeMonth: 'X' } };
const answered = { result: reply };
const body = { action: 'getCachedSheetState', payload: { sheetName: 'X' } };
// ---- money formatting: one shared Intl.NumberFormat gives exactly what toLocaleString gave ----
const oldGBP = val => { const n = Number(val || 0); return (n < 0 ? '−' : '') + '£' + Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const oldGBP0 = n => { const v = Math.round(n); return (v < 0 ? '−' : '') + '£' + Math.abs(v).toLocaleString('en-GB'); };
const oldWhole = v => (Math.round(v) + 0).toLocaleString('en-GB');   // (+ 0: a few pence out is "0", never "-0")
// The whole-pound figure yearTableHtml shows for a category in one month: its own table cell, read back from the real function.
const newWhole = v => {
  const html = yearTableHtml([{ month: 'X', saved: 1, cats: { Food: v }, summary: { share: 1, charged: 1, paidBack: 1, savedMine: 1, savedTotal: 1, left: 1 } }], [{ c: 'Food', v: 1 }], true);
  return /^<td[^>]*>([^<]*)</.exec(html.split('Food</td>')[1])[1];
};
const moneyValues = [0, -0, 0.004, 0.005, -0.005, 0.015, 1.005, 2.675, 1.255, 12.5, -12.5, 0.1 + 0.2, 999.995, 1000, 1234.5, -1234.567, 999999.994, 1234567.891, -98765432.1, 1e15, 1e21, -1e21,
  NaN, Infinity, -Infinity, null, undefined, '', '12.345', '-7', 'abc', true, false, [], [5]];
for (let i = 0; i < 4000; i++) moneyValues.push(Math.round((Math.random() - 0.5) * 2e7) / 100, (Math.random() - 0.5) * 1e4, (Math.random() - 0.5) * 20 + 0.005);
test('fmtGBP, fmtGBP0 and the year table give exactly what toLocaleString gave', () => {
  moneyValues.forEach(v => {
    assert.strictEqual(fmtGBP(v), oldGBP(v), 'fmtGBP ' + String(v));
    assert.strictEqual(fmtGBP0(v), oldGBP0(v), 'fmtGBP0 ' + String(v));
    if (typeof v === 'number' && Number.isFinite(v) && v !== 0 && Math.abs(v) < 1e15) assert.strictEqual(newWhole(v), oldWhole(v), 'whole ' + String(v));
  });
});
test('money keeps its look: real minus sign, pence, thousands commas, no minus on zero', () => {
  assert.strictEqual(fmtGBP(-1234.5), '−£1,234.50');
  assert.strictEqual(fmtGBP(0), '£0.00');
  assert.strictEqual(fmtGBP(-0), '£0.00');
  assert.strictEqual(fmtGBP0(-0.4), '£0');
  assert.strictEqual(fmtGBP0(-1234567), '−£1,234,567');
});

// ---- addBudgetOptimistic: a new bill's stand-in row is the first free bill row (4-32 and 40-80; 33-39 are not bill rows) ----
const placeholderRow = used => { vm.runInContext('state = { budgets: ' + JSON.stringify(used.map(row => ({ row }))) + ' }', sandbox); return addBudgetOptimistic('New bill', -5, false).row; };
const rowsFrom = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
test('a new bill goes in the first free row', () => {
  assert.strictEqual(placeholderRow([]), 4);
  assert.strictEqual(placeholderRow([4, 5, 7]), 6);
  assert.strictEqual(placeholderRow(rowsFrom(4, 31)), 32, 'row 32 is a bill row');
});
test('rows 33-39 are skipped, and the next block starts at 40', () => {
  assert.strictEqual(placeholderRow(rowsFrom(4, 32)), 40);
  assert.strictEqual(placeholderRow(rowsFrom(4, 32).concat([40, 41])), 42);
});

// ---- waitForOnlineOr: an abort rejects (it used to resolve, so a cancelled retry still sent its request) ----
const waitTests = (async () => {
  await test('waitForOnlineOr resolves when its time is up, or the phone comes back online', async () => {
    stubs.laterRefreshes.length = 0;
    const p = waitForOnlineOr(5000);
    stubs.laterRefreshes[0].fn();
    await p;
    assert.strictEqual(sandbox.window.listeners.length, 0, 'no listener is left behind');
    const q = waitForOnlineOr(5000);
    sandbox.window.fire('online');
    await q;
    assert.ok(stubs.laterRefreshes[1].cleared, 'the timer is cleared once online');
    assert.strictEqual(sandbox.window.listeners.length, 0, 'no listener is left behind');
  });
  await test('waitForOnlineOr rejects with AbortError when the signal aborts, and tidies up', async () => {
    const ac = new AbortController();
    const p = waitForOnlineOr(5000, ac.signal);
    ac.abort();
    await assert.rejects(p, e => e.name === 'AbortError');
    assert.strictEqual(sandbox.window.listeners.length, 0);
    assert.ok(stubs.laterRefreshes[stubs.laterRefreshes.length - 1].cleared, 'the timer is cleared on abort');
    await assert.rejects(waitForOnlineOr(5000, AbortSignal.abort()), e => e.name === 'AbortError');
    assert.strictEqual(sandbox.window.listeners.length, 0);
    assert.ok(stubs.laterRefreshes[stubs.laterRefreshes.length - 1].cleared, 'the timer is cleared when already aborted');
  });
  await test('after an abort, coming online later changes nothing', async () => {
    const ac = new AbortController();
    const p = waitForOnlineOr(5000, ac.signal);
    ac.abort();
    await assert.rejects(p);
    sandbox.window.fire('online');   // nothing listens, nothing throws
  });
})();

// ---- Batch 2 model: part-paid markers, the Owed model, lump payments, refunds left ----
const markerCases = { 'kim Waitrose (paid 10.50)': ['kim Waitrose', 10.5], 'kim Waitrose (PAID £20)': ['kim Waitrose', 20], 'kim Waitrose (paid .5)': ['kim Waitrose', 0.5],
  'kim Waitrose  (paid £ 3.2) ': ['kim Waitrose', 3.2], 'kim Waitrose': ['kim Waitrose', 0], 'kim (paid 5) Waitrose': ['kim (paid 5) Waitrose', 0], 'kim Waitrose (paid 1.234)': ['kim Waitrose (paid 1.234)', 0], '': ['', 0] };
Object.keys(markerCases).forEach(d => test(`partPaid("${d}")`, () => same(partPaid(d), { base: markerCases[d][0], paid: markerCases[d][1] })));
// The same table the backend's partPaid_ and the test page's copy are checked against (tests/private/mock-behaviour.test.js): the three must agree.
require('./lib/marker-cases').forEach(([input, words, paid]) => test(`partPaid agrees with the backend on "${input}"`, () => same(partPaid(input), { base: words, paid })));
test('activityPaidNote: a part-paid share shows its words without the marker and what was paid (never more than the share)', () => {
  same(activityPaidNote({ acct: 'checking', need: true, amount: 24, desc: 'amelia Tesco big shop (paid 10.00)' }), { base: 'amelia Tesco big shop', paid: 10 });
  same(activityPaidNote({ acct: 'checking', need: true, amount: 24, desc: 'amelia Tesco (paid 30)' }), { base: 'amelia Tesco', paid: 24 });
  same(activityPaidNote({ acct: 'checking', need: true, amount: 12.5, desc: 'amelia Takeaway' }), { base: 'amelia Takeaway', paid: 0 });
});
test('activityPaidNote: anything but an owed share on Nationwide keeps its words as saved', () => {
  [{ acct: 'checking', need: false, amount: 24, desc: 'amelia Tesco (paid 10)' },
   { acct: 'checking', need: true, amount: -24, desc: 'kim Lunch (paid 10)' },
   { acct: 'amex', need: true, amount: 24, desc: 'Tesco (paid 10)' },
   { acct: 'marcus', need: false, amount: 5, desc: 'Pot (paid 5)' }].forEach(r => same(activityPaidNote(r), { base: r.desc, paid: 0 }));
});
test('owedPerson ignores a marker', () => same(owedPerson('kim Waitrose (paid 10.50)'), { key: 'kim', name: 'Kim', what: 'Waitrose' }));
const owedMonth = rows => shareMonth(rows.map(r => ['checking', ...r]));
// the spec's example: Cinema 12.50 (oldest), Waitrose 32.30, Taxi 2.50 (newest), and a refund share -3.00 that you owe back
const kimRows = [[10, 'kim Cinema', 12.5, 1000, true], [11, 'kim Waitrose', 32.3, 2000, true], [12, 'kim Taxi', 2.5, 3000, true], [13, 'kim Refund Waitrose', -3, 2500, true]];
test('owedLines: one person, lines, net', () => {
  const [g] = owedLines(owedMonth(kimRows));
  assert.strictEqual(g.key, 'kim'); assert.strictEqual(g.name, 'Kim');
  assert.strictEqual(g.toYou, 47.3); assert.strictEqual(g.youOwe, 3); assert.strictEqual(g.net, 44.3); assert.strictEqual(g.side, 'owed');
  same(g.lines.map(l => [l.row, l.what, l.kind, l.owed]), [[10, 'Cinema', 'share', 12.5], [11, 'Waitrose', 'share', 32.3], [12, 'Taxi', 'share', 2.5], [13, 'Refund Waitrose', 'refund', -3]]);
});
test('owedLines: a marker row owes what is left, with paid and the words without the marker', () => {
  const [g] = owedLines(owedMonth([[10, 'kim Waitrose (paid 20.00)', 32.3, 2000, true]]));
  same(g.lines.map(l => [l.what, l.paid, l.owed, l.amount]), [['Waitrose', 20, 12.3, 32.3]]);
});
test('owedLines: settled, start and paycheck rows and other people are handled', () => {
  const gs = owedLines(owedMonth([[10, 'kim Cinema', 12.5, 1000, false], [11, 'lee Taxi', 5, 0, true], [12, 'kim Taxi', 2, 0, true], [13, 'Start', 100, 0, true], [14, 'Paycheck', 1000, 0, true], [15, 'lee Dinner', -9, 0, true]]));
  same(gs.map(g => [g.key, g.net, g.side]), [['kim', 2, 'owed'], ['lee', -4, 'owe']]);
  same(gs.map(g => g.lines.map(l => l.kind)), [['typed'], ['typed', 'iowe']]);
  same(owedTotals(gs), { toYou: 2, youOwe: 4 });
});
test('owedLines: extra and less lines are kinds; net under half a penny is square', () => {
  const [g] = owedLines(owedMonth([[10, 'kim Waitrose extra', 2.5, 5000, true], [11, 'kim Waitrose less', -2.5, 5100, true]]));
  same(g.lines.map(l => l.kind), ['extra', 'less']); assert.strictEqual(g.net, 0); assert.strictEqual(g.side, 'square');
});
const kimLines = () => owedLines(owedMonth(kimRows))[0].lines;
test('planPayment: pays 20 -> minus ticked, oldest 12.50 ticked, Waitrose marker 10.50', () => {
  const p = planPayment(kimLines(), 20, 'Kim');
  assert.strictEqual(p.ok, true);
  same(p.rows.map(r => [r.row, r.set]), [[13, { need: false, paid: 0 }], [10, { need: false, paid: 0 }], [11, { need: true, paid: 10.5 }]]);
  same(p.rows[2].expect, { desc: 'kim Waitrose', amount: 32.3, need: true });
  same(p.preview.map(x => [x.row, x.state, x.left]), [[13, 'cleared', 0], [10, 'cleared', 0], [11, 'part', 21.8], [12, 'untouched', 2.5]]);
});
test('planPayment: paying a part-paid line again adds to what is paid', () => {
  const lines = owedLines(owedMonth([[11, 'kim Waitrose (paid 10.50)', 32.3, 2000, true]]))[0].lines;
  same(planPayment(lines, 5).rows.map(r => r.set), [{ need: true, paid: 15.5 }]);
  same(planPayment(lines, 21.8).rows.map(r => r.set), [{ need: false, paid: 0 }]);
});
test('planPayment: paying everything ticks everything', () => {
  const p = planPayment(kimLines(), 44.3);
  assert.ok(p.ok && p.rows.length === 4 && p.rows.every(r => r.set.need === false));
});
test('planPayment: untimed rows come after timed ones, by row', () => {
  const lines = owedLines(owedMonth([[20, 'kim Typed b', 5, 0, true], [18, 'kim Typed a', 5, 0, true], [30, 'kim Timed', 5, 9000, true]]))[0].lines;
  same(planPayment(lines, 12).rows.map(r => [r.row, r.set.need, r.set.paid]), [[30, false, 0], [18, false, 0], [20, true, 2]]);
});
test('planPayment: more than the net, zero, negative and junk are refused', () => {
  const p = planPayment(kimLines(), 44.31, 'Kim');
  assert.ok(!p.ok && p.error === 'over' && p.rows.length === 0 && /Kim owes £44\.30, so £44\.31 is more than that\./.test(p.message), p.message);
  ['0', 0, -5, NaN, undefined].forEach(a => assert.strictEqual(planPayment(kimLines(), a).error, 'amount'));
  assert.strictEqual(planPayment([], 1).error, 'over');
});
test('planPayment: pence add up exactly (0.1 + 0.2 style sums)', () => {
  const lines = owedLines(owedMonth([[1, 'kim A', 0.1, 1, true], [2, 'kim B', 0.2, 2, true]]))[0].lines;
  const p = planPayment(lines, 0.3); assert.ok(p.ok && p.rows.every(r => !r.set.need));
});
const refundCard = [['amex', 12, 'Waitrose', -74.6, 5000], ['amex', 13, 'Refund Waitrose', 6, 6000], ['amex', 14, 'refund  waitrose', 4.1, 7000], ['amex', 15, 'Refund Waitrose', -1, 0], ['barclays', 3, 'Refund Waitrose', 50, 0], ['amex', 16, 'Refund Waitrose pie', 9, 0]];
test('refundLeft: several refunds, typed ones too, on any card (a refund can be put on another card)', () => {
  const r = refundLeft(shareMonth(refundCard), { acct: 'amex', desc: 'Waitrose', amount: -74.6 });
  assert.strictEqual(r.total, 74.6); assert.strictEqual(r.refunded, 60.1); assert.strictEqual(r.left, 14.5); assert.strictEqual(r.rows.length, 3);
});
test('refundLeft: never below 0, none for money in, nothing refunded', () => {
  assert.strictEqual(refundLeft(shareMonth([['amex', 12, 'Waitrose', -5, 5000]].concat(refundCard.slice(1))), { acct: 'amex', desc: 'Waitrose', amount: -5 }).left, 0);
  assert.strictEqual(refundLeft(shareMonth(refundCard), { acct: 'amex', desc: 'Waitrose', amount: 5 }).left, 0);
  assert.strictEqual(refundLeft(shareMonth([]), { acct: 'amex', desc: 'Tesco', amount: -20 }).left, 20);
});
test('refundLeft: a refund saving on screen and its queued copy count once; a different queued one counts too', () => {
  const st = shareMonth([['amex', 1, 'Tesco', -50, 5000]]);
  st.amex.unshift({ row: 99, acct: 'amex', desc: 'Refund Tesco', amount: 20, pending: true, clientId: 'b' });
  assert.strictEqual(refundLeft(st, { acct: 'amex', desc: 'Tesco', amount: -50 }, [{ clientId: 'b', amount: 20 }]).refunded, 20, 'the same refund twice');
  assert.strictEqual(refundLeft(st, { acct: 'amex', desc: 'Tesco', amount: -50 }, [{ clientId: 'a', amount: 20 }]).refunded, 40, 'A queued, B saving: both count');
  assert.strictEqual(refundLeft(st, { acct: 'amex', desc: 'Tesco', amount: -50 }, [{ clientId: 'a', amount: 20 }, { clientId: 'b', amount: 20 }]).left, 10);
  assert.strictEqual(refundLeft(st, { acct: 'amex', desc: 'Tesco', amount: -50 }).refunded, 20, 'nothing queued');
});
test('refundLeft: a second spend with the same words on another card is not used up by the first one\'s refund', () => {
  const rows = [['amex', 1, 'Amazon', -50, 5000], ['barclays', 2, 'Amazon', -30, 5100], ['amex', 3, 'Refund Amazon', 50, 6000]];
  assert.strictEqual(refundLeft(shareMonth(rows), { acct: 'barclays', desc: 'Amazon', amount: -30 }).left, 30);
  assert.strictEqual(refundLeft(shareMonth(rows), { acct: 'amex', desc: 'Amazon', amount: -50 }).left, 30, 'the refund names no card, so the other spend is what is left');
  assert.strictEqual(refundLeft(shareMonth(rows.concat([['barclays', 4, 'Refund Amazon', 30, 6100]])), { acct: 'barclays', desc: 'Amazon', amount: -30 }).left, 0);
});
test('refundLeft: a refund still saving (pending) counts, so a second one cannot be sent meanwhile (F3)', () => {
  const st = shareMonth([['amex', 1, 'Amazon', -50, 5000]]);
  st.amex.unshift({ acct: 'amex', row: 99, desc: 'Refund Amazon', amount: 50, pending: true, need: false, clientTs: 6000 });
  assert.strictEqual(refundLeft(st, { acct: 'amex', desc: 'Amazon', amount: -50 }).left, 0);
  assert.strictEqual(refundLeft(st, { acct: 'amex', desc: 'Amazon', amount: -50 }).refunded, 50);
});
test('R5: refunds waiting in the queue count too, and not twice with the same one still saving on screen', () => {
  const st = shareMonth([['amex', 1, 'Amazon', -50, 5000]]);
  const left = (s, q) => refundLeft(s, { acct: 'amex', desc: 'Amazon', amount: -50 }, q).left;
  assert.strictEqual(left(st, [{ clientId: 'x', amount: 50 }]), 0);
  assert.strictEqual(left(st, [{ clientId: 'x', amount: 20 }]), 30);
  st.amex.unshift({ acct: 'amex', row: 99, desc: 'Refund Amazon', amount: 20, pending: true, need: false, clientTs: 6000, clientId: 'x' });
  assert.strictEqual(left(st, [{ clientId: 'x', amount: 20 }]), 30, 'the pending row and its queued copy are one refund');
});
const waitrose = ['amex', 12, 'Waitrose', -74.6, 5000];
test('sharesOf: an extra / less line (stamped later, or typed) is never a second share', () => {
  const base = [waitrose, ['checking', 41, 'kim Waitrose', 32.3, 4997, true]];
  [['checking', 42, 'kim Waitrose extra', 2.5, 5100, true], ['checking', 43, 'kim Waitrose less', -2, 6000, true], ['checking', 44, 'kim Waitrose extra', 2.5, 0, true]]
    .forEach(extra => { const r = sharesOf(shareMonth(base.concat([extra])), itemOf(waitrose)); assert.strictEqual(r.kind, 'custom'); assert.strictEqual(r.entries.length, 1, extra.join()); assert.strictEqual(r.entries[0].amount, 32.3); });
});
// A spend renamed after its share was locked (paid back): the share keeps "kim Tesco Extra" under the spend, now "Tesco". The row carries
// the spend's own time, so it is the share whatever it says; only a row found by its words must have exactly the spend's words.
test('sharesOf: a time-linked share whose words end in "Extra" is still found when the spend is renamed (not taken for an extra line)', () => {
  const tesco = ['amex', 12, 'Tesco', -40, 5000];
  const r = sharesOf(shareMonth([tesco, ['checking', 41, 'kim Tesco Extra', 15, 4997, false]]), itemOf(tesco));
  assert.ok(r && !r.unknown && r.entries.length === 1, JSON.stringify(r)); assert.strictEqual(r.entries[0].person, 'kim'); assert.strictEqual(r.entries[0].amount, 15); assert.strictEqual(r.locked, true);
  const untimed = tesco.slice(0, 4), typed = sharesOf(shareMonth([untimed, ['checking', 41, 'kim Tesco extra', 15, 0, true]]), itemOf(untimed));
  assert.strictEqual(typed.entries.length, 0, 'a typed "extra" row is not the share of "Tesco"');
});
// "Just <name>'s" refund: the most is her own share of this spend (the row stamped with it, passed in), with her extra, less and refund lines of it,
// and never another row that only has the same words.
test('personShareOfSpend: her linked share + extra - less - earlier refunds; a same-worded share elsewhere is not added', () => {
  const rows = shareMonth([['checking', 41, 'kim Tesco', 15, 4997, false], ['checking', 42, 'kim Tesco', 5, 0, true], ['checking', 43, 'kim Tesco extra', 2.5, 6000, true], ['checking', 44, 'kim Tesco less', -1, 6100, true],
    ['checking', 45, 'kim Refund Tesco', -4, 6200, true], ['checking', 46, 'lee Tesco extra', 9, 6300, true], ['checking', 47, 'kim Tesco extra pie', 7, 0, true]]);
  assert.strictEqual(personShareOfSpend(rows, 'kim', 15, 'Tesco'), 12.5);
  assert.strictEqual(personShareOfSpend(rows, 'lee', 10, 'Tesco'), 19);
  assert.strictEqual(personShareOfSpend(shareMonth([]), 'kim', 5, 'Tesco'), 5);
  assert.strictEqual(personShareOfSpend(shareMonth([['checking', 44, 'kim Tesco less', -9, 6100, true]]), 'kim', 5, 'Tesco'), 0, 'never below 0');
});
// Two spends, "Tesco" and "Tesco Extra", both split with Kim: the share of the second is not an extra line of the first.
const twoTescos = [['amex', 1, 'Tesco', -40, 5000], ['checking', 41, 'kim Tesco', 20, 4997, true], ['amex', 2, 'Tesco Extra', -80, 6000], ['checking', 42, 'kim Tesco Extra', 40, 5997, true],
  ['checking', 43, 'lee Tesco Extra', 8, 0, true], ['checking', 44, 'kim Tesco extra', 2, 9000, true]];
test('a share of another spend called "<shop> Extra" is not an extra line of "<shop>" (by its time, or by its words when it has none)', () => {
  const st = shareMonth(twoTescos), kindOf = n => spendLineKindOf(st, st.checking.find(r => r.row === n), 'Tesco');
  assert.strictEqual(kindOf(42), null, 'timed share of "Tesco Extra"');
  assert.strictEqual(kindOf(43), null, 'untimed share of "Tesco Extra" (a spend with those words exists)');
  assert.strictEqual(kindOf(44), 'extra', 'a real extra line (stamped later)');
  assert.strictEqual(kindOf(41), 'share');
  assert.strictEqual(personShareOfSpend(st, 'kim', 20, 'Tesco'), 22, 'Kim: her 20 + the 2 extra, not the 40 of the other spend');
  assert.strictEqual(personShareOfSpend(st, 'lee', 5, 'Tesco'), 5);
  const solo = shareMonth([['checking', 43, 'lee Tesco Extra', 8, 0, true]]);
  assert.strictEqual(spendLineKindOf(solo, solo.checking[0], 'Tesco'), 'extra', 'with no such spend it is still an extra line');
});
test('spendLineKind: whole words only (share, extra, less, refund, or nothing)', () => {
  const cases = [['Tesco', 'Tesco', 'share'], ['tesco  EXTRA', 'Tesco', 'extra'], ['Tesco less', 'Tesco', 'less'], ['Refund Tesco', 'Tesco', 'refund'], ['Tesco (paid 5)', 'Tesco', 'share'],
    ['Tesco Extra', 'Tesco Extra', 'share'], ['Tesco Extra extra', 'Tesco Extra', 'extra'], ['Tesco Express', 'Tesco', null], ['Tesco extra pie', 'Tesco', null], ['Refund Tesco pie', 'Tesco', null], ['Big Tesco', 'Tesco', null]];
  cases.forEach(([what, desc, kind]) => assert.strictEqual(spendLineKind(what, desc), kind, what + ' / ' + desc));
});
test('sharesOf: a marker row is the share, and locks the edit', () => {
  const r = sharesOf(shareMonth([waitrose, ['checking', 41, 'kim Waitrose (paid 20.00)', 32.3, 4997, true]]), itemOf(waitrose));
  assert.strictEqual(r.locked, true); assert.strictEqual(r.entries[0].person, 'kim'); assert.strictEqual(r.entries[0].amount, 32.3);
  const untimed = waitrose.slice(0, 4), typed = sharesOf(shareMonth([untimed, ['checking', 41, 'kim Waitrose (paid 20)', 32.3, 0, true]]), itemOf(untimed));
  assert.strictEqual(typed.locked, true); assert.strictEqual(typed.entries.length, 1);
});
test('sharesOf: unpaid rows still unlocked', () => assert.strictEqual(sharesOf(shareMonth([waitrose, ['checking', 41, 'kim Waitrose', 32.3, 4997, true]]), itemOf(waitrose)).locked, false));
test('sharesOf: a marker row itself has nothing to split', () => assert.strictEqual(sharesOf(shareMonth([waitrose, ['checking', 41, 'kim Waitrose (paid 20)', 32.3, 4997, true]]), { ...itemOf(['checking', 41, 'kim Waitrose (paid 20)', 32.3, 4997]), need: true }), null));
const shopBack = (rows, shops) => JSON.parse(JSON.stringify(paybacksByShop(shareMonth(rows), shops || ['waitrose'], null)));
test('paybacksByShop: a marker row counts its full amount for its spend (by time or by words)', () => {
  same(shopBack([waitrose, ['checking', 41, 'kim Waitrose (paid 20.00)', 32.3, 4997, true]]), { waitrose: 32.3 });
  same(shopBack([['checking', 41, 'kim Waitrose (paid 20.00)', 32.3, 0, true]]), { waitrose: 32.3 });
});
test('paybacksByShop: the share of a card spend really called "Tesco Extra" is counted for it (by words), not for "Tesco"', () => {
  const back = shopBack([['checking', 41, 'kim Tesco Extra', 15, 0, true]], ['tesco', 'tesco extra']);
  assert.strictEqual(back['tesco extra'], 15); assert.strictEqual(back.tesco, undefined, 'counted for "Tesco" too');
  assert.strictEqual(shopBack([['checking', 41, 'kim Tesco extra', 3, 0, true]], ['tesco'])['tesco'], 3);   // with no such spend it is still the extra line of "Tesco"
});
test('paybacksByShop: a shop called "Extra" is not credited with "kim Tesco extra" (the longer shop name wins); a shop called "Tesco Extra" still gets its own share', () => {
  same(shopBack([['checking', 41, 'kim Tesco extra', 3, 0, true]], ['extra', 'tesco']), { tesco: 3 });
  same(shopBack([['checking', 41, 'kim Tesco Extra', 15, 0, true]], ['tesco', 'tesco extra', 'extra']), { 'tesco extra': 15 });
  same(shopBack([['checking', 41, 'kim Tesco less', -2, 0, true]], ['less', 'tesco']), { tesco: -2 });
});
test('paybacksByShop: extra adds, less takes off (by words)', () => {
  same(shopBack([waitrose, ['checking', 41, 'kim Waitrose', 32.3, 4997, true], ['checking', 42, 'kim Waitrose extra', 2.5, 9000, true], ['checking', 43, 'kim Waitrose less', -1, 9100, true]]), { waitrose: 33.8 });
  same(shopBack([['checking', 42, 'kim Waitrose less', -1, 0, true]]), { waitrose: -1 });
});
test('R4: a settled \"kim Food less\" (need false) still takes money off the payback; a Nationwide spend \"The Food Less\" does not', () => {
  same(shopBack([['checking', 41, 'kim Food less', -2, 0, false]], ['food']), { food: -2 });
  same(shopBack([['checking', 41, 'The Food Less', -50, 0, false]], ['food']), {});
});
test('R4: a Nationwide \"Tesco Extra\" spend with its \"kim Tesco Extra\" share is no payback for a card \"Tesco\"', () => {
  same(shopBack([['checking', 50, 'Tesco Extra', -30, 8000], ['checking', 51, 'kim Tesco Extra', 15, 7997, true]], ['tesco']), {});
});
test('paybacksByShop: a carried marker row that grew this month is not counted twice', () => {
  const prev = owedMonth([[41, 'kim Waitrose (paid 5.00)', 32.3, 0, true]]);
  same(JSON.parse(JSON.stringify(paybacksByShop(owedMonth([[7, 'kim Waitrose (paid 20.00)', 32.3, 0, true]]), ['waitrose'], prev))), {});
  same(JSON.parse(JSON.stringify(paybacksByShop(owedMonth([[7, 'kim Waitrose (paid 20.00)', 32.3, 0, true]]), ['waitrose'], null))), { waitrose: 32.3 });
});
// ---- nationwideMoney / openingSavings: a month's money apart from the cards ----
// Rows: [desc, amount, need, save time].
const nwMonth = (checking, more) => Object.assign({ checking: checking.map(([desc, amount, need, clientTs], i) => ({ row: 5 + i, desc, amount, need: !!need, clientTs: clientTs || 0 })), marcus: [], amex: [], barclays: [], budgets: [] }, more);
const TO_SAVINGS = /^me to savings(?=$| )/, MY_SAVINGS = /^my savings(?=$| )/;
const nwMoney = (st, prev, skipped) => { const counted = new Map(); sandbox.api.summariseSpend(st, {}, prev, counted); return JSON.parse(JSON.stringify(nationwideMoney(st, counted, TO_SAVINGS, skipped))); };
test('nationwideMoney: pay, other money in, and what went out; opening balance, card payments, corrections and your own payday savings are left out', () => {
  same(nwMoney(nwMonth([['start', 12.34], ['paycheck', 2000], ['me to savings', -300], ['Mortgage', -900], ['Cashback', 40], ['Amex CC Payment', -500], ['Bank correction', -1.5]])), { pay: 2000, moneyIn: 40, moneyOut: 900 });
});
test('nationwideMoney: what someone pays back for a Nationwide spend comes off it (paid or not, by time or words); yours is what is left', () => {
  same(nwMoney(nwMonth([['Mortgage', -900, false, 9000], ['kim Mortgage', 450, true, 8997], ['Internet', -30], ['lee Internet', 15, false]])), { pay: 0, moneyIn: 0, moneyOut: 465 });
});
test('nationwideMoney: the save time says whose share a row is, whatever the words: people not in the list, paid back since, and a card spend with the same name', () => {
  same(nwMoney(nwMonth([['Holiday', -500, false, 9000], ['zed Holiday', 250, false, 8997]], { amex: [{ row: 5, desc: 'Holiday', amount: -80, clientTs: 20000 }] })), { pay: 0, moneyIn: 0, moneyOut: 250 });
  same(nwMoney(nwMonth([['Win', 100, false, 9000], ['zed Win', -50, false, 8997]])), { pay: 0, moneyIn: 50, moneyOut: 0 });
  same(nwMoney(nwMonth([['Train', -64], ['zed Train', 32]])), { pay: 0, moneyIn: 0, moneyOut: 32 });   // no times: the words
});
test('nationwideMoney: the opening balance and the pay are not money in to pass on ("kim Fresh start" is something you owe); an extra line of a passed-on part is', () => {
  same(nwMoney(nwMonth([['Start', 100], ['paycheck', 2000], ['kim Fresh start', -40, true]])), { pay: 2000, moneyIn: 0, moneyOut: 40 });
  same(nwMoney(nwMonth([['Cashback', 40], ['kim Cashback', -20, true], ['kim Cashback extra', -5, true], ['kim Cashback less', 2, true]])), { pay: 0, moneyIn: 17, moneyOut: 0 });
});
test('nationwideMoney: a payback for a card spend is not money in (it is already off your share), nor is one carried over from last month', () => {
  const st = nwMonth([['kim Tesco', 20, true], ['kim Old shop', 7, true]], { amex: [{ row: 5, desc: 'Tesco', amount: -50, clientTs: 0 }] });
  same(nwMoney(st, nwMonth([['kim Old shop', 7, true]])), { pay: 0, moneyIn: 0, moneyOut: 0 });
});
test('nationwideMoney: a part of money in that you passed on comes off money in, not on to what went out', () => {
  same(nwMoney(nwMonth([['Christmas money', 100], ['kim Christmas money', -50, true]])), { pay: 0, moneyIn: 50, moneyOut: 0 });
});
test('nationwideMoney: a refund to Nationwide comes off what went out', () => {
  same(nwMoney(nwMonth([['Train', -60], ['Refund Train', 25]])), { pay: 0, moneyIn: 0, moneyOut: 35 });
});
test('nationwideMoney: bills still to pay count (Money Left takes them off too); ones switched off in What if do not', () => {
  const st = nwMonth([['Rent', -100]], { budgets: [{ row: 7, name: 'Water', amount: -58 }, { row: 8, name: 'Gas', amount: -20 }] });
  same(nwMoney(st), { pay: 0, moneyIn: 0, moneyOut: 178 });
  same(nwMoney(st, null, new Set([8])), { pay: 0, moneyIn: 0, moneyOut: 158 });
});
test('nationwideMoney: pay + in - out - your cards - own savings + the opening balance is Money Left', () => {
  const st = nwMonth([['start', 7.5], ['paycheck', 2000], ['me to savings', -300], ['Mortgage', -900, false, 9000], ['kim Mortgage', 450, true, 8997], ['Gift', 30], ['kim Tesco', 20, true]],
    { amex: [{ row: 5, desc: 'Tesco', amount: -50, clientTs: 0 }], budgets: [{ row: 5, name: 'Water', amount: -58 }] });
  const m = nwMoney(st), share = sandbox.api.summariseSpend(st, {}, null).share;
  assert.strictEqual(+(7.5 + m.pay + m.moneyIn - m.moneyOut - share - 300).toFixed(2), sheetFigures(st, new Set()).eomSavingsJ);
});
test('openingSavings: the first of your own savings rows, not someone else\'s, not one made days after payday, and 0 with none', () => {
  const T = 1700000000000, DAY = 86400000, pay = [['paycheck', 2000, false, T - 2]];
  const marcus = rows => nwMonth(pay, { marcus: rows.map(([desc, amount, clientTs], i) => ({ row: 5 + i, desc, amount, clientTs })) });
  assert.strictEqual(openingSavings(marcus([['kim savings', 90, T], ['my savings', 300, T], ['my savings', 20, T + 9 * DAY]]), MY_SAVINGS), 300);
  assert.strictEqual(openingSavings(marcus([['my savings', 20, T + 9 * DAY]]), MY_SAVINGS), 0);
  assert.strictEqual(openingSavings(marcus([['Start', 900, 0], ['my savings', 300, 0], ['my savings', 20, 0]]), MY_SAVINGS), 300);   // no save times (an older month): the first thing in Marcus
  assert.strictEqual(openingSavings(marcus([['Start', 900, 0], ['kim savings', 90, 0], ['my savings', 300, 0]]), MY_SAVINGS), 300);   // someone else's savings may come first
  assert.strictEqual(openingSavings(marcus([['Start', 900, 0], ['Interest', 14, 0], ['my savings', 20, 0]]), MY_SAVINGS), 0);   // further down: saved during the month
  assert.strictEqual(openingSavings(marcus([['my savings', -40, T], ['kim savings', 90, T]]), MY_SAVINGS), 0);
});
test('isPassedOn: a settled less line and a settled refund share show under Paid back', () => {
  const none = [];
  assert.strictEqual(isPassedOn({ desc: 'kim Waitrose less', amount: -2, need: false }, none, none), true);
  assert.strictEqual(isPassedOn({ desc: 'kim Refund Waitrose', amount: -3, need: false }, none, none), true);
  assert.strictEqual(isPassedOn({ desc: 'kim Waitrose', amount: -3, need: false }, none, none), false);
  assert.strictEqual(isPassedOn({ desc: 'Jo Malone', amount: -30, need: false }, none, none), false);
  assert.strictEqual(isPassedOn({ desc: 'Waitrose less', amount: -2, need: false }, none, none), false);
});

(async () => {
  await waitTests;
  await test('a read that is answered is sent once, with the short wait', async () => {
    const r = readWith([answered]);
    assert.strictEqual(await r.run(body), reply);
    same(r.tries, [{ body, timeoutMs: r.limits.first }]);
    assert.ok(r.limits.first < r.limits.all);
  });
  await test('a read with no reply in time is sent once more, and the two waits add up to the old limit', async () => {
    const r = readWith([noReplyInTime(), answered]);
    assert.strictEqual(await r.run(body), reply);
    same(r.tries.map(t => t.timeoutMs), [r.limits.first, r.limits.all - r.limits.first]);
    assert.strictEqual(r.tries[1].body, body, 'the very same request is sent again');
  });
  await test('a first time limit that ran out a little late leaves the second try only what is left of the old limit', async () => {
    const r = readWith([noReplyInTime(false, 2500), answered]);
    assert.strictEqual(await r.run(body), reply);
    same(r.tries.map(t => t.timeoutMs), [r.limits.first, r.limits.all - r.limits.first - 2500]);
  });
  await test('the phone clock put back during the first try: the second still waits no longer than usual', async () => {
    const r = readWith([noReplyInTime(false, -60000), answered]);
    assert.strictEqual(await r.run(body), reply);
    same(r.tries.map(t => t.timeoutMs), [r.limits.first, r.limits.all - r.limits.first]);
  });
  await test('a read with no reply twice fails after the second try (not a third)', async () => {
    const r = readWith([noReplyInTime(), noReplyInTime(), answered]);
    await assert.rejects(r.run(body), e => e.timedOut === true);
    assert.strictEqual(r.tries.length, 2);
  });
  await test('a first try given up after the phone slept (dropOverdueRequests) is not sent again', async () => {
    const r = readWith([noReplyInTime(true), answered]);
    await assert.rejects(r.run(body), e => e.timedOut === true);
    assert.strictEqual(r.tries.length, 1);
  });
  await test('no connection at all (a quick failure, not a wait) is not sent again', async () => {
    const r = readWith([{ result: Object.assign(new Error('Failed to fetch'), { network: true, timedOut: false }) }, answered]);
    await assert.rejects(r.run(body), e => e.network === true);
    assert.strictEqual(r.tries.length, 1);
  });
  await test('an unreadable reply is not sent again', async () => {
    const r = readWith([{ result: Object.assign(new Error('unexpected'), { badReply: true }) }, answered]);
    await assert.rejects(r.run(body), e => e.badReply === true);
    assert.strictEqual(r.tries.length, 1);
  });
  await test('a refusal is a reply: passed back as it is, not sent again', async () => {
    const refused = { ok: false, code: 'AUTH_EXPIRED', authError: true };
    const r = readWith([{ result: refused }, answered]);
    assert.strictEqual(await r.run(body), refused);
    assert.strictEqual(r.tries.length, 1);
  });
  await test('a save that opted in: no reply twice marks the error unsure; no reply then a reply passes the reply back', async () => {
    const r = readWith([noReplyInTime(), noReplyInTime()]);
    await assert.rejects(r.run(body, { save: true }), e => e.timedOut === true && e.unsure === true);
    const info = { save: true };
    const ok = readWith([noReplyInTime(), answered]);
    assert.strictEqual(await ok.run(body, info), reply);
    assert.strictEqual(info.resent, true, 'the second try is recorded');
  });
  await test('a save that opted in and was given up after the phone slept is unsure, and not sent again', async () => {
    const r = readWith([noReplyInTime(true), answered]);
    await assert.rejects(r.run(body, { save: true }), e => e.afterSleep === true && e.unsure === true);
    assert.strictEqual(r.tries.length, 1);
  });
  await test('a read is never marked unsure, however it fails (no reply twice, or after the phone slept)', async () => {
    await assert.rejects(readWith([noReplyInTime(), noReplyInTime()]).run(body), e => e.timedOut === true && e.unsure === undefined);
    await assert.rejects(readWith([noReplyInTime(true), answered]).run(body), e => e.afterSleep === true && e.unsure === undefined);
  });
  await test('a first try that fails quickly (no connection) is not unsure: nothing was sent', async () => {
    const r = readWith([{ result: Object.assign(new Error('Failed to fetch'), { network: true, timedOut: false }) }, answered]);
    await assert.rejects(r.run(body, { save: true }), e => e.network === true && e.unsure !== true);
  });
  test('only the reads (SHEET_READS) and the saves that opt in (resendOnNoReply) go through postResendingToServer; other saves are sent once with the full wait', () => {
    assert.ok(/SHEET_READS\.includes\(action\) \|\| opts\.resendOnNoReply \? postResendingToServer\(/.test(app), 'apiCallNow picks by SHEET_READS or the opt-in');
    assert.strictEqual(app.split('postResendingToServer(').length - 1, 2, 'defined once and called once');
  });

  // ---- postToServer + dropOverdueRequests: when a given-up request counts as "after the phone slept" ----
  // The real functions, with a pretend clock and timers (run only when a test says so) and a fetch that never answers
  // unless told to. So a test can play out exactly what happens when the phone wakes.
  function wire() {
    const clock = fakeClock();
    const timers = [];
    const fetches = [];
    const box = {
      Date: clock.Date, AbortController,
      setTimeout: (fn, ms) => { const t = { fn, at: clock.Date.now() + ms, done: false }; timers.push(t); return t; },
      clearTimeout: t => { if (t) t.done = true; },
      fetch: (url, opts) => new Promise((resolve, reject) => {
        const f = { answer: text => resolve({ text: async () => text }) };
        fetches.push(f);
        opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }),
    };
    vm.createContext(box);
    vm.runInContext(['APPS_SCRIPT_EXEC_URL', 'REQUEST_TIMEOUT_MS', 'liveRequests', 'DROP_OVERDUE_AFTER_MS', 'LATE_TIMER_MS',
      'chainAbort', 'dropOverdueRequests', 'postToServer'].map(appPart).join('\n') +
      '\nthis.api = { postToServer, dropOverdueRequests, DROP_OVERDUE_AFTER_MS, LATE_TIMER_MS };', box);
    const fire = t => { if (!t.done) { t.done = true; t.fn(); } };
    return {
      ...box.api, timers, fetches,
      at: clock.at,
      // the request's own time limit: the first timer postToServer sets (it sets no other before it)
      ownLimit: () => timers[0],
      // every timer due by now, in order
      runDue: () => timers.filter(t => !t.done && t.at <= clock.Date.now()).sort((a, b) => a.at - b.at).forEach(fire),
      fire,
    };
  }
  const tick = () => new Promise(r => setImmediate(r));
  // Settled at once (a promise given up before the test looks at it must not count as unhandled).
  const send = (w, opts) => { const p = w.postToServer({}, opts); return { p: p.then(v => ({ v }), e => ({ e })) }; };
  const given = async (w, r) => { const { e } = await r.p; assert.ok(e, 'it should have been given up'); return e; };
  const answeredWith = async r => { const { v, e } = await r.p; assert.ok(!e, e && e.message); return v; };

  await test('a time limit that runs out on time is an ordinary wait (the read may be sent again)', async () => {
    const w = wire();
    const p = send(w, { timeoutMs: 15000 });
    w.at(15000); w.runDue(); await tick();
    const e = await given(w, p);
    assert.strictEqual(e.timedOut, true);
    assert.strictEqual(e.afterSleep, false);
  });
  await test('a time limit that ran out over LATE_TIMER_MS late counts as after the phone slept', async () => {
    const w = wire();
    const p = send(w, { timeoutMs: 15000 });
    w.at(15000 + w.LATE_TIMER_MS + 1); w.fire(w.ownLimit()); await tick();
    assert.strictEqual((await given(w, p)).afterSleep, true);
  });
  await test('waking just past the limit: coming back marks it overdue at once, so its own limit running out next counts as after sleep', async () => {
    const w = wire();
    const p = send(w, { timeoutMs: 15000 });
    w.at(15500);
    w.dropOverdueRequests();        // the page comes back into view first...
    w.fire(w.ownLimit());           // ...then the request's own limit, already past, runs out (before the 1.5 s drop)
    await tick();
    const e = await given(w, p);
    assert.strictEqual(e.timedOut, true);
    assert.strictEqual(e.afterSleep, true, 'not an ordinary wait: the read must not be sent again');
  });
  await test('coming back, a reply that arrives within DROP_OVERDUE_AFTER_MS still lands', async () => {
    const w = wire();
    const p = send(w, { timeoutMs: 15000 });
    w.at(15500);
    w.dropOverdueRequests();
    w.fetches[0].answer('{"ok":true,"data":1}');
    const got = await answeredWith(p);
    assert.strictEqual(got.ok, true);
    w.at(15500 + w.DROP_OVERDUE_AFTER_MS); w.runDue();   // the drop finds it already finished: nothing to give up
  });
  await test('coming back, a request still within its limit is left alone', async () => {
    const w = wire();
    const p = send(w, { timeoutMs: 15000 });
    w.at(5000);
    w.dropOverdueRequests();
    w.at(5000 + w.DROP_OVERDUE_AFTER_MS); w.runDue();
    w.fetches[0].answer('{"ok":true}');
    assert.strictEqual((await answeredWith(p)).ok, true);
  });
  // ---- askForMonth: once a session, not before sign-in, and only the month asked for is kept ----
  const { askForMonth } = sandbox.api;
  await test('askForMonth asks once per month, and not at all before sign-in', async () => {
    setWorld({});
    world.setToken(false);
    askForMonth(OCT);
    same(world.asked, []);
    world.setToken(true);
    askForMonth(OCT); askForMonth(OCT);
    same(world.asked, [OCT]);
  });
  await test('askForMonth keeps a reply for the month asked, in memory and on the device, so spendFor sees it', async () => {
    setWorld({});
    askForMonth(OCT);
    await world.reply(0, whole(oct, OCT));
    same(world.savedToDevice, [OCT]);
    assert.strictEqual(spendFor(OCT, {}, { field: 'charged' }).sum.charged, 10);   // saved[] (the device) stays empty: the in-memory copy is read
  });
  await test('askForMonth drops a reply that is for another month', async () => {
    setWorld({});
    askForMonth(OCT);
    await world.reply(0, whole(nov, NOV));
    same(world.savedToDevice, []);
    assert.strictEqual(spendFor(OCT, {}, { field: 'charged' }), null);
  });
// ---- Owed dates, the message you send, and Pub mode's formatters ----
test('dayLabel with absolute set gives the date even for today and yesterday; with none it gives no day', () => {
  assert.strictEqual(dayLabel(at(2026, 12, 3, 9), NOW, true), 'Thu 3 Dec');
  assert.strictEqual(dayLabel(at(2026, 12, 2, 9), NOW, true), 'Wed 2 Dec');
  assert.strictEqual(dayLabel(at(2026, 12, 11), NOW, true), 'Fri 11 Dec');
  assert.strictEqual(dayLabel(0, NOW, true), '');
  assert.strictEqual(dayLabel(undefined, NOW, true), '');
  assert.strictEqual(dayLabel(at(2026, 12, 3, 9), NOW), 'Today');   // Activity's wording is unchanged
});
// A person's group as owedLines makes it: lines [what, amount, ts, paid] (owed = what is left on it).
const owedGroup = items => {
  const lines = items.map(([what, amount, ts, paid = 0]) => ({ what, amount, ts, paid, owed: Math.round((amount - paid) * 100) / 100 }));
  return { name: 'Kim', lines, net: +lines.reduce((a, l) => a + l.owed, 0).toFixed(2) };
};
test('the message gives each line its date when known, and none for a line typed into the sheet', () => {
  const g = owedGroup([['Tesco', 23.4, at(2026, 12, 5)], ['Pret', 6.85, at(2026, 12, 7)], ['Cinema', 17.95, 0]]);
  assert.strictEqual(owedMessage(g, NOW), "Hi Kim, here's what you owe me:\n\nTesco · Sat 5 Dec  £23.40\nPret · Mon 7 Dec  £6.85\nCinema  £17.95\n\nTotal  £48.20\n\nThanks!");
});
test('a part-paid line says what is left, a line you owe them is negative, and the total is the net', () => {
  const g = owedGroup([['Cinema', 12.5, at(2026, 12, 6)], ['Waitrose', 32.3, at(2026, 12, 12), 20], ['Waitrose extra', 2.5, at(2026, 12, 13)], ['Refund Waitrose', -3, at(2026, 12, 14)]]);
  assert.strictEqual(owedMessage(g, NOW), "Hi Kim, here's what you owe me:\n\nCinema · Sun 6 Dec  £12.50\nWaitrose · Sat 12 Dec · £12.30 left\nWaitrose extra · Sun 13 Dec  £2.50\nRefund Waitrose · Mon 14 Dec  −£3.00\n\nTotal  £24.30\n\nThanks!");
  assert.ok(/Waitrose · £12\.30 left\n/.test(owedMessage(owedGroup([['Waitrose', 32.3, 0, 20]]), NOW)), 'no date: just what is left');
});
test('when they do not owe you overall, the message says where you stand and who owes whom', () => {
  const g = owedGroup([['Cinema', 7.5, at(2026, 12, 11)], ['Pizza', -10, at(2026, 12, 9)]]);
  assert.strictEqual(owedMessage(g, NOW), "Hi Kim, here's where we stand:\n\nCinema · Fri 11 Dec  £7.50\nPizza · Wed 9 Dec  I owe you £10.00\n\nNet  I owe you £2.50\n\nThanks!");
  assert.ok(/Net  all square\n/.test(owedMessage(owedGroup([['Cinema', 5, 0], ['Pizza', -5, 0]]), NOW)));
  assert.ok(!/here's what you owe me/.test(owedMessage(owedGroup([['Pizza', -5, 0]]), NOW)));
});
test('Pub mode: fmtGBP and fmtGBP0 show £••• (keeping the minus), the message and fmtGBPReal keep the real figure, and it goes back', () => {
  vm.runInContext('pubOn = true', sandbox);
  try {
    assert.strictEqual(fmtGBP(1234.5), '£•••');
    assert.strictEqual(fmtGBP(-45), '−£•••');
    assert.strictEqual(fmtGBP0(-1234567), '−£•••');
    assert.strictEqual(newWhole(1234), '•••');
    assert.strictEqual(fmtGBPReal(-1234.5), '−£1,234.50');
    assert.ok(/Total  £23\.40/.test(owedMessage(owedGroup([['Tesco', 23.4, 0]]), NOW)), 'the message must carry the real figure');
  } finally { vm.runInContext('pubOn = false', sandbox); }
  assert.strictEqual(fmtGBP(1234.5), '£1,234.50');
});
test('maskMoney hides every £ figure in a sentence and leaves the rest', () => {
  assert.strictEqual(maskMoney("Moved £1,234.56 to Robin's and £5 back, £ 7.5 too. 10 items"), "Moved £••• to Robin's and £••• back, £••• too. 10 items");
  assert.strictEqual(maskMoney('Nothing owed'), 'Nothing owed');
});

// ---- billToTick: which unpaid bill a saved spend's words name ("Tick <bill> paid?") ----
const BILLS = [{ row: 4, name: 'Music sub', amount: -12 }, { row: 5, name: 'Rent', amount: 0, originalBudget: -500 }, { row: 6, name: 'Gym', amount: -20, pending: true }, { row: 7, name: 'Council tax', amount: -150 }];
test('the whole name matches, ignoring capitals, and spaces at the ends or doubled', () => {
  ['Music sub', 'music sub', ' MUSIC SUB ', 'Music   sub', 'council tax'].forEach(w => assert.ok(billToTick(w, BILLS), w));
  assert.strictEqual(billToTick('music SUB', BILLS).row, 4);
});
test('a part of a name, a longer phrase, or nothing is no match', () => {
  ['Music', 'sub', 'Music sub 2', 'Pre Music sub', 'Music subs', 'Councilt tax', '', '   ', null, undefined].forEach(w => assert.strictEqual(billToTick(w, BILLS), null, String(w)));
});
test('money in (a bill that comes in, amount above 0) is never offered: only a bill still to pay can be ticked', () => {
  const ins = [{ row: 8, name: 'Cashback', amount: 30 }, { row: 9, name: 'Refund due', amount: 0.01 }];
  assert.strictEqual(billToTick('Cashback', ins), null);
  assert.strictEqual(billToTick('refund due', ins), null);
});
test('two bills with the same name (or one of them still saving) are ambiguous: no offer', () => {
  assert.strictEqual(billToTick('Gym', [{ row: 1, name: 'Gym', amount: -20 }, { row: 2, name: 'gym ', amount: -25 }]), null);
  assert.strictEqual(billToTick('Gym', [{ row: 1, name: 'Gym', amount: -20 }, { row: 99, name: 'Gym', amount: -20, pending: true }]), null);
  assert.strictEqual(billToTick('Gym', [{ row: 1, name: 'Gym', amount: -20 }, { row: 2, name: 'Gym', amount: 0, originalBudget: -20 }]).row, 1, 'a paid twin does not count');
});
test('a bill already ticked (shown as 0), one still saving, and no bills at all are never matched', () => {
  assert.strictEqual(billToTick('Rent', BILLS), null);
  assert.strictEqual(billToTick('Gym', BILLS), null);
  assert.strictEqual(billToTick('Music sub', []), null);
  assert.strictEqual(billToTick('Music sub', undefined), null);
});

// ---- My bank says: what was typed, and the gap in pence ----
test('parseSigned: a minus (also − and –) turns it round; nothing typed is null; anything else that is not an amount is NaN', () => {
  assert.deepStrictEqual(['-5', '−5', '–5', ' - 5.50 ', '-£5', '5', '£5', '1,234.5', '426.886'].map(parseSigned), [-5, -5, -5, -5.5, -5, 5, 5, 1234.5, 426.89]);
  assert.deepStrictEqual(['', '  ', '£', null, undefined].map(parseSigned), [null, null, null, null, null]);
  ['abc', '-', '--5', '1.2.3', '5-', '£-5', '1,0.2'].forEach(x => assert.ok(Number.isNaN(parseSigned(x)), x));
  assert.ok(Object.is(parseSigned('-0'), 0), 'a negative zero');
});
const gapOf = (...a) => JSON.parse(JSON.stringify(bankGap(...a)));   // (a plain object: bankGap's own comes from the sandbox)
test('bankGap, a card (said as what it owes): bank below PaydayFlow is money IN, above is money OUT; never a drifting penny', () => {
  assert.deepStrictEqual(gapOf(-429.19, 426.88, true), { pf: 429.19, bank: 426.88, gap: -2.31, fix: 2.31 });
  assert.deepStrictEqual(gapOf(-429.19, 431, true), { pf: 429.19, bank: 431, gap: 1.81, fix: -1.81 });
  assert.deepStrictEqual(gapOf(-429.19, 429.19, true), { pf: 429.19, bank: 429.19, gap: 0, fix: 0 });
  assert.deepStrictEqual(gapOf(-0.1 - 0.2, 0.3, true), { pf: 0.3, bank: 0.3, gap: 0, fix: 0 }, 'floating point sums');
  assert.ok(Object.is(bankGap(-429.19, 429.19, true).fix, 0) && Object.is(bankGap(0, 0, false).gap, 0), 'a negative zero');
});
test('bankGap, an account (said as what it has): bank above PaydayFlow is money IN, below is money OUT', () => {
  assert.deepStrictEqual(gapOf(3735.3, 3737.61, false), { pf: 3735.3, bank: 3737.61, gap: 2.31, fix: 2.31 });
  assert.deepStrictEqual(gapOf(3550, 3549.99, false), { pf: 3550, bank: 3549.99, gap: -0.01, fix: -0.01 });
  assert.deepStrictEqual(gapOf(3735.3, 3735.3, false).fix, 0);
});
test('bankGap with a minus: a card in credit and an overdrawn account', () => {
  assert.deepStrictEqual(gapOf(-429.19, -25, true), { pf: 429.19, bank: -25, gap: -454.19, fix: 454.19 });   // the bank says it is owed £25: £454.19 more in
  assert.deepStrictEqual(gapOf(25, 429.19, true), { pf: -25, bank: 429.19, gap: 454.19, fix: -454.19 });     // PaydayFlow has it in credit, the bank says it owes
  assert.deepStrictEqual(gapOf(3735.3, -50, false).fix, -3785.3);
  assert.deepStrictEqual(gapOf(-50, 10, false).fix, 60);
});


test('every showToast call passes a kind (a missing kind draws the red failure look: style guide 5.7)', () => {
  // Each call's argument text, up to its closing bracket (strings skipped), found in net.js + app.js.
  const callsMissingKind = [];
  // Comments go first (an apostrophe in one would read as a string); strings are blanked before looking for "kind:".
  // A comment is a whole line, or follows at least two spaces (the house style): "https://" in a string never matches.
  const src = app.replace(/(^[ \t]*|[ \t]{2,})\/\/ .*$/gm, '$1');
  for (const m of src.matchAll(/(^|[^\w.])showToast\(/g)) {
    const start = m.index + m[0].length;
    if (/function\s$/.test(src.slice(0, m.index + 1))) continue;   // the definition
    let depth = 1, i = start, quote = null;
    for (; i < src.length && depth; i++) {
      const c = src[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
    }
    const args = src.slice(start, i - 1).replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
    if (!/\bkind\s*:/.test(args)) callsMissingKind.push(src.slice(m.index, m.index + 70).replace(/\n/g, ' '));
  }
  assert.deepStrictEqual(callsMissingKind, []);
});
  finish();
})();
