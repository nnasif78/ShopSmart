import test from "node:test";
import assert from "node:assert/strict";
import { validateProductInput } from "./products.js";

const validProduct = {
  name: "Desk lamp",
  description: "Adjustable LED desk lamp",
  price: 1250,
  image: "https://example.test/lamp.jpg",
  category: "Home",
  stock: 4
};

test("valid product fields are accepted and normalized", () => {
  const result = validateProductInput({ ...validProduct, name: " Desk lamp " });
  assert.equal(result.error, undefined);
  assert.equal(result.value.name, "Desk lamp");
  assert.equal(result.value.isActive, true);
});

test("price must be finite and positive", () => {
  for (const price of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "12.50"]) {
    assert.match(validateProductInput({ ...validProduct, price }).error, /price/);
  }
});

test("stock must be a non-negative safe integer", () => {
  for (const stock of [-1, 1.5, Number.NaN, "3", Number.MAX_SAFE_INTEGER + 1]) {
    assert.match(validateProductInput({ ...validProduct, stock }).error, /stock/);
  }
});

test("required product text fields must be non-empty and within limits", () => {
  assert.match(validateProductInput({ ...validProduct, category: " " }).error, /category/);
  assert.match(validateProductInput({ ...validProduct, name: "x".repeat(161) }).error, /160/);
});

test("product status and seller ID have strict types", () => {
  assert.match(validateProductInput({ ...validProduct, isActive: "false" }).error, /isActive/);
  assert.match(validateProductInput({ ...validProduct, sellerId: "not-an-object-id" }).error, /sellerId/);
});

test("unexpected fields are rejected", () => {
  assert.match(validateProductInput({ ...validProduct, ownerEmail: "seller@example.test" }).error, /Unexpected/);
});
