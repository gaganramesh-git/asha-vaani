// Rule-based field extraction from a normalised sentence. A value that was not said stays null.

const NUM = '(\\d+(?:\\.\\d+)?)';
// Up to three filler words between a label and its number, never jumping over another label.
const GAP = '(?:\\s+(?!by\\b|over\\b|bp\\b|hb\\b|weight\\b|vajan\\b)[a-z]+){0,3}?\\s+';

const WEEKDAYS = [
  [0, /\b(sunday|ravivaar|ravivar|itvaar|itwar)\b/], [1, /\b(monday|somvaar|somvar|somwar)\b/],
  [2, /\b(tuesday|mangalvaar|mangalvar|mangalwar)\b/], [3, /\b(wednesday|budhvaar|budhvar|budhwar)\b/],
  [4, /\b(thursday|guruvaar|guruvar|guruwar|veervar)\b/], [5, /\b(friday|shukravaar|shukravar|shukrawar)\b/],
  [6, /\b(saturday|shanivaar|shanivar|shaniwar)\b/],
];

const MEDICINES = [
  ['iron', /\b(iron|ifa|folic)\b/], ['calcium', /\bcalcium\b/], ['ORS', /\bors\b/],
  ['paracetamol', /\bparacetamol\b/], ['vaccine', /\b(vaccine|vaccination|teeka|tika|teeke|polio|bcg)\b/],
];

export const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const nextWeekday = (today, day) => {
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, ((day - now + 7) % 7) || 7);
};

// "2 hafte pehle" is a time span, not a reading.
const isTimeSpan = (s, match) => /^\s+(hafte|hafta|din|mahine|mahina|mahino|months?|saal|weeks?|days?|years?|baje)\b/.test(s.slice(match.index + match[0].length));

// "iron nahi diya" means it was not given.
const negated = (s, words) => new RegExp(`\\b(?:${words})(?:\\s+(?:tablets?|goli|ki|ka|dawai|abhi|bhi))*\\s+(?:nahi|nai)\\b`).test(s);

function bloodPressure(s) {
  const out = {};
  const pairs = [...s.matchAll(/(?<=^|\s)(\d{2,3})\s+(?:by|over|bata)\s+(\d{2,3})(?=\s|$)/g)];
  // Two different readings in one sentence: never choose for her.
  if (new Set(pairs.map(p => `${p[1]}/${p[2]}`)).size > 1) return { bpMentioned: true, unclear: ['bp'] };
  if (pairs.length) return { bp_systolic: Number(pairs[0][1]), bp_diastolic: Number(pairs[0][2]), bpMentioned: true };
  if (/\bbp (check )?(nahi|nai) (liya|kiya|hua|dekha|napa|le|ho)\b/.test(s)) return out;
  // "BP 140 90" without "by". Chrome often writes a spoken "BP" as "pe".
  const bare = s.match(/\b(?:bp|pe)\s+(\d{2,3})\s+(\d{2,3})(?=\s|$)/);
  if (bare && Number(bare[1]) >= 60 && Number(bare[1]) <= 250 && Number(bare[2]) >= 30 && Number(bare[2]) < Number(bare[1])) {
    return { bp_systolic: Number(bare[1]), bp_diastolic: Number(bare[2]), bpMentioned: true };
  }
  const lowerOnly = s.match(new RegExp(`\\b(?:by|over|neeche|niche|lower)${GAP}(\\d{2,3})(?=\\s|$)`));
  const upperOnly = s.match(new RegExp(`\\b(?:upar|upper)${GAP}(\\d{2,3})(?=\\s|$)`));
  if (lowerOnly) out.bp_diastolic = Number(lowerOnly[1]);
  if (upperOnly) out.bp_systolic = Number(upperOnly[1]);
  if (!lowerOnly && !upperOnly) {
    const single = s.match(new RegExp(`\\bbp${GAP}(\\d{2,3})(?=\\s|$)`));
    if (single) out.bp_systolic = Number(single[1]);
  }
  if (/\bbp\b/.test(s) || lowerOnly || upperOnly) out.bpMentioned = true;
  return out;
}

// A BP-sized number that nothing claims was probably a BP heard badly. It is never stored, only asked about.
const STRAY = /(?<![\d.])(\d{2,3})(?![\d.])(?!\s+(?:kg|kilo|kilos|kilogram|gram|grams|gm|g|goli|tablets?|rupay|rupaye|rupees|din|hafte|hafta|mahine|mahina|saal|baje|number)\b)/g;
function hasStrayBp(s, f) {
  if (f.bpMentioned || /\bbp\b/.test(s)) return false;
  // Set aside numbers that have their own label; whatever is left over is unexplained.
  const rest = s.replace(/\b(?:sugar|pulse|temperature|bukhar|hb|hemoglobin|haemoglobin|vajan|wajan|wazan|weight|ward)(?:\s+(?!pe\b)[a-z]+){0,2}\s+\d+(?:\.\d+)?/g, ' ');
  return [...rest.matchAll(STRAY)].some(m => Number(m[1]) >= 60 && Number(m[1]) <= 250);
}

export function extract(s, today) {
  const f = bloodPressure(s);
  if (hasStrayBp(s, f)) f.bpMentioned = true;
  // "140 ... upar 150" in one breath: two candidates, so ask rather than choose.
  if (f.bp_systolic != null !== (f.bp_diastolic != null)) {
    const claimed = f.bp_systolic ?? f.bp_diastolic;
    if (hasStrayBp(s.replace(/\bbp\b/g, ' ').replace(new RegExp(`\\b${claimed}\\b`), ' '), {})) {
      delete f.bp_systolic;
      delete f.bp_diastolic;
      f.unclear = ['bp'];
    }
  }

  const unclear = f.unclear ?? [];
  const take = (field, match) => {
    if (!match) return;
    if (isTimeSpan(s, match)) unclear.push(field);
    else f[field] = Number(match[1]);
  };

  take('hb', s.match(new RegExp(`\\b(?:hb|hemoglobin|haemoglobin)${GAP}${NUM}`)));

  const kiloGram = s.match(new RegExp(`${NUM}\\s+(?:kg|kilo|kilogram|kilos)\\s+(?:aur\\s+)?(\\d{2,3})\\s+(?:gram|grams|gm|g)\\b`));
  if (kiloGram) f.weight_kg = Math.round((Number(kiloGram[1]) + Number(kiloGram[2]) / 1000) * 1000) / 1000;
  else take('weight_kg', s.match(new RegExp(`${NUM}\\s+(?:kg|kilo|kilogram|kilos)\\b`)) ||
    s.match(new RegExp(`\\b(?:weight|vajan|wajan|wazan)${GAP}${NUM}`)));

  const months = s.match(/(\d+)\s+(?:mahine|mahina|mahino|months?|tingalu)\b(?!\s+(?:pehle|pahle|baad|se|ago)\b)/);
  if (months) f.months_pregnant = Number(months[1]);
  if (unclear.length) f.unclear = unclear;

  const mentioned = MEDICINES.filter(([, re]) => re.test(s));
  const notGiven = mentioned.filter(([, re]) => negated(s, re.source.slice(3, -3))).map(([name]) => name);
  const meds = mentioned.map(([name]) => name).filter(name => !notGiven.includes(name));
  const genericWords = 'goli|goliyan|tablet|tablets|dawai|dava';
  if (!mentioned.some(([m]) => m === 'iron' || m === 'calcium') && new RegExp(`\\b(${genericWords})\\b`).test(s)) {
    if (negated(s, genericWords)) notGiven.push('tablet');
    else meds.push('tablet');
  }
  if (meds.length) f.medicines = meds;
  if (notGiven.length) f.notGiven = notGiven;

  if (meds.includes('vaccine') || /\b(immunisation|immunization|tikakaran)\b/.test(s)) f.visit_type = 'immunisation';
  else if (/\btb\b/.test(s)) f.visit_type = 'TB';
  else if (/\b(pnc|delivery ke baad)\b/.test(s)) f.visit_type = 'PNC';
  else if (/\b(pregnant|pregnancy|anc|garbhvati|garbhwati)\b/.test(s) || f.months_pregnant != null) f.visit_type = 'ANC';
  else if (/\b(newborn|navjaat|baby)\b/.test(s)) f.visit_type = 'newborn';

  const day = WEEKDAYS.find(([, re]) => re.test(s));
  if (day) f.follow_up_date = nextWeekday(today, day[0]);
  else if (/\bkal\b/.test(s) && /\b(check ?up|follow ?up|agla|agli|aana|jaana)\b/.test(s)) f.follow_up_date = addDays(today, 1);

  return f;
}

// True when the sentence carries any health information.
export const hasHealthInfo = f => Object.keys(f).some(k => k !== 'notGiven');
// Health data other than a date, used to tell a visit apart from a question or command.
export const hasCareData = f => Object.keys(f).some(k => k !== 'follow_up_date' && k !== 'notGiven');

export const isNo = s => /\b(nahi|nahin|nai|no|galat|wrong)\b/.test(s);

// Only a plain yes confirms: every word must be part of saying yes.
const YES_WORDS = new Set('haan han haa ha sahi theek thik ok okay yes bilkul ji'.split(' '));
const YES_FILLERS = new Set('hai he h hain save karo kar ekdam'.split(' '));
export const isYes = s => {
  const words = s.split(' ');
  return words.some(w => YES_WORDS.has(w)) && words.every(w => YES_WORDS.has(w) || YES_FILLERS.has(w));
};

export const isCancel = s => !/\b(cancel|hata|chhod|chod|rehne) (\w+ )?(mat|nahi)\b|\bmat (cancel|hata)/.test(s) &&
  /\b(cancel|radd|rad kar|rehne do|rehne 2|chhod do|chod do|chhod 2|chod 2|hata do|hata 2)\b/.test(s);

export const isSkip = s => /\b(pata nahi|nahi pata|nahi (liya|kiya|dekha|napa|mila)|skip)\b/.test(s);

export const questionType = s => {
  if (/\bkiske (paas|yahan|ghar)\b/.test(s) || /\bkal\b.*\b(kiske|kis|kaun)\b/.test(s)) return 'followups';
  if (/\b(kitna kaam|kitne visit|kitni visit|kitna visit|how many visits)\b/.test(s)) return 'month';
  if (/\brefer (kar )?(diya|kiya|ho gaya)\b/.test(s)) return 'referred';
  return null;
};
