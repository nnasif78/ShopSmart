import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  ensureConversationCollections,
  registerConversationRoutes,
  validateMessageInput,
  validateStartConversationInput
} from "./conversations.js";

function createHarness({ users: userRecords = [], orders: orderRecords = [], initialConversations = [], initialMessages = [], beforeConversationInsert } = {}) {
  const routes = new Map();
  const conversationRecords = [...initialConversations];
  const messageRecords = [...initialMessages];
  const users = [...userRecords];
  const orderDocs = [...orderRecords];
  const sameId = (a, b) => Boolean(a && b && String(a) === String(b));
  let insertHook = beforeConversationInsert;

  const matchesConversation = (record, filter) => Object.entries(filter).every(([key, value]) => sameId(record[key], value));
  const conversations = {
    findOne: async (filter) => conversationRecords.find((record) => matchesConversation(record, filter)) || null,
    find: (filter) => {
      let found = conversationRecords.filter((record) => matchesConversation(record, filter));
      let maximum = found.length;
      const cursor = {
        sort() { found = [...found].sort((a, b) => b.updatedAt - a.updatedAt); return cursor; },
        limit(value) { maximum = value; return cursor; },
        async toArray() { return found.slice(0, maximum); }
      };
      return cursor;
    },
    insertOne: async (record) => {
      if (insertHook) await insertHook(record, conversationRecords);
      if (conversationRecords.some((item) => sameId(item.customerId, record.customerId) && sameId(item.sellerId, record.sellerId))) {
        const duplicate = new Error("duplicate conversation pair");
        duplicate.code = 11000;
        throw duplicate;
      }
      conversationRecords.push(record);
      return { insertedId: record._id };
    },
    updateOne: async (filter, update) => {
      const record = conversationRecords.find((item) => matchesConversation(item, filter));
      if (!record) return { matchedCount: 0 };
      Object.assign(record, update.$set);
      return { matchedCount: 1 };
    },
    createIndex: async () => "index-created"
  };

  const messages = {
    insertOne: async (record) => { messageRecords.push(record); return { insertedId: record._id }; },
    find: (filter) => {
      let found = messageRecords.filter((record) => sameId(record.conversationId, filter.conversationId));
      let maximum = found.length;
      const cursor = {
        sort() { found = [...found].sort((a, b) => b.createdAt - a.createdAt || String(b._id).localeCompare(String(a._id))); return cursor; },
        limit(value) { maximum = value; return cursor; },
        async toArray() { return found.slice(0, maximum); }
      };
      return cursor;
    },
    aggregate: () => ({
      async toArray() {
        const latest = new Map();
        for (const message of messageRecords) {
          const key = String(message.conversationId);
          const prior = latest.get(key);
          if (!prior || message.createdAt > prior.createdAt) latest.set(key, message);
        }
        return [...latest].map(([key, message]) => ({ _id: new ObjectId(key), message }));
      }
    }),
    createIndex: async () => "index-created"
  };

  const db = {
    collection: (name) => name === "conversations" ? conversations : name === "messages" ? messages : {
      findOne: async (query) => {
        const foundUser = users.find((item) => sameId(item._id, query._id));
        if (foundUser) return foundUser;
        const customerId = query.customerId;
        const sellerId = query["sellerOrders.sellerId"];
        return orderDocs.find((order) => sameId(order.customerId, customerId) && order.sellerOrders.some((sellerOrder) => sameId(sellerOrder.sellerId, sellerId))) || null;
      }
    }
  };
  const client = {
    startSession: () => ({
      withTransaction: async (callback) => callback(),
      endSession: async () => {}
    })
  };
  const auth = { api: { getSession: async ({ headers }) => {
    const id = headers.get("x-user-id");
    return id ? { user: { id } } : null;
  } } };
  const app = {
    get: (path, handler) => routes.set(`GET ${path}`, handler),
    post: (path, handler) => routes.set(`POST ${path}`, handler)
  };
  registerConversationRoutes(app, { db, auth, client });
  return { routes, db, auth, client, users, orderDocs, conversationRecords, messageRecords, setInsertHook: (hook) => { insertHook = hook; } };
}

function makeOrder(customerId, sellerId) {
  return { customerId, sellerOrders: [{ sellerId, items: [{ productId: new ObjectId(), quantity: 1, subtotal: 5 }], subtotal: 5 }] };
}

async function invoke(handler, { userId, body, id } = {}) {
  const response = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    set(name, value) { this.headers[name] = value; return this; }
  };
  await handler({ headers: userId ? { "x-user-id": userId } : {}, body, params: { id } }, response);
  return response;
}

test("conversation collections create unique participant and message ordering indexes", async () => {
  const names = new Set();
  const indexCalls = [];
  const db = {
    listCollections: ({ name }) => ({ toArray: async () => names.has(name) ? [{ name }] : [] }),
    createCollection: async (name) => { names.add(name); },
    collection: (name) => ({ createIndex: async (keys, options) => { indexCalls.push({ name, keys, options }); } })
  };
  await ensureConversationCollections(db);
  assert.deepEqual([...names].sort(), ["conversations", "messages"]);
  assert.ok(indexCalls.some((item) => item.name === "conversations" && item.options.unique));
  assert.ok(indexCalls.some((item) => item.name === "messages" && item.keys.conversationId === 1));
});

test("customer can start an eligible conversation and repeated/concurrent starts reuse the unique pair", async () => {
  const customer = { _id: new ObjectId(), role: "customer" };
  const seller = { _id: new ObjectId(), role: "seller" };
  const barrier = (() => {
    let arrivals = 0;
    let release;
    const wait = new Promise((resolve) => { release = resolve; });
    return async () => {
      arrivals += 1;
      if (arrivals === 2) release();
      await wait;
    };
  })();
  const harness = createHarness({
    users: [customer, seller],
    orders: [makeOrder(customer._id, seller._id)],
    beforeConversationInsert: barrier
  });
  const start = () => invoke(harness.routes.get("POST /api/conversations"), {
    userId: String(customer._id), body: { sellerId: String(seller._id) }
  });
  const [first, second] = await Promise.all([start(), start()]);
  assert.ok([201, 200].includes(first.statusCode));
  assert.ok([201, 200].includes(second.statusCode));
  assert.equal(first.body.conversation.id, second.body.conversation.id);
  assert.equal(harness.conversationRecords.length, 1);
  harness.setInsertHook(null);
  const repeated = await start();
  assert.equal(repeated.body.conversation.id, first.body.conversation.id);
});

test("eligible customer and seller can send and retrieve messages after route re-registration", async () => {
  const customer = { _id: new ObjectId(), role: "customer" };
  const seller = { _id: new ObjectId(), role: "seller" };
  const harness = createHarness({ users: [customer, seller], orders: [makeOrder(customer._id, seller._id)] });
  const created = await invoke(harness.routes.get("POST /api/conversations"), {
    userId: String(customer._id), body: { sellerId: String(seller._id) }
  });
  const conversationId = created.body.conversation.id;

  const customerMessage = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), {
    userId: String(customer._id), id: conversationId, body: { content: "Hello seller" }
  });
  assert.equal(customerMessage.statusCode, 201);
  assert.equal(customerMessage.body.message.senderId, String(customer._id));
  assert.equal(customerMessage.body.message.receiverId, String(seller._id));

  const sellerMessage = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), {
    userId: String(seller._id), id: conversationId, body: { content: "Hello customer" }
  });
  assert.equal(sellerMessage.statusCode, 201);
  assert.equal(sellerMessage.body.message.senderId, String(seller._id));
  assert.equal(sellerMessage.body.message.receiverId, String(customer._id));

  const restartedHarness = createHarness({
    users: harness.users,
    orders: harness.orderDocs,
    initialConversations: harness.conversationRecords,
    initialMessages: harness.messageRecords
  });
  const history = await invoke(restartedHarness.routes.get("GET /api/conversations/:id/messages"), {
    userId: String(customer._id), id: conversationId
  });
  assert.equal(history.statusCode, 200);
  assert.deepEqual(history.body.messages.map((message) => message.content), ["Hello seller", "Hello customer"]);
  assert.equal(history.body.messages[0].conversationId, conversationId);
});

test("conversation lists are scoped to the authenticated participant", async () => {
  const customer = { _id: new ObjectId(), role: "customer" };
  const anotherCustomer = { _id: new ObjectId(), role: "customer" };
  const seller = { _id: new ObjectId(), role: "seller" };
  const unrelatedSeller = { _id: new ObjectId(), role: "seller" };
  const harness = createHarness({
    users: [customer, anotherCustomer, seller, unrelatedSeller],
    orders: [makeOrder(customer._id, seller._id)]
  });
  await invoke(harness.routes.get("POST /api/conversations"), { userId: String(customer._id), body: { sellerId: String(seller._id) } });
  const sellerList = await invoke(harness.routes.get("GET /api/conversations"), { userId: String(seller._id) });
  const unrelatedSellerList = await invoke(harness.routes.get("GET /api/conversations"), { userId: String(unrelatedSeller._id) });
  const otherCustomerList = await invoke(harness.routes.get("GET /api/conversations"), { userId: String(anotherCustomer._id) });
  assert.equal(sellerList.body.conversations.length, 1);
  assert.equal(unrelatedSellerList.body.conversations.length, 0);
  assert.equal(otherCustomerList.body.conversations.length, 0);
});

test("participants cannot retrieve or send in another user's conversation", async () => {
  const customer = { _id: new ObjectId(), role: "customer" };
  const seller = { _id: new ObjectId(), role: "seller" };
  const otherCustomer = { _id: new ObjectId(), role: "customer" };
  const otherSeller = { _id: new ObjectId(), role: "seller" };
  const harness = createHarness({ users: [customer, seller, otherCustomer, otherSeller], orders: [makeOrder(customer._id, seller._id)] });
  const created = await invoke(harness.routes.get("POST /api/conversations"), { userId: String(customer._id), body: { sellerId: String(seller._id) } });
  const id = created.body.conversation.id;
  for (const user of [otherCustomer, otherSeller]) {
    const read = await invoke(harness.routes.get("GET /api/conversations/:id/messages"), { userId: String(user._id), id });
    const send = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), { userId: String(user._id), id, body: { content: "Not allowed" } });
    assert.equal(read.statusCode, 404);
    assert.equal(send.statusCode, 404);
  }
  const unauthenticated = await invoke(harness.routes.get("GET /api/conversations"));
  assert.equal(unauthenticated.statusCode, 401);
});

test("message retrieval and sends recheck that the stored conversation still has a matching order", async () => {
  const customer = { _id: new ObjectId(), role: "customer" };
  const seller = { _id: new ObjectId(), role: "seller" };
  const harness = createHarness({ users: [customer, seller], orders: [makeOrder(customer._id, seller._id)] });
  const created = await invoke(harness.routes.get("POST /api/conversations"), {
    userId: String(customer._id), body: { sellerId: String(seller._id) }
  });
  harness.orderDocs.splice(0);
  const id = created.body.conversation.id;
  const read = await invoke(harness.routes.get("GET /api/conversations/:id/messages"), { userId: String(seller._id), id });
  const send = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), { userId: String(customer._id), id, body: { content: "Still eligible?" } });
  assert.equal(read.statusCode, 403);
  assert.equal(send.statusCode, 403);
});

test("customers without a matching order cannot start a conversation and see an empty list", async () => {
  const customer = { _id: new ObjectId(), role: "customer" };
  const seller = { _id: new ObjectId(), role: "seller" };
  const harness = createHarness({ users: [customer, seller] });
  const start = await invoke(harness.routes.get("POST /api/conversations"), { userId: String(customer._id), body: { sellerId: String(seller._id) } });
  const list = await invoke(harness.routes.get("GET /api/conversations"), { userId: String(customer._id) });
  assert.equal(start.statusCode, 403);
  assert.deepEqual(list.body.conversations, []);
});

test("invalid IDs, empty messages, oversized messages, and spoofed fields are rejected", async () => {
  assert.match(validateStartConversationInput({ sellerId: "bad" }).error, /sellerId/);
  assert.match(validateMessageInput({ content: "  " }).error, /empty/);
  assert.match(validateMessageInput({ content: "x".repeat(2001) }).error, /2000/);
  assert.match(validateMessageInput({ content: "hello", senderId: String(new ObjectId()) }).error, /Only message content/);
  const customer = { _id: new ObjectId(), role: "customer" };
  const harness = createHarness({ users: [customer] });
  const badConversation = await invoke(harness.routes.get("GET /api/conversations/:id/messages"), { userId: String(customer._id), id: "invalid" });
  const badStartBody = await invoke(harness.routes.get("POST /api/conversations"), { userId: String(customer._id), body: { sellerId: String(new ObjectId()), customerId: String(customer._id) } });
  const badMessageId = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), { userId: String(customer._id), id: "invalid", body: { content: "hello" } });
  const emptyMessage = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), { userId: String(customer._id), id: String(new ObjectId()), body: { content: "   " } });
  const oversizedMessage = await invoke(harness.routes.get("POST /api/conversations/:id/messages"), { userId: String(customer._id), id: String(new ObjectId()), body: { content: "x".repeat(2001) } });
  assert.equal(badConversation.statusCode, 400);
  assert.equal(badStartBody.statusCode, 400);
  assert.equal(badMessageId.statusCode, 400);
  assert.equal(emptyMessage.statusCode, 400);
  assert.equal(oversizedMessage.statusCode, 400);
});
