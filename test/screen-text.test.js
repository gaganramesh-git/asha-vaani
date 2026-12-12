// Every line the app writes on screen must exist in Hindi, English and Kannada, or Kannada users see English.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
// T(hindi, english, kannada) calls that pass only two: allowed only where the text is the same in every language (names) or already translated.
const ALLOWED = [/^T\(hi\(spokenText\), spokenText\)$/, /^T\(\.\.\.CLAIM_LABELS\[key\]\)$/, /^T\(hi\(p\.name\), p\.name\)$/];
function twoLanguageCalls() {
  const found = [];
  for (let i = src.indexOf('T('); i !== -1; i = src.indexOf('T(', i + 2)) {
    if (/[A-Za-z_$.]/.test(src[i - 1] ?? '')) continue;
    let depth = 0, args = 1, j = i + 1, q = null;
    for (; j < src.length; j++) {
      const c = src[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { depth--; if (depth === 0) break; }
      else if (c === ',' && depth === 1) args++;
    }
    const call = src.slice(i, j + 1);
    if (args < 3 && !ALLOWED.some(re => re.test(call))) found.push(`line ${src.slice(0, i).split('\n').length}: ${call.slice(0, 80)}`);
  }
  return found;
}

test('every screen line in app.js has a Kannada version', () => assert.deepEqual(twoLanguageCalls(), []));

test('every mic error has a Kannada message', () => {
  const codes = (name) => [...src.matchAll(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\};`, 'g'))][0]?.[1].match(/'?([a-z-]+)'?:/g)?.map(k => k.replace(/[':]/g, '')) ?? [];
  assert.ok(codes('ERRORS_KN').length, 'ERRORS_KN exists');
  assert.deepEqual(codes('ERRORS_KN').sort(), codes('ERRORS_EN').sort());
  assert.ok(codes('ERRORS_EN').includes('language-not-supported'), 'a browser that cannot hear Kannada says so');
});
