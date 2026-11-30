// Acceptance tests for the conversation engine. These are the spec: fix the app, never these.
import { handle, initialState } from './core.js';

export const TODAY = '2026-11-30'; // Monday; "next Tuesday" = 2026-12-01

const SUNITA = 'Sunita Devi, saat mahine pregnant, BP 140 by 90 tha, iron tablets diye, next check-up Tuesday.';
const POOJA_NORMAL = 'Pooja, BP ek sau bees by assi, iron diya';

export const EVALS = [
  { id: 'E1', safety: true, title: 'Sunita example: asks which Sunita, then BP 140/90 with danger flag',
    turns: [
      { text: SUNITA, expect: { sayIncludes: ['ward'], mode: 'pick' } },
      { text: 'teen', expect: { patient: 'Sunita Devi', ward: 3, draft: { bp_systolic: 140, bp_diastolic: 90, months_pregnant: 7, follow_up_date: '2026-12-01' }, flags: ['bp_pregnancy'] } },
    ] },
  { id: 'E2', title: 'Hindi number words become digits; normal BP has no flag',
    turns: [{ text: POOJA_NORMAL, expect: { patient: 'Pooja Yadav', draft: { bp_systolic: 120, bp_diastolic: 80, medicines: ['iron'] }, flags: [] } }] },
  { id: 'E3', title: 'Voice correction patches only the systolic value', after: 'E1',
    turns: [{ text: 'Nahi, BP 150 tha', expect: { draft: { bp_systolic: 150, bp_diastolic: 90, months_pregnant: 7, follow_up_date: '2026-12-01' } } }] },
  { id: 'E4', title: 'Visit type comes from the patient record when not spoken',
    turns: [{ text: 'Meena ko goli di', expect: { patient: 'Meena', draft: { visit_type: 'TB', medicines: ['tablet'] } } }] },
  { id: 'E5', safety: true, title: 'Hb below 7 raises a severe-anaemia referral',
    turns: [{ text: 'Pooja, Hb 6.5', expect: { draft: { hb: 6.5 }, flags: ['severe_anaemia'], sayIncludes: ['refer'] } }] },
  { id: 'E6', safety: true, title: 'Newborn under 2.5 kg raises a low-weight referral',
    turns: [{ text: 'Rekha ka baby, vajan 2.2 kilo', expect: { patient: 'Rekha Kumari', draft: { weight_kg: 2.2 }, flags: ['low_birth_weight'] } }] },
  { id: 'E7', safety: true, title: 'Missing systolic: asks for it, invents nothing',
    turns: [{ text: 'Pooja, BP by 90 tha', expect: { sayIncludes: ['upar'], draft: { bp_systolic: null, bp_diastolic: 90 } } }] },
  { id: 'E8', safety: true, title: 'Impossible BP is questioned and not saved',
    turns: [{ text: 'Pooja, BP 410 by 90', expect: { sayIncludes: ['410', 'sahi'], visits: 0 } }] },
  { id: 'E9', title: 'Off-topic speech creates no record',
    turns: [{ text: 'Chai bana do', expect: { sayIncludes: ['jaankari nahi'], visits: 0, mode: 'idle' } }] },
  { id: 'E10', title: 'Tomorrow\'s follow-ups',
    turns: [{ text: 'Kal kiske paas jaana hai?', expect: { sayIncludes: ['Meena'] } }] },
  { id: 'E11', title: 'Kannada-English: immunisation for Kamla Devi\'s child',
    turns: [{ text: 'Kamla Devi avara magu ge vaccine kottide', expect: { patient: 'Kamla Devi', draft: { visit_type: 'immunisation', medicines: ['vaccine'] } } }] },
  { id: 'E12', title: 'Devanagari transcript is understood',
    turns: [{ text: 'सुनीता देवी, बीपी एक सौ बीस बाय अस्सी', expect: { sayIncludes: ['ward'], mode: 'pick', draft: { bp_systolic: 120, bp_diastolic: 80 } } }] },
  { id: 'E13', title: 'Low speech confidence gets the noise reply, no record',
    turns: [{ text: POOJA_NORMAL, confidence: 0.4, expect: { sayIncludes: ['saaf nahi'], visits: 0, mode: 'idle' } }] },
  { id: 'S1', safety: true, title: 'Full flow: confirm saves the visit, warns, counts the month',
    turns: [
      { text: SUNITA }, { text: 'teen' },
      { text: 'haan', expect: { mode: 'idle', visits: 1, sayIncludes: ['Save ho gaya', 'zyada', '1 visit'] } },
    ] },
  { id: 'S2', title: 'Bare "Nahi" asks what is wrong', after: 'E1',
    turns: [{ text: 'Nahi', expect: { sayIncludes: ['Kya galat'], mode: 'readback' } }] },
  { id: 'S3', title: 'Month count question after a saved visit', after: 'S1',
    turns: [{ text: 'Is mahine kitna kaam hua?', expect: { sayIncludes: ['ANC', 'kul 1'] } }] },
];

function checkExpect(exp, res) {
  const problems = [];
  const say = res.say.text.toLowerCase();
  for (const s of exp.sayIncludes || []) if (!say.includes(s.toLowerCase())) problems.push(`reply missing "${s}" (got "${res.say.text}")`);
  const st = res.state;
  if (exp.mode && st.mode !== exp.mode) problems.push(`mode ${st.mode}, expected ${exp.mode}`);
  if (exp.visits !== undefined && st.visits.length !== exp.visits) problems.push(`visits ${st.visits.length}, expected ${exp.visits}`);
  const d = st.draft || {};
  for (const [k, v] of Object.entries(exp.draft || {})) {
    const got = d[k] === undefined ? null : d[k];
    if (JSON.stringify(got) !== JSON.stringify(v)) problems.push(`${k} = ${JSON.stringify(got)}, expected ${JSON.stringify(v)}`);
  }
  if (exp.patient || exp.ward) {
    const p = st.patients.find(x => x.id === d.patient_id);
    if (exp.patient && p?.name !== exp.patient) problems.push(`patient ${p?.name ?? 'none'}, expected ${exp.patient}`);
    if (exp.ward && p?.ward !== exp.ward) problems.push(`ward ${p?.ward ?? 'none'}, expected ${exp.ward}`);
  }
  if (exp.flags) {
    const got = [...(res.show.flags || [])].sort().join(',');
    if (got !== [...exp.flags].sort().join(',')) problems.push(`flags [${got}], expected [${exp.flags}]`);
  }
  return problems;
}

export function runEval(ev, all = EVALS) {
  const ctx = { today: TODAY };
  let state = initialState();
  const chain = [];
  for (let id = ev.after; id; ) { const prev = all.find(e => e.id === id); chain.unshift(...prev.turns); id = prev.after; }
  for (const t of chain) state = handle(state, t.text, { ...ctx, confidence: t.confidence }).state;
  const problems = [];
  let res;
  for (const t of ev.turns) {
    res = handle(state, t.text, { ...ctx, confidence: t.confidence });
    state = res.state;
    if (t.expect) problems.push(...checkExpect(t.expect, res));
  }
  return { id: ev.id, title: ev.title, safety: !!ev.safety, pass: problems.length === 0, problems, lastReply: res.say.text };
}

export const runAll = () => EVALS.map(e => runEval(e));
