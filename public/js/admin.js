const form = document.getElementById("productForm");
const formMessage = document.getElementById("formMessage");
const listMessage = document.getElementById("listMessage");
const adminProductList = document.getElementById("adminProductList");
const categorySelect = document.getElementById("categoryId");
const adminKeyInput = document.getElementById("adminKey");
const productIdInput = document.getElementById("productId");

const money = value => `৳${Number(value).toFixed(2)}`;

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  if (options.method === "POST" || options.method === "PUT") {
    headers["x-admin-key"] = adminKeyInput.value.trim();
  }
  const response = await fetch(url, { ...options, headers });
  const result = await response.json();
  if (!response.ok) {
    const details = Array.isArray(result.errors) ? ` ${result.errors.join(" ")}` : "";
    throw new Error((result.message || "Request failed.") + details);
  }
  return result;
}

async function loadCategories() {
  const response = await fetch("/api/categories");
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Could not load categories.");
  result.data.forEach(category => {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = category.name;
    categorySelect.appendChild(option);
  });
}

function resetForm() {
  form.reset();
  productIdInput.value = "";
  document.getElementById("formHeading").textContent = "Add a product";
  document.getElementById("saveButton").textContent = "Add product";
  document.getElementById("cancelEdit").hidden = true;
}

async function loadProducts() {
  listMessage.textContent = "Loading products...";
  adminProductList.replaceChildren();
  try {
    const result = await api("/api/products");
    if (!result.data.length) {
      listMessage.textContent = "No products available.";
      return;
    }
    listMessage.textContent = `${result.count} product(s).`;

    result.data.forEach(product => {
      const row = document.createElement("div");
      row.className = "admin-product-row";

      const info = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = product.name;
      const detail = document.createElement("p");
      detail.textContent = `${product.category_name} · ${money(product.price)}`;
      info.append(name, detail);

      const actions = document.createElement("div");
      actions.className = "row-actions";
      const editButton = document.createElement("button");
      editButton.textContent = "Edit";
      editButton.addEventListener("click", () => startEdit(product));
      actions.append(editButton);
      row.append(info, actions);
      adminProductList.appendChild(row);
    });
  } catch (error) {
    listMessage.textContent = error.message;
  }
}

function startEdit(product) {
  productIdInput.value = product.id;
  document.getElementById("name").value = product.name;
  document.getElementById("description").value = product.description;
  document.getElementById("price").value = product.price;
  categorySelect.value = product.category_id;
  document.getElementById("imageUrl").value = product.image_url || "";
  document.getElementById("formHeading").textContent = `Update product #${product.id}`;
  document.getElementById("saveButton").textContent = "Save changes";
  document.getElementById("cancelEdit").hidden = false;
  form.scrollIntoView({ behavior: "smooth" });
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  formMessage.textContent = "Saving...";
  const id = productIdInput.value;
  const payload = {
    name: document.getElementById("name").value,
    description: document.getElementById("description").value,
    price: document.getElementById("price").value,
    category_id: categorySelect.value,
    image_url: document.getElementById("imageUrl").value
  };

  try {
    const result = await api(id ? `/api/products/${id}` : "/api/products", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(payload)
    });
    formMessage.textContent = result.message;
    resetForm();
    await loadProducts();
  } catch (error) {
    formMessage.textContent = error.message;
  }
});

document.getElementById("cancelEdit").addEventListener("click", resetForm);

(async function init() {
  try {
    await loadCategories();
    await loadProducts();
  } catch (error) {
    listMessage.textContent = error.message;
  }
})();
