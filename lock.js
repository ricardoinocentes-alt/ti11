// App lock: Face ID (a passkey on this phone) with a 6-digit code as backup.
// This locks the screen; it does not encrypt the stored records.
// Kept apart from the records, so backup files never carry the code.
const LOCK = 'ti11-lock';
const lockData = () => JSON.parse(localStorage.getItem(LOCK) || 'null');
const lockSave = d => localStorage.setItem(LOCK, JSON.stringify(d));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const random = n => crypto.getRandomValues(new Uint8Array(n));

async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 300000 }, key, 256));
}

async function addFace() {
  try {
    const c = await navigator.credentials.create({ publicKey: {
      challenge: random(32), rp: { name: 'Ti11' }, user: { id: random(16), name: 'Ti11', displayName: 'Ti11' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000,
    } });
    lockSave({ ...lockData(), cred: b64(c.rawId) });
    toast('Face ID is on');
    actions.settings();
  } catch { toast('Face ID was not turned on'); }
}

async function faceUnlock() {
  try {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: random(32), userVerification: 'required', timeout: 60000,
      allowCredentials: [{ type: 'public-key', id: unb64(lockData().cred), transports: ['internal'] }],
    } });
    // bit 2 of the flags byte: the phone really checked who is holding it
    if (new Uint8Array(a.response.authenticatorData)[32] & 4) unlock();
  } catch { /* cancelled or not recognised: the code pad stays */ }
}

function unlock() {
  lockSave({ ...lockData(), fails: 0, until: 0 });
  document.getElementById('lock')?.remove();
  document.body.classList.remove('locked');
}

function lock() {
  const d = lockData();
  if (!d || document.getElementById('lock')) return;
  if (sheet.open) sheet.close();
  sheet.innerHTML = toastBox.innerHTML = toastBox.className = '';
  document.body.classList.add('locked');
  const el = document.createElement('div');
  el.id = 'lock';
  el.innerHTML = `<h1>Ti11</h1>${d.cred ? '<button class="primary" id="face">Unlock with Face ID</button>' : ''}
    <p class="muted" id="hint" aria-live="polite">${d.cred ? 'Or type your 6-digit code' : 'Type your 6-digit code'}</p>
    <div class="dots" aria-hidden="true"></div>
    <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(k => k ? `<button data-pin="${k}" ${k === '⌫' ? 'aria-label="Delete digit"' : ''}>${k}</button>` : '<span></span>').join('')}</div>`;
  document.body.append(el);
  let pin = '', busy = false;
  const dots = () => el.querySelector('.dots').textContent = '●'.repeat(pin.length) + '○'.repeat(6 - pin.length);
  dots();
  el.querySelector('#face')?.addEventListener('click', faceUnlock);
  el.querySelectorAll('[data-pin]').forEach(b => b.onclick = async () => {
    const now = lockData(), hint = el.querySelector('#hint');
    if (busy) return;
    if (Date.now() < now.until) return hint.textContent = `Too many tries. Wait ${Math.ceil((now.until - Date.now()) / 1000)} seconds.`;
    pin = b.dataset.pin === '⌫' ? pin.slice(0, -1) : pin + b.dataset.pin;
    dots();
    if (pin.length < 6) return;
    busy = true;
    const ok = await hashPin(pin, now.salt) === now.hash;
    busy = false;
    pin = '';
    if (ok) return unlock();
    const fails = now.fails + 1;
    // after 5 wrong codes every further try waits a minute
    lockSave({ ...now, fails, until: fails >= 5 ? Date.now() + 60000 : 0 });
    hint.textContent = 'Wrong code';
    dots();
  });
}

function setCode() {
  const boxes = 'type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required';
  open(`<form><h2 style="margin-top:0">6-digit code</h2>${field('New code', 'a', '', boxes)}${field('Same code again', 'b', '', boxes)}
    <p class="muted">If you forget it and Face ID fails, you have to delete Ti11 and restore a backup.</p>
    <div class="actions"><button type="button" class="pill" data-act="settings">Back</button><button class="primary">Save</button></div></form>`);
  sheet.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const { a, b } = Object.fromEntries(new FormData(e.target));
    if (!/^\d{6}$/.test(a) || a !== b) return toast('The two codes must match');
    const salt = b64(random(16));
    lockSave({ ...lockData(), salt, hash: await hashPin(a, salt), fails: 0, until: 0 });
    toast('Lock is on');
    actions.settings();
  };
}

function lockButtons() {
  const d = lockData();
  if (!d) return '<label>Lock</label><div class="actions"><button class="pill" data-act="setCode">Lock Ti11 with a code and Face ID</button></div>';
  return `<label>Lock is on${d.cred ? ', with Face ID' : ''}</label><div class="actions">${!d.cred && window.PublicKeyCredential ? '<button class="pill on" data-act="addFace">Turn on Face ID</button>' : ''}<button class="pill" data-act="setCode">Change code</button><button class="pill" data-act="lockOff">Turn off</button></div>`;
}

Object.assign(actions, {
  setCode, addFace,
  lockOff() { if (confirm('Turn off the lock?')) { localStorage.removeItem(LOCK); actions.settings(); } },
});

document.addEventListener('visibilitychange', () => { if (document.hidden) lock(); });
lock();
