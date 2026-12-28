import { ObjectId } from "mongodb";
import { getAuthenticatedUser, isMongoObjectIdString } from "../lib/auth-session.js";

const CONVERSATION_COLLECTION = "conversations";
const MESSAGE_COLLECTION = "messages";
const ORDER_COLLECTION = "orders";
const MAX_MESSAGE_LENGTH = 2000;
const CONVERSATION_LIST_LIMIT = 50;
const MESSAGE_HISTORY_LIMIT = 100;

class ConversationRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const conversationSchema = {
  bsonType: "object",
  required: ["customerId", "sellerId", "createdAt", "updatedAt"],
  properties: {
    _id: { bsonType: "objectId" },
    customerId: { bsonType: "objectId" },
    sellerId: { bsonType: "objectId" },
    createdAt: { bsonType: "date" },
    updatedAt: { bsonType: "date" },
    lastMessage: { bsonType: "string", maxLength: 120 },
    lastMessageAt: { bsonType: "date" }
  },
  additionalProperties: false
};

const messageSchema = {
  bsonType: "object",
  required: ["conversationId", "senderId", "receiverId", "content", "createdAt"],
  properties: {
    _id: { bsonType: "objectId" },
    conversationId: { bsonType: "objectId" },
    senderId: { bsonType: "objectId" },
    receiverId: { bsonType: "objectId" },
    content: { bsonType: "string", minLength: 1, maxLength: MAX_MESSAGE_LENGTH },
    createdAt: { bsonType: "date" }
  },
  additionalProperties: false
};

async function ensureCollection(db, name, schema) {
  const existing = await db.listCollections({ name }, { nameOnly: true }).toArray();
  if (existing.length) return;
  try {
    await db.createCollection(name, {
      validator: { $jsonSchema: schema },
      validationLevel: "strict",
      validationAction: "error"
    });
  } catch (error) {
    if (error.code !== 48) throw error;
  }
}

export async function ensureConversationCollections(db) {
  await ensureCollection(db, CONVERSATION_COLLECTION, conversationSchema);
  await ensureCollection(db, MESSAGE_COLLECTION, messageSchema);
  const conversations = db.collection(CONVERSATION_COLLECTION);
  const messages = db.collection(MESSAGE_COLLECTION);
  await conversations.createIndex(
    { customerId: 1, sellerId: 1 },
    { unique: true, name: "one_conversation_per_customer_seller" }
  );
  await conversations.createIndex({ customerId: 1, updatedAt: -1 }, { name: "conversations_by_customer_updated_at" });
  await conversations.createIndex({ sellerId: 1, updatedAt: -1 }, { name: "conversations_by_seller_updated_at" });
  await messages.createIndex(
    { conversationId: 1, createdAt: 1, _id: 1 },
    { name: "messages_by_conversation_created_at" }
  );
  return { conversations, messages };
}

export function validateStartConversationInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Conversation details must be an object." };
  }
  if (Object.keys(body).some((key) => key !== "sellerId")) {
    return { error: "Only sellerId may be provided when starting a conversation." };
  }
  if (!isMongoObjectIdString(body.sellerId)) return { error: "sellerId must be a valid MongoDB ObjectId." };
  return { value: { sellerId: body.sellerId } };
}

export function validateMessageInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Message details must be an object." };
  }
  if (Object.keys(body).some((key) => key !== "content")) {
    return { error: "Only message content may be provided." };
  }
  if (typeof body.content !== "string") return { error: "Message content must be text." };
  const content = body.content.trim();
  if (!content) return { error: "Message content cannot be empty." };
  if (content.length > MAX_MESSAGE_LENGTH) {
    return { error: `Message content cannot exceed ${MAX_MESSAGE_LENGTH} characters.` };
  }
  return { value: { content } };
}

function serializeConversation(conversation, user, latestMessage = null) {
  const role = String(user.role || "customer").toLowerCase();
  return {
    id: String(conversation._id),
    participantRole: role,
    otherParticipantId: String(role === "customer" ? conversation.sellerId : conversation.customerId),
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    lastMessage: latestMessage?.content || conversation.lastMessage || "",
    lastMessageAt: latestMessage?.createdAt || conversation.lastMessageAt || conversation.updatedAt
  };
}

function serializeMessage(message) {
  return {
    id: String(message._id),
    conversationId: String(message.conversationId),
    senderId: String(message.senderId),
    receiverId: String(message.receiverId),
    content: message.content,
    createdAt: message.createdAt
  };
}

function participantFilter(user, conversationId) {
  const role = String(user.role || "customer").toLowerCase();
  if (role === "customer") return { _id: conversationId, customerId: user._id };
  if (role === "seller") return { _id: conversationId, sellerId: user._id };
  throw new ConversationRequestError(403, "Customer or seller access is required.");
}

function requireSupportedRole(user) {
  const role = String(user.role || "customer").toLowerCase();
  if (role !== "customer" && role !== "seller") {
    throw new ConversationRequestError(403, "Customer or seller access is required.");
  }
  return role;
}

async function hasPurchase(orders, customerId, sellerId, session) {
  return Boolean(await orders.findOne(
    { customerId, "sellerOrders.sellerId": sellerId },
    { projection: { _id: 1 }, ...(session ? { session } : {}) }
  ));
}

function respondError(res, error, fallbackMessage) {
  if (error instanceof ConversationRequestError) return res.status(error.status).json({ message: error.message });
  if (error?.code === 11000) return res.status(409).json({ message: "A matching conversation already exists. Refresh and try again." });
  console.error(fallbackMessage, error.message);
  return res.status(500).json({ message: fallbackMessage });
}

export function registerConversationRoutes(app, { db, auth, client }) {
  const conversations = db.collection(CONVERSATION_COLLECTION);
  const messages = db.collection(MESSAGE_COLLECTION);
  const orders = db.collection(ORDER_COLLECTION);
  const users = db.collection("user");

  app.get("/api/conversations", async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req, auth, users);
      if (!user) return res.status(401).json({ message: "Sign in to view conversations." });
      const role = requireSupportedRole(user);
      const filter = role === "customer" ? { customerId: user._id } : { sellerId: user._id };
      const records = await conversations.find(filter, {
        projection: { _id: 1, customerId: 1, sellerId: 1, createdAt: 1, updatedAt: 1, lastMessage: 1, lastMessageAt: 1 }
      }).sort({ updatedAt: -1, _id: -1 }).limit(CONVERSATION_LIST_LIMIT).toArray();

      const latestByConversation = new Map();
      if (records.length) {
        const latestMessages = await messages.aggregate([
          { $match: { conversationId: { $in: records.map((record) => record._id) } } },
          { $sort: { createdAt: -1, _id: -1 } },
          { $group: { _id: "$conversationId", message: { $first: "$$ROOT" } } }
        ]).toArray();
        for (const entry of latestMessages) latestByConversation.set(String(entry._id), entry.message);
      }

      res.set("Cache-Control", "no-store");
      return res.json({
        conversations: records.map((record) => serializeConversation(record, user, latestByConversation.get(String(record._id))))
      });
    } catch (error) {
      return respondError(res, error, "Unable to load conversations.");
    }
  });

  app.post("/api/conversations", async (req, res) => {
    try {
      const customer = await getAuthenticatedUser(req, auth, users);
      if (!customer) return res.status(401).json({ message: "Sign in to start a conversation." });
      if (requireSupportedRole(customer) !== "customer") {
        return res.status(403).json({ message: "Only customers can start conversations." });
      }
      const validation = validateStartConversationInput(req.body);
      if (validation.error) return res.status(400).json({ message: validation.error });
      const sellerId = new ObjectId(validation.value.sellerId);
      const seller = await users.findOne({ _id: sellerId }, { projection: { role: 1 } });
      if (!seller || String(seller.role || "").toLowerCase() !== "seller") {
        return res.status(404).json({ message: "Seller not found." });
      }
      if (!await hasPurchase(orders, customer._id, sellerId)) {
        return res.status(403).json({ message: "You can only message sellers associated with your orders." });
      }

      const pair = { customerId: customer._id, sellerId };
      let conversation = await conversations.findOne(pair);
      if (conversation) return res.json({ conversation: serializeConversation(conversation, customer) });

      const now = new Date();
      conversation = { _id: new ObjectId(), ...pair, createdAt: now, updatedAt: now };
      let created = true;
      try {
        await conversations.insertOne(conversation);
      } catch (error) {
        if (error.code !== 11000) throw error;
        created = false;
        conversation = await conversations.findOne(pair);
        if (!conversation) throw error;
      }
      res.set("Cache-Control", "no-store");
      return res.status(created ? 201 : 200).json({ conversation: serializeConversation(conversation, customer) });
    } catch (error) {
      return respondError(res, error, "Unable to start this conversation.");
    }
  });

  app.get("/api/conversations/:id/messages", async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req, auth, users);
      if (!user) return res.status(401).json({ message: "Sign in to view messages." });
      requireSupportedRole(user);
      if (!isMongoObjectIdString(req.params.id)) return res.status(400).json({ message: "Invalid conversation ID." });
      const conversationId = new ObjectId(req.params.id);
      const conversation = await conversations.findOne(participantFilter(user, conversationId));
      if (!conversation) return res.status(404).json({ message: "Conversation not found." });
      if (!await hasPurchase(orders, conversation.customerId, conversation.sellerId)) {
        return res.status(403).json({ message: "This conversation is not associated with an order." });
      }

      const records = await messages.find({ conversationId }).sort({ createdAt: -1, _id: -1 }).limit(MESSAGE_HISTORY_LIMIT).toArray();
      res.set("Cache-Control", "no-store");
      return res.json({
        conversation: serializeConversation(conversation, user),
        messages: records.reverse().map(serializeMessage),
        hasMore: records.length === MESSAGE_HISTORY_LIMIT
      });
    } catch (error) {
      return respondError(res, error, "Unable to load messages.");
    }
  });

  app.post("/api/conversations/:id/messages", async (req, res) => {
    let session;
    try {
      const user = await getAuthenticatedUser(req, auth, users);
      if (!user) return res.status(401).json({ message: "Sign in to send messages." });
      const role = requireSupportedRole(user);
      if (!isMongoObjectIdString(req.params.id)) return res.status(400).json({ message: "Invalid conversation ID." });
      const validation = validateMessageInput(req.body);
      if (validation.error) return res.status(400).json({ message: validation.error });
      const conversationId = new ObjectId(req.params.id);
      const filter = participantFilter(user, conversationId);

      session = client.startSession();
      let savedMessage;
      await session.withTransaction(async () => {
        const conversation = await conversations.findOne(filter, { session });
        if (!conversation) throw new ConversationRequestError(404, "Conversation not found.");
        if (!await hasPurchase(orders, conversation.customerId, conversation.sellerId, session)) {
          throw new ConversationRequestError(403, "This conversation is not associated with an order.");
        }

        const senderId = user._id;
        const receiverId = role === "customer" ? conversation.sellerId : conversation.customerId;
        const createdAt = new Date();
        savedMessage = {
          _id: new ObjectId(),
          conversationId,
          senderId,
          receiverId,
          content: validation.value.content,
          createdAt
        };
        await messages.insertOne(savedMessage, { session });
        const updated = await conversations.updateOne(
          filter,
          {
            $set: {
              updatedAt: createdAt,
              lastMessageAt: createdAt,
              lastMessage: validation.value.content.slice(0, 120)
            }
          },
          { session }
        );
        if (updated.matchedCount !== 1) throw new ConversationRequestError(404, "Conversation not found.");
      }, {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary"
      });

      res.set("Cache-Control", "no-store");
      return res.status(201).json({ message: serializeMessage(savedMessage) });
    } catch (error) {
      return respondError(res, error, "Unable to send this message.");
    } finally {
      if (session) {
        try {
          await session.endSession();
        } catch (error) {
          console.error("Message transaction session cleanup failed:", error.message);
        }
      }
    }
  });
}
