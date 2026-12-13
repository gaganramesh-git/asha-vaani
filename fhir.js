// Saved visits as an HL7 FHIR R4 bundle, the standard Indian health systems exchange (ABDM builds on it).
// Only what was recorded is written: unknown facts are left out, never filled in.
import { EN, DANGER_WORDS } from './messages.js';
import { symptomWords } from './symptoms.js';

const LOINC = 'http://loinc.org', UCUM = 'http://unitsofmeasure.org';
const BASE = 'https://asha-vaani.example/fhir/'; // placeholder address: this prototype has no server behind it
const loinc = (code, display) => ({ coding: [{ system: LOINC, code, display }], text: display });
const quantity = (value, unit, code) => ({ value, unit, system: UCUM, code });
const ref = (type, id) => ({ reference: `${type}/${id}` });

function visitResources(v, id) {
  const subject = ref('Patient', v.patient_id), encounter = ref('Encounter', id);
  const observation = (suffix, category, code, body) => ({
    resourceType: 'Observation', id: `${id}-${suffix}`, status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: category }] }],
    code, subject, encounter, effectiveDateTime: v.date, ...body,
  });
  const out = [{
    resourceType: 'Encounter', id, status: 'finished',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'HH', display: 'home health' },
    ...(v.visit_type ? { type: [{ text: EN.visits[v.visit_type] ?? v.visit_type }] } : {}),
    subject, period: { start: v.date, end: v.date },
  }];
  if (v.bp_systolic != null && v.bp_diastolic != null) out.push(observation('bp', 'vital-signs', loinc('85354-9', 'Blood pressure panel'), { component: [
    { code: loinc('8480-6', 'Systolic blood pressure'), valueQuantity: quantity(v.bp_systolic, 'mmHg', 'mm[Hg]') },
    { code: loinc('8462-4', 'Diastolic blood pressure'), valueQuantity: quantity(v.bp_diastolic, 'mmHg', 'mm[Hg]') },
  ] }));
  if (v.hb != null) out.push(observation('hb', 'laboratory', loinc('718-7', 'Hemoglobin'), { valueQuantity: quantity(v.hb, 'g/dL', 'g/dL') }));
  if (v.weight_kg != null) out.push(observation('weight', 'vital-signs', loinc('29463-7', 'Body weight'), { valueQuantity: quantity(v.weight_kg, 'kg', 'kg') }));
  if (v.months_pregnant != null) out.push(observation('pregnancy', 'survey', { text: 'Months pregnant, as told by the patient' }, { valueQuantity: quantity(v.months_pregnant, 'months', 'mo') }));
  for (const x of v.symptoms ?? []) out.push(observation(`symptom-${x.replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`, 'survey', { text: 'Symptom, as reported on the visit' }, { valueString: symptomWords([x], 'en') }));
  for (const m of v.medicines ?? []) {
    if (m === 'vaccine') out.push({ resourceType: 'Immunization', id: `${id}-vaccine`, status: 'completed', vaccineCode: { text: 'Vaccine given, name not recorded' }, patient: subject, encounter, occurrenceDateTime: v.date });
    else out.push({ resourceType: 'MedicationStatement', id: `${id}-${m.toLowerCase()}`, status: 'active', medicationCodeableConcept: { text: EN.medicines[m] ?? m }, subject, context: encounter, effectiveDateTime: v.date });
  }
  if (v.flags?.length) out.push({
    resourceType: 'ServiceRequest', id: `${id}-referral`, status: v.seen ? 'completed' : v.referred ? 'active' : 'draft', intent: 'order',
    code: { text: 'Referral to the ANM' }, reasonCode: v.flags.map(f => ({ text: DANGER_WORDS[f]?.en ?? f })), subject, encounter, authoredOn: v.date,
  });
  if (v.follow_up_date) out.push({
    resourceType: 'Appointment', id: `${id}-next`, status: 'proposed', requestedPeriod: [{ start: v.follow_up_date, end: v.follow_up_date }],
    participant: [{ actor: subject, status: 'needs-action' }],
  });
  return out;
}

export function toFhir(state, today) {
  const visits = state.visits.filter(v => v.date && state.patients.some(p => p.id === v.patient_id));
  const patients = state.patients.filter(p => visits.some(v => v.patient_id === p.id)).map(p => ({
    resourceType: 'Patient', id: p.id, name: [{ text: `${p.name}${p.kind === 'newborn' ? "'s baby" : ''}` }], address: [{ text: `Ward ${p.ward}` }],
  }));
  const resources = [...patients, ...visits.flatMap((v, i) => visitResources(v, `visit-${i + 1}`))];
  return {
    resourceType: 'Bundle', type: 'collection', timestamp: `${today}T00:00:00Z`,
    meta: { tag: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActReason', code: 'HTEST', display: 'test health data' }] },
    ...(resources.length ? { entry: resources.map(resource => ({ fullUrl: `${BASE}${resource.resourceType}/${resource.id}`, resource })) } : {}),
  };
}
