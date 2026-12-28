import { ObjectId } from "mongodb";
import { getAuthenticatedUser } from "../lib/auth-session.js";

const ORDER_COLLECTION = "orders";
const CART_COLLECTION = "carts";
const PRODUCT_COLLECTION = "products";
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

export class OrderRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const orderSchema = {
  bsonType: "object",
  required: [
    "customerId",
    "idempotencyKey",
    "status",
    "items",
    "sellerOrders",
    "subtotal",
    "total",
    "createdAt",
    "updatedAt"
  ],
  properties: {
    _id: { bsonType: "objectId" },
    customerId: { bsonType: "objectId" },
    idempotencyKey: { bsonType: "string", minLength: 16, maxLength: 128 },
    status: { enum: ["pending"] },
    items: {
      bsonType: "array",
      minItems: 1,
      items: {
        bsonType: "object",
        required: ["productId", "sellerId", "productName", "description", "image", "category", "unitPrice", "quantity", "subtotal"],
        properties: {
          productId: { bsonType: "objectId" },
          sellerId: { bsonType: "objectId" },
          productName: { bsonType: "string", minLength: 1, maxLength: 160 },
          description: { bsonType: "string", maxLength: 5000 },
          image: { bsonType: "string", minLength: 1, maxLength: 2048 },
          category: { bsonType: "string", minLength: 1, maxLength: 100 },
          unitPrice: { bsonType: ["double", "int", "long", "decimal"], minimum: 0, exclusiveMinimum: true },
          quantity: { bsonType: ["int", "long", "double"], minimum: 1, multipleOf: 1 },
          subtotal: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 }
        },
        additionalProperties: false
      }
    },
    sellerOrders: {
      bsonType: "array",
      minItems: 1,
      items: {
        bsonType: "object",
        required: ["sellerId", "items", "subtotal"],
        properties: {
          sellerId: { bsonType: "objectId" },
          items: {
            bsonType: "array",
            minItems: 1,
            items: {
              bsonType: "object",
              required: ["productId", "quantity", "subtotal"],
              properties: {
                productId: { bsonType: "objectId" },
                quantity: { bsonType: ["int", "long", "double"], minimum: 1, multipleOf: 1 },
                subtotal: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 }
              },
              additionalProperties: false
            }
          },
          subtotal: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 }
        },
        additionalProperties: false
      }
    },
    subtotal: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 },
    total: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 },
    createdAt: { bsonType: "date" },
    updatedAt: { bsonType: "date" }
  },
  additionalProperties: false
};

export async function ensureOrderCollection(db) {
  const collections = await db.listCollections({ name: ORDER_COLLECTION }, { nameOnly: true }).toArray();
  if (collections.length === 0) {
    try {
      await db.createCollection(ORDER_COLLECTION, {
        validator: { $jsonSchema: orderSchema },
        validationLevel: "strict",
        validationAction: "error"
      });
    } catch (error) {
      // Another server instance may have created it after listCollections.
      if (error.code !== 48) throw error;
    }
  }

  const orders = db.collection(ORDER_COLLECTION);
  await orders.createIndex(
    { customerId: 1, idempotencyKey: 1 },
    { unique: true, name: "customer_idempotency_key_unique" }
  );
  await orders.createIndex({ customerId: 1, createdAt: -1 }, { name: "orders_by_customer_created_at" });
  await orders.createIndex({ "sellerOrders.sellerId": 1, createdAt: -1 }, { name: "orders_by_seller_created_at" });
  return orders;
}

export function validateIdempotencyKey(value) {
  if (typeof value !== "string" || !IDEMPOTENCY_KEY_PATTERN.test(value)) {
    return { error: "Idempotency-Key must be 16–128 letters, numbers, or . _ : - characters." };
  }
  return { value };
}

function numericPrice(value) {
  const price = typeof value === "number" ? value : Number(value?.toString?.());
  return Number.isFinite(price) && price > 0 ? price : null;
}

export function buildOrderSnapshot({ customerId, idempotencyKey, cartItems, currentProducts, createdAt = new Date(), orderId = new ObjectId() }) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) {
    throw new OrderRequestError(400, "Your cart is empty.");
  }

  const productsById = new Map(currentProducts.map((product) => [String(product._id), product]));
  const seenProductIds = new Set();
  const items = [];
  const sellers = new Map();
  let total = 0;

  for (const cartItem of cartItems) {
    if (!(cartItem.productId instanceof ObjectId) || !Number.isSafeInteger(cartItem.quantity) || cartItem.quantity < 1) {
      throw new OrderRequestError(409, "Your cart contains an invalid item. Review your cart and try again.");
    }
    const productId = String(cartItem.productId);
    if (seenProductIds.has(productId)) {
      throw new OrderRequestError(409, "Your cart contains a duplicate product. Review your cart and try again.");
    }
    seenProductIds.add(productId);

    const product = productsById.get(productId);
    if (!product) throw new OrderRequestError(409, "A product in your cart is no longer available.");
    if (!product.isActive) throw new OrderRequestError(409, `${product.name || "A product"} is inactive.`);
    if (!Number.isSafeInteger(product.stock) || product.stock < cartItem.quantity) {
      throw new OrderRequestError(409, `${product.name || "A product"} does not have enough stock.`);
    }
    const unitPrice = numericPrice(product.price);
    if (unitPrice === null || !(product.sellerId instanceof ObjectId)) {
      throw new OrderRequestError(409, "A product in your cart has invalid catalog details.");
    }
    if (typeof product.name !== "string" || !product.name.trim() || typeof product.description !== "string" || typeof product.image !== "string" || typeof product.category !== "string") {
      throw new OrderRequestError(409, "A product in your cart has incomplete catalog details.");
    }

    const itemSubtotal = unitPrice * cartItem.quantity;
    if (!Number.isFinite(itemSubtotal)) throw new OrderRequestError(409, "An item total is outside the supported range.");
    const item = {
      productId: product._id,
      sellerId: product.sellerId,
      productName: product.name,
      description: product.description,
      image: product.image,
      category: product.category,
      unitPrice,
      quantity: cartItem.quantity,
      subtotal: itemSubtotal
    };
    items.push(item);
    total += itemSubtotal;

    const sellerKey = String(product.sellerId);
    if (!sellers.has(sellerKey)) sellers.set(sellerKey, { sellerId: product.sellerId, items: [], subtotal: 0 });
    const seller = sellers.get(sellerKey);
    seller.items.push({ productId: product._id, quantity: cartItem.quantity, subtotal: itemSubtotal });
    seller.subtotal += itemSubtotal;
  }

  if (!Number.isFinite(total)) throw new OrderRequestError(409, "The order total is outside the supported range.");
  return {
    _id: orderId,
    customerId,
    idempotencyKey,
    status: "pending",
    items,
    sellerOrders: Array.from(sellers.values()),
    subtotal: total,
    total,
    createdAt,
    updatedAt: createdAt
  };
}

function serializeOrder(order) {
  return {
    id: String(order._id),
    status: order.status,
    items: order.items.map((item) => ({
      productId: String(item.productId),
      sellerId: String(item.sellerId),
      productName: item.productName,
      description: item.description,
      image: item.image,
      category: item.category,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      subtotal: item.subtotal
    })),
    sellerOrders: order.sellerOrders.map((sellerOrder) => ({
      sellerId: String(sellerOrder.sellerId),
      items: sellerOrder.items.map((item) => ({
        productId: String(item.productId),
        quantity: item.quantity,
        subtotal: item.subtotal
      })),
      subtotal: sellerOrder.subtotal
    })),
    subtotal: order.subtotal,
    total: order.total,
    createdAt: order.createdAt
  };
}

function replayResponse(res, order) {
  return res.status(200).json({
    message: "This order was already created for the supplied idempotency key.",
    replayed: true,
    order: serializeOrder(order)
  });
}

async function findOrderByKey(orders, customerId, idempotencyKey, session) {
  return orders.findOne({ customerId, idempotencyKey }, session ? { session } : {});
}

export function registerOrderRoutes(app, { db, auth, client }) {
  const orders = db.collection(ORDER_COLLECTION);
  const carts = db.collection(CART_COLLECTION);
  const products = db.collection(PRODUCT_COLLECTION);
  const users = db.collection("user");

  app.post("/api/orders", async (req, res) => {
    let session;
    let customer;
    let idempotencyKey;
    try {
      customer = await getAuthenticatedUser(req, auth, users);
      if (!customer) return res.status(401).json({ message: "Sign in to place an order." });
      if (String(customer.role || "customer").toLowerCase() !== "customer") {
        return res.status(403).json({ message: "Customer access is required to place an order." });
      }

      const keyValidation = validateIdempotencyKey(req.get("Idempotency-Key"));
      if (keyValidation.error) return res.status(400).json({ message: keyValidation.error });
      idempotencyKey = keyValidation.value;
      if (req.body && (typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length > 0)) {
        return res.status(400).json({ message: "Order details are taken from your cart; the request body must be empty." });
      }

      const customerId = customer._id;
      const existingOrder = await findOrderByKey(orders, customerId, idempotencyKey);
      if (existingOrder) return replayResponse(res, existingOrder);

      const initialCart = await carts.findOne({ customerId });
      if (!initialCart || !Array.isArray(initialCart.items) || initialCart.items.length === 0) {
        return res.status(400).json({ message: "Your cart is empty." });
      }
      const expectedCartRevision = initialCart.revision;
      const orderId = new ObjectId();
      let outcome;
      session = client.startSession();

      await session.withTransaction(async () => {
        const duplicate = await findOrderByKey(orders, customerId, idempotencyKey, session);
        if (duplicate) {
          outcome = { order: duplicate, replayed: true };
          return;
        }

        const cart = await carts.findOne({ customerId }, { session });
        if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
          throw new OrderRequestError(409, "Your cart changed or became empty. Review it and try again.");
        }
        if (cart.revision !== expectedCartRevision) {
          throw new OrderRequestError(409, "Your cart changed while the order was being created. Review it and try again.");
        }

        const cartProductIds = cart.items.map((item) => item.productId).filter((id) => id instanceof ObjectId);
        const currentProducts = cartProductIds.length
          ? await products.find({ _id: { $in: cartProductIds } }, { session }).toArray()
          : [];
        const order = buildOrderSnapshot({
          customerId,
          idempotencyKey,
          cartItems: cart.items,
          currentProducts,
          createdAt: new Date(),
          orderId
        });

        for (const item of order.items) {
          const stockUpdate = await products.updateOne(
            { _id: item.productId, isActive: true, stock: { $gte: item.quantity } },
            { $inc: { stock: -item.quantity }, $set: { updatedAt: order.createdAt } },
            { session }
          );
          if (stockUpdate.matchedCount !== 1) {
            throw new OrderRequestError(409, `${item.productName} is no longer available in the requested quantity.`);
          }
        }

        await orders.insertOne(order, { session });
        const clearCart = await carts.updateOne(
          { _id: cart._id, customerId, revision: expectedCartRevision },
          { $set: { items: [], updatedAt: order.createdAt }, $inc: { revision: 1 } },
          { session }
        );
        if (clearCart.matchedCount !== 1) {
          throw new OrderRequestError(409, "Your cart changed while the order was being created. Review it and try again.");
        }
        outcome = { order, replayed: false };
      }, {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary"
      });

      if (outcome?.replayed) return replayResponse(res, outcome.order);
      return res.status(201).json({
        message: "Order placed successfully.",
        replayed: false,
        order: serializeOrder(outcome.order)
      });
    } catch (error) {
      if (customer && idempotencyKey) {
        try {
          const committedOrder = await findOrderByKey(orders, customer._id, idempotencyKey);
          if (committedOrder) return replayResponse(res, committedOrder);
        } catch (lookupError) {
          console.error("Order idempotency lookup failed:", lookupError.message);
        }
      }
      if (error instanceof OrderRequestError) return res.status(error.status).json({ message: error.message });
      console.error("Order placement transaction failed:", error.message);
      return res.status(503).json({
        message: "Order placement could not be confirmed. Retry with the same Idempotency-Key.",
        retryWithSameKey: true
      });
    } finally {
      if (session) {
        try {
          await session.endSession();
        } catch (error) {
          console.error("Order transaction session cleanup failed:", error.message);
        }
      }
    }
  });
}
