// The phone side of sync. No DOM: it is given a way to read and replace the register and a way to call the server,
// so the same code runs in the browser and in the evals.
//
// meta, kept on the phone next to the register:
//   cursor   the server's position after the last good sync
//   synced   "kind:id" -> { json, updatedAt } of the copy the server last confirmed
//   pending  "kind:id" -> { json, updatedAt } of a change waiting to be sent (its time stays fixed across retries)
import { newId } from './ids.js';

const BATCH = 500;
export const accountsAvailable = config => Boolean(config && config.accounts === true);
export const emptyMeta = () => ({ cursor: 0, synced: {}, pending: {} });

const key = (kind, id) => `${kind}:${id}`;
const entries = state => [...state.patients.map(d => ['patient', d]), ...state.visits.map(d => ['visit', d])];

// Visits saved before ids existed get one, once.
function withIds(state) {
  return state.visits.every(v => v.id) ? state : { ...state, visits: state.visits.map(v => (v.id ? v : { ...v, id: newId('v_') })) };
}

export function pendingCount(state, meta) {
  return entries(state).filter(([kind, d]) => !d.id || meta.synced[key(kind, d.id)]?.json !== JSON.stringify(d)).length;
}

// Send what changed, then fold the server's answer into the register as it is now:
// she may have saved another visit while the request was on its way.
export async function syncOnce({ getState, setState, meta, request, now = Date.now }) {
  const m = { cursor: meta?.cursor ?? 0, synced: { ...meta?.synced }, pending: { ...meta?.pending } };
  let state = withIds(getState());
  if (state !== getState()) setState(state);

  const sent = {};
  const records = [];
  for (const [kind, d] of entries(state)) {
    const k = key(kind, d.id);
    const json = JSON.stringify(d);
    if (m.synced[k]?.json === json) continue;
    const updatedAt = m.pending[k]?.json === json ? m.pending[k].updatedAt : Math.max(now(), (m.synced[k]?.updatedAt ?? 0) + 1);
    m.pending[k] = { json, updatedAt };
    if (records.length < BATCH) { sent[k] = json; records.push({ kind, id: d.id, updatedAt, data: d }); }
  }

  let res;
  try { res = await request('/api/sync', { since: m.cursor, records }); }
  catch { return { ok: false, meta: m, error: 'offline' }; }
  if (res?.status !== 200 || !Array.isArray(res.json?.records)) {
    return { ok: false, meta: m, error: res?.status === 401 ? 'logged-out' : `server ${res?.status}` };
  }

  state = withIds(getState());
  const lists = { patient: [...state.patients], visit: [...state.visits] };
  for (const r of res.json.records) {
    const k = key(r.kind, r.id);
    const list = lists[r.kind];
    if (!list) continue;
    const i = list.findIndex(x => x.id === r.id);
    const local = i >= 0 ? JSON.stringify(list[i]) : null;
    // Changed on this phone after the request left: keep her copy; it goes out next time.
    const untouched = local === null || local === sent[k] || local === m.synced[k]?.json;
    m.synced[k] = { json: JSON.stringify(r.data), updatedAt: r.updatedAt };
    if (untouched) {
      if (i >= 0) list[i] = r.data; else list.push(r.data);
      delete m.pending[k];
    }
  }
  m.cursor = res.json.cursor;
  setState({ ...state, patients: lists.patient, visits: lists.visit });
  return { ok: true, meta: m, sent: records.length, received: res.json.records.length, more: pendingCount(getState(), m) > 0 && records.length === BATCH };
}
