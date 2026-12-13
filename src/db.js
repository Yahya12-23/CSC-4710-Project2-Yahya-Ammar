import mysql from 'mysql2/promise';

const connection = process.env.DB_SOCKET
  ? { socketPath: process.env.DB_SOCKET }
  : {
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306)
    };

export const db = mysql.createPool({
  ...connection,
  database: process.env.DB_NAME || 'flooring_project',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  dateStrings: true,
  connectionLimit: 8
});

export async function transaction(work) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
