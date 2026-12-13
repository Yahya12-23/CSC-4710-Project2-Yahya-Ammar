import { Router } from 'express';
import { requireAnna, requireClient } from './auth.js';
import { db, transaction } from './db.js';
import { dateRange, decimal, HttpError, id, invalid, roundMoney, textField } from './validation.js';
import { ordersPage, projectsPage, quoteForm, requestForm, requestPage, show } from './views.js';

export const projects = Router();

const openStatuses = ['submitted', 'quoted', 'negotiating'];
export const chargeLabels = [
  ['removal', 'Existing floor removal'],
  ['underlayment', 'Underlayment'],
  ['trim', 'Trim and baseboards'],
  ['stairs', 'Stairs'],
  ['delivery', 'Delivery'],
  ['other', 'Other charges'],
  ['discount', 'Discount']
];

const requester = 'SELECT r.*, CONCAT(u.first_name, \' \', u.last_name) AS client, u.email AS client_email '
  + 'FROM requests r JOIN users u ON u.id = r.client_id';

function checkOwner(viewer, project) {
  if (!project || (viewer.role === 'client' && project.client_id !== viewer.id)) {
    throw new HttpError(404, 'Project not found.');
  }
}

export async function findProject(connection, viewer, requestId, lock = false) {
  const [rows] = await connection.execute(requester + ' WHERE r.id = ?' + (lock ? ' FOR UPDATE' : ''), [requestId]);
  checkOwner(viewer, rows[0]);
  return rows[0];
}

function activeProducts() {
  return db.execute('SELECT * FROM products WHERE active = TRUE ORDER BY category, name');
}

projects.get('/', async (req, res) => {
  const viewer = req.session.viewer;
  const [rows] = await db.execute(
    'SELECT r.*, CONCAT(u.first_name, \' \', u.last_name) AS client, o.id AS order_id, a.area_sqft '
    + 'FROM requests r JOIN users u ON u.id = r.client_id LEFT JOIN orders o ON o.request_id = r.id '
    + 'LEFT JOIN (SELECT request_id, SUM(area_sqft) AS area_sqft FROM request_rooms GROUP BY request_id) a ON a.request_id = r.id '
    + 'WHERE (? = \'anna\' OR r.client_id = ?) ORDER BY r.created_at DESC, r.id DESC',
    [viewer.role, viewer.id]
  );
  show(req, res, 'Projects', projectsPage(req, rows));
});

projects.get('/requests/new', requireClient, async (req, res) => {
  const [products] = await activeProducts();
  show(req, res, 'New flooring request', requestForm(req, products));
});

function readRooms(body) {
  const names = body.roomName;
  if (!Array.isArray(names) || names.length === 0) invalid('Add at least one room.');
  return names.map((name, index) => {
    const providedArea = decimal(body.area?.[index], 'Room area', { min: 0.01, optional: true });
    const dimensions = { min: 0.01, max: 999999.99, optional: true };
    const length = decimal(body.length?.[index], 'Room length', dimensions);
    const width = decimal(body.width?.[index], 'Room width', dimensions);
    if ((length === null) !== (width === null)) invalid('Enter both room dimensions.');
    if (providedArea !== null && length !== null) invalid('Use either room dimensions or square footage for each room.');
    const area = providedArea ?? roundMoney((length || 0) * (width || 0));
    if (area <= 0 || area > 9999999999.99) invalid('Enter valid room dimensions or square footage.');
    return {
      name: textField(name, 'Room name', 100, true),
      productId: id(body.product?.[index]),
      area,
      length,
      width,
      floor: textField(body.currentFloor?.[index], 'Current flooring', 100),
      removal: body.removal?.[index] === 'yes',
      pattern: textField(body.pattern?.[index], 'Installation pattern', 100)
    };
  });
}

async function readPhotos(files) {
  if (files.length > 5) invalid('Upload up to five photos.');
  return Promise.all(files.map(async file => {
    if (file.size > 3 * 1024 * 1024) invalid('Each photo must be 3 MB or smaller.');
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { bytes, mime: 'image/jpeg' };
    if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return { bytes, mime: 'image/png' };
    if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
      return { bytes, mime: 'image/webp' };
    }
    invalid('Choose JPEG, PNG, or WebP photos.');
  }));
}

projects.post('/requests', requireClient, async (req, res) => {
  const viewer = req.session.viewer;
  const body = req.body;
  const rooms = readRooms(body);
  const photos = await readPhotos(req.photos || []);
  const [start, end] = dateRange(body.preferredStart, body.preferredEnd);
  const title = textField(body.title, 'Project name', 120, true);
  const address = textField(body.address, 'Service address', 255, true);
  const budget = decimal(body.budget, 'Budget');
  const notes = textField(body.notes, 'Project notes', 1000);
  const requestId = await transaction(async connection => {
    const [products] = await connection.execute('SELECT id FROM products WHERE active = TRUE');
    const active = new Set(products.map(product => product.id));
    if (rooms.some(room => !active.has(room.productId))) invalid('Select an available product for every room.');
    const [created] = await connection.execute(
      'INSERT INTO requests (client_id, title, service_address, preferred_start, preferred_end, budget, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [viewer.id, title, address, start, end, budget, notes]
    );
    for (const room of rooms) {
      await connection.execute(
        'INSERT INTO request_rooms (request_id, product_id, name, length_ft, width_ft, area_sqft, current_floor, remove_existing, pattern) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [created.insertId, room.productId, room.name, room.length, room.width, room.area, room.floor, room.removal, room.pattern]
      );
    }
    for (const [index, photo] of photos.entries()) {
      await connection.execute(
        'INSERT INTO request_photos (request_id, position, mime_type, image_data) VALUES (?, ?, ?, ?)',
        [created.insertId, index + 1, photo.mime, photo.bytes]
      );
    }
    return created.insertId;
  });
  res.redirect(303, '/requests/' + requestId);
});

const listRooms = (connection, requestId) => connection.execute(
  'SELECT r.*, p.name AS product_name FROM request_rooms r JOIN products p ON p.id = r.product_id WHERE r.request_id = ? ORDER BY r.id',
  [requestId]
);

const actionHistory = (requestId) => db.execute(
  'SELECT e.*, CONCAT(u.first_name, \' \', u.last_name) AS actor, q.version FROM request_events e '
  + 'JOIN users u ON u.id = e.actor_id LEFT JOIN quotes q ON q.id = e.quote_id '
  + 'WHERE e.request_id = ? ORDER BY e.id DESC',
  [requestId]
);

projects.get('/requests/:id', async (req, res) => {
  const requestId = id(req.params.id);
  const project = await findProject(db, req.session.viewer, requestId);
  const [[rooms], [photos], [quotes], [materials], [charges], [events], [orders]] = await Promise.all([
    listRooms(db, requestId),
    db.execute('SELECT id, position FROM request_photos WHERE request_id = ? ORDER BY position', [requestId]),
    db.execute('SELECT * FROM quotes WHERE request_id = ? ORDER BY version DESC', [requestId]),
    db.execute('SELECT * FROM quote_materials WHERE request_id = ? ORDER BY room_id', [requestId]),
    db.execute('SELECT c.* FROM quote_charges c JOIN quotes q ON q.id = c.quote_id WHERE q.request_id = ? ORDER BY c.id', [requestId]),
    actionHistory(requestId),
    db.execute('SELECT id FROM orders WHERE request_id = ?', [requestId])
  ]);
  const timeline = quotes.map(quote => ({
    ...quote,
    materials: materials.filter(item => item.quote_id === quote.id),
    charges: charges.filter(item => item.quote_id === quote.id)
  }));
  show(req, res, project.title, requestPage(req, { project, rooms, photos, quotes: timeline, events, order: orders[0] }));
});

projects.get('/requests/:id/photos/:photoId', async (req, res) => {
  const requestId = id(req.params.id);
  await findProject(db, req.session.viewer, requestId);
  const [photos] = await db.execute(
    'SELECT mime_type, image_data FROM request_photos WHERE request_id = ? AND id = ?',
    [requestId, id(req.params.photoId)]
  );
  if (!photos.length) throw new HttpError(404, 'Photo not found.');
  res.set('Cache-Control', 'private, no-store').type(photos[0].mime_type).send(photos[0].image_data);
});

projects.get('/requests/:id/quote', requireAnna, async (req, res) => {
  const requestId = id(req.params.id);
  const project = await findProject(db, req.session.viewer, requestId);
  if (!openStatuses.includes(project.status)) throw new HttpError(409, 'This request is closed.');
  const [[rooms], [products], [quotes]] = await Promise.all([
    listRooms(db, requestId),
    db.execute('SELECT * FROM products ORDER BY category, name'),
    db.execute('SELECT * FROM quotes WHERE request_id = ? ORDER BY version DESC LIMIT 1', [requestId])
  ]);
  const prior = quotes[0];
  if (prior) {
    const [[materials], [charges]] = await Promise.all([
      db.execute('SELECT * FROM quote_materials WHERE quote_id = ?', [prior.id]),
      db.execute('SELECT * FROM quote_charges WHERE quote_id = ?', [prior.id])
    ]);
    prior.materials = materials;
    prior.charges = charges;
  }
  const title = prior ? 'Revise quote' : 'Create quote';
  show(req, res, title, quoteForm(req, { project, rooms, products, prior, chargeLabels }));
});

function ceilDivide(numerator, denominator) {
  return (numerator + denominator - 1n) / denominator;
}

export function estimateMaterial(area, product, waste) {
  const unit = product.pricing_unit;
  const coverage = unit === 'sqft' ? 1 : Number(product.coverage_sqft);
  const adjusted = BigInt(Math.round(Number(area) * 100)) * BigInt(10000 + Math.round(waste * 100));
  const quantityHundredths = unit === 'sqft'
    ? ceilDivide(adjusted, 10000n)
    : 100n * ceilDivide(adjusted, BigInt(Math.round(coverage * 10000)) * 100n);
  const priceCents = BigInt(Math.round(Number(product.unit_price) * 100));
  return {
    coverage,
    quantity: Number(quantityHundredths) / 100,
    cost: Number((quantityHundredths * priceCents + 50n) / 100n) / 100
  };
}

const limit = 9999999999.99;

projects.post('/requests/:id/quote', requireAnna, async (req, res) => {
  const requestId = id(req.params.id);
  const viewer = req.session.viewer;
  const body = req.body;
  const [start, end] = dateRange(body.installStart, body.installEnd);
  const labor = decimal(body.labor, 'Labor cost');
  const note = textField(body.note, 'Quote note', 1000);
  const charges = chargeLabels.map(([key, label]) => {
    const charge = decimal(body[key], label, { optional: true }) ?? 0;
    return { label, amount: key === 'discount' ? -charge : charge };
  }).filter(charge => charge.amount !== 0);
  const extra = roundMoney(charges.reduce((sum, charge) => sum + charge.amount, 0));
  await transaction(async connection => {
    const project = await findProject(connection, viewer, requestId, true);
    if (!openStatuses.includes(project.status)) throw new HttpError(409, 'This request is closed.');
    const [rooms] = await listRooms(connection, requestId);
    const [products] = await connection.execute('SELECT * FROM products');
    const byId = new Map(products.map(product => [product.id, product]));
    const materials = rooms.map(room => {
      const product = byId.get(id(body['product_' + room.id]));
      if (!product || (!product.active && product.id !== room.product_id)) {
        invalid('Choose an available product for ' + room.name + '.');
      }
      const waste = decimal(body['waste_' + room.id], 'Waste percentage', { max: 100 });
      const estimate = estimateMaterial(room.area_sqft, product, waste);
      if (estimate.quantity > limit || estimate.cost > limit) invalid('The estimate for ' + room.name + ' is too large.');
      return { room, product, waste, ...estimate };
    });
    const material = roundMoney(materials.reduce((sum, item) => sum + item.cost, 0));
    const total = roundMoney(material + labor + extra);
    if (total < 0) invalid('The discount cannot exceed the cost of the quote.');
    if (material > limit || Math.abs(extra) > limit || total > limit) invalid('The quote total is too large.');
    const [[row]] = await connection.execute(
      'SELECT COALESCE(MAX(version), 0) AS version FROM quotes WHERE request_id = ?',
      [requestId]
    );
    if (row.version >= 65535) invalid('This request has reached its quote revision limit.');
    const [created] = await connection.execute(
      'INSERT INTO quotes (request_id, version, installer_id, installation_start, installation_end, material_cost, labor_cost, extra_cost, total_price, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [requestId, Number(row.version) + 1, viewer.id, start, end, material, labor, extra, total, note]
    );
    for (const item of materials) {
      await connection.execute(
        'INSERT INTO quote_materials (quote_id, request_id, room_id, product_id, product_name, pricing_unit, unit_price, coverage_sqft, waste_percent, estimated_quantity, material_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [created.insertId, requestId, item.room.id, item.product.id, item.product.name, item.product.pricing_unit, item.product.unit_price, item.coverage, item.waste, item.quantity, item.cost]
      );
    }
    for (const charge of charges) {
      await connection.execute('INSERT INTO quote_charges (quote_id, label, amount) VALUES (?, ?, ?)', [
        created.insertId, charge.label, charge.amount
      ]);
    }
    await recordEvent(connection, requestId, created.insertId, viewer.id, 'quote_sent', null, 'quoted');
  });
  res.redirect(303, '/requests/' + requestId);
});

async function recordEvent(connection, requestId, quoteId, actorId, event, note, status) {
  await connection.execute(
    'INSERT INTO request_events (request_id, quote_id, actor_id, type, note) VALUES (?, ?, ?, ?, ?)',
    [requestId, quoteId, actorId, event, note]
  );
  await connection.execute('UPDATE requests SET status = ? WHERE id = ?', [status, requestId]);
}

projects.post('/requests/:id/respond', async (req, res) => {
  const requestId = id(req.params.id);
  const viewer = req.session.viewer;
  const action = req.body.action;
  const note = textField(req.body.note, 'Response', 1000, ['counter', 'decline'].includes(action));
  const orderId = await transaction(async connection => {
    const project = await findProject(connection, viewer, requestId, true);
    if (!openStatuses.includes(project.status)) throw new HttpError(409, 'This request is closed.');
    const [quotes] = await connection.execute(
      'SELECT id FROM quotes WHERE request_id = ? ORDER BY version DESC LIMIT 1',
      [requestId]
    );
    const latest = quotes[0]?.id ?? null;
    if (viewer.role === 'anna' && action === 'decline') {
      await recordEvent(connection, requestId, latest, viewer.id, 'declined', note, 'declined');
      return null;
    }
    if (viewer.role !== 'client') throw new HttpError(403, 'Only the client can respond to a quote.');
    if (action === 'cancel') {
      await recordEvent(connection, requestId, latest, viewer.id, 'canceled', note, 'canceled');
      return null;
    }
    if (!['accept', 'reject', 'counter'].includes(action)) invalid('Choose a response.');
    if (project.status !== 'quoted' || latest !== id(req.body.quoteId)) {
      throw new HttpError(409, 'This quote is no longer current. Open the project to see the latest update.');
    }
    if (action === 'counter') {
      await recordEvent(connection, requestId, latest, viewer.id, 'counter', note, 'negotiating');
      return null;
    }
    if (action === 'reject') {
      await recordEvent(connection, requestId, latest, viewer.id, 'rejected', note, 'rejected');
      return null;
    }
    const [order] = await connection.execute('INSERT INTO orders (request_id, quote_id) VALUES (?, ?)', [requestId, latest]);
    await recordEvent(connection, requestId, latest, viewer.id, 'accepted', note, 'accepted');
    return order.insertId;
  });
  res.redirect(303, orderId ? '/orders/' + orderId : '/requests/' + requestId);
});

const ordersQuery = 'SELECT o.*, q.version, q.total_price, q.installation_start, q.installation_end, '
  + 'r.title, r.service_address, r.client_id, CONCAT(u.first_name, \' \', u.last_name) AS client '
  + 'FROM orders o JOIN quotes q ON q.id = o.quote_id JOIN requests r ON r.id = o.request_id '
  + 'JOIN users u ON u.id = r.client_id';

projects.get('/orders', async (req, res) => {
  const viewer = req.session.viewer;
  const [orders] = await db.execute(
    ordersQuery + ' WHERE (? = \'anna\' OR r.client_id = ?) ORDER BY o.accepted_at DESC, o.id DESC',
    [viewer.role, viewer.id]
  );
  show(req, res, 'Orders', ordersPage(req, orders));
});

export async function findOrder(connection, viewer, orderId, lock = false) {
  const [orders] = await connection.execute(ordersQuery + ' WHERE o.id = ?' + (lock ? ' FOR UPDATE' : ''), [orderId]);
  const order = orders[0];
  checkOwner(viewer, order);
  return order;
}

export async function orderMaterials(connection, order) {
  const [materials] = await connection.execute(
    'SELECT m.*, room.name AS room_name, um.installed_sqft, um.actual_quantity '
    + 'FROM quote_materials m JOIN request_rooms room ON room.id = m.room_id '
    + 'LEFT JOIN order_material_usage um ON um.quote_material_id = m.id AND um.order_id = ? '
    + 'WHERE m.quote_id = ? ORDER BY m.room_id',
    [order.id, order.quote_id]
  );
  return materials;
}
