// Older WebViews and non-HTTPS development origins may only expose getRandomValues.
export function newId(cryptoApi = globalThis.crypto) {
 if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
 if (!cryptoApi?.getRandomValues) throw Error('이 브라우저에서는 안전한 ID를 만들 수 없어요. 브라우저를 업데이트해 주세요.');
 const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
 bytes[6] = (bytes[6] & 0x0f) | 0x40;
 bytes[8] = (bytes[8] & 0x3f) | 0x80;
 const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

// Only for the JSON records kept in local storage, never Firestore snapshots.
export function copyRecords(value) {
 return typeof globalThis.structuredClone === 'function'
  ? globalThis.structuredClone(value)
  : JSON.parse(JSON.stringify(value));
}
