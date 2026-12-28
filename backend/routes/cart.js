import { ObjectId } from "mongodb";
import { getAuthenticatedUser, isMongoObjectIdString } from "../lib/auth-session.js";

const CART_COLLECTION = "carts";
const PRODUCT_COLLECTION = "products";
const MAX_UPDATE_ATTEMPTS = 5;

class CartError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const cartSchema = {
  bsonType: "object",
  required: ["customerId", "items", "revision", "createdAt", "updatedAt"],
  properties: {
    _id: { bsonType: "objectId" },
    customerId: { bsonType: "objectId" },
    items: {
      bsonType: "array",
      items: {
        bsonType: "object",
        required: ["productId", "sellerId", "name", "image", "category", "unitPrice", "quantity"],
        properties: {
          productId: { bsonType: "objectId" },
          sellerId: { bsonType: "objectId" },
          name: { bsonType: "string", minLength: 1, maxLength: 160 },
          image: { bsonType: "string", minLength: 1, maxLength: 2048 },
          category: { bsonType: "string", minLength: 1, maxLength: 100 },
          unitPrice: { bsonType: ["double", "int", "long", "decimal"], minimum: 0, exclusiveMinimum: true },
          quantity: { bsonType: ["int", "long", "double"], minimum: 1, multipleOf: 1 },
          addedAt: { bsonType: "date" }
        },
        additionalProperties: false
      }
    },
    revision: { bsonType: ["int", "long", "double"], minimum: 0, multipleOf: 1 },
    createdAt: { bsonType: "date" },
    updatedAt: { bsonType: "date" }
  },
  additionalProperties: false
};

export async function ensureCartCollection(db) {
  const collections = await db.listCollections({ name: CART_COLLECTION }, { nameOnly: true }).toArray();
  if (collections.length === 0) {
    try {
      await db.createCollection(CART_COLLECTION, {
        validator: { $jsonSchema: cartSchema },
        validationLevel: "strict",
        validationAction: "error"
      });
    } catch (error) {
      // Another server instance may have created it after listCollections.
      if (error.code !== 48) throw error;
    }
  }

  const carts = db.collection(CART_COLLECTION);
  await carts.createIndex({ customerId: 1 }, { unique: true, name: "one_cart_per_customer" });
  return carts;
}

export function validateCartAddInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Cart item details must be an object." };
  }
  const unexpectedField = Object.keys(body).find((field) => !["productId", "quantity"].includes(field));
  if (unexpectedField) return { error: `Unexpected cart item field: ${unexpectedField}.` };
  if (!isMongoObjectIdString(body.productId)) {
    return { error: "productId must be a valid MongoDB ObjectId." };
  }
  if (!Number.isSafeInteger(body.quantity) || body.quantity < 1) {
    return { error: "quantity must be a positive integer." };
  }
  return { value: { productId: body.productId, quantity: body.quantity } };
}

export function validateCartQuantity(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Cart item details must be an object." };
  }
  const unexpectedField = Object.keys(body).find((field) => field !== "quantity");
  if (unexpectedField) return { error: `Unexpected cart item field: ${unexpectedField}.` };
  if (!Number.isSafeInteger(body.quantity) || body.quantity < 1) {
    return { error: "quantity must be a positive integer." };
  }
  return { value: body.quantity };
}

function getAvailability(product, quantity) {
  if (!product) return "deleted";
  if (!product.isActive) return "inactive";
  if (product.stock < 1) return "out_of_stock";
  if (quantity > product.stock) return "insufficient_stock";
  return "available";
}

async function serializeCart(cart, products) {
  if (!cart) return { items: [], itemCount: 0, updatedAt: null };

  const productIds = cart.items.map((item) => item.productId);
  const currentProducts = productIds.length
    ? await products.find({ _id: { $in: productIds } }).toArray()
    : [];
  const productsById = new Map(currentProducts.map((product) => [String(product._id), product]));
  const items = cart.items.map((item) => {
    const currentProduct = productsById.get(String(item.productId));
    const availability = getAvailability(currentProduct, item.quantity);
    return {
      productId: String(item.productId),
      sellerId: String(currentProduct?.sellerId || item.sellerId),
      name: currentProduct?.name || item.name,
      image: currentProduct?.image || item.image,
      category: currentProduct?.category || item.category,
      unitPrice: currentProduct?.price ?? item.unitPrice,
      quantity: item.quantity,
      availableStock: currentProduct?.stock ?? 0,
      availability
    };
  });
  return {
    items,
    itemCount: items.reduce((count, item) => count + item.quantity, 0),
    updatedAt: cart.updatedAt
  };
}

async function getOrCreateCart(carts, customerId) {
  let cart = await carts.findOne({ customerId });
  if (cart) return cart;

  const now = new Date();
  try {
    const result = await carts.insertOne({
      customerId,
      items: [],
      revision: 0,
      createdAt: now,
      updatedAt: now
    });
    return carts.findOne({ _id: result.insertedId });
  } catch (error) {
    if (error.code !== 11000) throw error;
    cart = await carts.findOne({ customerId });
    if (cart) return cart;
    throw error;
  }
}

async function changeCart(carts, customerId, changeItems) {
  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
    const cart = await getOrCreateCart(carts, customerId);
    const result = changeItems(cart.items);
    if (result.error) throw new CartError(result.status, result.error);
    const now = new Date();
    const update = await carts.updateOne(
      { _id: cart._id, revision: cart.revision },
      { $set: { items: result.items, updatedAt: now }, $inc: { revision: 1 } }
    );
    if (update.modifiedCount === 1) return carts.findOne({ _id: cart._id });
  }
  throw new CartError(409, "The cart changed during this request. Please try again.");
}

function productCartItem(product, quantity, addedAt) {
  return {
    productId: product._id,
    sellerId: product.sellerId,
    name: product.name,
    image: product.image,
    category: product.category,
    unitPrice: product.price,
    quantity,
    addedAt
  };
}

function requireActiveProduct(product) {
  if (!product) throw new CartError(404, "Product not found.");
  if (!product.isActive) throw new CartError(409, "This product is inactive and cannot be added to the cart.");
  if (product.stock < 1) throw new CartError(409, "This product is currently out of stock.");
}

async function getCustomer(req, res, auth, users) {
  const user = await getAuthenticatedUser(req, auth, users);
  if (!user) {
    res.status(401).json({ message: "Sign in to access your cart." });
    return null;
  }
  if (String(user.role || "customer").toLowerCase() !== "customer") {
    res.status(403).json({ message: "Customer access is required for cart operations." });
    return null;
  }
  return user;
}

function sendCartError(res, error, action) {
  if (error instanceof CartError) return res.status(error.status).json({ message: error.message });
  console.error(`Cart ${action} failed:`, error.message);
  return res.status(500).json({ message: "Unable to update your cart. Please try again." });
}

export function registerCartRoutes(app, { db, auth }) {
  const carts = db.collection(CART_COLLECTION);
  const products = db.collection(PRODUCT_COLLECTION);
  const users = db.collection("user");

  app.get("/api/cart", async (req, res) => {
    try {
      const user = await getCustomer(req, res, auth, users);
      if (!user) return;
      const cart = await carts.findOne({ customerId: user._id });
      res.set("Cache-Control", "no-store");
      return res.json({ cart: await serializeCart(cart, products) });
    } catch (error) {
      return sendCartError(res, error, "read");
    }
  });

  app.post("/api/cart/items", async (req, res) => {
    try {
      const user = await getCustomer(req, res, auth, users);
      if (!user) return;
      const validation = validateCartAddInput(req.body);
      if (validation.error) return res.status(400).json({ message: validation.error });

      const product = await products.findOne({ _id: new ObjectId(validation.value.productId) });
      requireActiveProduct(product);
      const cart = await changeCart(carts, user._id, (items) => {
        const existingIndex = items.findIndex((item) => item.productId.equals(product._id));
        const nextQuantity = validation.value.quantity + (existingIndex < 0 ? 0 : items[existingIndex].quantity);
        if (nextQuantity > product.stock) {
          return { status: 409, error: `Only ${product.stock} unit(s) are currently available.` };
        }
        const nextItems = [...items];
        if (existingIndex < 0) {
          nextItems.push(productCartItem(product, nextQuantity, new Date()));
        } else {
          nextItems[existingIndex] = productCartItem(product, nextQuantity, items[existingIndex].addedAt || new Date());
        }
        return { items: nextItems };
      });
      return res.status(200).json({ cart: await serializeCart(cart, products) });
    } catch (error) {
      return sendCartError(res, error, "add item");
    }
  });

  app.patch("/api/cart/items/:productId", async (req, res) => {
    try {
      const user = await getCustomer(req, res, auth, users);
      if (!user) return;
      if (!isMongoObjectIdString(req.params.productId)) {
        return res.status(400).json({ message: "Invalid product ID." });
      }
      const validation = validateCartQuantity(req.body);
      if (validation.error) return res.status(400).json({ message: validation.error });

      const product = await products.findOne({ _id: new ObjectId(req.params.productId) });
      requireActiveProduct(product);
      if (validation.value > product.stock) {
        return res.status(409).json({ message: `Only ${product.stock} unit(s) are currently available.` });
      }

      const cart = await changeCart(carts, user._id, (items) => {
        const existingIndex = items.findIndex((item) => item.productId.equals(product._id));
        if (existingIndex < 0) return { status: 404, error: "This product is not in your cart." };
        const nextItems = [...items];
        nextItems[existingIndex] = productCartItem(product, validation.value, items[existingIndex].addedAt || new Date());
        return { items: nextItems };
      });
      return res.json({ cart: await serializeCart(cart, products) });
    } catch (error) {
      return sendCartError(res, error, "update item");
    }
  });

  app.delete("/api/cart/items/:productId", async (req, res) => {
    try {
      const user = await getCustomer(req, res, auth, users);
      if (!user) return;
      if (!isMongoObjectIdString(req.params.productId)) {
        return res.status(400).json({ message: "Invalid product ID." });
      }
      const productId = new ObjectId(req.params.productId);
      const cart = await changeCart(carts, user._id, (items) => {
        if (!items.some((item) => item.productId.equals(productId))) {
          return { status: 404, error: "This product is not in your cart." };
        }
        return { items: items.filter((item) => !item.productId.equals(productId)) };
      });
      return res.json({ cart: await serializeCart(cart, products) });
    } catch (error) {
      return sendCartError(res, error, "remove item");
    }
  });
}
