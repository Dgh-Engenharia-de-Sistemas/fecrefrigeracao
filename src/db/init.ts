import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { db } from './pool.js';

try {
  await db.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  const schema = await readFile(fileURLToPath(new URL('./schema.sql', import.meta.url)), 'utf8');
  await db.query(schema);
  const services = await readFile(fileURLToPath(new URL('./services.sql', import.meta.url)), 'utf8');
  await db.query(services);

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    if (password.length < 12) throw new Error('ADMIN_PASSWORD precisa ter pelo menos 12 caracteres.');
    const hash = await bcrypt.hash(password, 12);
    await db.query(
      `INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING`,
      [email, hash],
    );
  }
  console.log('Schema inicializado.');
} finally {
  await db.end();
}
