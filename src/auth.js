import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { db } from './db.js';
import { HttpError, invalid, textField } from './validation.js';
import { authPage, show } from './views.js';

const deriveKey = promisify(scrypt);
export const demoCards = { '4242': 'Visa', '4444': 'Mastercard' };

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64);
  return salt + ':' + key.toString('hex');
}

async function checkPassword(password, hash) {
  const [salt, expected] = hash.split(':');
  const key = await deriveKey(password, salt, 64);
  return timingSafeEqual(key, Buffer.from(expected, 'hex'));
}

function establishSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.viewer = { id: user.id, role: user.role, name: user.first_name };
      req.session.save(saveError => saveError ? reject(saveError) : resolve());
    });
  });
}

export function requireUser(req, res, next) {
  if (!req.session.viewer) return res.redirect('/login');
  next();
}

export function requireAnna(req, res, next) {
  if (req.session.viewer.role !== 'anna') throw new HttpError(403, 'This page is for Anna.');
  next();
}

export function requireClient(req, res, next) {
  if (req.session.viewer.role !== 'client') throw new HttpError(403, 'This page is for clients.');
  next();
}

export const auth = Router();

auth.get('/login', (req, res) => {
  if (req.session.viewer) return res.redirect('/');
  show(req, res, 'Sign in', authPage(req, false));
});

auth.get('/register', (req, res) => {
  if (req.session.viewer) return res.redirect('/');
  show(req, res, 'Create an account', authPage(req, true));
});

auth.post('/login', async (req, res) => {
  const email = textField(req.body.email, 'Email', 254, true).toLowerCase();
  const password = req.body.password;
  if (typeof password !== 'string' || password.length > 128) invalid('Check your email and password.');
  const [users] = await db.execute('SELECT id, role, first_name, password_hash FROM users WHERE email = ?', [email]);
  const user = users[0];
  if (!user || !await checkPassword(password, user.password_hash)) {
    return show(req, res, 'Sign in', authPage(req, false, 'Check your email and password.'), 401);
  }
  await establishSession(req, user);
  res.redirect(303, '/');
});

auth.post('/register', async (req, res) => {
  if (req.session.viewer) throw new HttpError(403, 'Sign out to create another account.');
  const first_name = textField(req.body.firstName, 'First name', 80, true);
  const lastName = textField(req.body.lastName, 'Last name', 80, true);
  const email = textField(req.body.email, 'Email', 254, true).toLowerCase();
  const address = textField(req.body.address, 'Address', 255, true);
  const phone = textField(req.body.phone, 'Phone number', 32, true);
  const card = req.body.card;
  const password = req.body.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid('Enter a valid email address.');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    invalid('Use a password between 8 and 128 characters.');
  }
  if (typeof card !== 'string' || !Object.hasOwn(demoCards, card)) invalid('Choose a test card.');

  let created;
  try {
    [created] = await db.execute(
      'INSERT INTO users (first_name, last_name, email, password_hash, address, phone, demo_card_last4) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [first_name, lastName, email, await hashPassword(password), address, phone, card]
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') invalid('That email already has an account.');
    throw error;
  }
  await establishSession(req, { id: created.insertId, first_name, role: 'client' });
  res.redirect(303, '/');
});

auth.post('/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('flooring.sid');
    res.redirect(303, '/login');
  });
});
