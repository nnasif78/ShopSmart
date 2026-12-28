import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import { parseOrderPagination, registerOrderHistoryRoutes, serializeOrderSnapshot } from "./order-history.js";

function makeOrder(customerId, createdAt, productName = "Snapshot product") {
  const sellerId = new ObjectId();
  const productId = new ObjectId();
  return {
    _id: new ObjectId(),
    customerId,
    createdAt,
    status: "pending",
    items: [{
      productId,
      sellerId,
      productName,
      description: "Saved description",
      image: "/saved-image.png",
      category: "Saved category",
      unitPrice: 12.5,
      quantity: 2,
      subtotal: 25
    }],
    sellerOrders: [{ sellerId, items: [{ productId, quantity: 2, subtotal: 25 }], subtotal: 25 }],
    subtotal: 25,
    total: 25
  };
}

function createHarness({ orders: documents = [], role = "customer" } = {}) {
  const handlers = new Map();
  const app = { get: (path, handler) => handlers.set(path, handler) };
  const users = {
    findOne: async ({ _id }) => ({ _id, role })
  };
  const orderCollection = {
    countDocuments: async ({ customerId }) => documents.filter((order) => order.customerId.equals(customerId)).length,
    find: (filter) => {
      let found = documents.filter((order) => order.customerId.equals(filter.customerId));
      let offset = 0;
      let limit = found.length;
      const cursor = {
        sort(sortBy) {
          found = [...found].sort((a, b) => {
            const byDate = b.createdAt - a.createdAt;
            return byDate || (sortBy._id ? String(b._id).localeCompare(String(a._id)) : 0);
          });
          return cursor;
        },
        skip(value) { offset = value; return cursor; },
        limit(value) { limit = value; return cursor; },
        async toArray() { return found.slice(offset, offset + limit); }
      };
      return cursor;
    },
    findOne: async (filter) => documents.find((order) => order._id.equals(filter._id) && order.customerId.equals(filter.customerId)) || null
  };
  const db = { collection: (name) => name === "orders" ? orderCollection : users };
  const auth = { api: { getSession: async ({ headers }) => {
    const userId = headers.get("x-user-id");
    return userId ? { user: { id: userId } } : null;
  } } };
  registerOrderHistoryRoutes(app, { db, auth });
  return handlers;
}

async function invoke(handler, { userId, query = {}, id } = {}) {
  const response = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    set(name, value) { this.headers[name] = value; return this; }
  };
  await handler({ headers: userId ? { "x-user-id": userId } : {}, query, params: { id } }, response);
  return response;
}

test("pagination defaults, bounds limits, and rejects malformed values", () => {
  assert.deepEqual(parseOrderPagination({}).value, { page: 1, limit: 10 });
  assert.deepEqual(parseOrderPagination({ page: "3", limit: "500" }).value, { page: 3, limit: 50 });
  assert.match(parseOrderPagination({ page: "0" }).error, /page/);
  assert.match(parseOrderPagination({ limit: "1.5" }).error, /limit/);
});

test("history returns only this customer's orders, newest first, with bounded pagination", async () => {
  const customerId = new ObjectId();
  const otherCustomerId = new ObjectId();
  const older = makeOrder(customerId, new Date("2026-01-01T00:00:00Z"), "Older snapshot");
  const newer = makeOrder(customerId, new Date("2026-02-01T00:00:00Z"), "Newer snapshot");
  const other = makeOrder(otherCustomerId, new Date("2026-03-01T00:00:00Z"), "Private snapshot");
  const handlers = createHarness({ orders: [older, other, newer] });

  const firstPage = await invoke(handlers.get("/api/orders"), { userId: String(customerId), query: { limit: "1" } });
  assert.equal(firstPage.statusCode, 200);
  assert.equal(firstPage.body.orders.length, 1);
  assert.equal(firstPage.body.orders[0].id, String(newer._id));
  assert.equal(firstPage.body.orders[0].items[0].productName, "Newer snapshot");
  assert.equal(firstPage.body.orders[0].status, "pending");
  assert.equal(firstPage.body.pagination.total, 2);
  assert.equal(firstPage.body.pagination.totalPages, 2);
  assert.equal(firstPage.headers["Cache-Control"], "no-store");

  const secondPage = await invoke(handlers.get("/api/orders"), { userId: String(customerId), query: { page: "2", limit: "1" } });
  assert.equal(secondPage.body.orders[0].id, String(older._id));
  assert.equal(secondPage.body.orders.some((order) => order.id === String(other._id)), false);
});

test("empty history returns an empty page and unauthenticated requests are rejected", async () => {
  const customerId = new ObjectId();
  const handler = createHarness().get("/api/orders");
  const empty = await invoke(handler, { userId: String(customerId) });
  assert.equal(empty.statusCode, 200);
  assert.deepEqual(empty.body.orders, []);
  assert.equal(empty.body.pagination.total, 0);
  const unauthenticated = await invoke(handler);
  assert.equal(unauthenticated.statusCode, 401);
});

test("individual lookup returns the customer's stored snapshot and hides other customers' orders", async () => {
  const customerId = new ObjectId();
  const otherCustomerId = new ObjectId();
  const ownOrder = makeOrder(customerId, new Date(), "Saved product name");
  const privateOrder = makeOrder(otherCustomerId, new Date(), "Other customer's order");
  const handler = createHarness({ orders: [ownOrder, privateOrder] }).get("/api/orders/:id");

  const result = await invoke(handler, { userId: String(customerId), id: String(ownOrder._id) });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.order.id, String(ownOrder._id));
  assert.equal(result.body.order.status, "pending");
  assert.equal(result.body.order.items[0].productName, "Saved product name");
  assert.equal(result.body.order.items[0].sellerId, String(ownOrder.items[0].sellerId));
  assert.equal(result.body.order.items[0].quantity, 2);
  assert.equal(result.body.order.items[0].subtotal, 25);
  assert.equal(result.body.order.total, 25);

  const unauthorized = await invoke(handler, { userId: String(customerId), id: String(privateOrder._id) });
  assert.equal(unauthorized.statusCode, 404);
  const missing = await invoke(handler, { userId: String(customerId), id: String(new ObjectId()) });
  assert.equal(missing.statusCode, 404);
});

test("invalid IDs and non-customer roles cannot retrieve order details", async () => {
  const customerId = new ObjectId();
  const invalid = await invoke(createHarness().get("/api/orders/:id"), { userId: String(customerId), id: "not-an-object-id" });
  assert.equal(invalid.statusCode, 400);
  const seller = await invoke(createHarness({ role: "seller" }).get("/api/orders"), { userId: String(customerId) });
  assert.equal(seller.statusCode, 403);
});

test("serialization uses order snapshots and excludes customer and idempotency fields", () => {
  const customerId = new ObjectId();
  const order = makeOrder(customerId, new Date(), "Historical name");
  order.idempotencyKey = "private-idempotency-key";
  const serialized = serializeOrderSnapshot(order);
  assert.equal(serialized.items[0].productName, "Historical name");
  assert.equal("customerId" in serialized, false);
  assert.equal("idempotencyKey" in serialized, false);
});

test("order history registers read-only GET routes only", () => {
  const handlers = createHarness();
  assert.deepEqual([...handlers.keys()].sort(), ["/api/orders", "/api/orders/:id"]);
});
