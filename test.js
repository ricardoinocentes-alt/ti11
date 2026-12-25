const assert = require('assert');
const Ti = require('./logic.js');

assert.equal(Ti.step('2027-01-31', 'month', 31), '2027-02-28');
assert.equal(Ti.step('2027-02-28', 'month', 31), '2027-03-31');
assert.equal(Ti.step('2026-12-28', 'week'), '2027-01-04');
assert.equal(Ti.step('2028-02-29', 'year', 29), '2029-02-28');
assert.equal(Ti.nextPayday('2026-12-25', 25), '2027-01-25');
assert.equal(Ti.nextPayday('2026-12-24', 25), '2026-12-25');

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
assert.equal(x.bills, 4000); // 1, 8, 15, 22 Jan
assert.equal(x.safe, 103000 - 10000 - 4000);
assert.equal(x.days, 31);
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
console.log('logic ok');
