# Product Management Module

A standalone Product Management module for a university full-stack e-commerce project.

## Technology

- Frontend: HTML, CSS, browser JavaScript
- Backend: Node.js and Express.js
- Database: MySQL
- MySQL driver: mysql2
- No PHP is used.

## Features included

1. Product listing with image, name and price
2. Product details
3. Product name search
4. Category-wise display
5. Admin add product
6. Admin update product
7. Input validation and structured error responses
8. MySQL connection pool and basic listing optimization

## Folder structure

```text
product-management-module/
├── config/
│   └── db.js
├── database/
│   └── schema.sql
├── middleware/
│   ├── adminKey.js
│   └── errorHandler.js
├── public/
│   ├── css/style.css
│   ├── js/app.js
│   ├── js/admin.js
│   ├── index.html
│   └── admin.html
├── routes/
│   ├── categories.js
│   └── products.js
├── utils/
│   └── validateProduct.js
├── .env.example
├── .gitignore
├── package.json
├── README.md
└── server.js
```

## Requirements

Install Node.js (LTS) and MySQL. You can use MySQL Workbench or XAMPP's MySQL/MariaDB service. This project does not use PHP or require Apache.

## Setup steps

1. Open this folder in VS Code.
2. Open a terminal in this folder.
3. Install dependencies:

   ```bash
   npm install
   ```

4. Create the database and sample data:
   - Open MySQL Workbench (or phpMyAdmin's SQL tab only if you already use it as a database interface).
   - Open `database/schema.sql`.
   - Execute the complete SQL script.

5. Create your environment file:
   - Copy `.env.example`.
   - Rename the copy to `.env`.
   - Enter your local MySQL username, password and port.
   - Change `ADMIN_API_KEY` to a key for your local demo.

6. Start the server:

   ```bash
   npm start
   ```

7. Open the catalog:

   `http://localhost:3000`

8. Open the Admin product page:

   `http://localhost:3000/admin.html`

9. Enter the same `ADMIN_API_KEY` value that you saved in `.env` to add or update products.

## REST API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/products` | List products |
| GET | `/api/products?search=phone` | Search by product name |
| GET | `/api/products?category=1` | Products in category 1 |
| GET | `/api/products/:id` | Product details |
| POST | `/api/products` | Add product (Admin key required) |
| PUT | `/api/products/:id` | Update product (Admin key required) |
| GET | `/api/categories` | List categories |
| GET | `/api/health` | Check server and database |

For POST and PUT requests, send this HTTP header:

`x-admin-key: your_ADMIN_API_KEY`

Example JSON body:

```json
{
  "name": "USB Keyboard",
  "description": "A wired USB keyboard.",
  "price": 1200,
  "category_id": 1,
  "image_url": "https://placehold.co/600x400?text=Keyboard"
}
```

## Testing checklist

- [ ] Start MySQL, then run `npm start`.
- [ ] Visit `/api/health`; confirm the database connection message.
- [ ] Open `/`; confirm sample products appear.
- [ ] Search for `wireless`; confirm matching product appears.
- [ ] Choose a category; confirm only its products appear.
- [ ] Open a product; confirm its full details appear.
- [ ] Open `/admin.html`, enter the Admin API key and add a valid product.
- [ ] Confirm the new product appears on the catalog page.
- [ ] Edit that product and save changes.
- [ ] Try an empty name, negative price or invalid category; confirm validation errors appear.
- [ ] Request `/api/products/999999`; confirm a 404 response.

## Important integration note

This is a standalone module for local university demonstration. The `ADMIN_API_KEY` is a simple demo gate, not production-grade user authentication. A key entered in a browser is visible to that browser user. When integrating into the full team project, replace `middleware/adminKey.js` with the authentication middleware from the User Accounts module and verify that the logged-in user has the Admin role.

The module intentionally does not implement product deletion, stock management, advanced filters, rating filters, cart, checkout, orders or messaging.

## Performance and reliability notes

- A MySQL connection pool is used instead of opening a new connection for every request.
- Product list queries return at most 100 rows in this starter module.
- Search and category filtering use SQL query parameters.
- Product images are lazy-loaded in the catalog.
- The browser waits 300 ms after typing before sending a search request.
- Database fields used for search/category lookup have indexes.
- Validation errors return HTTP 400; missing products return HTTP 404; unexpected server/database errors return HTTP 500.
