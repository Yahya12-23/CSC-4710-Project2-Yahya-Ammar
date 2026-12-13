import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import { auth, requireUser } from './auth.js';
import { catalog } from './catalog.js';
import { projects } from './projects.js';
import { installations } from './installations.js';
import { reports } from './reports.js';
import { HttpError } from './validation.js';
import { messagePage, show } from './views.js';

export const app = express();

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  next();
});
app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url))));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use(session({
  name: 'flooring.sid',
  secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 }
}));

app.post('/requests', requireUser, express.raw({ type: 'multipart/form-data', limit: '16mb' }), async (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  let form;
  try {
    form = await new Request('http://localhost/requests', {
      method: 'POST',
      headers: { 'Content-Type': req.get('content-type') },
      body: req.body
    }).formData();
  } catch {
    throw new HttpError(400, 'The request upload could not be read. Choose the photos and try again.');
  }
  req.body = Object.create(null);
  req.photos = [];
  for (const [key, value] of form) {
    if (key === 'photos' && value instanceof File && value.size > 0) {
      req.photos.push(value);
    } else if (typeof value === 'string' && key.endsWith('[]')) {
      const name = key.slice(0, -2);
      if (req.body[name] !== undefined && !Array.isArray(req.body[name])) throw new HttpError(400, 'Invalid room fields.');
      (req.body[name] ??= []).push(value);
    } else if (typeof value === 'string' && key !== 'photos') {
      if (req.body[key] !== undefined) throw new HttpError(400, 'Invalid request fields.');
      req.body[key] = value;
    }
  }
  next();
});

app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST' && (!req.session.csrf || req.body?.csrf !== req.session.csrf)) {
    throw new HttpError(403, 'This form expired. Open the page and try again.');
  }
  req.session.csrf ??= randomBytes(24).toString('hex');
  next();
});
app.use(auth);
app.use(requireUser, catalog, projects, installations, reports);
app.use((req, res) => {
  show(req, res, 'Page not found', messagePage('Page not found', 'That page does not exist.', true), 404);
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error instanceof HttpError ? error.status : error.status === 413 ? 413 : 500;
  if (status === 500) console.error(error.code || error.name, error.sqlMessage || error.message);
  const title = status === 500 ? 'Server error' : 'Check your request';
  const message = status === 500 ? 'The request could not be completed.'
    : status === 413 ? 'The upload is too large. Use photos 3 MB or smaller.' : error.message;
  show(req, res, title, messagePage(title, message, Boolean(req.session?.viewer)), status);
});
