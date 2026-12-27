require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const path = require("path");
const db = require("./config/db");
const productRoutes = require("./routes/products");
const categoryRoutes = require("./routes/categories");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", async (req, res, next) => {
  try {
    await db.query("SELECT 1");
    res.json({ success: true, message: "Server and database are connected." });
  } catch (err) {
    next(err);
  }
});

app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use(notFound);
app.use(errorHandler);

async function start() {
  try {
    await db.query("SELECT 1");
    console.log("MySQL connection successful.");
    app.listen(PORT, () => {
      console.log(`Product Management module running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Could not connect to MySQL. Check your .env settings.", err.message);
    process.exit(1);
  }
}

start();
