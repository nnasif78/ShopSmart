import test from "node:test";
import assert from "node:assert/strict";
import {
  checkoutKeyStorageName,
  clearPendingOrderKey,
  getOrCreatePendingOrderKey,
  readPendingOrderKey,
  withCustomerSubmissionLock
} from "./checkout-key.mjs";

function createMemoryStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    }
  };
}

test("pending idempotency key is reused across retries for one customer", async () => {
  const storage = createMemoryStorage();
  let generated = 0;
  const options = { storage, locks: null, createKey: () => `retry-key-${++generated}-unique` };
  const first = await getOrCreatePendingOrderKey("customer-a", options);
  const retry = await getOrCreatePendingOrderKey("customer-a", options);
  assert.equal(first, retry);
  assert.equal(generated, 1);
  assert.equal(readPendingOrderKey("customer-a", storage), first);
});

test("pending keys are isolated by stable customer ID", async () => {
  const storage = createMemoryStorage();
  const keyA = await getOrCreatePendingOrderKey("customer-a", { storage, locks: null, createKey: () => "customer-a-key-00001" });
  const keyB = await getOrCreatePendingOrderKey("customer-b", { storage, locks: null, createKey: () => "customer-b-key-00001" });
  assert.notEqual(checkoutKeyStorageName("customer-a"), checkoutKeyStorageName("customer-b"));
  assert.notEqual(keyA, keyB);
});

test("key clearing after confirmation allows a new order key", async () => {
  const storage = createMemoryStorage();
  let generated = 0;
  const options = { storage, locks: null, createKey: () => `confirmed-key-${++generated}-unique` };
  const original = await getOrCreatePendingOrderKey("customer-c", options);
  clearPendingOrderKey("customer-c", storage);
  const next = await getOrCreatePendingOrderKey("customer-c", options);
  assert.notEqual(original, next);
  assert.equal(generated, 2);
});

test("storage failures use an in-memory retry key without throwing", async () => {
  const blockedStorage = {
    getItem() { throw new Error("storage blocked"); },
    setItem() { throw new Error("storage blocked"); },
    removeItem() { throw new Error("storage blocked"); }
  };
  const options = { storage: blockedStorage, locks: null, createKey: () => "memory-retry-key-00001" };
  const first = await getOrCreatePendingOrderKey("customer-storage", options);
  const retry = await getOrCreatePendingOrderKey("customer-storage", options);
  assert.equal(first, retry);
  clearPendingOrderKey("customer-storage", blockedStorage);
});

test("submission lock serializes operations for the same customer", async () => {
  const calls = [];
  const locks = {
    request(name, options, callback) {
      calls.push({ name, options });
      return callback();
    }
  };
  const result = await withCustomerSubmissionLock("customer-lock", async () => "submitted", locks);
  assert.equal(result, "submitted");
  assert.match(calls[0].name, /customer-lock/);
  assert.equal(calls[0].options.mode, "exclusive");
});
