import { db, transaction } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { estimateMaterial } from '../src/projects.js';
import { roundMoney } from '../src/validation.js';

const sampleProducts = [
  { name: 'Natural Oak', category: 'Hardwood', brand: 'Northline', material: 'Solid oak', color: 'Natural', unit_price: 7.50, pricing_unit: 'sqft', description: 'Solid oak with a matte finish.' },
  { name: 'Harbor Vinyl Plank', category: 'Vinyl plank', brand: 'Ridgeway', material: 'Luxury vinyl', color: 'Driftwood', unit_price: 89.25, pricing_unit: 'box', coverage_sqft: 21, description: 'Waterproof click-lock planks.' },
  { name: 'Slate Porcelain', category: 'Porcelain tile', brand: 'Clayworks', material: 'Porcelain', color: 'Charcoal', unit_price: 7.90, pricing_unit: 'piece', length_in: 24, width_in: 12, coverage_sqft: 2, description: 'Textured 12 × 24 in. tile.' },
  { name: 'Ivory Ceramic', category: 'Ceramic tile', brand: 'Clayworks', material: 'Glazed ceramic', color: 'Ivory', unit_price: 2.75, pricing_unit: 'sqft', length_in: 12, width_in: 12 },
  { name: 'Maple Laminate', category: 'Laminate', brand: 'Ridgeway', material: 'Laminate', color: 'Honey maple', unit_price: 3.40, pricing_unit: 'sqft' },
  { name: 'Wheat Loop Carpet', category: 'Carpet', brand: 'Fieldstone', material: 'Loop pile', color: 'Wheat', unit_price: 3.25, pricing_unit: 'sqft' }
];

const people = [
  ['Anna', 'Johnson', 'anna', 'anna', null],
  ['Morgan', 'Lee', 'morgan', 'client', '18 North Avenue'],
  ['Jordan', 'Brooks', 'jordan', 'client', '82 Elm Drive'],
  ['Riley', 'Chen', 'riley', 'client', '41 Mill Street'],
  ['Casey', 'Patel', 'casey', 'client', '97 Grove Lane'],
  ['Sam', 'Rivera', 'sam', 'client', '21 Maple Court'],
  ['Alex', 'Reed', 'alex', 'client', '60 Cedar Road'],
  ['Drew', 'Bailey', 'drew', 'client', '29 Pine Drive'],
  ['Taylor', 'Byrne', 'taylor', 'client', '71 Birch Court']
];

const now = new Date();
function timestamp(days, hours = 0) {
  const date = new Date(now.getTime() + days * 86400000 + hours * 3600000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 19).replace('T', ' ');
}
const day = days => timestamp(days).slice(0, 10);

async function createUser(connection, person, passwordHash, index) {
  const [firstName, lastName, login, role, address] = person;
  const [result] = await connection.execute(
    'INSERT INTO users (first_name, last_name, email, role, address, phone, password_hash, demo_card_last4) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [firstName, lastName, login + '@flooring.test', role, address, address ? '313-555-010' + index : null, passwordHash, address ? '4242' : null]
  );
  return { id: result.insertId, address };
}

async function createProduct(connection, product) {
  const [result] = await connection.execute(
    'INSERT INTO products (name, category, brand, material, color, unit_price, pricing_unit, length_in, width_in, coverage_sqft, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [product.name, product.category, product.brand, product.material, product.color, product.unit_price, product.pricing_unit,
      product.length_in ?? null, product.width_in ?? null, product.coverage_sqft ?? null, product.description ?? null]
  );
  return { ...product, id: result.insertId };
}

async function createRequest(connection, client, product, title, room, area, budget, days, accepted = false) {
  const [request] = await connection.execute(
    'INSERT INTO requests (client_id, title, service_address, preferred_start, preferred_end, budget, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [client.id, title, client.address, day(days + 2), day(days + 2), budget, accepted ? 'accepted' : 'submitted', timestamp(days - 3)]
  );
  const [roomResult] = await connection.execute(
    'INSERT INTO request_rooms (request_id, product_id, name, area_sqft, remove_existing) VALUES (?, ?, ?, ?, ?)',
    [request.insertId, product.id, room, area, true]
  );
  return { requestId: request.insertId, roomId: roomResult.insertId };
}

async function seedOrder(connection, installer, client, product, details) {
  const { title, room, area, labor, acceptedDays, completed, paid = true, excess = false } = details;
  const estimate = estimateMaterial(area, product, 10);
  const total = roundMoney(labor + estimate.cost);
  const request = await createRequest(connection, client, product, title, room, area, Math.ceil(total + 100), acceptedDays, true);
  const installDay = day(acceptedDays + 2);
  const [quote] = await connection.execute(
    'INSERT INTO quotes (request_id, version, installer_id, installation_start, installation_end, material_cost, labor_cost, extra_cost, total_price, created_at) VALUES (?, 1, ?, ?, ?, ?, ?, 0, ?, ?)',
    [request.requestId, installer.id, installDay, installDay, estimate.cost, labor, total, timestamp(acceptedDays - 1)]
  );
  const [material] = await connection.execute(
    'INSERT INTO quote_materials (quote_id, request_id, room_id, product_id, product_name, pricing_unit, unit_price, coverage_sqft, waste_percent, estimated_quantity, material_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?)',
    [quote.insertId, request.requestId, request.roomId, product.id, product.name, product.pricing_unit, product.unit_price, estimate.coverage, estimate.quantity, estimate.cost]
  );
  await connection.execute(
    'INSERT INTO request_events (request_id, quote_id, actor_id, type, created_at) VALUES (?, ?, ?, \'quote_sent\', ?), (?, ?, ?, \'accepted\', ?)',
    [request.requestId, quote.insertId, installer.id, timestamp(acceptedDays - 1), request.requestId, quote.insertId, client.id, timestamp(acceptedDays)]
  );
  const [order] = await connection.execute(
    'INSERT INTO orders (request_id, quote_id, accepted_at, status, actual_installation_date, completed_at) VALUES (?, ?, ?, ?, ?, ?)',
    [request.requestId, quote.insertId, timestamp(acceptedDays), completed ? 'completed' : 'scheduled',
      completed ? installDay : null, completed ? timestamp(acceptedDays + 3) : null]
  );
  if (completed) {
    await connection.execute(
      'INSERT INTO order_material_usage (order_id, quote_id, quote_material_id, installed_sqft, actual_quantity) VALUES (?, ?, ?, ?, ?)',
      [order.insertId, quote.insertId, material.insertId, area, excess ? Math.ceil(estimate.quantity * 1.15) : estimate.quantity]
    );
    const billDate = timestamp(acceptedDays + 3);
    const [bill] = await connection.execute(
      'INSERT INTO bills (order_id, status, created_at) VALUES (?, ?, ?)',
      [order.insertId, paid ? 'paid' : 'open', billDate]
    );
    const [billVersion] = await connection.execute(
      'INSERT INTO bill_versions (bill_id, version, total_due, created_at) VALUES (?, 1, ?, ?)',
      [bill.insertId, total, billDate]
    );
    await connection.execute(
      "INSERT INTO bill_events (bill_id, bill_version_id, actor_id, type, created_at) VALUES (?, ?, ?, 'issued', ?)",
      [bill.insertId, billVersion.insertId, installer.id, billDate]
    );
    if (paid) {
      const paidAt = timestamp(acceptedDays + 3, 2);
      await connection.execute(
        'INSERT INTO payments (bill_id, bill_version_id, amount, paid_at) VALUES (?, ?, ?, ?)',
        [bill.insertId, billVersion.insertId, total, paidAt]
      );
      await connection.execute(
        "INSERT INTO bill_events (bill_id, bill_version_id, actor_id, type, created_at) VALUES (?, ?, ?, 'paid', ?)",
        [bill.insertId, billVersion.insertId, client.id, paidAt]
      );
    }
  }
}

try {
  const seeded = await transaction(async connection => {
    const [existing] = await connection.execute("SELECT id FROM users WHERE email = 'anna@flooring.test' FOR UPDATE");
    if (existing.length) return false;

    const passwordHash = await hashPassword('FlooringDemo2026!');
    const users = [];
    for (const [index, person] of people.entries()) users.push(await createUser(connection, person, passwordHash, index));
    const [anna, morgan, jordan, riley, casey, , , drew, taylor] = users;
    const products = [];
    for (const product of sampleProducts) products.push(await createProduct(connection, product));
    const [oak, vinyl, porcelain, ceramic, laminate, carpet] = products;

    await seedOrder(connection, anna, morgan, oak, {
      title: 'Living and dining room', room: 'Main floor', area: 460, labor: 1260, acceptedDays: -16, completed: true, excess: true
    });
    await seedOrder(connection, anna, jordan, carpet, {
      title: 'Upstairs carpet', room: 'Second floor', area: 570, labor: 830, acceptedDays: -10, completed: true
    });
    await seedOrder(connection, anna, morgan, ceramic, {
      title: 'Entry tile', room: 'Foyer', area: 120, labor: 650, acceptedDays: 0, completed: false
    });
    await seedOrder(connection, anna, jordan, vinyl, {
      title: 'Basement vinyl', room: 'Basement', area: 720, labor: 1550, acceptedDays: 0, completed: false
    });

    for (const [client, firstTitle, secondTitle] of [
      [drew, 'Den flooring', 'Pantry tile'],
      [taylor, 'Mudroom flooring', 'Bathroom tile']
    ]) {
      await seedOrder(connection, anna, client, laminate, {
        title: firstTitle, room: 'Main floor', area: 200, labor: 450, acceptedDays: -25, completed: true, paid: false
      });
      await seedOrder(connection, anna, client, porcelain, {
        title: secondTitle, room: 'Tile floor', area: 45, labor: 280, acceptedDays: -13, completed: true, paid: false
      });
    }

    await createRequest(connection, morgan, porcelain, 'Guest bathroom update', 'Guest bathroom', 80, 1500, 6);
    await createRequest(connection, riley, vinyl, 'Basement flooring', 'Basement', 385, 4200, 7);
    await createRequest(connection, riley, oak, 'Living room oak', 'Living room', 210, 2700, 9);
    await createRequest(connection, riley, ceramic, 'Laundry room tile', 'Laundry room', 68, 900, 11);
    await createRequest(connection, casey, laminate, 'Study flooring', 'Study', 130, 1300, 5);
    await createRequest(connection, casey, porcelain, 'Kitchen porcelain', 'Kitchen', 153, 2100, 8);
    await createRequest(connection, casey, carpet, 'Guest room carpet', 'Guest bedroom', 145, 1300, 12);
    return true;
  });
  console.log(seeded ? 'Demo accounts and projects added.' : 'Demo data is already installed.');
} catch (error) {
  console.error('Demo setup failed:', error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
