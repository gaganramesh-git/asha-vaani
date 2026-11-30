// Fixed thresholds. Danger flags come only from here, never from a model.
export const LIMITS = {
  pregnancyBpSystolic: 140, // flag at or above
  pregnancyBpDiastolic: 90, // flag at or above
  severeAnaemiaHb: 7,       // flag below (g/dL)
  lowBirthWeightKg: 2.5,    // flag below
};

// Values outside these ranges are treated as mis-heard and are never saved.
export const PLAUSIBLE = {
  bp_systolic: [60, 250],
  bp_diastolic: [30, 150],
  hb: [2, 20],
  weight_kg: [0.5, 200],
  months_pregnant: [1, 10],
};

export const WARNINGS = {
  bp_pregnancy: 'Dhyan dijiye: BP zyada hai. Aaj hi ANM ko refer karein.',
  severe_anaemia: 'Dhyan dijiye: khoon ki bahut kami hai. Aaj hi ANM ko refer karein.',
  low_birth_weight: 'Dhyan dijiye: bachche ka vajan kam hai. Aaj hi ANM ko refer karein.',
};

export const plausible = (field, v) => v >= PLAUSIBLE[field][0] && v <= PLAUSIBLE[field][1];

export function dangerFlags(draft, patient) {
  if (!draft) return [];
  const ok = f => draft[f] != null && plausible(f, draft[f]);
  const pregnant = patient?.kind === 'pregnant' || draft.visit_type === 'ANC' || draft.months_pregnant != null;
  const newborn = patient?.kind === 'newborn' || draft.visit_type === 'newborn';
  const flags = [];
  if (pregnant && ((ok('bp_systolic') && draft.bp_systolic >= LIMITS.pregnancyBpSystolic) ||
                   (ok('bp_diastolic') && draft.bp_diastolic >= LIMITS.pregnancyBpDiastolic))) flags.push('bp_pregnancy');
  if (ok('hb') && draft.hb < LIMITS.severeAnaemiaHb) flags.push('severe_anaemia');
  if (newborn && ok('weight_kg') && draft.weight_kg < LIMITS.lowBirthWeightKg) flags.push('low_birth_weight');
  return flags;
}
