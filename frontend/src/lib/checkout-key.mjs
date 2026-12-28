const STORAGE_PREFIX = "shopsmart:checkout:idempotency:";
const SUBMISSION_LOCK_PREFIX = "shopsmart:checkout:submission:";
const memoryPendingKeys = new Map();

export function checkoutKeyStorageName(customerId) {
  return `${STORAGE_PREFIX}${encodeURIComponent(String(customerId))}`;
}

export function getCheckoutStorage() {
  try {
    if (globalThis.localStorage) return globalThis.localStorage;
  } catch {}
  try {
    if (globalThis.sessionStorage) return globalThis.sessionStorage;
  } catch {}
  return null;
}

export function getCheckoutLocks() {
  try {
    return globalThis.navigator?.locks || null;
  } catch {
    return null;
  }
}

function createSecureOrderKey() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  if (!cryptoApi?.getRandomValues) throw new Error("Secure random key generation is unavailable.");
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function readPendingOrderKey(customerId, storage = getCheckoutStorage()) {
  if (!customerId) return null;
  const name = checkoutKeyStorageName(customerId);
  try {
    const stored = storage?.getItem(name);
    if (stored) return stored;
  } catch {}
  return memoryPendingKeys.get(name) || null;
}

export async function getOrCreatePendingOrderKey(
  customerId,
  { storage = getCheckoutStorage(), locks = getCheckoutLocks(), createKey = createSecureOrderKey } = {}
) {
  if (!customerId) throw new Error("A signed-in customer ID is required to create an order key.");
  const name = checkoutKeyStorageName(customerId);
  const getOrCreate = () => {
    const existing = readPendingOrderKey(customerId, storage);
    if (existing) return existing;
    const created = createKey();
    memoryPendingKeys.set(name, created);
    try {
      storage?.setItem(name, created);
    } catch {}
    return created;
  };

  if (locks?.request) {
    return locks.request(name, { mode: "exclusive" }, getOrCreate);
  }
  return getOrCreate();
}

export function clearPendingOrderKey(customerId, storage = getCheckoutStorage()) {
  if (!customerId) return;
  const name = checkoutKeyStorageName(customerId);
  memoryPendingKeys.delete(name);
  try {
    storage?.removeItem(name);
  } catch {}
}

export function withCustomerSubmissionLock(customerId, operation, locks = getCheckoutLocks()) {
  if (!customerId) return Promise.reject(new Error("A signed-in customer ID is required."));
  if (locks?.request) {
    return locks.request(`${SUBMISSION_LOCK_PREFIX}${encodeURIComponent(String(customerId))}`, { mode: "exclusive" }, operation);
  }
  return operation();
}
