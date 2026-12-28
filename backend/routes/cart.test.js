import test from "node:test";
import assert from "node:assert/strict";
import { validateCartAddInput, validateCartQuantity } from "./cart.js";

test("cart add accepts only product ID and positive integer quantity", () => {
  const productId = "0123456789abcdef01234567";
  assert.deepEqual(validateCartAddInput({ productId, quantity: 2 }), {
    value: { productId, quantity: 2 }
  });
});

test("cart add rejects malformed IDs and invalid quantities", () => {
  for (const productId of ["bad-id", "", 42, null]) {
    assert.match(validateCartAddInput({ productId, quantity: 1 }).error, /productId/);
  }
  for (const quantity of [0, -1, 1.5, "2", Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.match(validateCartAddInput({ productId: "0123456789abcdef01234567", quantity }).error, /quantity/);
    assert.match(validateCartQuantity({ quantity }).error, /quantity/);
  }
});

test("cart requests reject browser-supplied prices, sellers, and extra fields", () => {
  assert.match(
    validateCartAddInput({ productId: "0123456789abcdef01234567", quantity: 1, price: 0.01 }).error,
    /Unexpected/
  );
  assert.match(
    validateCartAddInput({ productId: "0123456789abcdef01234567", quantity: 1, sellerId: "0123456789abcdef01234567" }).error,
    /Unexpected/
  );
  assert.match(validateCartQuantity({ quantity: 2, price: 5 }).error, /Unexpected/);
});
