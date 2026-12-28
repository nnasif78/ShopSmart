import { ObjectId } from "mongodb";
import { getAuthenticatedUser, isMongoObjectIdString } from "../lib/auth-session.js";

const ORDER_COLLECTION = "orders";
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const MAX_PAGE = 1_000_000;

function parsePositiveInteger(value, fallback, maximum, field) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return { error: `${field} must be a positive integer.` };
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { error: `${field} must be a positive integer.` };
  }
  return { value: Math.min(parsed, maximum) };
}

export function parseOrderPagination(query = {}) {
  const page = parsePositiveInteger(query.page, 1, MAX_PAGE, "page");
  if (page.error) return page;
  const limit = parsePositiveInteger(query.limit, DEFAULT_LIMIT, MAX_LIMIT, "limit");
  if (limit.error) return limit;
  return { value: { page: page.value, limit: limit.value } };
}

export function serializeOrderSnapshot(order) {
  return {
    id: String(order._id),
    createdAt: order.createdAt,
    status: order.status,
    items: (order.items || []).map((item) => ({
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
    sellerOrders: (order.sellerOrders || []).map((sellerOrder) => ({
      sellerId: String(sellerOrder.sellerId),
      items: sellerOrder.items.map((item) => ({
        productId: String(item.productId),
        quantity: item.quantity,
        subtotal: item.subtotal
      })),
      subtotal: sellerOrder.subtotal
    })),
    subtotal: order.subtotal,
    total: order.total
  };
}

export function registerOrderHistoryRoutes(app, { db, auth }) {
  const orders = db.collection(ORDER_COLLECTION);
  const users = db.collection("user");

  app.get("/api/orders", async (req, res) => {
    try {
      const customer = await getAuthenticatedUser(req, auth, users);
      if (!customer) return res.status(401).json({ message: "Sign in to view your orders." });
      if (String(customer.role || "customer").toLowerCase() !== "customer") {
        return res.status(403).json({ message: "Customer access is required to view order history." });
      }

      const pagination = parseOrderPagination(req.query);
      if (pagination.error) return res.status(400).json({ message: pagination.error });
      const { page, limit } = pagination.value;
      const filter = { customerId: customer._id };
      const [total, records] = await Promise.all([
        orders.countDocuments(filter),
        orders.find(filter, {
          projection: {
            _id: 1,
            createdAt: 1,
            status: 1,
            items: 1,
            sellerOrders: 1,
            subtotal: 1,
            total: 1
          }
        })
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray()
      ]);

      res.set("Cache-Control", "no-store");
      return res.json({
        orders: records.map(serializeOrderSnapshot),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      });
    } catch (error) {
      console.error("Order history request failed:", error.message);
      return res.status(500).json({ message: "Unable to load order history." });
    }
  });

  app.get("/api/orders/:id", async (req, res) => {
    try {
      const customer = await getAuthenticatedUser(req, auth, users);
      if (!customer) return res.status(401).json({ message: "Sign in to view this order." });
      if (String(customer.role || "customer").toLowerCase() !== "customer") {
        return res.status(403).json({ message: "Customer access is required to view orders." });
      }
      if (!isMongoObjectIdString(req.params.id)) {
        return res.status(400).json({ message: "Invalid order ID." });
      }

      const order = await orders.findOne(
        { _id: new ObjectId(req.params.id), customerId: customer._id },
        {
          projection: {
            _id: 1,
            createdAt: 1,
            status: 1,
            items: 1,
            sellerOrders: 1,
            subtotal: 1,
            total: 1
          }
        }
      );
      if (!order) return res.status(404).json({ message: "Order not found." });

      res.set("Cache-Control", "no-store");
      return res.json({ order: serializeOrderSnapshot(order) });
    } catch (error) {
      console.error("Order detail request failed:", error.message);
      return res.status(500).json({ message: "Unable to load this order." });
    }
  });
}
