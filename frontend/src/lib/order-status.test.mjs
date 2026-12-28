import test from "node:test";
import assert from "node:assert/strict";
import { getOrderStatusPresentation } from "./order-status.js";

test("pending status has a consistent label and amber visual style", () => {
  const presentation = getOrderStatusPresentation("pending");
  assert.equal(presentation.label, "Pending");
  assert.match(presentation.className, /amber/);
});

test("missing and unsupported statuses use the neutral unavailable fallback", () => {
  const fallback = getOrderStatusPresentation(undefined);
  assert.equal(fallback.label, "Status unavailable");
  assert.match(fallback.className, /slate/);
  assert.deepEqual(getOrderStatusPresentation(null), fallback);
  assert.deepEqual(getOrderStatusPresentation(""), fallback);
  assert.deepEqual(getOrderStatusPresentation("shipped"), fallback);
  assert.deepEqual(getOrderStatusPresentation("cancelled"), fallback);
});

test("status lookup tolerates casing and surrounding whitespace", () => {
  assert.deepEqual(getOrderStatusPresentation(" PENDING "), getOrderStatusPresentation("pending"));
});
