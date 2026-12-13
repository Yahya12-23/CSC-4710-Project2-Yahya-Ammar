import { Router } from 'express';
import { requireAnna } from './auth.js';
import { db, transaction } from './db.js';
import { findOrder, orderMaterials } from './projects.js';
import { dateRange, decimal, HttpError, id, invalid, textField } from './validation.js';
import { orderPage, show } from './views.js';

export const installations = Router();

installations.get('/orders/:id', async (req, res) => {
  const viewer = req.session.viewer;
  const order = await findOrder(db, viewer, id(req.params.id));
  const [materials, [bills]] = await Promise.all([
    orderMaterials(db, order),
    db.execute('SELECT * FROM bills WHERE order_id = ?', [order.id])
  ]);
  const bill = bills[0];
  let versions = [], events = [], payment, last4;
  if (bill) {
    [[versions], [events], [[payment]]] = await Promise.all([
      db.execute('SELECT * FROM bill_versions WHERE bill_id = ? ORDER BY version DESC', [bill.id]),
      db.execute(
        'SELECT e.*, v.version, CONCAT(u.first_name, \' \', u.last_name) AS actor '
        + 'FROM bill_events e JOIN bill_versions v ON v.id = e.bill_version_id '
        + 'JOIN users u ON u.id = e.actor_id WHERE e.bill_id = ? ORDER BY e.id DESC',
        [bill.id]
      ),
      db.execute('SELECT amount, paid_at FROM payments WHERE bill_id = ?', [bill.id])
    ]);
    if (viewer.role === 'client') {
      const [[client]] = await db.execute('SELECT demo_card_last4 FROM users WHERE id = ?', [viewer.id]);
      last4 = client.demo_card_last4;
    }
  }
  show(req, res, 'Order #' + order.id, orderPage(req, order, materials, { bill, versions, events, payment, last4 }));
});

function conflict(message) {
  throw new HttpError(409, message);
}

installations.post('/orders/:id/installation', requireAnna, async (req, res) => {
  const orderId = id(req.params.id);
  const body = req.body;
  await transaction(async connection => {
    const order = await findOrder(connection, req.session.viewer, orderId, true);
    if (!['scheduled', 'in_progress'].includes(order.status)) conflict('This order is closed.');
    if (body.action === 'start' && order.status === 'scheduled') {
      await connection.execute("UPDATE orders SET status = 'in_progress' WHERE id = ?", [order.id]);
      return;
    }
    if (body.action === 'cancel') {
      await connection.execute("UPDATE orders SET status = 'canceled' WHERE id = ?", [order.id]);
      return;
    }
    if (body.action !== 'complete') invalid('Choose an installation action.');
    const [date] = dateRange(body.installDate);
    const [[clock]] = await connection.execute('SELECT CURRENT_DATE() AS today');
    if (date < order.accepted_at.slice(0, 10) || date > clock.today) {
      invalid('Use an installation date between quote acceptance and today.');
    }
    const notes = textField(body.notes, 'Completion notes', 1000);
    const materials = await orderMaterials(connection, order);
    for (const material of materials) {
      const installed = decimal(body['area_' + material.id], 'Installed area for ' + material.room_name);
      const actual = decimal(body['quantity_' + material.id], 'Material used for ' + material.room_name);
      if (installed > 0 && actual === 0) invalid('Enter the material used for ' + material.room_name + '.');
      await connection.execute(
        'INSERT INTO order_material_usage (order_id, quote_id, quote_material_id, installed_sqft, actual_quantity) VALUES (?, ?, ?, ?, ?)',
        [order.id, order.quote_id, material.id, installed, actual]
      );
    }
    await connection.execute(
      "UPDATE orders SET status = 'completed', actual_installation_date = ?, completion_notes = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?",
      [date, notes, order.id]
    );
  });
  res.redirect(303, '/orders/' + orderId);
});

async function billEvent(connection, billId, versionId, viewer, type, note = null) {
  await connection.execute(
    'INSERT INTO bill_events (bill_id, bill_version_id, actor_id, type, note) VALUES (?, ?, ?, ?, ?)',
    [billId, versionId, viewer.id, type, note]
  );
}

async function addVersion(connection, billId, version, body, viewer) {
  const total = decimal(body.totalDue, 'Bill amount');
  const note = textField(body.note, 'Bill note', 1000);
  const [created] = await connection.execute(
    'INSERT INTO bill_versions (bill_id, version, total_due, note) VALUES (?, ?, ?, ?)',
    [billId, version, total, note]
  );
  await billEvent(connection, billId, created.insertId, viewer, version === 1 ? 'issued' : 'revised');
}

async function handleExistingBill(connection, bill, current, viewer, body) {
  if (current.id !== id(body.versionId)) conflict('This bill has changed. Open the order again.');
  if (bill.status === 'paid') conflict('This bill has been paid.');
  if (viewer.role === 'anna' && body.action === 'revise') {
    if (current.version === 65535) conflict('This bill has reached its revision limit.');
    await addVersion(connection, bill.id, current.version + 1, body, viewer);
    await connection.execute("UPDATE bills SET status = 'open' WHERE id = ?", [bill.id]);
    return;
  }
  if (viewer.role === 'anna' && body.action === 'reply' && bill.status === 'disputed') {
    const note = textField(body.note, 'Reply', 1000, true);
    await billEvent(connection, bill.id, current.id, viewer, 'reply', note);
    return;
  }
  if (viewer.role === 'client' && body.action === 'dispute' && bill.status === 'open') {
    const note = textField(body.note, 'Dispute reason', 1000, true);
    await billEvent(connection, bill.id, current.id, viewer, 'disputed', note);
    await connection.execute("UPDATE bills SET status = 'disputed' WHERE id = ?", [bill.id]);
    return;
  }
  if (viewer.role === 'client' && body.action === 'pay') {
    const [[client]] = await connection.execute('SELECT demo_card_last4 FROM users WHERE id = ?', [viewer.id]);
    if (!client.demo_card_last4) conflict('A registered test card is required.');
    await connection.execute(
      'INSERT INTO payments (bill_id, bill_version_id, amount) VALUES (?, ?, ?)',
      [bill.id, current.id, current.total_due]
    );
    await billEvent(connection, bill.id, current.id, viewer, 'paid');
    await connection.execute("UPDATE bills SET status = 'paid' WHERE id = ?", [bill.id]);
    return;
  }
  conflict('That action is unavailable for this bill.');
}

installations.post('/orders/:id/billing', async (req, res) => {
  const orderId = id(req.params.id);
  const viewer = req.session.viewer;
  await transaction(async connection => {
    const order = await findOrder(connection, viewer, orderId, true);
    if (order.status !== 'completed') conflict('Complete the installation before billing.');
    const [[bill]] = await connection.execute('SELECT * FROM bills WHERE order_id = ? FOR UPDATE', [order.id]);
    if (req.body.action === 'issue' && viewer.role === 'anna') {
      if (bill) conflict('This order already has a bill.');
      const [created] = await connection.execute('INSERT INTO bills (order_id) VALUES (?)', [order.id]);
      await addVersion(connection, created.insertId, 1, req.body, viewer);
      return;
    }
    if (!bill) throw new HttpError(404, 'Bill not found.');
    const [[current]] = await connection.execute(
      'SELECT * FROM bill_versions WHERE bill_id = ? ORDER BY version DESC LIMIT 1',
      [bill.id]
    );
    await handleExistingBill(connection, bill, current, viewer, req.body);
  });
  res.redirect(303, '/orders/' + orderId);
});
