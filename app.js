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

let S = fresh(), tab = 'home', query = '';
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
  toastBox.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`;
  toastBox.className = 'show';
  if (undo) toastBox.querySelector('button').onclick = () => { toastBox.className = ''; undo(); };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastBox.className = '', 5000);
}

const txRow = t => `<li><button class="main" data-act="edit" data-id="${esc(t.id)}"><span>${esc(title(t))}<br><span class="muted">${esc(t.type === 'move' ? 'Transfer' : t.cat)}, ${nice(t.date)}</span></span>${signed(t)}</button></li>`;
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

const screens = {
  home() {
    const x = Ti.safeToSpend(S, today()), m = Ti.month(S, today().slice(0, 7));
    const tilt = m.in + m.out ? ((m.out - m.in) / (m.in + m.out)) * 7 : 0; // heavier side goes down
    const soon = upcoming(Ti.iso(new Date(Date.now() + 14 * 864e5)));
    return `<header><h1>Ti11</h1><button class="link" data-act="settings">Settings</button></header>
      <section class="hero">
        <div class="muted">Safe to spend until ${nice(x.until)}</div>
        <div class="big ${x.safe < 0 ? 'warn' : ''}">${money(x.safe)}</div>
        <div class="muted">${money(x.perDay)} a day for ${x.days} days. Balance ${money(x.balance)}</div>
      </section>
      <div class="seesaw" role="img" aria-label="This month: in ${fmt(m.in)}, out ${fmt(m.out)}">
        <div class="beam" style="--tilt:${tilt.toFixed(1)}deg">
          <div class="load in">${money(m.in)}<small>in this month</small></div>
          <div class="load">${money(m.out)}<small>out this month</small></div>
        </div>
        <div class="pivot"></div>
      </div>
      ${backupNote()}
      ${soon.length ? `<h2>Coming up</h2><ul>${soon.map(recRow).join('')}</ul>` : ''}
      <h2>Latest</h2>
      ${S.tx.length ? `<ul>${recent().slice(0, 6).map(txRow).join('')}</ul>` : `<div class="note">Start with what you have now: set your account balance in <button class="link" data-act="settings">Settings</button>. Then tap + to record your first spend.</div>`}`;
  },

  history() {
    return `<h1>History</h1><input id="search" type="search" placeholder="Search notes and categories" aria-label="Search" value="${esc(query)}"><ul id="list">${historyList()}</ul>`;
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
    const hist = months.map(k => [k, Ti.month(S, k)]), max = Math.max(1, ...hist.map(([, v]) => Math.max(v.in, v.out)));
    return `<h1>Insights</h1>
      ${notes.length ? notes.map(n => `<div class="note">${n}</div>`).join('') : '<div class="note">Record a few days of spending and patterns show up here.</div>'}
      <h2>Where it went this month</h2>
      <ul>${cats.map(([c, v]) => `<li><span class="grow">${esc(c)}<div class="bar"><i style="width:${v / cats[0][1] * 100}%"></i></div></span>${money(v)}</li>`).join('') || '<li class="muted">Nothing spent yet.</li>'}</ul>
      <h2>Last six months</h2>
      <ul>${hist.map(([k, v]) => `<li><span style="width:44px">${Ti.date(k + '-01').toLocaleDateString('en-GB', { month: 'short' })}</span><span class="grow"><div class="bar"><i style="width:${v.in / max * 100}%"></i></div><div class="bar"><i style="width:${v.out / max * 100}%;background:var(--ink)"></i></div></span><span class="muted" style="width:96px;text-align:right">${money(v.in - v.out)}</span></li>`).join('')}</ul>
      <p class="muted">Mint is money in, the second bar is money out, the figure is what was left.</p>`;
  },
};

function historyList() {
  const q = query.toLowerCase();
  const found = recent().filter(t => !q || `${t.note} ${t.cat} ${accName(t.acc)}`.toLowerCase().includes(q));
  return found.slice(0, 200).map(txRow).join('') || `<li class="muted">${q ? 'No matches.' : 'Nothing recorded yet.'}</li>`;
}

function render() {
  document.body.classList.toggle('hide', S.hide);
  view.innerHTML = screens[tab]();
  document.querySelectorAll('nav [data-go]').forEach(b => b.toggleAttribute('aria-current', b.dataset.go === tab));
}

/* ---------- sheets ---------- */

function open(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); }
const close = () => sheet.close();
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

// records and regular payments filed under a category
const usingCat = (type, name) => [...S.rec.filter(r => r.type === type && r.cat === name), ...recent().filter(t => t.type === type && t.cat === name)];

function deleteCat(type, name) {
  S.cats[type].splice(S.cats[type].indexOf(name), 1);
  if (type === 'out') delete S.budgets[name];
  save();
  actions.categories(type);
  toast(`${name} deleted`);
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
    picked.forEach(t => t.cat = to);
    if (picked.length === items.length) deleteCat(type, name);
    else { save(); moveOut(type, name); }
    toast(`${picked.length} moved to ${to}`);
  };
  sheet.querySelector('#keep').onclick = () => { if (confirm(`Delete ${name}? ${items.length} records keep that name.`)) deleteCat(type, name); };
}

// quick add: type the amount, tap a category, done
function add() {
  const d = { type: 'out', amount: '', acc: localStorage.getItem('ti11-acc') || S.accounts[0].id, to: S.accounts[1]?.id, date: today(), note: '' };
  if (!S.accounts.some(a => a.id === d.acc)) d.acc = S.accounts[0].id;
  const pence = () => toPence(d.amount);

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
    // most used first, so the usual tap is the nearest
    const used = {};
    for (const t of S.tx.slice(-200)) if (t.type === d.type) used[t.cat] = (used[t.cat] || 0) + 1;
    const cats = d.type === 'move' ? [] : [...S.cats[d.type]].sort((a, b) => (used[b] || 0) - (used[a] || 0));
    open(`<div class="seg">${[['out', 'Spent'], ['in', 'Received'], ...(S.accounts.length > 1 ? [['move', 'Transfer']] : [])].map(([v, l]) => `<button class="pill ${d.type === v ? 'on' : ''}" data-type="${v}">${l}</button>`).join('')}<button class="pill" data-act="close">Close</button></div>
      <div class="amount num" aria-live="polite">${esc(d.amount || '0')} <span class="muted">${esc(S.currency)}</span></div>
      <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map(k => `<button data-key="${k}" ${k === '⌫' ? 'aria-label="Delete digit"' : ''}>${k}</button>`).join('')}</div>
      ${d.type === 'move' ? '<div class="actions"><button class="primary" data-cat="">Save transfer</button></div>' : `<div class="muted">Tap a category to save</div><div class="chips">${cats.map(c => `<button class="pill" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}<button class="pill link" id="newcat">+ New</button></div>`}
      <label>Note (optional)<input id="note" value="${esc(d.note)}" autocomplete="off" placeholder="Where or what"></label>
      <div class="row"><input id="when" type="date" value="${d.date}" aria-label="Date"><select id="acc" aria-label="From account">${accOptions(d.acc)}</select>${d.type === 'move' ? `<select id="to" aria-label="To account">${accOptions(d.to)}</select>` : ''}</div>`);
    sheet.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { d.type = b.dataset.type; draw(); });
    sheet.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => commit(b.dataset.cat));
    const fresh = sheet.querySelector('#newcat');
    if (fresh) fresh.onclick = () => { if (newCategory(d.type)) draw(); };
    sheet.querySelectorAll('[data-key]').forEach(b => b.onclick = () => {
      const k = b.dataset.key;
      if (k === '⌫') d.amount = d.amount.slice(0, -1);
      else if (/^\d{0,7}(\.\d{0,2})?$/.test(d.amount + k)) d.amount += k;
      sheet.querySelector('.amount').firstChild.textContent = (d.amount || '0') + ' ';
    });
    sheet.querySelector('#note').oninput = e => d.note = e.target.value;
    sheet.querySelector('#when').onchange = e => d.date = e.target.value;
    sheet.querySelector('#acc').onchange = e => d.acc = e.target.value;
    const to = sheet.querySelector('#to');
    if (to) to.onchange = e => d.to = e.target.value;
  }
  draw();
}

const actions = {
  add, close,
  edit(id) {
    const t = S.tx.find(x => x.id === id);
    const cats = t.type === 'move' ? '' : `<label>Category<select name="cat">${options([...new Set([...S.cats[t.type], t.cat])].map(c => [c, c]), t.cat)}</select></label>`;
    form('Edit record', field('Amount', 'amount', pounds(t.amount), DEC) + cats + `<label>Account<select name="acc">${accOptions(t.acc)}</select></label>` + field('Date', 'date', t.date, 'type="date" required') + field('Note', 'note', t.note),
      f => { if (toPence(f.amount) <= 0) return false; Object.assign(t, f, { amount: toPence(f.amount) }); },
      () => remove(S.tx, t, 'Record'));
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
      '<p class="muted">Money set aside stays in your account but is left out of safe to spend.</p>',
      f => {
        if (toPence(f.target) <= 0) return false;
        const data = { ...f, target: toPence(f.target), saved: toPence(f.saved) };
        if (g) Object.assign(g, data); else S.goals.push({ id: uid(), ...data });
      },
      g && (() => remove(S.goals, g, 'Goal')));
  },
  account(id) {
    const a = S.accounts.find(x => x.id === id);
    const now = a ? Ti.balances(S, today())[a.id] : 0;
    form(a ? 'Edit account' : 'New account',
      field('Name', 'name', a?.name, 'required') + field('Balance today', 'balance', (now / 100).toFixed(2), 'inputmode="text" autocomplete="off"') + '<p class="muted">Use a minus sign for a credit card you owe on.</p>',
      f => {
        if (a) { a.name = f.name; a.start += toPence(f.balance) - now; }
        else S.accounts.push({ id: uid(), name: f.name, start: toPence(f.balance) });
      });
  },
  settings() {
    open(`<h2 style="margin-top:0">Settings</h2>
      <ul>${S.accounts.map(a => `<li><button class="main" data-act="account" data-id="${esc(a.id)}"><span>${esc(a.name)}</span>${money(Ti.balances(S, today())[a.id])}</button></li>`).join('')}</ul>
      <button class="link" data-act="account">Add account</button>
      <label>Categories</label>
      <div class="actions"><button class="pill" data-act="categories" data-id="out">Spending</button><button class="pill" data-act="categories" data-id="in">Income</button></div>
      <label>Payday (day of month)<input id="payday" type="number" min="1" max="31" inputmode="numeric" value="${S.payday}"></label>
      <label>Currency<select id="currency">${options([['GBP', 'Pound'], ['EUR', 'Euro'], ['USD', 'US dollar'], ['BRL', 'Brazilian real']], S.currency)}</select></label>
      <div class="actions"><button class="pill" data-act="hide">${S.hide ? 'Show amounts' : 'Hide amounts'}</button><button class="pill" data-act="backup">Save backup</button></div>
      <div class="actions"><button class="pill" data-act="csv">Export spreadsheet</button><label class="pill" style="flex:1;text-align:center;margin:0;line-height:30px;color:inherit">Restore backup<input id="restore" type="file" accept=".json,application/json" hidden></label></div>
      <p class="muted">${S.backup ? `Last backup ${nice(S.backup)}.` : 'No backup yet.'} Everything stays on this iPhone.</p>
      <div class="actions"><button class="primary" data-act="close">Done</button></div>`);
    $('#payday').onchange = e => { S.payday = Math.min(31, Math.max(1, +e.target.value || 1)); save(); };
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
      <ul>${S.cats[type].map(c => `<li><span>${esc(c)}</span><button class="link" data-act="dropcat" data-id="${type}:${esc(c)}" aria-label="Delete ${esc(c)}">Delete</button></li>`).join('')}</ul>
      <button class="link" data-act="addcat" data-id="${type}">Add category</button>
      <p class="muted">If a category has records, you can move them before deleting it.</p>
      <div class="actions"><button class="primary" data-act="settings">Back</button></div>`);
  },
  addcat(type) { if (newCategory(type)) actions.categories(type); },
  dropcat(id) {
    const type = id.slice(0, id.indexOf(':')), name = id.slice(type.length + 1);
    if (S.cats[type].length === 1) return alert('Keep at least one category.');
    if (usingCat(type, name).length) return moveOut(type, name);
    if (confirm(`Delete ${name}?`)) deleteCat(type, name);
  },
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
  if (b.dataset.go) { tab = b.dataset.go; render(); scrollTo(0, 0); }
  else actions[b.dataset.act](b.dataset.id);
});
document.addEventListener('input', e => {
  if (e.target.id !== 'search') return;
  query = e.target.value;
  $('#list').innerHTML = historyList();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) render(); });

navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
render();
