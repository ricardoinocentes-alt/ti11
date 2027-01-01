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

  // a new month starts every account at zero; earlier records stay in History but no longer count
  function roll(s, today) {
    const ym = today.slice(0, 7);
    if (s.month === ym) return false;
    for (const a of s.accounts) a.start = 0;
    s.month = ym;
    return true;
  }

  const monthEnd = today => { const d = date(today); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };

  function balances(s, upto = '9999-12-31') {
    const from = s.month ? s.month + '-01' : '';
    const b = Object.fromEntries(s.accounts.map(a => [a.id, a.start]));
    for (const t of s.tx) {
      if (t.date > upto || t.date < from) continue;
      if (t.type === 'move') { b[t.acc] -= t.amount; b[t.to] += t.amount; }
      else b[t.acc] += t.type === 'in' ? t.amount : -t.amount;
    }
    return b;
  }

  const total = b => Object.values(b).reduce((a, n) => a + n, 0);

  // this month's money in, minus money out, minus bills still due this month; starts at zero on the 1st
  function safeToSpend(s, today) {
    const t = date(today);
    const next = iso(new Date(t.getFullYear(), t.getMonth() + 1, 1));
    let bills = 0;
    for (const r of s.rec) {
      if (r.type !== 'out') continue;
      for (let d = r.next, i = 0; d < next && i < 60; d = step(d, r.every, r.day), i++) bills += r.amount;
    }
    const m = month(s, today.slice(0, 7));
    const safe = m.in - m.out - bills;
    const left = days(today, next);
    return { balance: total(balances(s, monthEnd(today))), bills, safe, until: monthEnd(today), days: left, perDay: Math.max(0, Math.floor(safe / left)) };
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

  return { calc, iso, date, days, step, roll, monthEnd, balances, total, safeToSpend, month, prevMonth };
})();
if (typeof module !== 'undefined') module.exports = Ti;
