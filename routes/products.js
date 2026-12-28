const express = require("express");
const router = express.Router();
const db = require("../config/db");
const validateProduct = require("../utils/validateProduct");
const requireAdminKey = require("../middleware/adminKey");

// GET /api/products?search=phone&category=1
router.get("/", async (req, res, next) => {
  try {
    const search = String(req.query.search || "").trim();
    const category = req.query.category ? Number(req.query.category) : null;

    if (req.query.category && (!Number.isInteger(category) || category <= 0)) {
      return res.status(400).json({ success: false, message: "Invalid category ID." });
    }

    let sql = `
      SELECT p.id, p.name, p.description, p.price, p.image_url,
             p.category_id, c.name AS category_name, p.created_at, p.updated_at
      FROM products p
      JOIN categories c ON c.id = p.category_id
      WHERE 1 = 1`;
    const params = [];

    if (search) {
      sql += " AND p.name LIKE ?";
      params.push(`%${search}%`);
    }
    if (category) {
      sql += " AND p.category_id = ?";
      params.push(category);
    }

    sql += " ORDER BY p.created_at DESC LIMIT 100";
    const [products] = await db.query(sql, params);
    res.json({ success: true, count: products.length, data: products });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:id
router.get("/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const [rows] = await db.query(
      `SELECT p.id, p.name, p.description, p.price, p.image_url,
              p.category_id, c.name AS category_name, p.created_at, p.updated_at
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /api/products (Admin only)
router.post("/", requireAdminKey, async (req, res, next) => {
  try {
    const { errors, data } = validateProduct(req.body);
    if (errors.length) {
      return res.status(400).json({ success: false, message: "Please correct the form.", errors });
    }

    const [result] = await db.query(
      `INSERT INTO products (name, description, price, image_url, category_id)
       VALUES (?, ?, ?, ?, ?)`,
      [data.name, data.description, data.price, data.image_url, data.category_id]
    );

    const [rows] = await db.query(
      `SELECT p.id, p.name, p.description, p.price, p.image_url,
              p.category_id, c.name AS category_name
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [result.insertId]
    );

    res.status(201).json({ success: true, message: "Product added successfully.", data: rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /api/products/:id (Admin only)
router.put("/:id", requireAdminKey, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const { errors, data } = validateProduct(req.body);
    if (errors.length) {
      return res.status(400).json({ success: false, message: "Please correct the form.", errors });
    }

    const [result] = await db.query(
      `UPDATE products
       SET name = ?, description = ?, price = ?, image_url = ?, category_id = ?
       WHERE id = ?`,
      [data.name, data.description, data.price, data.image_url, data.category_id, id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    const [rows] = await db.query(
      `SELECT p.id, p.name, p.description, p.price, p.image_url,
              p.category_id, c.name AS category_name
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [id]
    );

    res.json({ success: true, message: "Product updated successfully.", data: rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
