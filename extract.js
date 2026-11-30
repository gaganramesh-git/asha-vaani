// Rule-based field extraction from a normalised sentence. A value that was not said stays null.

const NUM = '(\\d+(?:\\.\\d+)?)';
// Up to four filler words between a label and its number, never jumping over another label.
const GAP = '(?:\\s+(?!by\\b|over\\b|bp\\b|hb\\b|weight\\b|vajan\\b)[a-z]+){0,4}?\\s+';

const KILO = 'kg|kgs|kilo|kilos|kilogram|kilograms';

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
const isTimeSpan = (s, match) => /^\s+(hafte|hafta|din|mahine|mahina|mahino|months?|saal|weeks?|days?|years?|baje|hours?)\b/.test(s.slice(match.index + match[0].length));

// "iron nahi diya", "refused iron", "iron is pending": mentioned, but not given today.
const NOT_GIVEN_AFTER = 'nahi|nai|not|never|pending|finished|(?:she )?refused|stopped|unavailable|will|to be|needed|due|missed|over|out of|baaki|baki|khatam|khatm|khatma|mana|band|denge|dungi|doongi|dena|deni|chahiye';
const NOT_GIVEN_BEFORE = 'no|not|never|without|refused?|refuses|refusing|declined|stop|stopped|skipped|missed|out of|need|needs|needed|will|should|must|forgot|advised?|told|asked|pending';
const negated = (s, words) =>
  new RegExp(`\\b(?:${words})(?:\\s+(?:tablets?|goli|goliyan|ki|ka|ko|dawai|abhi|bhi|kal|lene|khane|se|was|were|is|are|has|have|stock|yet|still))*\\s+(?:${NOT_GIVEN_AFTER})\\b(?! shuru)`).test(s) ||
  new RegExp(`\\b(?:${NOT_GIVEN_BEFORE})(?:\\s+(?:to|give|given|giving|take|taken|taking|get|receive|received|start|eat|eating|be|been|her|him|any|the|some|yet|of|more)){0,5}\\s+(?:${words})\\b`).test(s);

// A past reading, or a relative's, is never today's reading for this patient.
const READING = 'bp|hb|hemoglobin|haemoglobin|weight|vajan|wajan|wazan';
const NOT_HERS = 'last|previous|past|earlier|pichhl[aei]|pichl[aei]|pichal[aei]|husband|mother|father|sister|brother|pati|saas|sasur';
const PAST_AFTER = '(?:(?:was|is|tha|thi|in|on|the)\\s+)*(?:(?:last|previous|pichhl[aei]|pichl[aei])\\s+(?:month|week|visit|time|mahine|hafte|baar)|yesterday|\\d+\\s+(?:days?|weeks?|months?)\\s+ago|\\d+\\s+(?:din|hafte|mahine)\\s+(?:pehle|pahle))\\b';
const FIELD_OF = label => (label === 'bp' ? 'bp' : label === 'hb' || label.endsWith('globin') ? 'hb' : 'weight_kg');
function notCurrent(s) {
  const before = [...s.matchAll(new RegExp(`\\b(?:${NOT_HERS})(?:\\s+(?!today\\b|now\\b|aaj\\b|abhi\\b)[a-z]+){0,2}?\\s+(${READING})\\b`, 'g'))];
  const after = [...s.matchAll(new RegExp(`\\b(${READING})(?:\\s+[a-z]+){0,4}?\\s+[\\d.]+(?:\\s+(?:by|over|kg|kilo)\\s*[\\d.]*)?\\s*${PAST_AFTER}`, 'g'))];
  return [...new Set([...before, ...after].map(m => FIELD_OF(m[1])))];
}

// "did not come on Friday" and "last Friday" are history, not the next visit.
function isFollowUpDay(s, re) {
  const m = s.match(re);
  if (!m) return false;
  // Only the words since any other weekday: "not Monday, Friday" means Friday.
  const near = s.slice(0, m.index).trim().split(' ').slice(-4).join(' ').replace(/.*(day|vaar|var)\b/, '');
  const then = s.slice(m.index + m[0].length).trim().split(' ').slice(0, 3).join(' ');
  if (/\b(next|follow|agla|agli|check ?up|back|return|will)\b/.test(near)) return true;
  return !/\b(last|past|previous|pichhl[aei]|pichl[aei]|not|did|came|visited|went|missed|since)\b/.test(near) && !/\b(nahi|nai|(aayi|aaya|aai|gayi|gaya) (thi|tha)|came|visited)\b/.test(then);
}

function bloodPressure(s) {
  const out = {};
  const pairs = [...s.matchAll(/(?<=^|\s)(\d{2,3})\s+(?:by|over|bata)\s+(\d{2,3})(?=\s|$)/g)];
  // Two different readings in one sentence: never choose for her.
  if (new Set(pairs.map(p => `${p[1]}/${p[2]}`)).size > 1) return { bpMentioned: true, unclear: ['bp'] };
  if (pairs.length) return { bp_systolic: Number(pairs[0][1]), bp_diastolic: Number(pairs[0][2]), bpMentioned: true };
  if (/\bbp (check )?(nahi|nai) (liya|kiya|hua|dekha|napa|le|ho)\b/.test(s)) return out;
  if (/\bbp (was |is )?not (been )?(taken|checked|measured|done)\b|\bnot (take|taken|check|checked|measure|measured) ([a-z]+ (s )?)?(the |her )?bp\b/.test(s)) return out;
  // "BP 140 90" without "by". Chrome often writes a spoken "BP" as "pe".
  const bare = s.match(/\b(?:bp|pe)\s+(\d{2,3})\s+(\d{2,3})(?=\s|$)/);
  if (bare && Number(bare[1]) >= 60 && Number(bare[1]) <= 250 && Number(bare[2]) >= 30 && Number(bare[2]) < Number(bare[1])) {
    return { bp_systolic: Number(bare[1]), bp_diastolic: Number(bare[2]), bpMentioned: true };
  }
  const lowerOnly = s.match(new RegExp(`\\b(?:by|over|neeche|niche|lower|bottom)${GAP}(\\d{2,3})(?=\\s|$)`));
  const upperOnly = s.match(new RegExp(`\\b(?:upar|upper|top)${GAP}(\\d{2,3})(?=\\s|$)`));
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
const STRAY = /(?<![\d.])(\d{2,3})(?![\d.])(?!\s+(?:kgs?|kilos?|kilograms?|gram|grams|gm|g|goli|tablets?|rupay|rupaye|rupees|din|hafte|hafta|mahine|mahina|saal|baje|number|pills?|days?|weeks?|months?|years?)\b)/g;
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

  const stale = notCurrent(s);
  if (stale.includes('bp') && (f.bp_systolic != null || f.bp_diastolic != null)) {
    delete f.bp_systolic;
    delete f.bp_diastolic;
    f.unclear = ['bp'];
  }

  const unclear = f.unclear ?? [];
  const take = (field, match) => {
    if (!match) return;
    if (isTimeSpan(s, match) || stale.includes(field)) unclear.push(field);
    else f[field] = Number(match[1]);
  };

  take('hb', s.match(new RegExp(`\\b(?:hb|hemoglobin|haemoglobin)${GAP}${NUM}`)));

  const gramsOnly = s.match(/(?<![\d.])(\d{4})\s+(?:grams?|gm|g)\b/) || s.match(/\b(?:weight|vajan|wajan|wazan)\s+(?:[a-z]+\s+){0,2}(\d{3})\s+(?:grams?|gm|g)\b/);
  const kiloGram = s.match(new RegExp(`${NUM}\\s+(?:${KILO})\\s+(?:aur\\s+)?(\\d{2,3})\\s+(?:gram|grams|gm|g)\\b`));
  if (kiloGram) f.weight_kg = Math.round((Number(kiloGram[1]) + Number(kiloGram[2]) / 1000) * 1000) / 1000;
  else if (gramsOnly) f.weight_kg = Number(gramsOnly[1]) / 1000;
  else take('weight_kg', s.match(new RegExp(`${NUM}\\s+(?:${KILO})\\b`)) ||
    s.match(new RegExp(`\\b(?:weight|vajan|wajan|wazan)${GAP}${NUM}`)));

  const months = s.match(/(?<![\d.])(\d+(?:\.\d+)?)\s+(?:mahine|mahina|mahino|months?|tingalu)\b(?!\s+(?:pehle|pahle|baad|se|ago)\b)/);
  if (months) f.months_pregnant = Number(months[1]);
  if (unclear.length) f.unclear = unclear;

  const mentioned = MEDICINES.filter(([, re]) => re.test(s));
  const notGiven = mentioned.filter(([, re]) => negated(s, re.source.replaceAll('\\b', ''))).map(([name]) => name);
  const meds = mentioned.map(([name]) => name).filter(name => !notGiven.includes(name));
  const genericWords = 'goli|goliyan|tablet|tablets|medicines?|dawai|dava';
  if (!mentioned.some(([m]) => m === 'iron' || m === 'calcium') && new RegExp(`\\b(${genericWords})\\b`).test(s)) {
    if (negated(s, genericWords)) notGiven.push('tablet');
    else meds.push('tablet');
  }
  if (meds.length) f.medicines = meds;
  if (notGiven.length) f.notGiven = notGiven;

  if (meds.includes('vaccine') || /\b(immunisation|immunization|tikakaran)\b/.test(s)) f.visit_type = 'immunisation';
  else if (/\btb\b/.test(s)) f.visit_type = 'TB';
  else if (/\b(pnc|delivery ke baad)\b/.test(s)) f.visit_type = 'PNC';
  else if ((/\b(pregnant|pregnancy|anc|garbhvati|garbhwati)\b/.test(s) && !/\b(not|never) pregnant\b|\b(pregnant|garbhvati|garbhwati) (nahi|nai)\b/.test(s)) || f.months_pregnant != null) f.visit_type = 'ANC';
  else if (/\b(newborn|navjaat|baby)\b/.test(s)) f.visit_type = 'newborn';

  const day = WEEKDAYS.find(([, re]) => isFollowUpDay(s, re));
  if (day) f.follow_up_date = nextWeekday(today, day[0]);
  else if (/\b(kal|tomorrow)\b/.test(s) && /\b(check ?up|follow ?up|agla|agli|aana|jaana|next)\b/.test(s)) f.follow_up_date = addDays(today, 1);

  return f;
}

// True when the sentence carries any health information.
export const hasHealthInfo = f => Object.keys(f).some(k => k !== 'notGiven');
// Health data other than a date, used to tell a visit apart from a question or command.
export const hasCareData = f => Object.keys(f).some(k => k !== 'follow_up_date' && k !== 'notGiven');

export const isNo = s => /\b(nahi|nahin|nai|no|not|galat|wrong|incorrect)\b/.test(s);

// Only a plain yes confirms: every word must be part of saying yes.
const YES_WORDS = new Set('haan han haa ha sahi theek thik ok okay yes yeah yep yup correct right sure fine good absolutely confirm confirmed save bilkul ji'.split(' '));
const YES_FILLERS = new Set('hai he h hain save karo kar ekdam that it s its thats please sir ma am madam mam thank you thanks all'.split(' '));
export const isYes = s => {
  const words = s.split(' ');
  // "is that right" is a question; "that is right" and "yes it is correct" are answers.
  if (words[0] === 'is') return false;
  return words.some(w => YES_WORDS.has(w)) && words.every(w => YES_WORDS.has(w) || YES_FILLERS.has(w) || w === 'is');
};

export const isCancel = s => !/\b(not|never) ((want|going|to|please) ){0,3}(cancel|delete|discard)/.test(s) && !/\b(cancel|hata|chhod|chod|rehne) (\w+ )?(mat|nahi)\b|\bmat (cancel|hata)/.test(s) &&
  /\b(cancel|radd|rad kar|rehne do|rehne 2|chhod do|chod do|chhod 2|chod 2|hata do|hata 2)\b|\b(delete|discard)( (this|that|the|it|whole|visit|entry|record))*$/.test(s);

export const isSkip = s => /\b(not know|not sure|not (taken|measured|checked|take|measure|check|available|remember)|no idea|leave it|pata nahi|nahi pata|nahi (liya|kiya|dekha|napa|mila)|skip)\b/.test(s);

export const questionType = s => {
  if (/\btomorrow\b/.test(s) && /\b(who|whom|where|schedule|list|visits|follow ?ups)\b/.test(s)) return 'followups';
  if (/\bwho\b.*\b(visit|see)\b|\btomorrow s? ?visits?\b|\bvisits? tomorrow\b/.test(s) || /\bkiske (paas|yahan|ghar)\b/.test(s) || /\bkal\b.*\b(kiske|kis|kaun)\b/.test(s)) return 'followups';
  if (/\b(kitna kaam|kitne visit|kitni visit|kitna visit|how many visits|total visits)\b/.test(s) || (/\bthis month\b/.test(s) && /\b(visits|count|work|total|how)\b/.test(s))) return 'month';
  if (/\breferred\b|\brefer (kar )?(diya|kiya|ho gaya)\b/.test(s) && !/\b(not|nahi|nai|never)\b/.test(s)) return 'referred';
  return null;
};
