// Gate G7 (and the browser half of G4/G5): drives the real page in headless Chrome over the DevTools protocol.
// No dependencies: Node's built-in fetch and WebSocket. Prints one line per check; exit 1 if any fails.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
const PORT = 3170, DEBUG = 9337, APP = `http://127.0.0.1:${PORT}/`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok) }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` -> ${detail}`}`); };

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const events = [];
  ws.onmessage = m => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else events.push(msg); };
  const send = (method, params = {}) => new Promise(res => { pending.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page error');
    return r.result?.result?.value;
  };
  return { ws, send, evaluate, events };
}

async function openPage(width = 360, height = 780) {
  const target = await (await fetch(`http://127.0.0.1:${DEBUG}/json/new?about:blank`, { method: 'PUT' })).json();
  const page = await connect(target.webSocketDebuggerUrl);
  await page.send('Runtime.enable'); await page.send('Log.enable'); await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await page.send('Page.navigate', { url: APP });
  await wait(1200);
  return page;
}

// Helpers injected into the page: type a sentence the way the demo box does, and read the screen.
const HELPERS = `
  const $ = id => document.getElementById(id);
  const w = ms => new Promise(r => setTimeout(r, ms));
  const lang = async l => { document.querySelector('[data-lang="' + l + '"]').click(); await w(150); };
  const say = async t => { const i = $('typed'); i.value = t; i.form.requestSubmit(); await w(250); return $('ask').innerText; };
  const reset = async () => { document.querySelector('[data-tab="register"]')?.click(); $('reset').click(); await w(200); };
  // Sideways scroll, or any visible button, link or label cut off at the screen's right edge.
  // Measured against the screen (clientWidth): on a phone, innerWidth grows with an over-wide page and hides the problem.
  const overflow = () => { const screen = document.documentElement.clientWidth; return document.documentElement.scrollWidth > screen ||
    [...document.querySelectorAll('header *, button, a, #ask, #tabs')].some(n => n.offsetParent && n.getBoundingClientRect().right > screen + 1); };
`;

// A server left over from a stopped run would be tested instead of this folder.
for (const url of [APP, `http://127.0.0.1:${DEBUG}/json/version`]) if (await fetch(url).catch(() => null)) { console.log(`FAIL an earlier test run is still using ${url}: stop it first`); process.exit(1); }
const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT), WISPR_API_KEY: '' }, stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'asha-smoke-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--disable-gpu', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${DEBUG}/json/version`); await fetch(APP); break; } catch { await wait(250); } }
  const a = await openPage();

  // Hindi visit end to end.
  const hi = await a.evaluate(`${HELPERS} await reset(); await lang('hi');
    const out = [await say('Sunita Devi, saat mahine pregnant, BP 140 by 90 tha, iron tablets diye, next check-up Tuesday')];
    out.push(await say('teen'), await say('Nahi, BP 150 tha'), await say('haan'));
    return { out, banner: !$('banner').hidden, overflow: overflow() };`);
  check('G7 Hindi visit asks which Sunita, corrects and saves', /सुनीता/.test(hi.out[0]) && /सेव/.test(hi.out[3]), hi.out.join(' | '));
  check('G7 Hindi danger banner shows', hi.banner);
  check('G7 Hindi: no sideways scroll at 360 px', !hi.overflow);

  // English new patient, asked ward and pregnancy.
  const en = await a.evaluate(`${HELPERS} await reset(); await lang('en');
    const out = []; for (const t of ['Geeta Devi BP 160 by 110', 'yes', 'ward 2', 'yes', 'yes']) out.push(await say(t));
    return { out, overflow: overflow() };`);
  check('G7 English new-patient visit saves', /Which ward/.test(en.out[1]) && /pregnant/.test(en.out[2]) && /^Saved/.test(en.out[4]), en.out.join(' | '));
  check('G7 English: no sideways scroll at 360 px', !en.overflow);

  // Kannada.
  const kn = await a.evaluate(`${HELPERS} await reset(); if (!document.querySelector('[data-lang="kn"]')) return { missing: true }; await lang('kn');
    const out = []; for (const t of ['ಸುನೀತಾ ದೇವಿ ಬಿಪಿ 140 ಬೈ 90', 'ಮೂರು', 'ಹೌದು']) out.push(await say(t));
    return { out, overflow: overflow(), htmlLang: document.documentElement.lang };`);
  check('G7 Kannada language button exists', !kn.missing);
  check('G7 Kannada visit is asked and saved in Kannada', !kn.missing && kn.out.every(t => /[\u0C80-\u0CFF]/.test(t)), kn.out?.join(' | '));
  check('G7 Kannada: no sideways scroll at 360 px', !kn.missing && !kn.overflow);

  // The widest reading (three digits on both sides) must fit on a phone in every language.
  const wide = await a.evaluate(`${HELPERS} const r = {}; for (const l of ['hi', 'en', 'kn']) { await reset(); await lang(l);
    await say(l === 'kn' ? 'ಪೂಜಾ ಬಿಪಿ 160 ಬೈ 110' : 'Pooja BP 160 by 110'); r[l] = !overflow(); } await reset(); return r;`);
  check('G7 BP 160/110 fits on a 360 px phone in every language', wide.hi && wide.en && wide.kn, JSON.stringify(wide));

  // Three numbers are checked together: all of them large on the screen, one yes saves, and it fits a phone.
  const joint = await a.evaluate(`${HELPERS} const r = {}; for (const l of ['hi', 'en', 'kn']) { await reset(); await lang(l);
    await say(l === 'kn' ? 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ಎಚ್‌ಬಿ 10.5 ತೂಕ 52.5 ಕೆಜಿ' : 'Pooja BP 120 by 80 Hb 10.5 weight 52.5 kilo');
    const big = $('focus-value').innerText.replace(/\\s/g, ''); const fits = !overflow() && !$('focus').hidden;
    const widest = $('focus').querySelectorAll('.cell').length; const saved = await say(l === 'kn' ? 'ಹೌದು' : l === 'hi' ? 'haan' : 'yes');
    await reset(); await say('Meena BP 160 by 110 Hb 10.5 weight 52.5 kilo'); if (overflow() || $('focus').hidden || $('focus').querySelectorAll('.cell').length <= widest) r.wide = 'too wide in ' + l; r[l] = { big, fits, ok: /120.*80.*10\\.5.*52\\.5/.test(big) && fits && /सेव|Saved|ಉಳಿಸ/.test(saved) }; } await reset(); return r;`);
  check('G7 three numbers: all shown large, one yes saves, in every language', ['hi', 'en', 'kn'].every(l => joint[l].ok) && !joint.wide, JSON.stringify(joint));

  // A saved BP is put right by voice: the new one is shown large, one yes changes the same visit.
  const late = await a.evaluate(`${HELPERS} const r = {}; for (const [l, open, yes, fix] of [['hi', 'Pooja BP 120 by 80', 'haan', 'बीपी 120 बाय 80 नहीं 130 बाय 85 था'], ['en', 'Pooja BP 120 by 80', 'yes', 'her BP was 130 by 85, not the earlier one'], ['kn', 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು', 'ಬಿಪಿ 120 ಬೈ 80 ಅಲ್ಲ 130 ಬೈ 85']]) { await reset(); await lang(l);
    await say(open); await say(yes); await say(fix); const big = $('focus-value').innerText.replace(/\\s/g, ''); const said = await say(yes); r[l] = { big, said, ok: /130.*85/.test(big) && /बदल दिया|Changed|ಬದಲಾಯಿಸಲಾಗಿದೆ/.test(said) }; } await reset(); return r;`);
  check('a saved BP is corrected by voice in every language', ['hi', 'en', 'kn'].every(l => late[l].ok), JSON.stringify(late));

  // "Visits done (N)": one tap shows every saved visit, not only the last few, with all that was recorded.
  const done = await a.evaluate(`${HELPERS} const r = {}; for (const l of ['hi', 'en', 'kn']) { await reset(); await lang(l === 'hi' ? 'en' : 'hi'); await lang('en');
    const had = Number($('done-count').textContent);
    for (const v of ['Pooja BP 121 by 81, Hb 11, iron given, next visit on 20 December', 'Meena BP 122 by 82', 'Kamla BP 123 by 83', 'Pooja BP 124 by 84', 'Meena BP 125 by 85', 'Kamla BP 126 by 86', 'Pooja BP 127 by 87, 7 months pregnant']) { await say(v); for (let i = 0; i < 3 && !/Saved/.test($('ask').innerText); i++) await say('yes'); if (/\\?/.test($('ask').innerText)) await say('no'); }
    await lang(l); $('record').open = false; $('show-done').click(); await w(100); const text = $('ledger').innerText; const top = $('done').getBoundingClientRect().top;
    r[l] = { had, now: Number($('done-count').textContent), rows: document.querySelectorAll('#ledger li:not(.day)').length, open: $('record').open, top, over: overflow(), button: $('show-done').innerText, all: [121, 122, 123, 124, 125, 126, 127].every(n => text.includes(n + '/')), first: document.querySelector('#ledger li:not(.day)').innerText, last: [...document.querySelectorAll('#ledger li:not(.day)')].find(x => x.innerText.includes('121/')).innerText }; } await reset(); return r;`);
  check('"Visits done" lists every saved visit with its details, in every language', Object.values(done).every(d => d.now === d.had + 7 && d.rows === d.now && d.open && !d.over && d.all && d.top >= 0 && d.top < 700 && /127/.test(d.first)) && /Hb 11/.test(done.en.last) && /Iron/.test(done.en.last) && /20 December/.test(done.en.last) && !/[A-Za-z]/.test(done.hi.last + done.kn.last), JSON.stringify(done));

  // In Kannada, the visit page shows no English interface words (names, BP, ANM, WhatsApp and SMS are the same in every language).
  const knPage = await a.evaluate(`${HELPERS} await reset(); await lang('kn'); $('record').open = true;
    await say('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80'); $('cancel-visit').click(); await w(100);
    const text = [$('stage').innerText, $('record').innerText, document.querySelector('header .tools').innerText].join(' ');
    $('cancel-visit').click(); await w(800); await reset(); return text;`);
  const english = knPage.match(/\b(Press|Cancel|visit|Visit|Patient|confirmed|confirm|Weight|Next|Really|again|known|saved|Other|Speak|Listening|Answers|months|Ward)\b/g);
  check('G7 the Kannada visit page has no English interface words', !english, (english ?? []).join(', '));

  // Feature 2 and B1: sample visits make an overdue follow-up appear first.
  const due = await a.evaluate(`${HELPERS} await reset(); await lang('en'); return [...document.querySelectorAll('#followups li')].map(li => li.innerText);`);
  check('G5 missed-visit list shows overdue first', /late/i.test(due[0] ?? ''), JSON.stringify(due));

  // Feature 1: a flagged sample visit offers WhatsApp and SMS, and can be marked seen.
  const ref = await a.evaluate(`${HELPERS} await reset(); await lang('en'); $('record').open = true;
    const wa = document.querySelector('#ledger a.wa'), sms = document.querySelector('#ledger a.sms');
    const before = document.querySelector('#ledger').innerText;
    document.querySelector('#ledger button.refer')?.click(); await w(100);
    document.querySelector('#ledger button.seen')?.click(); await w(100);
    return { wa: wa?.href ?? '', sms: sms?.href ?? '', before, after: document.querySelector('#ledger').innerText };`);
  check('G5 referral offers a WhatsApp message', ref.wa.startsWith('https://wa.me/?text=') && decodeURIComponent(ref.wa).includes('Pooja'), ref.wa);
  check('G5 referral offers an SMS message', ref.sms.startsWith('sms:'), ref.sms);
  check('G5 referral moves to "ANM saw her"', /ANM saw/.test(ref.after), ref.after);

  // Feature 4: claim sheet.
  const claim = await a.evaluate(`${HELPERS} await reset(); await lang('en'); const c = $('claim'); if (!c) return null;
    $('record').open = true; c.open = true; return { text: c.innerText, print: Boolean(c.querySelector('button.print')) };`);
  check('G5 claim sheet lists counts and can print', claim && /Pregnancy/.test(claim.text) && /Referred/.test(claim.text) && claim.print, claim?.text);
  check('G5 claim sheet shows no money amounts', claim && !/₹|Rs\\.?\\s?\\d/.test(claim.text));

  // "Meena ka baby": a separate patient, shown as the baby everywhere, never the mother's weight.
  const baby = await a.evaluate(`${HELPERS} await reset(); await lang('hi'); const asked = await say('meena ka baby ka vazan 2.1 kilo'); const red = !$('banner').hidden; const over = overflow();
    document.querySelector('#quick button').click(); await w(250); const who = $('who').innerText; await say('haan'); $('record').open = true; const row = document.querySelector('#ledger li:not(.day)').innerText; await reset(); return { asked, red, over, who, row };`);
  check('G4 "Meena ka baby" is saved as the baby, not as Meena', /मीना का बच्चा/.test(baby.asked) && baby.red && !baby.over && /मीना का बच्चा/.test(baby.who) && /मीना का बच्चा/.test(baby.row) && /2\.1/.test(baby.row), JSON.stringify(baby));

  // Every main feature is one tap away on the main page, and the report opens by tap or voice without any drawer.
  const menu = {}; for (const l of ['hi', 'en', 'kn']) menu[l] = await a.evaluate(`${HELPERS} await reset(); await lang('${l}'); $('record').open = false;
    const seen = n => Boolean(n && n.offsetParent && n.getBoundingClientRect().height > 0);
    const buttons = [...document.querySelectorAll('#shortcuts button[data-say]')]; const visible = buttons.filter(seen).length, tall = buttons.every(b => b.offsetHeight >= 44); const over = overflow();
    const answers = []; for (const b of buttons) { b.click(); await w(250); answers.push($('ask').innerText); }
    const table = $('claim-table'); const byTap = $('claim').open && seen(table) && table.getBoundingClientRect().top < innerHeight; $('claim').open = false;
    await say('nanna monthly report ready maadu'); const byVoice = $('claim').open && seen(table);
    await say(${l === 'kn' ? "'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80'" : "'Pooja BP 120 by 80'"}); const during = seen($('shortcuts')); await reset();
    return { visible, tall, over, answers, byTap, byVoice, during };`);
  check('G5 the main features are buttons on the main page, in every language', Object.values(menu).every(m => m.visible === 4 && m.tall && !m.over && m.answers.every(Boolean) && new Set(m.answers).size === 4), JSON.stringify(menu).slice(0, 700));
  check('G5 the monthly report opens on the main page by tap and by voice', Object.values(menu).every(m => m.byTap && m.byVoice), JSON.stringify(menu).slice(0, 300));
  check('G5 the buttons give way while a visit is open', Object.values(menu).every(m => !m.during));

  // A danger symptom said in words: red banner, its own row, then the high-risk list. And the wrong patient, the mother's BP, help.
  const free = {}; for (const [l, t, yes] of [['hi', 'Pooja ko khoon aa raha hai aur tez bukhar hai, BP 120 by 80, agla visit 20 December', 'haan'], ['en', 'Pooja BP 120 by 80, she is bleeding and has a fever, next visit 20 December', 'yes'], ['kn', 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ರಕ್ತಸ್ರಾವ ಆಗುತ್ತಿದೆ ಜ್ವರ ಇದೆ ಮುಂದಿನ ಭೇಟಿ 20 ಡಿಸೆಂಬರ್', 'ಹೌದು']])
    free[l] = await a.evaluate(`${HELPERS} await reset(); await lang('${l}'); await say(${JSON.stringify(t)}); $('record').open = true;
      const banner = $('banner').hidden ? '' : $('banner-text').innerText, card = $('card').innerText, over = overflow(); await say('${yes}'); const risk = $('highrisk').innerText; await reset(); return { banner, card, over, risk };`);
  const blood = { hi: /खून बह रहा है/, en: /bleeding/i, kn: /ರಕ್ತಸ್ರಾವ/ };
  check('G4 spoken danger symptoms: red banner, written down, and on the high-risk list, in every language', Object.entries(free).every(([l, f]) => blood[l].test(f.banner) && blood[l].test(f.card) && blood[l].test(f.risk) && /20/.test(f.card) && !f.over), JSON.stringify(free).slice(0, 900));
  const fixes = await a.evaluate(`${HELPERS} await reset(); await lang('en'); await say('Pooja BP 120 by 80'); await say('wait it was Meena not Pooja'); const who = $('who').innerText; await reset();
    await say('Rekha BP 150 by 100'); const asked = $('ask').innerText, buttons = document.querySelectorAll('#quick button').length; document.querySelector('#quick button').click(); await w(250); const mother = $('who').innerText, red = !$('banner').hidden; await reset();
    const help = await say('help'); const over = overflow(); await reset(); return { who, asked, buttons, mother, red, help, over };`);
  check("G4 wrong patient corrected by voice; the mother's BP is hers; help explains", /^Meena/.test(fixes.who) && /not the baby/.test(fixes.asked) && fixes.buttons === 2 && /^Rekha Kumari ·/.test(fixes.mother) && fixes.red && /Pooja BP 120/.test(fixes.help) && !fixes.over, JSON.stringify(fixes));

  // High-risk list, the suggested next visit (tap Yes), and the FHIR export file.
  const extra = await a.evaluate(`${HELPERS} await reset(); await lang('en'); const risk = [...document.querySelectorAll('#highrisk li')].map(li => li.innerText);
    await say("Rekha's baby is 5 days old, weight 2.8 kg"); const saved = await say('yes'); const buttons = [...document.querySelectorAll('#quick button')].map(b => b.innerText);
    document.querySelector('#quick button')?.click(); await w(250); const set = $('ask').innerText; const over = overflow();
    let file = null; const real = URL.createObjectURL; URL.createObjectURL = blob => { file = blob; return real(blob); };
    document.querySelector('#claim .export').click(); await w(150); URL.createObjectURL = real; const text = file ? await file.text() : '{}';
    await reset(); return { risk, saved, buttons, set, over, type: JSON.parse(text).resourceType, n: JSON.parse(text).entry?.length ?? 0 };`);
  check('G5 high-risk list shows who still needs referring first', /Pooja.*refer today/.test(extra.risk[0] ?? ''), JSON.stringify(extra.risk));
  check('G5 next visit is suggested and set with one tap', /Suggested next visit/.test(extra.saved) && extra.buttons.join() === 'Yes,No' && /date is set/.test(extra.set) && !extra.over, JSON.stringify(extra));
  check('G5 FHIR export makes a bundle', extra.type === 'Bundle' && extra.n > 8, `${extra.type} ${extra.n}`);

  // B3: a failed save is shown.
  const fail = await a.evaluate(`${HELPERS} await reset(); await lang('en'); const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new Error('QuotaExceededError'); };
    await say('Pooja BP 120 by 80'); const said = await say('yes'); Storage.prototype.setItem = real;
    const warn = $('save-warning'); return { said, shown: Boolean(warn && !warn.hidden), text: warn?.innerText ?? '' };`);
  check('G4 a failed save is shown, not silent', fail.shown && /not saved/i.test(fail.text), JSON.stringify(fail));

  // B2: a second tab sees the first tab's visit without a reload, and keeps its own open visit.
  const b = await openPage();
  await b.evaluate(`${HELPERS} await lang('en'); await say('Meena gave tablets');`);
  await a.evaluate(`${HELPERS} await reset(); await lang('en'); await say('Pooja BP 120 by 80'); await say('yes');`);
  await wait(400);
  const synced = await b.evaluate(`${HELPERS} return { count: $('count').innerText, ask: $('ask').innerText, open: document.body.classList.contains('visit-open') };`);
  const bothKept = await b.evaluate(`${HELPERS} await say('yes'); return $('count').innerText;`);
  check('G4 a visit saved in another tab appears here', synced.count === String(Number(bothKept) - 1) && synced.open, JSON.stringify(synced));
  check('G4 neither tab loses a visit', Number(bothKept) >= 2, bothKept);

  // A visit left half done is what she sees after a reload; otherwise How to use opens first, every time.
  await a.evaluate(`${HELPERS} await reset(); await say('Pooja BP 120 by 80'); location.reload(); return true;`).catch(() => true);
  await wait(1200);
  const half = await a.evaluate(`${HELPERS} return { howto: !$('howto').hidden, open: document.body.classList.contains('visit-open'), who: $('who').innerText };`);
  check('G7 a visit left half done opens the register after a reload', !half.howto && half.open && half.who, JSON.stringify(half));
  const howto = await a.evaluate(`${HELPERS} await reset(); location.reload(); return true;`).catch(() => true);
  await wait(1200);
  const first = await a.evaluate(`${HELPERS} const r = []; for (const l of ['hi', 'en', 'kn']) { if (document.querySelector('[data-lang="' + l + '"]')) { await lang(l); r.push(!$('howto').hidden && !overflow()); } } return r;`);
  check('G7 How to use opens first, also for someone who has used the register, and fits in every language', howto && first.length === 3 && first.every(Boolean), JSON.stringify(first));

  const apk = await a.evaluate(`${HELPERS} const r = []; for (const l of ['hi', 'en', 'kn']) { await lang(l); scrollTo(0, 0); const x = document.querySelector('#get-app a'), b = x.getBoundingClientRect(); r.push(x.innerText.trim().length > 8 && b.bottom < innerHeight && x.closest('#howto') && getComputedStyle(x).borderTopWidth === '0px' && b.height >= 44 && b.right <= innerWidth); } return [document.querySelector('#get-app a').href.endsWith('/releases/latest/download/ASHA-Vaani.apk'), ...r];`);
  check('G7 the Android app is a plain link on the first screen, in every language', apk.length === 4 && apk.every(Boolean), JSON.stringify(apk));

  // Every page label has a Kannada line, and How to use points at the finale features in every language.
  const copy = await a.evaluate(`${HELPERS} const missing = [...document.querySelectorAll('[data-en]')].filter(n => !n.dataset.kn).map(n => n.dataset.en);
    const pages = {}; for (const l of ['hi', 'en', 'kn']) { await lang(l); pages[l] = $('howto').innerText; }
    return { missing, pages };`);
  check('G7 every page label has Kannada text', copy.missing.length === 0, copy.missing.join(' | '));
  check('G7 How to use mentions overdue visits, ANM referral, claim sheet and Kannada',
    /overdue|late/i.test(copy.pages.en) && /WhatsApp/.test(copy.pages.en) && /claim/i.test(copy.pages.en) && /Kannada|ಕನ್ನಡ/.test(copy.pages.en) &&
    /व्हाट्सऐप/.test(copy.pages.hi) && /ವಾಟ್ಸಾಪ್/.test(copy.pages.kn) && /[\u0C80-\u0CFF]/.test(copy.pages.kn), JSON.stringify(copy.pages).slice(0, 300));

  const logo = await a.evaluate(`${HELPERS} const r = []; for (const l of ['hi', 'en', 'kn']) { await lang(l); const n = document.querySelector('.label'); r.push([n.innerText.replace(/\\s+/g, ' ').trim(), n.offsetWidth, ...['h1', 'p'].map(t => getComputedStyle(n.querySelector(t)).fontFamily)].join('|')); } return r;`);
  check('G7 the logo has the same English text, typeface and size in every language', logo[0].startsWith('ASHA Vaani Home visit register|') && logo.every(t => t === logo[0]), JSON.stringify(logo));

  // Nothing on screen, read aloud, spoken or sent may be in the wrong script, in any language, whatever was said before.
  // Only the three language buttons keep their own script, so that a person can find their language; the logo is always English.
  const SCAN = `
    const seen = new Map(); const spoken = [];
    speechSynthesis.getVoices = () => ['hi-IN','en-IN','kn-IN'].map(lang => ({ lang })); speechSynthesis.speak = u => { spoken.push(u.text); };
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {}, get() {}, configurable: true });
    const BAD = { hi: /[A-Za-z\\u0C80-\\u0CFF]+/g, kn: /[A-Za-z\\u0900-\\u0963\\u0966-\\u097F]+/g, en: /[\\u0900-\\u0963\\u0966-\\u097F\\u0C80-\\u0CFF]+/g };
    const note = (l, where, text) => { for (const m of (text ?? '').match(BAD[l]) ?? []) { const k = m + ' @' + where; if (!seen.has(k)) seen.set(k, text.trim().replace(/\\s+/g,' ').slice(0, 90)); } };
    const scan = (l, step) => {
      document.querySelectorAll('details').forEach(d => { d.open = true; });
      for (const page of ['howto', 'register']) { document.querySelector('[data-tab="' + page + '"]').click();
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = walk.nextNode())) { const e = n.parentElement; if (!n.data.trim() || e.closest('script,style,.lang,.label')) continue; if (e.checkVisibility && !e.checkVisibility()) continue;
          note(l, (e.closest('[id]')?.id ?? '') + '/' + e.tagName + (e.className && typeof e.className === 'string' ? '.' + e.className : '') , n.data); }
        for (const e of document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) if (!e.closest('.lang') && e.checkVisibility()) for (const at of ['aria-label','title','placeholder','alt']) note(l, '[' + at + ']' + (e.id || e.tagName), e.getAttribute(at)); 
        for (const e of document.querySelectorAll('a.wa,a.sms')) note(l, 'MESSAGE', decodeURIComponent(e.href.split('=').pop())); }
      note(l, 'document.title', document.title);
      for (const li of document.querySelectorAll('#log li')) note(l, 'CSS', getComputedStyle(li, '::before').content.replace(/^none$|^normal$/, '')); note(l, 'CSS', getComputedStyle($('log'), '::before').content.replace(/^none$|^normal$/, ''));
      if (/undefined|\\[object|null/.test(document.body.innerText)) seen.set('undefined @' + step, '');
      for (const t of spoken.splice(0)) note(l, 'SPOKEN', t);
    };`;
  const flows = [
    ['Pooja BP 150 by 95 gave iron next visit 20 December', 'yes', 'yes'], ['Sunita BP 120 by 80', 'ward 3', 'no', 'Upar 140', 'yes'], ['Lakshmi Bai BP 160 by 110 ward 2', 'yes', 'ward 2', 'yes', 'yes', 'yes'],
    ['Geeta ka baby ka vajan 2.1 kilo', 'yes','yes'], ['Rekha ka baby ko tez bukhar, doodh nahi pee raha, vajan 2.9', 'yes'], ['Rekha BP 150 by 100', 'yes', 'yes'], ['Pooja hb 6.2 and bleeding, severe headache, blurred vision, swelling of face', 'yes','yes','yes'],
    ['meena ne dawai li', 'yes', 'yes'], ['Kamla ko teeka lagaya', 'yes', 'yes'], ['Pooja BP 120 by 80 no wait 140 by 90', '140 by 90', 'yes'], ['Pooja BP 95 by 150', '150 by 95', 'yes'], ['help'], ['who is high risk'], ['who is overdue'], ['whose homes tomorrow'], ['how many visits this month'],
    ['show my monthly report'], ['I referred Pooja'], ['the ANM saw Pooja'], ['what was poojas last bp'], ['Puja Yadev BP 120 by 80','yes'], ['weather is nice'], ['cancel'], ['Pooja'], ['Pooja BP 400 by 80','cancel'], ['Pooja weight 2.8'], ['it was Meena not Pooja'], ['Pooja BP 120 by 80', 'it was Meena not Pooja', 'cancel'], ['Pooja BP 150 by 95','who is high risk','Meena BP 120 by 80'], ['Pooja pregnant 5 months','skip','yes','yes'], ['Fathima ward 4 BP 120 by 80 gave paracetamol and folic acid','yes','yes','5','yes','yes'], ['Pooja coughing blood, fits, unconscious, cannot breathe, water broke, baby moves less, cold, weak, yellow, dizzy, vomiting, cough, swelling','yes','yes'], ['Pooja hb 12','maybe','pata nahi','yes'], ['Pooja BP 120','80','yes'],
  ];
  const c = await openPage(); // in front, so the browser does not slow its timers
  const quick = `const tell = async t => { $('typed').value = t; $('type-form').requestSubmit(); await w(15); };`;
  for (const l of ['hi', 'kn', 'en']) {
    const wrong = await c.evaluate(`${HELPERS} ${SCAN} ${quick} await reset(); await lang('${l}'); scan('${l}', 'idle');
      for (const f of ${JSON.stringify(flows)}) for (const t of f) { await tell(t); scan('${l}', t); }
      for (const b of document.querySelectorAll('#shortcuts button, .samples button')) { b.click(); await w(15); scan('${l}', 'button'); }
      await reset(); return [...seen].map(([k, v]) => k + ' <<' + v + '>>');`);
    check('G7 no wrong-script text anywhere: ' + l, wrong.length === 0, wrong.slice(0, 40).join('\n          '));
  }
  // A visit begun in one language and continued in another: the open question, the patient and the conversation all change.
  const switched = await c.evaluate(`${HELPERS} ${SCAN} ${quick} await reset(); await lang('hi'); await tell('पूजा का बीपी 150 बाय 95 था'); spoken.length = 0; await lang('kn'); scan('kn', 'switch'); await tell('ಲಕ್ಷ್ಮಿ ಬಿಪಿ 120 ಬೈ 80');
    spoken.length = 0; await lang('en'); scan('en', 'switch'); spoken.length = 0; await lang('hi'); scan('hi', 'switch'); await tell('cancel'); spoken.length = 0; await lang('kn'); await tell('ಲಕ್ಷ್ಮಿ ಬಿಪಿ 120 ಬೈ 80'); scan('kn', 'new'); spoken.length = 0; await lang('hi'); scan('hi', 'new'); await lang('en'); scan('en', 'new');
    await reset(); return [...seen].map(([k, v]) => k + ' <<' + v + '>>');`);
  check('G7 no wrong-script text after switching language mid-visit', switched.length === 0, switched.join('\n          '));

  const messages = await c.evaluate(`${HELPERS} ${SCAN} const out = []; navigator.mediaDevices.getUserMedia = undefined;
    for (const l of ['hi', 'kn', 'en']) { await reset(); spoken.length = 0; await lang(l); $('mic').click(); await w(30); scan(l, 'mic'); $('mic').click(); await w(400); scan(l, 'mic stopped');
      const set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }; $('typed').value = 'Pooja BP 150 by 95'; $('type-form').requestSubmit(); await w(30); $('cancel-visit').click(); scan(l, 'full'); Storage.prototype.setItem = set; }
    return [...seen].map(([k, v]) => k + ' <<' + v + '>>');`);
  check('G7 no wrong-script text in mic, storage and cancel messages', messages.length === 0, messages.join('\n          '));

  // The mic stays on until she turns it off. A pretend recogniser, voice and screen lock stand in for the real ones.
  const d = await openPage();
  await d.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    globalThis.ears = { on: null, starts: 0 }; globalThis.awake = false; globalThis.voices = [];
    globalThis.webkitSpeechRecognition = globalThis.SpeechRecognition = class {
      start() { ears.on = this; ears.starts++; }
      end(error) { if (ears.on !== this) return; ears.on = null; setTimeout(() => { if (error) this.onerror({ error }); this.onend(); }, 5); }
      stop() { this.end(); } abort() { this.end('aborted'); }
      say(text) { this.onresult({ results: [Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true })] }); this.stop(); } };
    speechSynthesis.getVoices = () => ['hi-IN','en-IN','kn-IN'].map(lang => ({ lang }));
    speechSynthesis.speak = u => { voices.push(u); if (!globalThis.slow) setTimeout(() => u.onend(), 5); }; speechSynthesis.cancel = () => {};
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {}, get() {}, configurable: true });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { awake = true; return { released: false, release() { this.released = true; awake = false; } }; } } });` });
  await d.send('Page.navigate', { url: APP }); await wait(1200);
  const mic = await d.evaluate(`${HELPERS} const out = {}; const real = Date.now;
    const on = async () => { await reset(); slow = false; $('mic').click(); await w(60); }; const hear = async t => { ears.on?.say(t); await w(80); };
    const lit = () => $('mic').classList.contains('on');
    await lang('en'); await reset(); await say('Pooja BP 120 by 80'); out['typing alone never turns it on'] = !ears.on;
    await on(); out['one press turns it on'] = Boolean(ears.on) && lit();
    await hear('Pooja BP 120 by 80'); const inVisit = lit(); await hear('yes'); await w(500); out['on through the visit, then it only waits'] = inVisit && Boolean(ears.on) && !lit() && /say .start/i.test($('mic-label').innerText);
    const quiet = $('ask').innerText, kept = localStorage.length && JSON.stringify(localStorage); ears.on?.onresult({ results: [Object.assign([{ transcript: 'Sunita BP 160 by 110 what is for lunch', confidence: 0.9 }], { isFinal: true })] }); await w(100);
    out['other people talking does not turn it on'] = !lit() && $('ask').innerText === quiet && !$('partial').innerText && JSON.stringify(localStorage) === kept;
    await hear('start the meeting please'); await w(500); out['"start the meeting" does not turn it on'] = !lit() && $('ask').innerText === quiet && Boolean(ears.on);
    await hear('start'); await w(100); out['"start" turns it on'] = lit() && /Whose visit/.test($('ask').innerText) && Boolean(ears.on);
    await on(); $('mic').click(); await w(500); await hear('start Pooja BP 120 by 80'); out['"start" and the visit in one breath'] = lit() && /BP correct/.test($('ask').innerText);
    await lang('hi'); await on(); $('mic').click(); await w(500); await hear('शुरू करो'); await w(100); const hiStart = lit(); await lang('kn'); await on(); $('mic').click(); await w(500); await hear('ಶುರು ಮಾಡಿ'); await w(100); out['"शुरू" and "ಶುರು" work too'] = hiStart && lit(); await lang('en');
    await on(); $('mic').click(); await w(500); Date.now = () => real() + 700000; ears.on?.end('no-speech'); await w(600); out['fully off after ten minutes of waiting'] = !ears.on && !lit(); Date.now = real;
    await on(); $('mic').click(); await w(500); $('mic').click(); await w(100); out['a press while it waits turns it on'] = lit() && Boolean(ears.on);
    document.querySelector('[data-tab="howto"]').click(); await w(500); out['never on at the How to use tab'] = !lit();
    await on(); ears.on?.end('no-speech'); await w(60); out['shown as on between turns'] = lit(); await w(500); out['still on after a long silence'] = Boolean(ears.on);
    ears.on?.end('network'); await w(1200); out['still on after a short network error'] = Boolean(ears.on);
    ears.on?.end('aborted'); await w(1500); out['still on after the phone cuts it'] = Boolean(ears.on);
    await on(); for (const t of ['uh', 'hmm uh', 'uh', 'uh hmm']) await hear(t); out['those words were unclear'] = /clear/i.test($('ask').innerText); out['still on after unclear words'] = Boolean(ears.on);
    await on(); await hear('Pooja BP 120 by 80'); $('quick').querySelector("button")?.click(); await w(100); out['still on after tapping an answer'] = Boolean(ears.on);
    await on(); await hear('Pooja BP 120 by 80'); ears.on?.onresult({ results: [Object.assign([{ transcript: 'yes', confidence: 0.9 }], { isFinal: true })] }); await w(1400); out['one yes is enough, within 1.4 seconds'] = /^Saved/.test($('ask').innerText);
    await on(); await hear('symptoms'); await hear('Pooja'); out['"symptoms" is asked about'] = /What symptoms/.test($('ask').innerText);
    await hear('pale skin'); await hear('120 by 80'); await hear('yes'); out['a noted symptom asks about the ANM'] = /Refer to the ANM/.test($('ask').innerText);
    await hear('yes'); $('record').open = true; out['a yes refers her, with the message ready'] = /Referral noted/.test($('ask').innerText) && decodeURIComponent(document.querySelector('#ledger a.wa')?.href ?? '').includes('pale skin');
    await lang('hi'); await w(500); out['still on after changing language, in the new one'] = ears.on?.lang === 'hi-IN'; await lang('en');
    await on(); out['screen kept awake while on'] = awake; $('mic').click(); await w(600); out['a press with nothing said: it only waits'] = !lit() && !awake;
    await on(); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await w(700); out['off while the page is out of sight'] = !ears.on;
    Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await w(400); out['on again when she comes back'] = Boolean(ears.on);
    await on(); ears.on?.onerror({ error: 'not-allowed' }); ears.on?.end(); await w(600); out['a blocked mic stops and says why'] = !ears.on && !lit() && /permission/i.test($('ask').innerText);
    await on(); for (let i = 0; i < 12 && ears.on; i++) { ears.on?.end('network'); await w(2700); } out['a lasting network failure stops and says so'] = !ears.on && !lit();
    await on(); Date.now = () => real() + 130000; ears.on?.end('no-speech'); await w(600); Date.now = real; out['only waits after two minutes with nothing understood'] = !lit() && !awake;
    await on(); slow = true; await hear('Pooja BP 120 by 80'); const first = voices.at(-1); $('quick').querySelector("button")?.click(); await w(60); first?.onend(); await w(100); out['never listens to its own voice'] = !ears.on;
    $('mic').click(); await w(60); out['a press while it speaks: she can talk at once'] = Boolean(ears.on);
    $('reset').click(); await w(500); out['only waits after start again'] = !lit();
    for (const answer of ['prompt', 'granted']) { navigator.permissions.query = async () => ({ state: answer }); document.querySelector('[data-tab="howto"]').click(); await w(100); document.querySelector('[data-tab="register"]').click(); await w(500);
      out[answer === 'granted' ? 'mic already allowed: "start" works before any press' : 'mic not allowed yet: never turns on by itself'] = answer === 'granted' ? Boolean(ears.on) && !lit() : !ears.on; }
    slow = false; await hear('start'); await w(100); out['and that "start" turns it on'] = lit();
    document.querySelector('[data-tab="howto"]').click(); await w(500); out['How to use only waits for "start"'] = Boolean(ears.on) && !lit();
    await hear('start the meeting please'); await w(500); out['other talk leaves How to use open'] = !$('howto').hidden && !lit();
    await hear('start'); await w(100); out['"start" on How to use opens the register with the mic on'] = $('howto').hidden && lit() && Boolean(ears.on);
    await hear('show me the visits done'); out['visits done is answered by voice'] = /^Visits done: \\d/.test($('ask').innerText) && $('record').open;
    return out;`);
  for (const [name, ok] of Object.entries(mic)) check(`G7 mic: ${name}`, ok);

  const errors = [a, b, c, d].flatMap(p => p.events).filter(e => e.method === 'Runtime.exceptionThrown' ||
    (e.method === 'Log.entryAdded' && e.params.entry.level === 'error' && !/api\/config|favicon|fonts\.g/.test(e.params.entry.url ?? e.params.entry.text)));
  check('G7 no page errors in the console', errors.length === 0, JSON.stringify(errors.map(e => e.params?.exceptionDetails?.exception?.description ?? e.params?.entry?.text)).slice(0, 400));
  a.ws.close(); b.ws.close(); c.ws.close(); d.ws.close();
} catch (e) {
  check('G7 smoke run finished', false, e.message);
} finally {
  chrome.kill(); server.kill();
  await wait(300);
  rmSync(profile, { recursive: true, force: true });
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
