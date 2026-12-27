function validateProduct(body) {
  const errors = [];
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const price = Number(body.price);
  const categoryId = Number(body.category_id);
  const imageUrl = body.image_url == null ? "" : String(body.image_url).trim();

  if (!name) errors.push("Product name is required.");
  else if (name.length > 150) errors.push("Product name must be 150 characters or fewer.");

  if (!description) errors.push("Product description is required.");

  if (body.price === "" || body.price == null || !Number.isFinite(price) || price <= 0) {
    errors.push("Price must be a number greater than 0.");
  }

  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    errors.push("Please select a valid category.");
  }

  if (imageUrl && imageUrl.length > 500) {
    errors.push("Image URL must be 500 characters or fewer.");
  }

  if (imageUrl) {
    try {
      const parsed = new URL(imageUrl);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Invalid protocol");
    } catch {
      errors.push("Image URL must be a valid HTTP or HTTPS URL.");
    }
  }

  return {
    errors,
    data: {
      name,
      description,
      price,
      category_id: categoryId,
      image_url: imageUrl || null
    }
  };
}

module.exports = validateProduct;
