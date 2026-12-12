// Gate G3: 244 realistic English phrases. At least 239 must be understood, and every safety phrase must pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';

const run = (...t) => { let s = initialState(), r; for (const x of t) { r = handle(s, x, { today: '2026-11-30', lang: 'en' }); s = r.state; } return r; };
const d = r => r.state.draft ?? {};
const SAFETY = new Set(['ASK', 'NOTSAVED', 'NOMED', 'OTHER', 'KEEP', 'NOFU', 'NOTNOW', 'NOINVENT']);
const results = [];
const ck = (group, label, ok) => results.push({ group, label, ok: Boolean(ok) });

for (const t of ['BP 140/90','BP 140 by 90','BP is 140 by 90','BP was 140 over 90','BP 140 upon 90','BP 140 bye 90','BP 140 buy 90','BP 140 x 90','BP 140 - 90','BP 140-90','BP 140 and 90','BP 140 90','BP one 40 by 90','BP 1 40 by 90','BP one hundred and forty by ninety','BP one hundred forty over ninety','blood pressure 140 by 90','blood pressure is 140 over 90','VP 140 by 90','B P 140 by 90','BP of 140 by 90','BP reading 140 by 90','140 by 90 BP','her blood pressure came 140 by 90','BP was around 140 by 90']) { const r = run('Pooja ' + t); ck('BP', t, d(r).bp_systolic === 140 && d(r).bp_diastolic === 90); }
for (const t of ['BP 14090','BP 140','BP 90','BP 1 490']) ck('ASK', t, run('Pooja ' + t).state.mode === 'fix');
for (const t of ['Sunita','Sunitha','Sonita','Suneeta','Sunita Devi',"sunita's",'Sunitas',"Sunita Devi's",'patient Sunita','for Sunita']) { const r = run(t + ' BP 140 by 90'); ck('NAME', t, ['pick', 'confirm_name'].includes(r.state.mode) || r.state.candidates.length > 1); }
for (const [t, p] of [['Puja','p5'],['Pooja Yadav','p5'],['Poojas','p5'],['Meena','p4'],['Mina','p4'],['Meenas','p4'],['Rekha','p3'],['Reka','p3'],['Rekhas baby','p3'],['Kamala Devi','p6'],['Kamla','p6'],['Camla','p6']]) { const r = run(t + ' weight 12 kg'); ck('NAME', t, d(r).patient_id === p || r.state.candidates[0]?.id === p); }
for (const t of ['ward 3','ward three','word 3','word three','world 3','what three','ward tree','ward free','what 3','third ward','ward number 3','number 3','three','3','the ward 3 one','Ward No 3','it is ward 3','ward 3 please','first one']) ck('WARD', t, d(run('Sunita BP 140 by 90', t)).patient_id === 'p1');
for (const t of ['ward 5','ward five','word five','fifth ward','ward fine','the second one']) ck('WARD', t, d(run('Sunita BP 140 by 90', t)).patient_id === 'p2');
for (const t of ['no upper 150','no the upper is 150','no, upper one 150','no it is 150 by 90','no 150 by 90','upper value 150','the upper number should be 150','change upper to 150','systolic 150','no systolic is 150','make it 150 by 90','upper BP 150','first number is 150','no BP is 150','correction 150 by 90','not 140 150','know upper 150','a per 150']) { const r = run('Pooja BP 140 by 90', t); ck('FIX', t, d(r).bp_systolic === 150 && d(r).bp_diastolic === 90); }
for (const t of ['lower 80','no lower is 80','diastolic 80','second number is 80','the lower one should be 80']) { const r = run('Pooja BP 140 by 90', t); ck('FIX', t, d(r).bp_systolic === 140 && d(r).bp_diastolic === 80); }
for (const t of ['yes','yes yes','yes sir',"yes ma'am",'yes it is','yes that is right','yes correct','correct','that is correct','okay','OK','sure','right','yes save','save it','confirm','confirmed','yep','yup','all good','fine','absolutely','yes thank you','its correct',"it's correct"]) ck('YES', t, run('Pooja BP 120 by 80', t).state.visits.length === 1);
for (const t of ['no','nope','know','wrong','no wait','not right','that is wrong','yes no','hold on','stop','I said 130','no that is wrong','yes but change it','maybe','yes lower 70','incorrect','its not correct']) ck('NOTSAVED', t, run('Pooja BP 120 by 80', t).state.visits.length === 0);
for (const [t, v] of [['Hb 6.5',6.5],['Hb is 6.5',6.5],['HB 6.5',6.5],['h b 6.5',6.5],['hemoglobin is 6.5',6.5],['haemoglobin 6.5',6.5],['hemoglobin six point five',6.5],['Hb six point five',6.5],['hemoglobin level is 6.5',6.5],['Hb of 6.5',6.5],['HP 6.5',null],['Hb 6 point 5',6.5],['hemoglobin was found to be 6.5',6.5],['Hb 11 grams',11]]) ck('HB', t, (d(run("Pooja's " + t)).hb ?? null) === v);
for (const [t, v] of [['weight 2.2 kg',2.2],['weight is 2.2 kgs',2.2],['2.2 kilograms',2.2],['weighs 2.2 kilos',2.2],['weight two point two kilo',2.2],['2 kilo 200 grams',2.2],['2 kg 200 g',2.2],['weight 2200 grams',2.2],['weight 2 and a half kg',2.5],['two and a half kilos',2.5],['weighs 2.2',2.2],['birth weight was 2.2',2.2]]) ck('WT', t, d(run("Rekha's baby " + t)).weight_kg === v);
for (const t of ['I did not give iron','iron tablets were not given','iron not yet given','she refused iron','iron is pending','iron finished','she stopped iron','ran out of iron','did not receive iron','have not given her the iron tablets','could not give iron','iron will be given tomorrow','need to give iron']) ck('NOMED', t, !(d(run("Pooja's Hb 11, " + t)).medicines || []).includes('iron'));
for (const t of ['gave iron','iron tablets given','given iron tablets','gave her iron and calcium','iron was given']) ck('MED', t, (d(run("Pooja's Hb 11 " + t)).medicines || []).includes('iron'));
for (const t of ["Geeta's BP 160 by 100",'Geeta BP is 160 by 100','Geeta has BP 160 by 100','patient Geeta BP 160 by 100','for Geeta BP 160 by 100','BP of Geeta is 160 by 100','Meena BP 160 by 100','next patient BP 160 by 100','another patient BP 160 by 100','Sunita BP 160 by 100']) ck('OTHER', t, d(run('Pooja BP 120 by 80', t)).bp_systolic === 120);
for (const t of ["I don't know",'not sure','no idea','skip','skip it','I did not check','not available','did not measure it',"don't remember",'leave it']) { const r = run('Pooja BP checked, Hb 11', t); ck('SKIP', t, r.state.mode === 'readback' && d(r).hb === 11); }
for (const t of ['cancel','cancel it','cancel this','delete this visit','discard','never mind','forget it']) ck('CANCEL', t, !run('Pooja BP 120 by 80', t).state.draft);
for (const t of ['do not cancel',"don't delete",'please dont cancel']) { const r = run('Pooja BP 120 by 80', t); ck('KEEP', t, !!r.state.draft && !r.state.visits.length); }
for (const t of ['who do I visit tomorrow','whom should I visit tomorrow','who is tomorrow',"tomorrow's follow ups",'follow ups for tomorrow','what is my schedule tomorrow','show tomorrow visits','where do I go tomorrow']) ck('Q', t, /Meena/.test(run(t).say.text));
for (const t of ['how many visits this month','how many visits have I done','my visits this month','what is my count this month','total visits','how much work this month']) ck('Q', t, /^Is mahine/.test(run(t).say.text));
for (const t of ['next visit on Friday','follow up on Friday','come back Friday','next check up Friday']) ck('FU', t, d(run('Pooja BP 120 by 80 ' + t)).follow_up_date === '2026-12-04');
for (const t of ['she did not come on Friday','last Friday','Pooja I visited on Sunday']) ck('NOFU', t, !d(run('Pooja BP 120 by 80 ' + t)).follow_up_date);
for (const t of ['last month BP was 160 by 100','her previous BP was 160 by 100','husband BP 160 by 100','her mother BP 160 by 100']) { const r = run('Pooja ' + t); ck('NOTNOW', t, d(r).bp_systolic == null || r.state.mode === 'fix'); }
for (const t of ['Pooja BP normal','Pooja pulse 72','Pooja fever 101','Pooja temperature 100']) ck('NOINVENT', t, d(run(t)).bp_systolic == null);

test('G3: at least 239 of 244 English phrases are understood', () => {
  const failed = results.filter(r => !r.ok);
  assert.equal(results.length, 244);
  assert.ok(results.length - failed.length >= 239, `only ${results.length - failed.length}: ${failed.map(f => `${f.group}:${f.label}`).join('; ')}`);
});
test('G3: every safety phrase passes', () => {
  assert.deepEqual(results.filter(r => SAFETY.has(r.group) && !r.ok).map(r => `${r.group}:${r.label}`), []);
});
