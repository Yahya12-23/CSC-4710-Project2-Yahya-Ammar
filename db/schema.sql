CREATE DATABASE IF NOT EXISTS flooring_project CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE flooring_project;

CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role ENUM('client', 'anna') NOT NULL DEFAULT 'client',
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(161) NOT NULL,
    address VARCHAR(255),
    phone VARCHAR(32),
    demo_card_last4 CHAR(4),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (role = 'anna' OR (address IS NOT NULL AND phone IS NOT NULL AND demo_card_last4 IS NOT NULL)),
    CHECK (demo_card_last4 IS NULL OR demo_card_last4 IN ('4242', '4444'))
);

CREATE TABLE IF NOT EXISTS products (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    category VARCHAR(80) NOT NULL,
    brand VARCHAR(100) NOT NULL,
    material VARCHAR(100) NOT NULL,
    color VARCHAR(80) NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL CHECK (unit_price > 0),
    pricing_unit ENUM('sqft', 'box', 'piece') NOT NULL,
    length_in DECIMAL(8,2) CHECK (length_in > 0),
    width_in DECIMAL(8,2) CHECK (width_in > 0),
    coverage_sqft DECIMAL(10,4) CHECK (coverage_sqft > 0),
    description VARCHAR(1000),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK (pricing_unit = 'sqft' OR coverage_sqft IS NOT NULL),
    CHECK ((length_in IS NULL) = (width_in IS NULL))
);

CREATE TABLE IF NOT EXISTS requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    client_id INT UNSIGNED NOT NULL,
    title VARCHAR(120) NOT NULL,
    service_address VARCHAR(255) NOT NULL,
    preferred_start DATE NOT NULL,
    preferred_end DATE NOT NULL,
    budget DECIMAL(12,2) NOT NULL CHECK (budget >= 0),
    notes VARCHAR(1000),
    status ENUM('submitted', 'quoted', 'negotiating', 'declined', 'rejected', 'canceled', 'accepted') NOT NULL DEFAULT 'submitted',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES users (id),
    CHECK (preferred_end >= preferred_start)
);

CREATE TABLE IF NOT EXISTS request_rooms (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    length_ft DECIMAL(8,2) CHECK (length_ft > 0),
    width_ft DECIMAL(8,2) CHECK (width_ft > 0),
    area_sqft DECIMAL(12,2) NOT NULL CHECK (area_sqft > 0),
    current_floor VARCHAR(100),
    remove_existing BOOLEAN NOT NULL,
    pattern VARCHAR(100),
    UNIQUE (request_id, id),
    FOREIGN KEY (request_id) REFERENCES requests (id),
    FOREIGN KEY (product_id) REFERENCES products (id),
    CHECK ((length_ft IS NULL) = (width_ft IS NULL))
);

CREATE TABLE IF NOT EXISTS request_photos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id INT UNSIGNED NOT NULL,
    position TINYINT UNSIGNED NOT NULL CHECK (position BETWEEN 1 AND 5),
    mime_type ENUM('image/jpeg', 'image/png', 'image/webp') NOT NULL,
    image_data MEDIUMBLOB NOT NULL,
    UNIQUE (request_id, position),
    FOREIGN KEY (request_id) REFERENCES requests (id)
);

CREATE TABLE IF NOT EXISTS quotes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id INT UNSIGNED NOT NULL,
    version SMALLINT UNSIGNED NOT NULL CHECK (version > 0),
    installer_id INT UNSIGNED NOT NULL,
    installation_start DATE NOT NULL,
    installation_end DATE NOT NULL,
    material_cost DECIMAL(12,2) NOT NULL CHECK (material_cost >= 0),
    labor_cost DECIMAL(12,2) NOT NULL CHECK (labor_cost >= 0),
    extra_cost DECIMAL(12,2) NOT NULL,
    total_price DECIMAL(12,2) NOT NULL CHECK (total_price >= 0),
    note VARCHAR(1000),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (request_id, version),
    UNIQUE (request_id, id),
    FOREIGN KEY (request_id) REFERENCES requests (id),
    FOREIGN KEY (installer_id) REFERENCES users (id),
    CHECK (installation_end >= installation_start),
    CHECK (total_price = material_cost + labor_cost + extra_cost)
);

CREATE TABLE IF NOT EXISTS quote_materials (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    quote_id INT UNSIGNED NOT NULL,
    request_id INT UNSIGNED NOT NULL,
    room_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    product_name VARCHAR(120) NOT NULL,
    pricing_unit ENUM('sqft', 'box', 'piece') NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL CHECK (unit_price > 0),
    coverage_sqft DECIMAL(10,4) NOT NULL CHECK (coverage_sqft > 0),
    waste_percent DECIMAL(5,2) NOT NULL CHECK (waste_percent BETWEEN 0 AND 100),
    estimated_quantity DECIMAL(12,2) NOT NULL CHECK (estimated_quantity > 0),
    material_cost DECIMAL(12,2) NOT NULL CHECK (material_cost >= 0),
    UNIQUE (quote_id, room_id),
    UNIQUE (quote_id, id),
    FOREIGN KEY (request_id, quote_id) REFERENCES quotes (request_id, id),
    FOREIGN KEY (request_id, room_id) REFERENCES request_rooms (request_id, id),
    FOREIGN KEY (product_id) REFERENCES products (id)
);

CREATE TABLE IF NOT EXISTS quote_charges (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    quote_id INT UNSIGNED NOT NULL,
    label VARCHAR(120) NOT NULL,
    amount DECIMAL(12,2) NOT NULL CHECK (amount <> 0),
    FOREIGN KEY (quote_id) REFERENCES quotes (id)
);

CREATE TABLE IF NOT EXISTS request_events (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id INT UNSIGNED NOT NULL,
    quote_id INT UNSIGNED,
    actor_id INT UNSIGNED NOT NULL,
    type ENUM('quote_sent', 'counter', 'accepted', 'rejected', 'canceled', 'declined') NOT NULL,
    note VARCHAR(1000),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id) REFERENCES requests (id),
    FOREIGN KEY (request_id, quote_id) REFERENCES quotes (request_id, id),
    FOREIGN KEY (actor_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS orders (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id INT UNSIGNED NOT NULL UNIQUE,
    quote_id INT UNSIGNED NOT NULL UNIQUE,
    accepted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('scheduled', 'in_progress', 'completed', 'canceled') NOT NULL DEFAULT 'scheduled',
    actual_installation_date DATE,
    completed_at DATETIME,
    completion_notes VARCHAR(1000),
    UNIQUE (id, quote_id),
    FOREIGN KEY (request_id, quote_id) REFERENCES quotes (request_id, id),
    CHECK (status <> 'completed' OR (completed_at IS NOT NULL AND actual_installation_date IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS order_material_usage (
    order_id INT UNSIGNED NOT NULL,
    quote_id INT UNSIGNED NOT NULL,
    quote_material_id INT UNSIGNED NOT NULL,
    installed_sqft DECIMAL(12,2) NOT NULL CHECK (installed_sqft >= 0),
    actual_quantity DECIMAL(12,2) NOT NULL CHECK (actual_quantity >= 0),
    PRIMARY KEY (order_id, quote_material_id),
    FOREIGN KEY (order_id, quote_id) REFERENCES orders (id, quote_id),
    FOREIGN KEY (quote_id, quote_material_id) REFERENCES quote_materials (quote_id, id)
);

CREATE TABLE IF NOT EXISTS bills (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id INT UNSIGNED NOT NULL UNIQUE,
    status ENUM('open', 'disputed', 'paid') NOT NULL DEFAULT 'open',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders (id)
);

CREATE TABLE IF NOT EXISTS bill_versions (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    bill_id INT UNSIGNED NOT NULL,
    version SMALLINT UNSIGNED NOT NULL CHECK (version > 0),
    total_due DECIMAL(12,2) NOT NULL CHECK (total_due >= 0),
    note VARCHAR(1000),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (bill_id, version),
    UNIQUE (bill_id, id),
    FOREIGN KEY (bill_id) REFERENCES bills (id)
);

CREATE TABLE IF NOT EXISTS bill_events (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    bill_id INT UNSIGNED NOT NULL,
    bill_version_id INT UNSIGNED NOT NULL,
    actor_id INT UNSIGNED NOT NULL,
    type ENUM('issued', 'disputed', 'reply', 'revised', 'paid') NOT NULL,
    note VARCHAR(1000),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bill_id, bill_version_id) REFERENCES bill_versions (bill_id, id),
    FOREIGN KEY (actor_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS payments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    bill_id INT UNSIGNED NOT NULL UNIQUE,
    bill_version_id INT UNSIGNED NOT NULL,
    amount DECIMAL(12,2) NOT NULL CHECK (amount >= 0),
    paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bill_id, bill_version_id) REFERENCES bill_versions (bill_id, id)
);
