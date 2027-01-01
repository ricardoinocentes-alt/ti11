const assert = require('assert');
const Ti = require('./logic.js');

assert.equal(Ti.step('2027-01-31', 'month', 31), '2027-02-28');
assert.equal(Ti.step('2027-02-28', 'month', 31), '2027-03-31');
assert.equal(Ti.step('2026-12-28', 'week'), '2027-01-04');
assert.equal(Ti.step('2028-02-29', 'year', 29), '2029-02-28');

const s = {
  payday: 25,
  accounts: [{ id: 'a', start: 100000 }, { id: 'b', start: 0 }],
  tx: [
    { type: 'out', amount: 2000, cat: 'Food', acc: 'a', date: '2026-12-02' },
    { type: 'in', amount: 5000, cat: 'Pay', acc: 'a', date: '2026-12-03' },
    { type: 'move', amount: 30000, acc: 'a', to: 'b', date: '2026-12-04' },
    { type: 'out', amount: 900, cat: 'Food', acc: 'a', date: '2027-02-01' },
  ],
  rec: [{ type: 'out', amount: 1000, every: 'week', next: '2027-01-01' }],
  goals: [{ saved: 10000 }],
};
assert.deepEqual(Ti.balances(s, '2026-12-31'), { a: 73000, b: 30000 });
const x = Ti.safeToSpend(s, '2026-12-25');
assert.equal(x.bills, 0); // first one is due next month
assert.equal(x.safe, 5000 - 2000);
assert.equal(x.days, 7);
assert.equal(x.until, '2026-12-31');
const y = Ti.safeToSpend(s, '2027-01-01');
assert.equal(y.bills, 5000); // 1, 8, 15, 22, 29 Jan
assert.equal(y.safe, -5000);
assert.equal(Ti.safeToSpend({ ...s, rec: [] }, '2027-01-01').safe, 0); // new month starts at zero
assert.equal(y.balance, 103000);
assert.deepEqual(Ti.month(s, '2026-12'), { in: 5000, out: 2000, cats: { Food: 2000 } });
assert.equal(Ti.month(s, '2026-12', 1).out, 0);
assert.equal(Ti.prevMonth('2027-01'), '2026-12');
assert.equal(Ti.calc('156.01+10'), 16601);
assert.equal(Ti.calc('10+2×3'), 1600);
assert.equal(Ti.calc('10−4÷2'), 800);
assert.equal(Ti.calc('0.1+0.2'), 30);
assert.equal(Ti.calc('12+'), 1200);
assert.equal(Ti.calc('5÷0'), null);
assert.equal(Ti.calc(''), null);
assert.equal(Ti.calc('alert(1)'), null);
// made-up figures: old opening balance, income on the 1st, payment dated the 2nd
const r = { accounts: [{ id: 'a', start: 500000 }], rec: [], goals: [], tx: [
  { type: 'out', amount: 2000, cat: 'x', acc: 'a', date: '2026-12-03' },
  { type: 'in', amount: 100000, cat: 'x', acc: 'a', date: '2027-01-01' },
  { type: 'out', amount: 25000, cat: 'x', acc: 'a', date: '2027-01-02' },
] };
assert.equal(Ti.roll(r, '2027-01-01'), true);
assert.equal(Ti.roll(r, '2027-01-31'), false);
const z = Ti.safeToSpend(r, '2027-01-01');
assert.equal(z.safe, 75000);
assert.equal(z.balance, 75000);
Ti.roll(r, '2027-02-01');
assert.equal(Ti.safeToSpend(r, '2027-02-01').balance, 0);
console.log('logic ok');
