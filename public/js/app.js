const productGrid = document.getElementById("productGrid");
const statusMessage = document.getElementById("statusMessage");
const searchInput = document.getElementById("searchInput");
const categorySelect = document.getElementById("categorySelect");
const dialog = document.getElementById("productDialog");
const productDetails = document.getElementById("productDetails");

const money = value => `৳${Number(value).toFixed(2)}`;

async function requestJson(url) {
  const response = await fetch(url);
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Request failed.");
  return result;
}

async function loadCategories() {
  const result = await requestJson("/api/categories");
  result.data.forEach(category => {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = category.name;
    categorySelect.appendChild(option);
  });
}

function makeProductCard(product) {
  const card = document.createElement("article");
  card.className = "product-card";

  const img = document.createElement("img");
  img.src = product.image_url || "https://placehold.co/600x400?text=Product";
  img.alt = product.name;
  img.loading = "lazy";
  img.onerror = () => { img.src = "https://placehold.co/600x400?text=No+Image"; };

  const content = document.createElement("div");
  content.className = "product-card-content";

  const category = document.createElement("span");
  category.className = "category-tag";
  category.textContent = product.category_name;

  const name = document.createElement("h3");
  name.textContent = product.name;

  const price = document.createElement("p");
  price.className = "price";
  price.textContent = money(product.price);

  const button = document.createElement("button");
  button.textContent = "View details";
  button.addEventListener("click", () => showProductDetails(product.id));

  content.append(category, name, price, button);
  card.append(img, content);
  return card;
}

async function loadProducts() {
  statusMessage.textContent = "Loading products...";
  productGrid.replaceChildren();

  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set("search", searchInput.value.trim());
  if (categorySelect.value) params.set("category", categorySelect.value);

  try {
    const result = await requestJson(`/api/products?${params.toString()}`);
    if (!result.data.length) {
      statusMessage.textContent = "No products found.";
      return;
    }
    statusMessage.textContent = `${result.count} product(s) found.`;
    result.data.forEach(product => productGrid.appendChild(makeProductCard(product)));
  } catch (error) {
    statusMessage.textContent = error.message;
  }
}

async function showProductDetails(id) {
  try {
    const result = await requestJson(`/api/products/${id}`);
    const product = result.data;
    productDetails.replaceChildren();

    const img = document.createElement("img");
    img.src = product.image_url || "https://placehold.co/600x400?text=Product";
    img.alt = product.name;

    const category = document.createElement("p");
    category.className = "category-tag";
    category.textContent = product.category_name;

    const title = document.createElement("h2");
    title.textContent = product.name;

    const description = document.createElement("p");
    description.textContent = product.description;

    const price = document.createElement("p");
    price.className = "price";
    price.textContent = money(product.price);

    productDetails.append(img, category, title, description, price);
    dialog.showModal();
  } catch (error) {
    statusMessage.textContent = error.message;
  }
}

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadProducts, 300);
});
categorySelect.addEventListener("change", loadProducts);
document.getElementById("closeDialog").addEventListener("click", () => dialog.close());

(async function init() {
  try {
    await loadCategories();
    await loadProducts();
  } catch (error) {
    statusMessage.textContent = error.message;
  }
})();
