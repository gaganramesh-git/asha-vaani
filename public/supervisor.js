// The ANM's page: log in, add ASHAs, and see her ASHAs' visits and open danger flags. Read-only for records.
// Every name and value here was typed or spoken by someone else, so it is only ever set as text.
const $ = id => document.getElementById(id);
const REFRESH = 30_000;
const FLAGS = {
  bp_pregnancy: 'High BP in pregnancy (≥140/90)',
  severe_anaemia: 'Severe anaemia (Hb below 7)',
  low_birth_weight: 'Low birth weight (below 2.5 kg)',
};
const VISITS = { ANC: 'Pregnancy check', PNC: 'After delivery', newborn: 'Newborn', immunisation: 'Immunisation', TB: 'TB' };
let timer = null;

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};

async function api(method, path, body) {
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json };
}

const when = ms => (ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never');
const day = iso => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const thisMonth = () => new Date().toISOString().slice(0, 7);

function reading(v) {
  return [
    v.bp_systolic != null ? `BP ${v.bp_systolic}/${v.bp_diastolic ?? '?'}` : '',
    v.hb != null ? `Hb ${v.hb}` : '',
    v.weight_kg != null ? `Weight ${v.weight_kg} kg` : '',
    v.months_pregnant != null ? `${v.months_pregnant} months pregnant` : '',
  ].filter(Boolean).join(' · ');
}

function renderFlags(ashas) {
  const open = ashas.flatMap(a => a.openFlags.map(f => ({ ...f, asha: a })));
  open.sort((x, y) => String(y.visit.date).localeCompare(String(x.visit.date)));
  if (!open.length) { $('flags').replaceChildren(el('p', 'No danger signs are waiting. Every flagged visit has been referred.', 'ok')); return; }
  $('flags').replaceChildren(...open.map(({ visit, patient, asha }) => {
    const box = el('div', null, 'flag');
    const who = patient ? `${patient.name}${patient.kind === 'newborn' ? '’s baby' : ''}, ward ${patient.ward}` : 'Unknown patient';
    box.append(
      el('p', who, 'who'),
      el('p', visit.flags.map(f => FLAGS[f] ?? f).join(' + ')),
      el('p', `${reading(visit)}${reading(visit) ? ' · ' : ''}seen ${day(visit.date)} by ${asha.name}`, 'muted'),
    );
    return box;
  }));
}

function renderAshas(ashas) {
  if (!ashas.length) { $('ashas').replaceChildren(el('p', 'No ASHAs yet. Add one below, then give her the username and password.', 'muted')); return; }
  $('ashas').replaceChildren(...ashas.map(a => {
    const card = el('article', null, 'page');
    const month = a.visits.filter(v => String(v.date).startsWith(thisMonth()));
    const byId = new Map(a.patients.map(p => [p.id, p]));
    card.append(
      el('h3', `${a.name} (${a.username})`),
      el('p', `${month.length} visit(s) this month · ${a.openFlags.length} waiting for referral · last sync ${when(a.lastSyncAt)}`, 'muted'),
    );
    if (a.visits.length) {
      const table = el('table');
      const head = el('tr');
      ['Date', 'Patient', 'Visit', 'Reading'].forEach(h => head.append(el('th', h)));
      table.append(head);
      for (const v of a.visits.slice(0, 8)) {
        const p = byId.get(v.patient_id);
        const row = el('tr', null, v.flags?.length && !v.referred ? 'danger' : '');
        [day(v.date), p ? `${p.name}, ward ${p.ward}` : '—', VISITS[v.visit_type] ?? v.visit_type ?? '—', `${reading(v)}${v.referred ? ' · referred' : ''}`]
          .forEach(t => row.append(el('td', t)));
        table.append(row);
      }
      card.append(table);
    }
    return card;
  }));
}

async function refresh() {
  clearTimeout(timer);
  let res;
  try { res = await api('GET', '/api/supervisor'); } catch { $('refreshed').textContent = 'No network. Showing the last data loaded.'; timer = setTimeout(refresh, REFRESH); return; }
  if (res.status === 401) return showSignedOut();
  if (res.status === 403) { $('login-error').textContent = 'This is an ASHA account. Open the ASHA register instead.'; return showSignedOut(); }
  if (res.status !== 200) { $('refreshed').textContent = 'Could not load. Trying again shortly.'; timer = setTimeout(refresh, REFRESH); return; }
  $('anm-name').textContent = `${res.json.anm.name} (${res.json.anm.username})`;
  renderFlags(res.json.ashas);
  renderAshas(res.json.ashas);
  $('refreshed').textContent = `Updated ${when(Date.now())}`;
  timer = setTimeout(refresh, REFRESH);
}

function showSignedOut() {
  clearTimeout(timer);
  $('signed-out').hidden = false;
  $('signed-in').hidden = true;
  $('anm-logout').hidden = true;
}

function showSignedIn() {
  $('signed-out').hidden = true;
  $('signed-in').hidden = false;
  $('anm-logout').hidden = false;
  refresh();
}

function errorText(res, fallback) {
  if (res.status === 409) return 'That username is taken. Choose another.';
  if (res.status === 429) return 'Too many wrong passwords. Try again in 15 minutes.';
  if (res.status === 401) return 'Wrong username or password.';
  return res.json?.error ? `${res.json.error[0].toUpperCase()}${res.json.error.slice(1)}.` : fallback;
}

$('anm-login').addEventListener('submit', async e => {
  e.preventDefault();
  $('login-error').textContent = '';
  const res = await api('POST', '/api/login', { username: $('login-username').value.trim(), password: $('login-password').value }).catch(() => null);
  if (!res) { $('login-error').textContent = 'No network.'; return; }
  if (res.status !== 200) { $('login-error').textContent = errorText(res, 'Could not log in.'); return; }
  $('login-password').value = '';
  if (res.json.user.role !== 'anm') { location.href = './'; return; }
  showSignedIn();
});

$('anm-signup').addEventListener('submit', async e => {
  e.preventDefault();
  $('signup-error').textContent = '';
  const res = await api('POST', '/api/signup', { name: $('signup-name').value.trim(), username: $('signup-username').value.trim(), password: $('signup-password').value }).catch(() => null);
  if (!res) { $('signup-error').textContent = 'No network.'; return; }
  if (res.status !== 201) { $('signup-error').textContent = errorText(res, 'Could not create the account.'); return; }
  $('signup-password').value = '';
  showSignedIn();
});

$('add-asha').addEventListener('submit', async e => {
  e.preventDefault();
  $('asha-error').textContent = '';
  $('asha-made').textContent = '';
  const username = $('asha-username').value.trim();
  const res = await api('POST', '/api/ashas', { name: $('asha-name').value.trim(), username, password: $('asha-password').value }).catch(() => null);
  if (!res) { $('asha-error').textContent = 'No network.'; return; }
  if (res.status !== 201) { $('asha-error').textContent = errorText(res, 'Could not add the ASHA.'); return; }
  e.target.reset();
  $('asha-made').textContent = `Added ${res.json.user.name}. She logs in on the register with username “${username}” and the password you set.`;
  refresh();
});

$('anm-logout').addEventListener('click', async () => {
  await api('POST', '/api/logout', {}).catch(() => {});
  showSignedOut();
});

// The static demo has no server: say so instead of showing forms that cannot work.
fetch('/api/config').then(r => (r.ok ? r.json() : null)).catch(() => null).then(async config => {
  if (!config?.accounts) { $('no-server').hidden = false; return; }
  const me = await api('GET', '/api/me').catch(() => null);
  if (me?.status === 200 && me.json.user.role === 'anm') showSignedIn(); else showSignedOut();
});
