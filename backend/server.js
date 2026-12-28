
import "dotenv/config";
import express from "express";
import cors from "cors";
import { MongoClient, ObjectId } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { ensureProductCollection, registerProductRoutes } from "./routes/products.js";
import { ensureCartCollection, registerCartRoutes } from "./routes/cart.js";
import { ensureOrderCollection, registerOrderRoutes } from "./routes/orders.js";
import { registerOrderHistoryRoutes } from "./routes/order-history.js";
import { ensureConversationCollections, registerConversationRoutes } from "./routes/conversations.js";

const app = express();
const PORT = process.env.PORT || 5000;

const client = new MongoClient(process.env.MONGODB_URI);

const db = client.db(process.env.MONGODB_DB_NAME || "shopsmart");


const auth = betterAuth({
  database: mongodbAdapter(db, { client }),

  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,

  trustedOrigins: [
    process.env.FRONTEND_URL
  ],

  emailAndPassword: {
    enabled: true
  },

  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET
    }
  },

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "customer",
        input: false
      }
    }
  }
});


app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true
  })
);

app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json());
registerProductRoutes(app, { db, auth });
registerCartRoutes(app, { db, auth });
registerOrderRoutes(app, { db, auth, client });
registerOrderHistoryRoutes(app, { db, auth });
registerConversationRoutes(app, { db, auth, client });
app.get("/", (req, res) => {
  res.send("Welcome to ShopSmart Server");
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ShopSmart Server is running"
  });
});

function formatRelativeTime(value) {
  if (!value) return "Date unavailable";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;
  return date.toLocaleDateString();
}

async function getAdminSession(req, res) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers)
  });

  if (!session) {
    res.status(401).json({ message: "Sign in to access admin tools." });
    return null;
  }

  if (String(session.user.role || "").toLowerCase() !== "admin") {
    res.status(403).json({ message: "Admin access is required." });
    return null;
  }

  return session;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

app.get("/api/admin/dashboard", async (req, res) => {
  try {
    const session = await getAdminSession(req, res);
    if (!session) return;

    const users = db.collection("user");
    const [totalUsers, totalSellers, totalProducts, totalOrders, recentUsers] =
      await Promise.all([
        users.countDocuments(),
        users.countDocuments({ role: { $regex: "^seller$", $options: "i" } }),
        db.collection("products").countDocuments(),
        db.collection("orders").countDocuments(),
        users
          .find({}, {
            projection: {
              _id: 0,
              name: 1,
              email: 1,
              role: 1,
              emailVerified: 1,
              createdAt: 1
            }
          })
          .sort({ createdAt: -1 })
          .limit(5)
          .toArray()
      ]);

    const formattedUsers = recentUsers.map((user) => ({
      name: user.name || "Unnamed user",
      email: user.email || "No email",
      role: String(user.role || "customer").toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
      createdAt: user.createdAt || null
    }));

    const activities = formattedUsers.map((user) => ({
      title: user.role === "seller" ? "New seller registered" : "New user registered",
      description: `${user.name} created an account`,
      time: formatRelativeTime(user.createdAt),
      role: user.role
    }));

    res.set("Cache-Control", "no-store");
    return res.json({
      stats: { totalUsers, totalSellers, totalProducts, totalOrders },
      recentUsers: formattedUsers,
      activities,
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error("Admin dashboard data request failed:", error.message);
    return res.status(500).json({ message: "Unable to load admin dashboard data." });
  }
});

app.get("/api/admin/users", async (req, res) => {
  try {
    const session = await getAdminSession(req, res);
    if (!session) return;

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const query = search
      ? {
          $or: [
            { name: { $regex: escapeRegex(search), $options: "i" } },
            { email: { $regex: escapeRegex(search), $options: "i" } }
          ]
        }
      : {};
    const users = db.collection("user");
    const [total, records] = await Promise.all([
      users.countDocuments(query),
      users
        .find(query, {
          projection: {
            name: 1,
            email: 1,
            role: 1,
            emailVerified: 1,
            createdAt: 1
          }
        })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray()
    ]);

    res.set("Cache-Control", "no-store");
    return res.json({
      users: records.map((user) => ({
        id: String(user._id),
        name: user.name || "Unnamed user",
        email: user.email || "No email",
        role: String(user.role || "customer").toLowerCase(),
        emailVerified: Boolean(user.emailVerified),
        createdAt: user.createdAt || null
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) {
    console.error("Admin users request failed:", error.message);
    return res.status(500).json({ message: "Unable to load users." });
  }
});

app.patch("/api/admin/users/:userId/role", async (req, res) => {
  try {
    const session = await getAdminSession(req, res);
    if (!session) return;

    const { userId } = req.params;
    const role = typeof req.body?.role === "string" ? req.body.role.toLowerCase() : "";
    const allowedRoles = new Set(["customer", "seller", "admin"]);
    if (!ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    if (!allowedRoles.has(role)) {
      return res.status(400).json({ message: "Role must be customer, seller, or admin." });
    }

    const targetId = new ObjectId(userId);
    const users = db.collection("user");
    const target = await users.findOne({ _id: targetId }, { projection: { role: 1 } });
    if (!target) return res.status(404).json({ message: "User not found." });

    const currentRole = String(target.role || "customer").toLowerCase();
    if (session.user.id === userId && currentRole !== role) {
      return res.status(400).json({ message: "You cannot change your own role." });
    }

    if (currentRole === "admin" && role !== "admin") {
      const otherAdmins = await users.countDocuments({
        _id: { $ne: targetId },
        role: { $regex: "^admin$", $options: "i" }
      });
      if (otherAdmins === 0) {
        return res.status(409).json({ message: "The last administrator cannot be demoted." });
      }
    }

    if (currentRole !== role) {
      await users.updateOne({ _id: targetId }, { $set: { role } });
    }

    const updatedUser = await users.findOne(
      { _id: targetId },
      { projection: { name: 1, email: 1, role: 1, emailVerified: 1, createdAt: 1 } }
    );
    res.set("Cache-Control", "no-store");
    return res.json({
      user: {
        id: String(updatedUser._id),
        name: updatedUser.name || "Unnamed user",
        email: updatedUser.email || "No email",
        role: String(updatedUser.role || "customer").toLowerCase(),
        emailVerified: Boolean(updatedUser.emailVerified),
        createdAt: updatedUser.createdAt || null
      }
    });
  } catch (error) {
    console.error("Admin role update failed:", error.message);
    return res.status(500).json({ message: "Unable to update this user's role." });
  }
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof SyntaxError && error.status === 400 && Object.hasOwn(error, "body")) {
    return res.status(400).json({ message: "Request body must contain valid JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body is too large." });
  }
  console.error("Unhandled API request error:", error.message);
  return res.status(500).json({ message: "Unable to process this request." });
});

const startServer = async () => {
  try {
    await client.connect();
    await db.command({ ping: 1 });
    await ensureProductCollection(db);
    await ensureCartCollection(db);
    await ensureOrderCollection(db);
    await ensureConversationCollections(db);

    console.log("MongoDB connected successfully");

    app.listen(PORT, () => {
      console.log(`ShopSmart backend running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
