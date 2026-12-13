import { Router } from 'express';
import { db } from './db.js';
import { requireAnna } from './auth.js';
import { decimal, HttpError, id, invalid, textField } from './validation.js';
import { catalogPage, productForm, show } from './views.js';

export const catalog = Router();

catalog.get('/catalog', async (req, res) => {
  const visible = req.session.viewer.role === 'anna' ? '' : ' WHERE active = TRUE';
  const [products] = await db.execute('SELECT * FROM products' + visible + ' ORDER BY category, name, id');
  show(req, res, 'Flooring catalog', catalogPage(req, products));
});

catalog.get('/catalog/new', requireAnna, (req, res) => {
  show(req, res, 'Add product', productForm(req));
});

catalog.get('/catalog/:id/edit', requireAnna, async (req, res) => {
  const [products] = await db.execute('SELECT * FROM products WHERE id = ?', [id(req.params.id)]);
  if (!products.length) throw new HttpError(404, 'Product not found.');
  show(req, res, 'Edit product', productForm(req, products[0]));
});

catalog.post(['/catalog/new', '/catalog/:id/edit'], requireAnna, async (req, res) => {
  const body = req.body;
  const unit = body.pricingUnit;
  if (!['sqft', 'box', 'piece'].includes(unit)) invalid('Choose a pricing unit.');
  const length = decimal(body.length, 'Length', { min: 0.01, max: 999999.99, optional: true });
  const width = decimal(body.width, 'Width', { min: 0.01, max: 999999.99, optional: true });
  if ((length === null) !== (width === null)) invalid('Enter both product dimensions or leave both empty.');
  const coverage = decimal(body.coverage, 'Coverage', { min: 0.0001, max: 999999.9999, scale: 4, optional: true });
  if (unit !== 'sqft' && coverage === null) invalid('Enter square-foot coverage per box or piece.');

  const values = [
    textField(body.name, 'Name', 120, true),
    textField(body.category, 'Category', 80, true),
    textField(body.brand, 'Brand', 100, true),
    textField(body.material, 'Material or style', 100, true),
    textField(body.color, 'Color', 80, true),
    decimal(body.price, 'Unit price', { min: 0.01 }),
    unit,
    length,
    width,
    coverage,
    textField(body.description, 'Description', 1000),
    body.active === 'yes'
  ];
  if (req.params.id) {
    const [updated] = await db.execute(
      'UPDATE products SET name = ?, category = ?, brand = ?, material = ?, color = ?, unit_price = ?, pricing_unit = ?, length_in = ?, width_in = ?, coverage_sqft = ?, description = ?, active = ? WHERE id = ?',
      [...values, id(req.params.id)]
    );
    if (updated.affectedRows === 0) throw new HttpError(404, 'Product not found.');
  } else {
    await db.execute(
      'INSERT INTO products (name, category, brand, material, color, unit_price, pricing_unit, length_in, width_in, coverage_sqft, description, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      values
    );
  }
  res.redirect(303, '/catalog');
});
