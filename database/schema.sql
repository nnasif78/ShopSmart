CREATE DATABASE IF NOT EXISTS ecommerce_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE ecommerce_db;

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  image_url VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category
    FOREIGN KEY (category_id) REFERENCES categories(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_products_name (name),
  INDEX idx_products_category (category_id)
);

INSERT IGNORE INTO categories (name) VALUES
('Electronics'), ('Books'), ('Fashion'), ('Home & Living');

INSERT INTO products (category_id, name, description, price, image_url)
SELECT c.id, 'Wireless Headphones',
       'Comfortable wireless headphones with clear sound and a long-lasting battery.',
       2499.00, 'https://placehold.co/600x400?text=Headphones'
FROM categories c WHERE c.name = 'Electronics'
AND NOT EXISTS (SELECT 1 FROM products WHERE name = 'Wireless Headphones');

INSERT INTO products (category_id, name, description, price, image_url)
SELECT c.id, 'Web Development Basics',
       'A beginner-friendly book covering HTML, CSS and JavaScript.',
       650.00, 'https://placehold.co/600x400?text=Web+Book'
FROM categories c WHERE c.name = 'Books'
AND NOT EXISTS (SELECT 1 FROM products WHERE name = 'Web Development Basics');

INSERT INTO products (category_id, name, description, price, image_url)
SELECT c.id, 'Classic T-Shirt',
       'A comfortable everyday cotton t-shirt.',
       550.00, 'https://placehold.co/600x400?text=T-Shirt'
FROM categories c WHERE c.name = 'Fashion'
AND NOT EXISTS (SELECT 1 FROM products WHERE name = 'Classic T-Shirt');
