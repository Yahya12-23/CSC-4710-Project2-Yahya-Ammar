import { readFileSync } from 'node:fs';
import { Router } from 'express';
import { requireAnna } from './auth.js';
import { db } from './db.js';
import { HttpError, id, invalid } from './validation.js';
import { reportsPage, show } from './views.js';

const source = readFileSync(new URL('../sql.txt', import.meta.url), 'utf8');
export const reportList = source.split(/(?=^-- \d+\. )/m).filter(statement => statement.trim()).map(statement => {
  const [heading, ...remaining] = statement.trim().split(/\r?\n/);
  const match = heading.match(/^-- (\d+)\. (.+)$/);
  if (!match) throw new Error('Invalid report heading in sql.txt: ' + heading);
  return { number: Number(match[1]), title: match[2], sql: remaining.join('\n').trim() };
});

function currentMonth() {
  const date = new Date();
  return String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

export const reports = Router();

reports.get('/reports', requireAnna, (req, res) => res.redirect('/reports/1'));

reports.get('/reports/:number', requireAnna, async (req, res) => {
  const reportNumber = id(req.params.number);
  const selected = reportList.find(report => report.number === reportNumber);
  if (!selected) throw new HttpError(404, 'Report not found.');
  const params = [];
  let statement = selected.sql;
  let month;
  if (selected.number === 3) {
    month = req.query.month ?? currentMonth();
    if (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) || month === '9999-12') {
      invalid('Choose a valid month and year.');
    }
    statement = statement.replace(
      /WHERE o\.accepted_at >= '[^']+'\s+AND o\.accepted_at < '[^']+'/,
      'WHERE o.accepted_at >= ? AND o.accepted_at < DATE_ADD(?, INTERVAL 1 MONTH)'
    );
    const firstDay = month + '-01';
    params.push(firstDay, firstDay);
  }
  const [rows, fields] = await db.execute(statement, params);
  show(req, res, selected.title, reportsPage(req, reportList, selected, month, rows, fields));
});
