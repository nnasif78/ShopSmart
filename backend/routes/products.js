import { ObjectId } from "mongodb";
import { getAuthenticatedUser, isMongoObjectIdString } from "../lib/auth-session.js";

const PRODUCT_COLLECTION = "products";
const USER_COLLECTION = "user";
const MAX_PAGE_SIZE = 100;

const productSchema = {
  bsonType: "object",
  required: [
    "name",
    "description",
    "price",
    "image",
    "category",
    "sellerId",
    "stock",
    "isActive",
    "createdAt",
    "updatedAt"
  ],
  properties: {
    _id: { bsonType: "objectId" },
    name: { bsonType: "string", minLength: 1, maxLength: 160 },
    description: { bsonType: "string", minLength: 1, maxLength: 5000 },
    price: { bsonType: ["double", "int", "long", "decimal"], minimum: 0, exclusiveMinimum: true },
    image: { bsonType: "string", minLength: 1, maxLength: 2048 },
    category: { bsonType: "string", minLength: 1, maxLength: 100 },
    sellerId: { bsonType: "objectId" },
    stock: { bsonType: ["int", "long", "double"], minimum: 0, multipleOf: 1 },
    isActive: { bsonType: "bool" },
    createdAt: { bsonType: "date" },
    updatedAt: { bsonType: "date" }
  },
  additionalProperties: false
};

export async function ensureProductCollection(db) {
  const collections = await db.listCollections({ name: PRODUCT_COLLECTION }, { nameOnly: true }).toArray();
  if (collections.length === 0) {
    try {
      await db.createCollection(PRODUCT_COLLECTION, {
        validator: { $jsonSchema: productSchema },
        validationLevel: "strict",
        validationAction: "error"
      });
    } catch (error) {
      // Another server instance may have created it after listCollections.
      if (error.code !== 48) throw error;
    }
  }

  const products = db.collection(PRODUCT_COLLECTION);
  await products.createIndex({ isActive: 1, createdAt: -1 }, { name: "active_products_created_at" });
  await products.createIndex({ sellerId: 1, createdAt: -1 }, { name: "products_by_seller_created_at" });
  return products;
}

function validateProductInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Product details must be an object." };
  }

  const allowedFields = new Set([
    "name",
    "description",
    "price",
    "image",
    "category",
    "stock",
    "isActive",
    "sellerId"
  ]);
  const unexpectedField = Object.keys(body).find((field) => !allowedFields.has(field));
  if (unexpectedField) return { error: `Unexpected product field: ${unexpectedField}.` };

  const stringRules = [
    ["name", 160],
    ["description", 5000],
    ["image", 2048],
    ["category", 100]
  ];
  for (const [field, maxLength] of stringRules) {
    if (typeof body[field] !== "string" || body[field].trim().length === 0) {
      return { error: `${field} must be a non-empty string.` };
    }
    if (body[field].trim().length > maxLength) {
      return { error: `${field} must be ${maxLength} characters or fewer.` };
    }
  }

  if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price <= 0) {
    return { error: "price must be a valid positive number." };
  }
  if (!Number.isSafeInteger(body.stock) || body.stock < 0) {
    return { error: "stock must be a non-negative integer." };
  }
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    return { error: "isActive must be a boolean." };
  }
  if (body.sellerId !== undefined && !isMongoObjectIdString(body.sellerId)) {
    return { error: "sellerId must be a valid MongoDB ObjectId." };
  }

  return {
    value: {
      name: body.name.trim(),
      description: body.description.trim(),
      price: body.price,
      image: body.image.trim(),
      category: body.category.trim(),
      stock: body.stock,
      isActive: body.isActive ?? true
    }
  };
}

function serializeProduct(product) {
  return {
    _id: String(product._id),
    name: product.name,
    description: product.description,
    price: product.price,
    image: product.image,
    category: product.category,
    sellerId: String(product.sellerId),
    stock: product.stock,
    isActive: product.isActive,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt
  };
}

export function registerProductRoutes(app, { db, auth }) {
  const products = db.collection(PRODUCT_COLLECTION);
  const users = db.collection(USER_COLLECTION);

  app.get("/api/products", async (req, res) => {
    try {
      const requestedLimit = Number.parseInt(req.query.limit, 10);
      const limit = Number.isFinite(requestedLimit)
        ? Math.min(MAX_PAGE_SIZE, Math.max(1, requestedLimit))
        : MAX_PAGE_SIZE;
      const requestedPage = Number.parseInt(req.query.page, 10);
      const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
      const filter = { isActive: true };
      const [total, records] = await Promise.all([
        products.countDocuments(filter),
        products.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray()
      ]);

      res.set("Cache-Control", "no-store");
      return res.json({
        products: records.map(serializeProduct),
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      });
    } catch (error) {
      console.error("Product list request failed:", error.message);
      return res.status(500).json({ message: "Unable to load products." });
    }
  });

  app.get("/api/products/:id", async (req, res) => {
    try {
      if (!isMongoObjectIdString(req.params.id)) {
        return res.status(400).json({ message: "Invalid product ID." });
      }

      const product = await products.findOne({
        _id: new ObjectId(req.params.id),
        isActive: true
      });
      if (!product) return res.status(404).json({ message: "Product not found." });

      res.set("Cache-Control", "no-store");
      return res.json({ product: serializeProduct(product) });
    } catch (error) {
      console.error("Product detail request failed:", error.message);
      return res.status(500).json({ message: "Unable to load this product." });
    }
  });

  app.post("/api/products", async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req, auth, users);
      if (!user) return res.status(401).json({ message: "Sign in to create a product." });

      const role = String(user.role || "customer").toLowerCase();
      if (role !== "seller" && role !== "admin") {
        return res.status(403).json({ message: "Seller or admin access is required." });
      }

      const { error, value } = validateProductInput(req.body);
      if (error) return res.status(400).json({ message: error });

      let seller = user;
      if (role === "seller" && req.body.sellerId !== undefined) {
        return res.status(403).json({ message: "Sellers can only create products for themselves." });
      }
      if (role === "admin" && req.body.sellerId !== undefined) {
        seller = await users.findOne({ _id: new ObjectId(req.body.sellerId) });
        if (!seller || String(seller.role || "").toLowerCase() !== "seller" || seller.emailVerified !== true) {
          return res.status(400).json({ message: "sellerId must belong to an existing email-verified seller." });
        }
      }

      if (!ObjectId.isValid(seller._id)) {
        return res.status(400).json({ message: "The authenticated seller has an invalid user ID." });
      }

      const now = new Date();
      const document = {
        ...value,
        sellerId: new ObjectId(seller._id),
        createdAt: now,
        updatedAt: now
      };
      const result = await products.insertOne(document);
      return res.status(201).json({ product: serializeProduct({ ...document, _id: result.insertedId }) });
    } catch (error) {
      console.error("Product creation failed:", error.message);
      return res.status(500).json({ message: "Unable to create product." });
    }
  });
}

export { validateProductInput };
