import { app } from './app.js';
import { db } from './db.js';

const port = Number(process.env.PORT || 3000);

try {
  await db.query('SELECT 1');
  app.listen(port, '127.0.0.1', () => console.log('Flooring Projects at http://127.0.0.1:' + port));
} catch (error) {
  console.error('Database connection failed:', error.message);
  process.exitCode = 1;
}
