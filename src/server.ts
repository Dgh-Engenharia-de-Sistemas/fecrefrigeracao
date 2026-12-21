import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { db } from './db/pool.js';

const app = express();
const production = process.env.NODE_ENV === 'production';
const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32) throw new Error('SESSION_SECRET deve ter pelo menos 32 caracteres.');
const secretKey = new TextEncoder().encode(secret);
const cookieName = 'fec_session';
const statuses = ['Agendamento solicitado', 'Nova solicitação', 'Orçamento enviado', 'Aguardando aprovação', 'Agendado', 'Em atendimento', 'Concluído', 'Cancelado'] as const;

app.disable('x-powered-by');
app.set('trust proxy', production ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '24kb' }));
app.use(cookieParser());

const workspaceRoot = process.cwd();
app.get('/', (_req, res) => res.sendFile(join(workspaceRoot, 'index.html')));
app.get('/admin', (_req, res) => res.redirect('/admin/'));
app.get('/admin/', (_req, res) => res.sendFile(join(workspaceRoot, 'admin', 'index.html')));
app.get('/mascote-fec.png', (_req, res) => res.sendFile(join(workspaceRoot, 'mascote-fec.png')));
app.get('/mascote-flavinho.png', (_req, res) => res.sendFile(join(workspaceRoot, 'mascote-flavinho.png')));
app.get('/modelo.jpeg', (_req, res) => res.sendFile(join(workspaceRoot, 'modelo.jpeg')));
app.get('/img/:name', (req, res, next) => {
  const allowed = new Set(['modelo.jpeg', 'Designer (1).png']);
  if (!allowed.has(req.params.name)) return next();
  res.sendFile(join(workspaceRoot, 'img', req.params.name));
});

const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
const requestLimit = rateLimit({ windowMs: 60 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
const requestSchema = z.object({
  category: z.string().trim().min(2).max(100), service: z.string().trim().min(2).max(160),
  serviceId: z.string().min(1).max(100), estimate: z.number().finite().min(0).max(100000),
  customer: z.string().trim().min(2).max(120), phone: z.string().trim().min(8).max(30),
  brand: z.string().trim().max(100).optional().default(''), model: z.string().trim().max(100).optional().default(''),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), period: z.string().trim().min(3).max(40),
  address: z.string().trim().min(5).max(300), problem: z.string().trim().max(2000).optional().default(''),
});
type AuthRequest = Request & { admin?: { id: string; email: string } };

function asyncRoute(fn: (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req as AuthRequest, res, next)).catch(next);
}

async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.cookies[cookieName] as string | undefined;
  if (!token) return res.status(401).json({ error: 'Autenticação necessária.' });
  try {
    const { payload } = await jwtVerify(token, secretKey, { issuer: 'fec-refrigeracao', audience: 'fec-admin' });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') throw new Error('Sessão inválida');
    req.admin = { id: payload.sub, email: payload.email };
    next();
  } catch {
    res.clearCookie(cookieName, { httpOnly: true, secure: production, sameSite: 'strict', path: '/api' });
    return res.status(401).json({ error: 'Sessão expirada.' });
  }
}

app.get('/api/health', asyncRoute(async (_req, res) => {
  await db.query('SELECT 1');
  res.json({ status: 'ok' });
}));

app.get('/api/services', asyncRoute(async (_req, res) => {
  const { rows } = await db.query('SELECT id, category, name, price::float AS price FROM services WHERE active = true ORDER BY category, name');
  res.json(rows);
}));

app.post('/api/requests', requestLimit, asyncRoute(async (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Confira os dados do pedido.', details: parsed.error.flatten().fieldErrors });
  const input = parsed.data;
  const chosenDate = new Date(`${input.date}T12:00:00Z`);
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const maxDate = new Date(today); maxDate.setUTCDate(maxDate.getUTCDate() + 90);
  if (!Number.isFinite(chosenDate.getTime()) || chosenDate.toISOString().slice(0, 10) !== input.date || chosenDate <= today || chosenDate > maxDate) {
    return res.status(400).json({ error: 'A data deve estar nos próximos 90 dias.' });
  }
  const slotsByDay: Record<number, string[]> = {
    1: ['08:00 - 10:00', '10:00 - 12:00', '13:00 - 15:00', '15:00 - 17:00'],
    2: ['08:00 - 10:00', '10:00 - 12:00', '13:00 - 15:00', '15:00 - 17:00'],
    3: ['08:00 - 10:00', '10:00 - 12:00', '13:00 - 15:00', '15:00 - 17:00'],
    4: ['08:00 - 10:00', '10:00 - 12:00', '13:00 - 15:00', '15:00 - 17:00'],
    5: ['08:00 - 10:00', '10:00 - 12:00', '13:00 - 15:00', '15:00 - 17:00'],
    6: ['08:00 - 10:00', '10:00 - 12:00'],
  };
  if (!slotsByDay[chosenDate.getUTCDay()]?.includes(input.period)) {
    return res.status(400).json({ error: 'O horário selecionado não está disponível para essa data.' });
  }
  const { rows: catalog } = await db.query(
    'SELECT id, category, name, price::float AS price FROM services WHERE id = $1 AND active = true', [input.serviceId]);
  const service = catalog[0];
  if (!service) return res.status(400).json({ error: 'O serviço selecionado não está mais disponível.' });
  const id = `FC-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
  const { rows } = await db.query(
    `INSERT INTO service_requests
      (id, category, service, service_id, estimate, customer, phone, brand, model, service_date, period, address, problem)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING id, category, service, service_id AS "serviceId", estimate::float AS estimate,
       customer, phone, brand, model, service_date AS date, period, address, problem,
       status, created_at AS "createdAt"`,
    [id, service.category, service.name, service.id, service.price, input.customer, input.phone,
      input.brand, input.model, input.date, input.period, input.address, input.problem],
  );
  res.status(201).json(rows[0]);
}));

app.post('/api/admin/login', loginLimit, asyncRoute(async (req, res) => {
  const body = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Informe e-mail e senha válidos.' });
  const email = body.data.email.trim().toLowerCase();
  const { rows } = await db.query('SELECT id, email, password_hash FROM admin_users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(body.data.password, user.password_hash))) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }
  const token = await new SignJWT({ email: user.email }).setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id).setIssuer('fec-refrigeracao').setAudience('fec-admin')
    .setIssuedAt().setExpirationTime('8h').sign(secretKey);
  res.cookie(cookieName, token, { httpOnly: true, secure: production, sameSite: 'strict', path: '/api', maxAge: 8 * 60 * 60_000 });
  res.json({ email: user.email });
}));

app.post('/api/admin/logout', (_req, res) => {
  res.clearCookie(cookieName, { httpOnly: true, secure: production, sameSite: 'strict', path: '/api' });
  res.status(204).end();
});

app.get('/api/admin/me', requireAdmin, (req: AuthRequest, res) => res.json({ email: req.admin?.email }));

app.get('/api/admin/requests', requireAdmin, asyncRoute(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500);
  const { rows } = await db.query(
    `SELECT id, category, service, service_id AS "serviceId", estimate::float AS estimate,
      customer, phone, brand, model, service_date::text AS date, period, address, problem,
      status, created_at AS "createdAt"
     FROM service_requests ORDER BY created_at DESC LIMIT $1`, [limit]);
  res.json(rows);
}));

app.post('/api/admin/services', requireAdmin, asyncRoute(async (req, res) => {
  const body = z.object({
    category: z.string().trim().min(2).max(100), name: z.string().trim().min(2).max(160),
    price: z.number().finite().min(0).max(100000),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Confira os dados do serviço.' });
  const id = `svc-${randomBytes(8).toString('hex')}`;
  const { rows } = await db.query(
    'INSERT INTO services (id, category, name, price) VALUES ($1,$2,$3,$4) RETURNING id, category, name, price::float AS price',
    [id, body.data.category, body.data.name, body.data.price]);
  res.status(201).json(rows[0]);
}));

app.patch('/api/admin/services/:id', requireAdmin, asyncRoute(async (req, res) => {
  const body = z.object({ price: z.number().finite().min(0).max(100000) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Preço inválido.' });
  const { rows } = await db.query(
    'UPDATE services SET price = $2, updated_at = now() WHERE id = $1 AND active = true RETURNING id, price::float AS price',
    [req.params.id, body.data.price]);
  if (!rows[0]) return res.status(404).json({ error: 'Serviço não encontrado.' });
  res.json(rows[0]);
}));

app.delete('/api/admin/services/:id', requireAdmin, asyncRoute(async (req, res) => {
  const { rowCount } = await db.query(
    'UPDATE services SET active = false, updated_at = now() WHERE id = $1 AND active = true', [req.params.id]);
  if (!rowCount) return res.status(404).json({ error: 'Serviço não encontrado.' });
  res.status(204).end();
}));

app.patch('/api/admin/requests/:id/status', requireAdmin, asyncRoute(async (req, res) => {
  const body = z.object({ status: z.enum(statuses) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Status inválido.' });
  const { rows } = await db.query(
    `UPDATE service_requests SET status = $2, updated_at = now() WHERE id = $1
     RETURNING id, status`, [req.params.id, body.data.status]);
  if (!rows[0]) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json(rows[0]);
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno. Tente novamente.' });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`F.E.C. API disponível na porta ${port}`));
