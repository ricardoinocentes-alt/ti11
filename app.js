const KEY = 'ti11';
const CATS = {
  out: ['Groceries', 'Eating out', 'Coffee', 'Transport', 'Home', 'Bills', 'Subscriptions', 'Shopping', 'Health', 'Fun', 'Travel', 'Other'],
  in: ['Salary', 'Freelance', 'Refund', 'Gift', 'Interest', 'Other'],
};
const $ = s => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet'), toastBox = $('#toast');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => Ti.iso(new Date());

const fresh = () => ({ v: 1, currency: 'GBP', payday: 25, cats: { out: [...CATS.out], in: [...CATS.in] }, hide: false, backup: '', accounts: [{ id: 'main', name: 'Current account', start: 0 }], tx: [], rec: [], goals: [], budgets: {} });

// also used on imported files, so never trust the shape
function normalize(raw) {
  if (!raw || raw.v !== 1 || !Array.isArray(raw.tx) || !Array.isArray(raw.accounts) || !raw.accounts.length) throw new Error('This is not a Ti11 backup file.');
  const s = { ...fresh(), ...raw };
  const int = n => Number.isFinite(+n) ? Math.round(+n) : 0;
  const day = d => /^\d{4}-\d\d-\d\d$/.test(d) ? d : today();
  s.currency = /^[A-Z]{3}$/.test(s.currency) ? s.currency : 'GBP';
  s.payday = Math.min(31, Math.max(1, int(s.payday)));
  const names = (list, base) => Array.isArray(list) && list.length ? [...new Set(list.map(String))].filter(n => !(n in {})) : [...base];
  s.cats = { out: names(s.cats?.out, CATS.out), in: names(s.cats?.in, CATS.in) };
  s.accounts = s.accounts.map(a => ({ ...a, start: int(a.start) }));
  const ids = new Set(s.accounts.map(a => a.id)), acc = id => ids.has(id) ? id : s.accounts[0].id;
  const type = t => t === 'in' || t === 'move' ? t : 'out';
  s.tx = s.tx.map(t => ({ ...t, type: type(t.type), amount: int(t.amount), date: day(t.date), acc: acc(t.acc), to: acc(t.to) }));
  s.rec = (s.rec || []).map(r => ({ ...r, type: type(r.type), amount: int(r.amount), next: day(r.next), acc: acc(r.acc), every: ['week', 'year'].includes(r.every) ? r.every : 'month' }));
  s.goals = (s.goals || []).map(g => ({ ...g, target: int(g.target), saved: int(g.saved) }));
  return s;
}

let S = fresh(), tab = 'home', query = '', month = '', picking = null;
try { const saved = localStorage.getItem(KEY); if (saved) S = normalize(JSON.parse(saved)); }
catch (e) {
  // keep the unreadable data aside instead of overwriting it with an empty book
  localStorage.setItem(KEY + '-damaged', localStorage.getItem(KEY));
  alert('Ti11 could not read its saved data. A copy was kept; restore from a backup file in Settings.');
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { alert('Ti11 could not save. Free up iPhone storage, then try again.'); }
  render();
}

const fmt = p => new Intl.NumberFormat('en-GB', { style: 'currency', currency: S.currency }).format(p / 100);
const money = (p, cls = '') => `<span class="money num ${cls}">${fmt(p)}</span>`;
const signed = t => t.type === 'move' ? money(t.amount, 'muted') : t.type === 'in' ? `<span class="money num in">+${fmt(t.amount)}</span>` : money(-t.amount);
const nice = d => d === today() ? 'Today' : Ti.date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const toPence = v => Math.round(parseFloat(String(v).replace(/[^\d.-]/g, '')) * 100) || 0;
const accName = id => S.accounts.find(a => a.id === id)?.name ?? '';
const title = t => t.type === 'move' ? `${accName(t.acc)} to ${accName(t.to)}` : t.note || t.cat;

function toast(text, undo) {
  (sheet.open ? sheet : document.body).append(toastBox);
  toastBox.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`;
  toastBox.className = 'show';
  if (undo) toastBox.querySelector('button').onclick = () => { toastBox.className = ''; undo(); };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastBox.className = '', 5000);
}

// call before a change; the returned function puts everything back
function snapshot() {
  const was = JSON.stringify(S);
  return () => { S = normalize(JSON.parse(was)); save(); };
}

// the day is in the heading, so a row only adds what its title does not say
const rowText = t => { const sub = t.type === 'move' ? 'Transfer' : t.note ? t.cat : ''; return `${esc(title(t))}${sub ? `<br><span class="muted">${esc(sub)}</span>` : ''}`; };
const txRow = t => `<li><button class="main" data-act="edit" data-id="${esc(t.id)}"><span>${rowText(t)}</span>${signed(t)}</button></li>`;
// rows under a heading per day, with what that day added up to
function byDay(list, row, all = list) {
  let day = '';
  return list.map(t => {
    if (t.date === day) return row(t);
    day = t.date;
    const net = all.reduce((a, x) => a + (x.date !== day || x.type === 'move' ? 0 : x.type === 'in' ? x.amount : -x.amount), 0);
    return `<li class="day"><span>${nice(day)}</span><span class="money num">${net > 0 ? '+' : ''}${fmt(net)}</span></li>${row(t)}`;
  }).join('');
}
const recent = () => [...S.tx].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
const upcoming = until => [...S.rec].filter(r => r.next <= until).sort((a, b) => a.next.localeCompare(b.next));

function recRow(r) {
  const late = r.next <= today();
  return `<li><button class="main" data-act="rec" data-id="${esc(r.id)}"><span>${esc(r.name)}<br><span class="muted ${late ? 'warn' : ''}">${late ? 'Due ' : ''}${nice(r.next)}, every ${esc(r.every)}</span></span>${signed(r)}</button>${late ? `<button class="pill on" data-act="paid" data-id="${esc(r.id)}">${r.type === 'in' ? 'Received' : 'Paid'}</button>` : ''}</li>`;
}

function backupNote() {
  if (S.tx.length < 5 || (S.backup && Ti.days(S.backup, today()) < 14)) return '';
  return `<div class="note">Your records exist only on this iPhone. <button class="link" data-act="backup">Save a backup</button></div>`;
}

const COLORS = ['#36C994', '#5B8DEF', '#F5A524', '#E5649A', '#9B7BEA', '#3CC7D6', '#E8D25A', '#8A93AD'];
let face = 0, slice = null; // what the middle of the circle shows

// each arc is a category's share of this month's money in; the empty part is what is not spent
function ring(m) {
  const x = Ti.safeToSpend(S, today());
  const cats = Object.entries(m.cats).sort((a, b) => b[1] - a[1]);
  if (cats.length > 8) cats.splice(7, cats.length, ['Everything else', cats.slice(7).reduce((a, c) => a + c[1], 0)]);
  if (slice >= cats.length) slice = null;
  const full = Math.max(m.in, m.out, 1);
  let at = 0;
  const arcs = cats.map(([c, v], i) => {
    const len = v / full * 100, gap = len > 1.5 ? .7 : 0;
    const arc = `<circle class="arc ${slice === i ? 'on' : ''}" data-act="pick" data-id="${i}" cx="100" cy="100" r="84" pathLength="100" stroke="${COLORS[i]}" stroke-dasharray="${len - gap} ${100 - len + gap}" stroke-dashoffset="${-at}"><title>${esc(c)}</title></circle>`;
    at += len;
    return arc;
  }).join('');
  const faces = [
    ['Safe to spend', x.safe, `until ${nice(x.until)}`],
    ['A day', x.perDay, `for ${x.days} days`],
    ['Balance', x.balance, 'all accounts'],
    ['Spent this month', m.out, `of ${money(m.in)} in`],
  ];
  const [label, value, sub] = slice === null ? faces[face] : [esc(cats[slice][0]), cats[slice][1], `${Math.round(cats[slice][1] / m.out * 100)}% of spending`];
  return `<section class="ring">
      <div class="dial">
        <svg viewBox="0 0 200 200" role="img" aria-label="Spending this month by category"><g transform="rotate(-90 100 100)"><circle class="track" cx="100" cy="100" r="84"/>${arcs}</g></svg>
        <button class="core" data-act="turn" aria-label="Show next figure"><span class="muted">${label}</span><span class="big ${value < 0 ? 'warn' : ''}">${money(value)}</span><span class="muted">${sub}</span></button>
      </div>
      <div class="legend">${cats.map(([c, v], i) => `<button class="key ${slice === i ? 'on' : ''}" data-act="pick" data-id="${i}"><i style="background:${COLORS[i]}"></i>${esc(c)}</button>`).join('')}</div>
      ${slice !== null && cats[slice][0] !== 'Everything else' ? `<button class="link" data-act="seecat" data-id="${esc(cats[slice][0])}">See ${esc(cats[slice][0])} records</button>` : ''}
      <div class="totals"><div><span class="muted">In this month</span>${money(m.in, 'in')}</div><div><span class="muted">Out this month</span>${money(m.out)}</div></div>
      <button class="link" data-act="afford">Can I afford it?</button>
    </section>`;
}

const HOME_ZONE = 'Europe/London';
const hourIn = (zone = Intl.DateTimeFormat().resolvedOptions().timeZone, now = new Date()) => +new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(now);
const isNight = hour => hour < 6 || hour >= 18;
// sun by day, moon by night, one fading into the other
const skyHtml = () => `<svg id="sky" class="${isNight(hourIn()) ? 'night' : ''}" viewBox="0 0 24 24" aria-hidden="true"><g class="sun"><circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M19.8 4.2l-2.1 2.1M6.3 17.7l-2.1 2.1"/></g><path class="moon" d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>`;
// follows the phone's time zone; away from home it also says where you are and the time back home
function clockText(now = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const at = (tz, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...opts }).format(now);
  const time = tz => at(tz, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
  const hour = hourIn(zone, now);
  const hello = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const line = `${hello}. ${at(zone, { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(zone)}`;
  if (zone === HOME_ZONE) return line;
  const place = zone.split('/').at(-1).replace(/_/g, ' ');
  return `${line} in ${place}${time(zone) === time(HOME_ZONE) ? '' : ` (${time(HOME_ZONE)} at home)`}`;
}
setInterval(() => { const el = $('#clock'); if (!el) return; el.textContent = clockText(); $('#sky').classList.toggle('night', isNight(hourIn())); }, 5000);

let shown = null; // month tapped on the chart, newest by default

// money in and out per month as two lines on one scale
function trend(hist) {
  const max = Math.max(100, ...hist.map(([, v]) => Math.max(v.in, v.out)));
  const step = [1, 2, 2.5, 5, 10].map(n => n * 10 ** Math.floor(Math.log10(max / 300))).find(n => n * 3 >= max / 100);
  const top = step * 300, i = shown ?? hist.length - 1;
  const x = n => 44 + n * (264 / (hist.length - 1)), y = p => 140 - p / top * 126;
  const short = k => Ti.date(k + '-01').toLocaleDateString('en-GB', { month: 'short' });
  const tick = n => S.hide ? '' : n >= 1000 ? `${n / 1000}k` : String(n);
  const series = key => `<polyline class="line ${key}" points="${hist.map(([, v], n) => `${x(n)},${y(v[key])}`).join(' ')}"/>${hist.map(([, v], n) => `<circle class="dot ${key}" cx="${x(n)}" cy="${y(v[key])}" r="${n === i ? 6 : 4}"/>`).join('')}`;
  const [k, v] = hist[i];
  return `<div class="chart">
      <div class="keyline"><span><i class="in"></i>Income</span><span><i class="out"></i>Spending</span></div>
      <svg viewBox="0 0 320 162" role="img" aria-label="Income and spending for the last ${hist.length} months, figures listed below">
        ${[0, 1, 2, 3].map(n => `<line class="grid" x1="36" x2="316" y1="${y(n * step * 100)}" y2="${y(n * step * 100)}"/><text x="30" y="${y(n * step * 100) + 3}" text-anchor="end">${tick(n * step)}</text>`).join('')}
        <line class="cursor" x1="${x(i)}" x2="${x(i)}" y1="14" y2="140"/>
        ${series('in')}${series('out')}
        ${hist.map(([m], n) => `<text x="${x(n)}" y="156" text-anchor="middle" ${n === i ? 'class="on"' : ''}>${short(m)}</text><rect data-act="showMonth" data-id="${n}" x="${x(n) - 26}" y="0" width="52" height="162" fill="transparent"/>`).join('')}
      </svg>
      <div class="readout" aria-live="polite"><strong>${short(k)}</strong><span>In ${money(v.in)}</span><span>Out ${money(v.out)}</span><span>Left ${money(v.in - v.out)}</span></div>
    </div>`;
}

const screens = {
  home() {
    const m = Ti.month(S, today().slice(0, 7));
    const soon = upcoming(Ti.iso(new Date(Date.now() + 14 * 864e5)));
    return `<header><div><h1>Ti11</h1><div class="now">${skyHtml()}<span class="muted" id="clock">${esc(clockText())}</span></div></div><button class="link" data-act="settings">Settings</button></header>
      ${ring(m)}
      ${backupNote()}
      ${soon.length ? `<h2>Coming up</h2><ul>${soon.map(recRow).join('')}</ul>` : ''}
      <h2>Latest</h2>
      ${S.tx.length ? `<ul>${byDay(recent().slice(0, 6), txRow, S.tx)}</ul>` : `<div class="note">Start with what you have now: set your account balance in <button class="link" data-act="settings">Settings</button>. Then tap + to record your first spend.</div>`}`;
  },

  history() {
    const months = [...new Set(S.tx.map(t => t.date.slice(0, 7)))].sort().reverse();
    if (month && !months.includes(month)) month = '';
    return `<header><h1>History</h1>${S.tx.length ? `<button class="link" data-act="select">${picking ? 'Done' : 'Select'}</button>` : ''}</header>
      <input id="search" type="search" placeholder="Search notes and categories" aria-label="Search" value="${esc(query)}">
      <select id="month" aria-label="Month">${options([['', 'All months'], ...months.map(k => [k, Ti.date(k + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })])], month)}</select>
      ${picking ? '<div id="bulk" class="bulk"></div>' : ''}<ul id="list">${historyList()}</ul>`;
  },

  plan() {
    const m = Ti.month(S, today().slice(0, 7));
    const budgets = Object.entries(S.budgets).map(([cat, limit]) => {
      const used = m.cats[cat] || 0;
      return `<li><button class="main" data-act="budget" data-id="${esc(cat)}"><span class="grow">${esc(cat)}<div class="bar"><i class="${used > limit ? 'over' : ''}" style="width:${limit ? Math.min(100, used / limit * 100) : 0}%"></i></div><span class="muted ${used > limit ? 'warn' : ''}">${money(Math.abs(limit - used))} ${used > limit ? 'over' : 'left'} of ${money(limit)}</span></span></button></li>`;
    }).join('');
    const goals = S.goals.map(g => {
      const months = g.by ? Math.max(1, Math.ceil(Ti.days(today(), g.by) / 30.44)) : 0;
      const need = months && g.target > g.saved ? `, ${fmt((g.target - g.saved) / months)} a month to make ${nice(g.by)}` : '';
      return `<li><button class="main" data-act="goal" data-id="${esc(g.id)}"><span class="grow">${esc(g.name)}<div class="bar"><i style="width:${g.target ? Math.min(100, g.saved / g.target * 100) : 0}%"></i></div><span class="muted money">${fmt(g.saved)} of ${fmt(g.target)}${need}</span></span></button></li>`;
    }).join('');
    const yearly = S.rec.filter(r => r.type === 'out').reduce((a, r) => a + r.amount * ({ week: 52, month: 12, year: 1 })[r.every], 0);
    return `<h1>Plan</h1>
      <h2>Budgets this month</h2><ul>${budgets}</ul><button class="link" data-act="budget">Add budget</button>
      <h2>Regular payments</h2>${yearly ? `<p class="muted">Bills cost ${money(yearly)} a year, about ${money(yearly / 12)} a month.</p>` : ''}<ul>${upcoming('9999-12-31').map(recRow).join('')}</ul><button class="link" data-act="rec">Add regular payment</button>
      <h2>Savings goals</h2><ul>${goals}</ul><button class="link" data-act="goal">Add goal</button>`;
  },

  insights() {
    const ym = today().slice(0, 7), day = +today().slice(8);
    const now = Ti.month(S, ym), before = Ti.month(S, Ti.prevMonth(ym), day);
    const length = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();
    const cats = Object.entries(now.cats).sort((a, b) => b[1] - a[1]);
    const notes = [];
    if (before.out) notes.push(`Spending is ${money(Math.abs(now.out - before.out))} ${now.out > before.out ? 'higher' : 'lower'} than at this point last month.`);
    if (now.out && day >= 7) notes.push(`At this pace you will spend about ${money(now.out / day * length)} this month.`);
    const rise = cats.map(([c, v]) => [c, v - (before.cats[c] || 0)]).filter(([c]) => before.cats[c]).sort((a, b) => b[1] - a[1])[0];
    if (rise && rise[1] > 0) notes.push(`${esc(rise[0])} rose the most: ${money(rise[1])} more.`);
    const small = S.tx.filter(t => t.type === 'out' && t.date.startsWith(ym) && t.amount < 1000);
    if (small.length >= 5) notes.push(`${small.length} small buys under ${fmt(1000)} add up to ${money(small.reduce((a, t) => a + t.amount, 0))}.`);
    const by = [0, 0, 0, 0, 0, 0, 0];
    for (const t of S.tx) if (t.type === 'out' && Ti.days(t.date, today()) >= 0 && Ti.days(t.date, today()) < 56 && !t.rec) by[Ti.date(t.date).getDay()] += t.amount;
    const top = Math.max(...by);
    if (top && S.tx.length >= 20) notes.push(`${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][by.indexOf(top)]} has been your biggest spending day over the last 8 weeks.`);
    const months = [ym]; while (months.length < 6) months.unshift(Ti.prevMonth(months[0]));
    const hist = months.map(k => [k, Ti.month(S, k)]);
    return `<h1>Insights</h1>
      ${notes.length ? notes.map(n => `<div class="note">${n}</div>`).join('') : '<div class="note">Record a few days of spending and patterns show up here.</div>'}
      <h2>Where it went this month</h2>
      <ul>${cats.map(([c, v]) => `<li><button class="main" data-act="seecat" data-id="${esc(c)}"><span class="grow">${esc(c)}<div class="bar"><i style="width:${v / cats[0][1] * 100}%"></i></div></span>${money(v)}</button></li>`).join('') || '<li class="muted">Nothing spent yet.</li>'}</ul>
      <h2>Income and spending by month</h2>
      ${trend(hist)}
      <ul>${[...hist].reverse().filter(([, v]) => v.in || v.out).map(([k, v]) => `<li><span class="grow">${Ti.date(k + '-01').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span>${money(v.in, 'in')}${money(-v.out)}</li>`).join('')}</ul>`;
  },
};

function found() {
  const q = query.toLowerCase();
  return recent().filter(t => t.date.startsWith(month) && (!q || `${t.note} ${t.cat} ${accName(t.acc)}`.toLowerCase().includes(q)));
}

function historyList() {
  const all = found();
  if (!all.length) return `<li class="muted">${query || month ? 'No matches.' : 'Nothing recorded yet.'}</li>`;
  const sum = type => all.reduce((a, t) => a + (t.type === type ? t.amount : 0), 0);
  const head = query || month ? `<li class="muted">${all.length} records. In ${money(sum('in'))}, out ${money(sum('out'))}</li>` : '';
  const row = picking
    ? t => `<li><label class="check grow"><input type="checkbox" data-pick="${esc(t.id)}" ${picking.has(t.id) ? 'checked' : ''}><span class="grow">${rowText(t)}</span>${signed(t)}</label></li>`
    : txRow;
  return head + byDay(all.slice(0, 200), row, all);
}

function drawBulk() {
  const bar = $('#bulk');
  if (!bar) return;
  const sel = S.tx.filter(t => picking.has(t.id)), types = new Set(sel.map(t => t.type));
  const type = types.size === 1 && !types.has('move') ? [...types][0] : null;
  bar.innerHTML = `<button class="link" data-act="selectAll">Select all shown</button>
    <select id="bulkcat" aria-label="Change category" ${type ? '' : 'disabled'}>${options([['', sel.length ? `Move ${sel.length} to category` : 'Tick records below'], ...(type ? S.cats[type].map(c => [c, c]) : [])], '')}</select>
    <button class="pill" data-act="bulkDelete" ${sel.length ? '' : 'disabled'}>Delete</button>`;
}

function render() {
  if (Ti.roll(S, today())) localStorage.setItem(KEY, JSON.stringify(S));
  document.body.classList.toggle('hide', S.hide);
  view.innerHTML = screens[tab]();
  drawBulk();
  document.querySelectorAll('nav [data-go]').forEach(b => b.toggleAttribute('aria-current', b.dataset.go === tab));
}

/* ---------- sheets ---------- */

function open(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); }
const close = () => sheet.close();
sheet.addEventListener('close', () => document.body.append(toastBox));
const options = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
const accOptions = sel => options(S.accounts.map(a => [a.id, a.name]), sel);
const field = (label, name, value = '', attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const pounds = p => p ? (p / 100).toFixed(2) : '';
const DEC = 'inputmode="decimal" autocomplete="off"';

// generic edit form; returns nothing, calls onSave with a plain object
function form(heading, body, onSave, onDelete) {
  open(`<form><h2 style="margin-top:0">${heading}</h2>${body}<div class="actions">${onDelete ? '<button type="button" class="pill" id="del">Delete</button>' : ''}<button type="button" class="pill" data-act="close">Cancel</button><button class="primary">Save</button></div></form>`);
  sheet.querySelector('form').onsubmit = e => { e.preventDefault(); if (onSave(Object.fromEntries(new FormData(e.target))) !== false) { close(); save(); } };
  if (onDelete) sheet.querySelector('#del').onclick = () => { onDelete(); close(); save(); };
}

// remove an item and offer to put it back
function remove(list, item, what) {
  const i = list.indexOf(item);
  list.splice(i, 1);
  toast(`${what} deleted`, () => { list.splice(i, 0, item); save(); });
}

// move part of one record into another category
function split(t) {
  form('Split record', `<p class="muted">${esc(title(t))}, ${fmt(t.amount)}. Say how much belongs somewhere else.</p>` + field('Amount to split off', 'amount', '', DEC) + `<label>Its category<select name="cat">${options(S.cats[t.type].map(c => [c, c]))}</select></label>`,
    f => {
      const part = toPence(f.amount);
      if (part <= 0 || part >= t.amount) return false;
      const undo = snapshot();
      t.amount -= part;
      S.tx.push({ ...t, id: uid(), amount: part, cat: f.cat });
      toast('Record split', undo);
    });
}

// same thing as before, dated today
function again(t) {
  const copy = { ...t, id: uid(), date: today() };
  delete copy.rec;
  S.tx.push(copy);
  save();
  toast(`Saved ${fmt(copy.amount)} again`, () => { S.tx = S.tx.filter(x => x !== copy); save(); });
}

// things recorded at least twice with the same amount, note and category
function usuals(type) {
  const seen = new Map();
  for (const t of recent().slice(0, 200)) {
    if (t.type !== type || t.rec) continue;
    const k = JSON.stringify([t.cat, t.note, t.amount]), hit = seen.get(k) || { t, n: 0 };
    hit.n++;
    seen.set(k, hit);
  }
  return [...seen.values()].filter(h => h.n > 1).sort((a, b) => b.n - a.n).slice(0, 3).map(h => h.t);
}

// its records, payments and money all move to the account you pick
function dropAccount(a) {
  const others = S.accounts.filter(x => x !== a);
  form(`Delete ${esc(a.name)}`, `<p class="muted">Its records, regular payments and balance move to the account you pick. Transfers between the two disappear.</p><label>Move to<select name="to">${options(others.map(x => [x.id, x.name]))}</select></label>`,
    f => {
      const undo = snapshot(), dest = others.find(x => x.id === f.to), swap = id => id === a.id ? dest.id : id;
      dest.start += a.start;
      S.tx = S.tx.map(t => ({ ...t, acc: swap(t.acc), to: swap(t.to) })).filter(t => t.type !== 'move' || t.acc !== t.to);
      S.rec.forEach(r => r.acc = swap(r.acc));
      S.accounts = others;
      toast(`${a.name} deleted`, undo);
    });
}

// returns the category's name (the existing one if already there), or nothing if cancelled
function newCategory(type) {
  const name = (prompt(type === 'in' ? 'New income category' : 'New spending category') || '').trim().slice(0, 30);
  if (!name || name in {}) return;
  const same = S.cats[type].find(c => c.toLowerCase() === name.toLowerCase());
  if (same) return same;
  S.cats[type].push(name);
  save();
  return name;
}

function renameCat(type, was) {
  const name = (prompt(`New name for ${was}`, was) || '').trim().slice(0, 30);
  if (!name || name === was || name in {}) return false;
  if (S.cats[type].some(c => c !== was && c.toLowerCase() === name.toLowerCase())) { alert('That category already exists. Delete this one and move its records there.'); return false; }
  usingCat(type, was).forEach(t => t.cat = name);
  S.cats[type][S.cats[type].indexOf(was)] = name;
  if (type === 'out' && was in S.budgets) { S.budgets[name] = S.budgets[was]; delete S.budgets[was]; }
  save();
  return true;
}

// records and regular payments filed under a category
const usingCat = (type, name) => [...S.rec.filter(r => r.type === type && r.cat === name), ...recent().filter(t => t.type === type && t.cat === name)];

function deleteCat(type, name, undo = snapshot()) {
  S.cats[type].splice(S.cats[type].indexOf(name), 1);
  if (type === 'out') delete S.budgets[name];
  save();
  actions.categories(type);
  toast(`${name} deleted`, () => { undo(); if (sheet.open) actions.categories(type); });
}

// tick some, pick where they go, repeat until the category is empty, then it is deleted
function moveOut(type, name, dest) {
  const items = usingCat(type, name), others = S.cats[type].filter(c => c !== name);
  open(`<h2 style="margin-top:0">Delete ${esc(name)}</h2>
    <p class="muted">Tick what to move, choose where, then tap Move. Repeat for other categories.${type === 'out' && name in S.budgets ? ' Its budget will be removed.' : ''}</p>
    <label class="check"><input type="checkbox" id="all"> Select all (${items.length})</label>
    <ul>${items.map((t, i) => `<li><label class="check grow"><input type="checkbox" name="pick" value="${i}"> <span class="grow">${esc(t.name || title(t))}<br><span class="muted">${t.every ? `Regular, every ${esc(t.every)}` : nice(t.date)}</span></span>${money(t.amount)}</label></li>`).join('')}</ul>
    <label>Move to<select id="dest">${options(others.map(c => [c, c]), dest)}</select></label>
    <button class="link" id="newdest">+ New category</button>
    <div class="actions"><button class="pill" data-act="categories" data-id="${type}">Back</button><button class="primary" id="move" disabled>Move</button></div>
    <button class="link warn" id="keep">Delete and leave these ${items.length} as ${esc(name)}</button>`);
  const boxes = [...sheet.querySelectorAll('[name=pick]')], all = sheet.querySelector('#all'), go = sheet.querySelector('#move');
  const count = () => {
    const n = boxes.filter(b => b.checked).length;
    go.disabled = !n;
    go.textContent = n ? `Move ${n}` : 'Move';
    all.checked = n === boxes.length;
  };
  all.onchange = () => { boxes.forEach(b => b.checked = all.checked); count(); };
  boxes.forEach(b => b.onchange = count);
  sheet.querySelector('#newdest').onclick = () => { const c = newCategory(type); if (c && c !== name) moveOut(type, name, c); };
  go.onclick = () => {
    const to = sheet.querySelector('#dest').value, picked = boxes.filter(b => b.checked).map(b => items[+b.value]);
    const undo = snapshot();
    picked.forEach(t => t.cat = to);
    if (picked.length === items.length) return deleteCat(type, name, undo);
    save();
    moveOut(type, name);
    toast(`${picked.length} moved to ${to}`, () => { undo(); close(); });
  };
  sheet.querySelector('#keep').onclick = () => deleteCat(type, name);
}

// hold a category: drag it to reorder, or use the panel (drop on it or tap it) to rename or delete.
// Returns a check that swallows the tap ending a hold.
const ICONS = {
  rename: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
};
function sortable(box, done, act) {
  let held = null, timer, start, moved, endedAt = 0, tray = null;
  if (!box) return () => false;
  const run = (kind, name) => { tray.remove(); act(kind, name); };
  const targetAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]');
  const stop = e => {
    clearTimeout(timer);
    ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => document.removeEventListener(n, i ? stop : move));
    if (!held) return;
    const name = held.dataset.cat, target = moved && e.type === 'pointerup' ? targetAt(e) : null;
    held.classList.remove('held');
    held = null;
    endedAt = Date.now();
    if (target?.dataset.drop) return run(target.dataset.drop, name);
    if (moved) { tray.remove(); done([...box.querySelectorAll('[data-cat]')].map(b => b.dataset.cat)); }
    // held without moving: the panel stays so its buttons can be tapped
  };
  const move = e => {
    const far = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10;
    if (!held) { if (far) stop(e); return; } // a scroll, not a hold
    if (!far && !moved) return;
    moved = true;
    const at = document.elementFromPoint(e.clientX, e.clientY);
    tray.querySelectorAll('[data-drop]').forEach(b => b.classList.toggle('hot', b === at?.closest('[data-drop]')));
    const over = at?.closest('[data-cat]');
    if (!over || over === held || over.parentNode !== box) return;
    const later = held.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING;
    box.insertBefore(held, later ? over.nextSibling : over);
  };
  const show = name => {
    box.closest('dialog').querySelector('#tray')?.remove();
    tray = document.createElement('div');
    tray.id = 'tray';
    tray.innerHTML = `<strong>${esc(name)}</strong><div>${Object.entries(ICONS).map(([k, d]) => `<button data-drop="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${k === 'rename' ? 'Rename' : 'Delete'}</button>`).join('')}</div><button class="link" data-drop="">Cancel</button>`;
    box.closest('dialog').append(tray);
    // out of the way of the categories: go to the top if the bottom would cover them
    if (box.getBoundingClientRect().bottom > innerHeight - tray.offsetHeight - 12) tray.classList.add('top');
    tray.querySelectorAll('button').forEach(b => b.onclick = () => b.dataset.drop ? run(b.dataset.drop, name) : tray.remove());
  };
  box.addEventListener('pointerdown', e => {
    const chip = e.target.closest('[data-cat]');
    if (!chip) return;
    start = { x: e.clientX, y: e.clientY };
    moved = false;
    timer = setTimeout(() => { held = chip; chip.classList.add('held'); show(chip.dataset.cat); }, 350);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
  });
  box.addEventListener('touchmove', e => { if (held) e.preventDefault(); }, { passive: false });
  box.addEventListener('contextmenu', e => e.preventDefault());
  return () => Date.now() - endedAt < 400;
}

// calculator keypad, shared by new and edited records
function pressKey(e, k) {
  if (k === '⌫') return e.slice(0, -1);
  if (k === '=') { const p = Ti.calc(e); return p > 0 ? String(p / 100) : e; }
  if ('+−×÷'.includes(k)) return e ? e.replace(/[+−×÷.]$/, '') + k : e;
  return /^\d{0,7}(\.\d{0,2})?$/.test(e.split(/[+−×÷]/).at(-1) + k) ? e + k : e;
}
const displayHtml = () => `<div class="display"><div class="grow"><div class="amount num" aria-live="polite"></div><div class="result muted"></div></div><button type="button" data-key="⌫" aria-label="Delete">⌫</button></div>`;
const keysHtml = () => `<div class="keys calc">${[...'123÷456×789−.0=+'].map(k => `<button type="button" data-key="${k}" ${'+−×÷='.includes(k) ? 'class="op"' : ''}>${k}</button>`).join('')}</div>`;
function bindPad(expr, onChange) {
  const show = () => {
    sheet.querySelector('.amount').classList.toggle('long', expr.length > 11);
    sheet.querySelector('.amount').innerHTML = `${expr.replace(/[+−×÷]/g, '<wbr>$&') || '0'} <span class="muted">${esc(S.currency)}</span>`;
    const p = Ti.calc(expr);
    sheet.querySelector('.result').textContent = /[+−×÷]/.test(expr) && p !== null ? `= ${fmt(p)}` : '';
    onChange(expr, p);
  };
  sheet.querySelectorAll('[data-key]').forEach(b => b.onclick = () => { expr = pressKey(expr, b.dataset.key); show(); });
  show();
}

// quick add: type the amount, tap a category, done
function add() {
  const d = { type: 'out', amount: '', acc: localStorage.getItem('ti11-acc') || S.accounts[0].id, to: S.accounts[1]?.id, date: today(), note: '' };
  if (!S.accounts.some(a => a.id === d.acc)) d.acc = S.accounts[0].id;
  const pence = () => Ti.calc(d.amount) || 0;

  function commit(cat) {
    if (pence() <= 0) return toast('Type an amount first');
    if (d.type === 'move' && d.acc === d.to) return toast('Pick two different accounts');
    const t = { id: uid(), type: d.type, amount: pence(), cat, acc: d.acc, to: d.to, date: d.date || today(), note: d.note.trim() };
    S.tx.push(t);
    localStorage.setItem('ti11-acc', d.acc);
    close(); save();
    toast(`Saved ${fmt(t.amount)}${cat ? ` in ${cat}` : ''}`, () => { S.tx = S.tx.filter(x => x !== t); save(); });
  }

  function draw() {
    const cats = d.type === 'move' ? [] : S.cats[d.type];
    open(`<div class="seg">${[['out', 'Spent'], ['in', 'Income'], ...(S.accounts.length > 1 ? [['move', 'Transfer']] : [])].map(([v, l]) => `<button class="pill ${d.type === v ? 'on' : ''}" data-type="${v}">${l}</button>`).join('')}<button class="pill" data-act="close">Close</button></div>
      ${displayHtml()}
      <div class="row when"><input id="when" type="date" value="${d.date}" aria-label="Date"><select id="acc" aria-label="From account">${accOptions(d.acc)}<option value="+new">+ Add account</option></select>${d.type === 'move' ? `<select id="to" aria-label="To account">${accOptions(d.to)}</select>` : ''}</div>
      <input id="note" value="${esc(d.note)}" autocomplete="off" placeholder="Note (optional)" aria-label="Note">
      ${keysHtml()}
      ${d.type === 'move' ? '<div class="actions"><button class="primary" data-cat="">Save transfer</button></div>' : `${usuals(d.type).length ? `<div class="muted">Usual ones, one tap</div><div class="chips">${usuals(d.type).map(t => `<button class="pill on" data-again="${esc(t.id)}">${esc(title(t))} ${money(t.amount)}</button>`).join('')}</div>` : ''}<div class="muted hint">Tap a category to save. Hold one to move, rename or delete.</div><div class="chips" id="cats">${cats.map(c => `<button class="pill" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}<button class="pill link" id="newcat">+ New</button></div>`}`);
    sheet.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { d.type = b.dataset.type; draw(); });
    const dropped = sortable(sheet.querySelector('#cats'), order => { S.cats[d.type] = order; save(); }, (kind, name) => {
      const type = d.type;
      if (kind === 'rename') { renameCat(type, name); return draw(); }
      if (S.cats[type].length === 1) { toast('Keep at least one category'); return draw(); }
      if (usingCat(type, name).length) return moveOut(type, name); // has records: choose where they go
      const undo = snapshot();
      S.cats[type].splice(S.cats[type].indexOf(name), 1);
      if (type === 'out') delete S.budgets[name];
      save();
      draw();
      toast(`${name} deleted`, () => { undo(); if (sheet.open) draw(); });
    });
    sheet.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { if (!dropped()) commit(b.dataset.cat); });
    sheet.querySelectorAll('[data-again]').forEach(b => b.onclick = () => { close(); again(S.tx.find(t => t.id === b.dataset.again)); });
    const fresh = sheet.querySelector('#newcat');
    if (fresh) fresh.onclick = () => { if (newCategory(d.type)) draw(); };
    bindPad(d.amount, expr => d.amount = expr);
    sheet.querySelector('#note').oninput = e => d.note = e.target.value;
    sheet.querySelector('#when').onchange = e => d.date = e.target.value;
    sheet.querySelector('#acc').onchange = e => {
      if (e.target.value !== '+new') return d.acc = e.target.value;
      const name = (prompt('Name of the new account') || '').trim().slice(0, 30);
      if (name) { d.acc = uid(); S.accounts.push({ id: d.acc, name, start: 0 }); save(); toast('Account added. Set its balance in Settings.'); }
      draw();
    };
    const to = sheet.querySelector('#to');
    if (to) to.onchange = e => d.to = e.target.value;
  }
  draw();
}

const actions = {
  add, close,
  edit(id) {
    const t = S.tx.find(x => x.id === id);
    const many = S.accounts.length > 1;
    form('Edit record', `<input type="hidden" name="amount">${displayHtml()}${keysHtml()}` +
      `<label>Kind<select name="type">${options([['out', 'Spent'], ['in', 'Income'], ...(many ? [['move', 'Transfer']] : [])], t.type)}</select></label>
       <label id="catrow">Category<select name="cat"></select></label>
       <label>Account<select name="acc">${accOptions(t.acc)}</select></label>
       <label id="torow">To account<select name="to">${accOptions(t.to)}</select></label>` +
      field('Date', 'date', t.date, 'type="date" required') + field('Note', 'note', t.note) +
      `<div class="actions"><button type="button" class="pill" id="again">Record again</button>${t.type === 'move' ? '' : '<button type="button" class="pill" id="split">Split</button>'}</div>`,
      f => {
        if (toPence(f.amount) <= 0 || (f.type === 'move' && f.acc === f.to)) return false;
        Object.assign(t, f, { amount: toPence(f.amount), cat: f.type === 'move' ? '' : f.cat });
      },
      () => remove(S.tx, t, 'Record'));
    bindPad(pounds(t.amount).replace(/\.00$/, ''), (_, p) => sheet.querySelector('[name=amount]').value = ((p || 0) / 100).toFixed(2));
    const kind = sheet.querySelector('[name=type]');
    const show = () => {
      const move = kind.value === 'move';
      sheet.querySelector('#catrow').hidden = move;
      sheet.querySelector('#torow').hidden = !move;
      const list = move ? [] : [...new Set([...S.cats[kind.value], ...(kind.value === t.type ? [t.cat] : [])])];
      sheet.querySelector('[name=cat]').innerHTML = options(list.map(c => [c, c]), t.cat);
    };
    kind.onchange = show;
    show();
    sheet.querySelector('#again').onclick = () => { close(); again(t); };
    const cut = sheet.querySelector('#split');
    if (cut) cut.onclick = () => split(t);
  },
  budget(cat) {
    form(cat ? `${esc(cat)} budget` : 'New budget',
      (cat ? '' : `<label>Category<select name="cat">${options(S.cats.out.filter(c => !(c in S.budgets)).map(c => [c, c]))}</select></label>`) + field('Monthly limit', 'limit', pounds(S.budgets[cat]), DEC),
      f => { if (toPence(f.limit) <= 0) return false; S.budgets[cat || f.cat] = toPence(f.limit); },
      cat && (() => delete S.budgets[cat]));
  },
  rec(id) {
    const r = S.rec.find(x => x.id === id), v = r || { type: 'out', every: 'month', next: today(), acc: S.accounts[0].id, cat: 'Bills' };
    form(r ? 'Edit regular payment' : 'New regular payment',
      field('Name', 'name', v.name, 'required placeholder="Rent, Netflix, salary"') + field('Amount', 'amount', pounds(v.amount), DEC) +
      `<label>Direction<select name="type">${options([['out', 'Money out'], ['in', 'Money in']], v.type)}</select></label>
       <label>Repeats<select name="every">${options([['week', 'Every week'], ['month', 'Every month'], ['year', 'Every year']], v.every)}</select></label>` +
      field('Next date', 'next', v.next, 'type="date" required') +
      `<label>Category<select name="cat">${options([...new Set([...S.cats.out, ...S.cats.in, v.cat])].map(c => [c, c]), v.cat)}</select></label><label>Account<select name="acc">${accOptions(v.acc)}</select></label>`,
      f => {
        if (toPence(f.amount) <= 0) return false;
        const data = { ...f, amount: toPence(f.amount), day: +f.next.slice(8) };
        if (r) Object.assign(r, data); else S.rec.push({ id: uid(), ...data });
      },
      r && (() => remove(S.rec, r, 'Regular payment')));
  },
  paid(id) {
    const r = S.rec.find(x => x.id === id), was = r.next;
    const t = { id: uid(), type: r.type, amount: r.amount, cat: r.cat, acc: r.acc, date: today(), note: r.name, rec: r.id };
    S.tx.push(t);
    r.next = Ti.step(r.next, r.every, r.day);
    save();
    toast(`${r.name} recorded`, () => { S.tx = S.tx.filter(x => x !== t); r.next = was; save(); });
  },
  goal(id) {
    const g = S.goals.find(x => x.id === id);
    form(g ? 'Edit goal' : 'New goal',
      field('Name', 'name', g?.name, 'required placeholder="Holiday, emergency fund"') + field('Target', 'target', pounds(g?.target), DEC) +
      field('Set aside so far', 'saved', pounds(g?.saved), DEC) + field('Target date (optional)', 'by', g?.by, 'type="date"') +
      '<p class="muted">Money set aside stays in your account.</p>',
      f => {
        if (toPence(f.target) <= 0) return false;
        const data = { ...f, target: toPence(f.target), saved: toPence(f.saved) };
        if (g) Object.assign(g, data); else S.goals.push({ id: uid(), ...data });
      },
      g && (() => remove(S.goals, g, 'Goal')));
  },
  account(id) {
    const a = S.accounts.find(x => x.id === id);
    const now = a ? Ti.balances(S, Ti.monthEnd(today()))[a.id] : 0;
    form(a ? 'Edit account' : 'New account',
      field('Name', 'name', a?.name, 'required') + field('Balance today', 'balance', (now / 100).toFixed(2), 'inputmode="text" autocomplete="off"') + '<p class="muted">Use a minus sign for a credit card you owe on.</p>',
      f => {
        if (a) { a.name = f.name; a.start += toPence(f.balance) - now; }
        else S.accounts.push({ id: uid(), name: f.name, start: toPence(f.balance) });
      });
    if (!a || S.accounts.length < 2) return;
    sheet.querySelector('form').insertAdjacentHTML('beforeend', '<button type="button" class="link warn" id="dropacc">Delete account</button>');
    sheet.querySelector('#dropacc').onclick = () => dropAccount(a);
  },
  settings() {
    open(`<h2 style="margin-top:0">Settings</h2>
      <ul>${S.accounts.map(a => `<li><button class="main" data-act="account" data-id="${esc(a.id)}"><span>${esc(a.name)}</span>${money(Ti.balances(S, Ti.monthEnd(today()))[a.id])}</button></li>`).join('')}</ul>
      <button class="link" data-act="account">Add account</button>
      ${lockButtons()}
      <label>Categories</label>
      <div class="actions"><button class="pill" data-act="categories" data-id="out">Spending</button><button class="pill" data-act="categories" data-id="in">Income</button></div>
      <p class="muted">Safe to spend starts at zero on the 1st of each month. Account balances start at zero too. Your records are kept.</p>
      <label>Currency<select id="currency">${options([['GBP', 'Pound'], ['EUR', 'Euro'], ['USD', 'US dollar'], ['BRL', 'Brazilian real']], S.currency)}</select></label>
      <div class="actions"><button class="pill" data-act="hide">${S.hide ? 'Show amounts' : 'Hide amounts'}</button><button class="pill" data-act="backup">Save backup</button></div>
      <div class="actions"><button class="pill" data-act="csv">Export spreadsheet</button><label class="pill" style="flex:1;text-align:center;margin:0;line-height:30px;color:inherit">Restore backup<input id="restore" type="file" accept=".json,application/json" hidden></label></div>
      <p class="muted">${S.backup ? `Last backup ${nice(S.backup)}.` : 'No backup yet.'} Everything stays on this iPhone.</p>
      <div class="actions"><button class="primary" data-act="close">Done</button></div>`);
    $('#currency').onchange = e => { S.currency = e.target.value; save(); actions.settings(); };
    $('#restore').onchange = async e => {
      try {
        const next = normalize(JSON.parse(await e.target.files[0].text()));
        if (!confirm(`Replace the ${S.tx.length} records on this iPhone with the ${next.tx.length} in the file?`)) return;
        S = next; close(); save(); toast('Backup restored');
      } catch (err) { alert(err.message); }
    };
  },
  categories(type) {
    open(`<h2 style="margin-top:0">${type === 'in' ? 'Income' : 'Spending'} categories</h2>
      <ul>${S.cats[type].map(c => `<li><span>${esc(c)}</span><span><button class="link" data-act="renamecat" data-id="${type}:${esc(c)}" aria-label="Rename ${esc(c)}">Rename</button> <button class="link" data-act="dropcat" data-id="${type}:${esc(c)}" aria-label="Delete ${esc(c)}">Delete</button></span></li>`).join('')}</ul>
      <button class="link" data-act="addcat" data-id="${type}">Add category</button>
      <p class="muted">If a category has records, you can move them before deleting it.</p>
      <div class="actions"><button class="primary" data-act="settings">Back</button></div>`);
  },
  addcat(type) { if (newCategory(type)) actions.categories(type); },
  renamecat(id) {
    const type = id.slice(0, id.indexOf(':'));
    if (renameCat(type, id.slice(type.length + 1))) actions.categories(type);
  },
  dropcat(id) {
    const type = id.slice(0, id.indexOf(':')), name = id.slice(type.length + 1);
    if (S.cats[type].length === 1) return alert('Keep at least one category.');
    if (usingCat(type, name).length) return moveOut(type, name);
    if (confirm(`Delete ${name}?`)) deleteCat(type, name);
  },
  afford() {
    const x = Ti.safeToSpend(S, today());
    open(`<h2 style="margin-top:0">Can I afford it?</h2>${field('Price', 'price', '', DEC)}<div class="note" id="verdict">Type a price. Nothing is recorded.</div><div class="actions"><button class="primary" data-act="close">Done</button></div>`);
    sheet.querySelector('[name=price]').oninput = e => {
      const price = toPence(e.target.value), left = x.safe - price;
      $('#verdict').innerHTML = price <= 0 ? 'Type a price. Nothing is recorded.' : left < 0
        ? `Not yet. You would be ${money(-left)} short before ${nice(x.until)}.`
        : `Yes. ${money(left)} stays safe to spend, ${money(Math.floor(left / x.days))} a day instead of ${money(x.perDay)}.`;
    };
  },
  showMonth(n) { shown = +n; render(); },
  turn() { if (slice === null) face = (face + 1) % 4; slice = null; render(); },
  pick(i) { slice = slice === +i ? null : +i; render(); },
  select() { picking = picking ? null : new Set(); render(); },
  selectAll() { found().slice(0, 200).forEach(t => picking.add(t.id)); render(); },
  bulkDelete() {
    const undo = snapshot(), n = S.tx.filter(t => picking.has(t.id)).length;
    S.tx = S.tx.filter(t => !picking.has(t.id));
    picking = null;
    save();
    toast(`${n} records deleted`, undo);
  },
  seecat(cat) { tab = 'history'; query = cat; month = today().slice(0, 7); picking = null; render(); scrollTo(0, 0); },
  hide() { S.hide = !S.hide; save(); actions.settings(); },
  async backup() {
    if (await share(`ti11-backup-${today()}.json`, JSON.stringify(S), 'application/json')) { S.backup = today(); save(); }
  },
  csv() {
    // a leading = + - @ would run as a formula in a spreadsheet
    const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = recent().map(t => [t.date, t.type, (t.amount / 100).toFixed(2), t.cat, accName(t.acc), t.type === 'move' ? accName(t.to) : '', t.note].map(cell).join(','));
    share(`ti11-${today()}.csv`, ['date,type,amount,category,account,to,note', ...rows].join('\r\n'), 'text/csv');
  },
};

// iPhone share sheet (Save to Files); plain download elsewhere. False if cancelled.
async function share(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act],[data-go]');
  if (!b) return;
  if (b.dataset.go) { tab = b.dataset.go; picking = null; render(); scrollTo(0, 0); }
  else actions[b.dataset.act](b.dataset.id);
});
document.addEventListener('input', e => {
  if (e.target.id !== 'search') return;
  query = e.target.value;
  $('#list').innerHTML = historyList();
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'month') { month = el.value; render(); }
  else if (el.dataset.pick) { el.checked ? picking.add(el.dataset.pick) : picking.delete(el.dataset.pick); drawBulk(); }
  else if (el.id === 'bulkcat' && el.value) {
    const undo = snapshot(), sel = S.tx.filter(t => picking.has(t.id)), to = el.value;
    sel.forEach(t => t.cat = to);
    picking = null;
    save();
    toast(`${sel.length} moved to ${to}`, undo);
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) render(); });

navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
render();
