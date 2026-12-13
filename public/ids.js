// Ids made on the phone. Random, so two phones can never both make "p7". getRandomValues works on plain http too.
export function newId(prefix) {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, b => b.toString(36).padStart(2, '0')).join('');
}
