// Money maths for Ti11. No DOM here, so `node test.js` can check it. Amounts are integer pence.
const Ti = (() => {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  // day of month, clamped to the month's length (31 Jan -> 28 Feb)
  const onDay = (y, m, day) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  const days = (a, b) => Math.round((date(b) - date(a)) / 864e5);

  // next occurrence after `from`; `day` keeps the original day of month so 31 doesn't drift to 28
  function step(from, every, day) {
    const d = date(from);
    if (every === 'week') return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7));
    const months = every === 'year' ? 12 : 1;
    return iso(onDay(d.getFullYear(), d.getMonth() + months, day || d.getDate()));
  }

  function nextPayday(today, payday) {
    const t = date(today);
    let p = onDay(t.getFullYear(), t.getMonth(), payday);
    if (iso(p) <= today) p = onDay(t.getFullYear(), t.getMonth() + 1, payday);
    return iso(p);
  }

  function balances(s, upto = '9999-12-31') {
    const b = Object.fromEntries(s.accounts.map(a => [a.id, a.start]));
    for (const t of s.tx) {
      if (t.date > upto) continue;
      if (t.type === 'move') { b[t.acc] -= t.amount; b[t.to] += t.amount; }
      else b[t.acc] += t.type === 'in' ? t.amount : -t.amount;
    }
    return b;
  }

  const total = b => Object.values(b).reduce((a, n) => a + n, 0);

  // balance today, minus goal money, minus every bill due before the next payday
  function safeToSpend(s, today) {
    const until = nextPayday(today, s.payday);
    let bills = 0;
    for (const r of s.rec) {
      if (r.type !== 'out') continue;
      for (let d = r.next, i = 0; d < until && i < 60; d = step(d, r.every, r.day), i++) bills += r.amount;
    }
    const balance = total(balances(s, today));
    const goals = s.goals.reduce((a, g) => a + g.saved, 0);
    const safe = balance - goals - bills;
    const left = Math.max(1, days(today, until));
    return { balance, goals, bills, safe, until, days: left, perDay: Math.max(0, Math.floor(safe / left)) };
  }

  // totals for one month ('YYYY-MM'); `toDay` limits to the first n days for a fair comparison
  function month(s, ym, toDay = 31) {
    const out = { in: 0, out: 0, cats: {} };
    for (const t of s.tx) {
      if (t.type === 'move' || !t.date.startsWith(ym) || +t.date.slice(8) > toDay) continue;
      out[t.type] += t.amount;
      if (t.type === 'out') out.cats[t.cat] = (out.cats[t.cat] || 0) + t.amount;
    }
    return out;
  }

  const prevMonth = ym => { const [y, m] = ym.split('-').map(Number); return iso(new Date(y, m - 2, 1)).slice(0, 7); };

  // "12.50+3×2" -> pence, times and divide first; null if it is not a sum
  function calc(expr) {
    const e = String(expr).replace(/[+−×÷.]$/, '');
    if (!/^\d+(\.\d*)?([+−×÷]\d+(\.\d*)?)*$/.test(e)) return null;
    const value = e.split(/(?=[+−])/).reduce((sum, term) => {
      const sign = term[0] === '−' ? -1 : 1;
      const parts = term.replace(/^[+−]/, '').split(/([×÷])/);
      let v = +parts[0];
      for (let i = 1; i < parts.length; i += 2) v = parts[i] === '×' ? v * +parts[i + 1] : v / +parts[i + 1];
      return sum + sign * v;
    }, 0);
    return Number.isFinite(value) ? Math.round(value * 100) : null;
  }

  return { calc, iso, date, days, step, nextPayday, balances, total, safeToSpend, month, prevMonth };
})();
if (typeof module !== 'undefined') module.exports = Ti;
