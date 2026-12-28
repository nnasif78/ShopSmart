import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import { buildOrderSnapshot, OrderRequestError, validateIdempotencyKey } from "./orders.js";

function makeProduct({ name, sellerId, price, stock = 8, isActive = true }) {
  return {
    _id: new ObjectId(),
    sellerId,
    name,
    description: `${name} description`,
    image: "/product.png",
    category: "Test",
    price,
    stock,
    isActive
  };
}

test("idempotency keys require 16 to 128 supported characters", () => {
  assert.equal(validateIdempotencyKey("order-request-0001").value, "order-request-0001");
  for (const value of [undefined, "short", "contains spaces 123", "x".repeat(129)]) {
    assert.match(validateIdempotencyKey(value).error, /Idempotency-Key/);
  }
});

test("order snapshot calculates totals from current products and groups multiple sellers", () => {
  const customerId = new ObjectId();
  const sellerA = new ObjectId();
  const sellerB = new ObjectId();
  const first = makeProduct({ name: "First", sellerId: sellerA, price: 12.5 });
  const second = makeProduct({ name: "Second", sellerId: sellerA, price: 4 });
  const third = makeProduct({ name: "Third", sellerId: sellerB, price: 9.25 });
  const order = buildOrderSnapshot({
    customerId,
    idempotencyKey: "order-request-0001",
    cartItems: [
      { productId: first._id, sellerId: sellerB, unitPrice: 0.01, quantity: 2 },
      { productId: second._id, quantity: 3 },
      { productId: third._id, quantity: 1 }
    ],
    currentProducts: [first, second, third]
  });

  assert.equal(order.customerId, customerId);
  assert.equal(order.status, "pending");
  assert.equal(order.items[0].sellerId, sellerA);
  assert.equal(order.items[0].unitPrice, 12.5);
  assert.equal(order.items[0].subtotal, 25);
  assert.equal(order.subtotal, 46.25);
  assert.equal(order.total, 46.25);
  assert.equal(order.sellerOrders.length, 2);
  assert.equal(order.sellerOrders.find((group) => group.sellerId.equals(sellerA)).subtotal, 37);
  assert.equal(order.sellerOrders.find((group) => group.sellerId.equals(sellerB)).subtotal, 9.25);
});

test("empty cart is rejected", () => {
  assert.throws(
    () => buildOrderSnapshot({ customerId: new ObjectId(), idempotencyKey: "order-request-0001", cartItems: [], currentProducts: [] }),
    (error) => error instanceof OrderRequestError && error.status === 400
  );
});

test("deleted, inactive, and insufficient-stock products are rejected", () => {
  const sellerId = new ObjectId();
  const deleted = makeProduct({ name: "Deleted", sellerId, price: 5 });
  const inactive = makeProduct({ name: "Inactive", sellerId, price: 5, isActive: false });
  const lowStock = makeProduct({ name: "Low stock", sellerId, price: 5, stock: 1 });
  const common = { customerId: new ObjectId(), idempotencyKey: "order-request-0001" };

  assert.throws(
    () => buildOrderSnapshot({ ...common, cartItems: [{ productId: deleted._id, quantity: 1 }], currentProducts: [] }),
    (error) => error instanceof OrderRequestError && error.status === 409
  );
  assert.throws(
    () => buildOrderSnapshot({ ...common, cartItems: [{ productId: inactive._id, quantity: 1 }], currentProducts: [inactive] }),
    (error) => error instanceof OrderRequestError && error.status === 409
  );
  assert.throws(
    () => buildOrderSnapshot({ ...common, cartItems: [{ productId: lowStock._id, quantity: 2 }], currentProducts: [lowStock] }),
    (error) => error instanceof OrderRequestError && error.status === 409
  );
});
