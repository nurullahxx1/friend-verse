import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import pg from 'pg';
import { cleanText, keys, publicQuiz, readQuestions, score, token, uuid } from '../server/quiz-rules.js';

const limits = { session: 30, create: 10, play: 120, submit: 40, mine: 80, results: 80, disable: 30 };
const randomToken = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const missing = 'Bu bağlantı geçersiz veya artık aktif değil.';
let pool;

function productionDatabase() {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 2,
      connectionTimeoutMillis: 5000,
      query_timeout: 5000,
    });
    pool.on('error', () => console.error('Idle database connection closed unexpectedly.'));
  }
  return pool;
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function ownerFrom(req, cookie) {
  const value = (req.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1);
  return token(value) ? value : null;
}

function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    fail(415, 'İstek biçimi geçersiz.');
  }
  if (Number(req.headers['content-length']) > 65536) fail(413, 'İstek çok büyük.');
  try {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (!raw || Buffer.byteLength(raw) > 65536) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function limit(db, action, req, owner) {
  const remote = process.env.VERCEL ? req.headers['x-forwarded-for'] : req.socket?.remoteAddress;
  const ip = typeof remote === 'string' && isIP(remote.trim()) ? remote.trim() : 'unknown';
  const limiters = [[ip, limits[action]]];
  if (owner && action === 'create') limiters.push(['owner:' + owner, 8]);
  for (const [actor, max] of limiters) {
    const { rows: [row] } = await db.query(
      `INSERT INTO friendverse.rate_limits AS r (bucket, window_start, hits)
       VALUES ($1, date_trunc('hour', now()), 1)
       ON CONFLICT (bucket, window_start) DO UPDATE SET hits = r.hits + 1
       WHERE r.hits < $2 RETURNING hits`, [hash(action + ':' + actor), max]);
    if (!row) fail(429, 'Çok fazla deneme yaptın. Biraz sonra tekrar dene.');
  }
}

const cardFields = 'id, owner_name, share_token, active, created_at, jsonb_array_length(questions) AS total';
const resultFields = 'player_name, correct, total, percentage, completed_at';

async function registerGuest(db, body, credential) {
  const hasName = keys(body, ['displayName']);
  const name = hasName ? cleanText(body.displayName, 24) : null;
  if ((!hasName && !keys(body, [])) || (hasName && body.displayName !== null && !name)) {
    fail(400, 'Görünen adını kontrol et.');
  }
  const guest = credential || randomToken();
  await db.query(
    `INSERT INTO friendverse.guests AS g (owner_hash, display_name)
     VALUES ($1, $2)
     ON CONFLICT (owner_hash) DO UPDATE SET display_name = EXCLUDED.display_name
     WHERE $3 AND g.display_name IS DISTINCT FROM EXCLUDED.display_name`,
    [hash(guest), name, hasName]);
  return guest;
}

async function create(db, owner, body) {
  const questions = readQuestions(body?.questions);
  const name = cleanText(body?.ownerName, 24);
  if (!keys(body, ['requestId', 'ownerName', 'questions']) || !uuid(body.requestId) || !name || !questions) {
    fail(400, 'Soru, seçenek ve doğru cevapları kontrol et.');
  }
  const { rows: [row] } = await db.query(
    `INSERT INTO friendverse.quizzes AS q (id, owner_hash, request_id, share_token, owner_name, questions)
     SELECT $1::uuid, $2, $3::uuid, $4, $5, $6::jsonb WHERE EXISTS
       (SELECT 1 FROM friendverse.guests WHERE owner_hash=$2)
     ON CONFLICT (owner_hash, request_id) DO UPDATE SET request_id = q.request_id
     RETURNING ${cardFields}`, [randomUUID(), owner, body.requestId, randomToken(), name, JSON.stringify(questions)]);
  if (!row) fail(403, 'Misafir oturumun doğrulanamadı. Tekrar dene.');
  return row;
}

async function submit(db, body) {
  const name = cleanText(body?.playerName, 24);
  if (!keys(body, ['token', 'submissionId', 'playerName', 'choices']) || !token(body.token) || !name || !uuid(body.submissionId)) {
    fail(400, 'Adını ve cevaplarını kontrol et.');
  }
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows: [quiz] } = await client.query(
      'SELECT id, active, questions, owner_name FROM friendverse.quizzes WHERE share_token=$1 FOR SHARE', [body.token]);
    if (!quiz) fail(404, missing);
    const correct = score(quiz.questions, body.choices);
    if (correct === null) fail(400, 'Her soru için geçerli bir cevap seç.');
    const { rows: [existing] } = await client.query(
      `SELECT ${resultFields} FROM friendverse.results WHERE quiz_id=$1 AND submission_id=$2`, [quiz.id, body.submissionId]);
    if (!existing && !quiz.active) fail(404, missing);
    const result = existing || (await client.query(
      `INSERT INTO friendverse.results AS r (quiz_id, submission_id, player_name, correct, total)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (quiz_id, submission_id) DO UPDATE SET submission_id=r.submission_id
       RETURNING ${resultFields}`, [quiz.id, body.submissionId, name, correct, quiz.questions.length])).rows[0];
    await client.query('COMMIT');
    return { ...result, owner_name: quiz.owner_name };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function run(db, action, req, res, body, credential, cookie, secure) {
  const owner = credential ? hash(credential) : null;
  await limit(db, action, req, owner);
  switch (action) {
    case 'session': {
      const guest = await registerGuest(db, body, credential);
      if (!credential) res.setHeader('Set-Cookie', `${cookie}=${guest}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${secure ? '; Secure' : ''}`);
      return {};
    }
    case 'play': {
      if (!keys(body, ['token']) || !token(body.token)) fail(404, missing);
      const { rows: [row] } = await db.query(
        'SELECT owner_name, questions FROM friendverse.quizzes WHERE share_token=$1 AND active', [body.token]);
      if (!row) fail(404, missing);
      return publicQuiz(row);
    }
    case 'submit':
      return submit(db, body);
  }
  if (!owner) fail(403, 'Bu tarayıcıda test sahibi erişimi bulunamadı.');
  if (action === 'create') return create(db, owner, body);
  if (action === 'mine') {
    return (await db.query(
      `SELECT ${cardFields},
         (SELECT count(*)::integer FROM friendverse.results WHERE quiz_id=q.id) AS completed_count
       FROM friendverse.quizzes q WHERE owner_hash=$1 ORDER BY created_at DESC, id DESC`, [owner])).rows;
  }
  if (!uuid(body?.id)) fail(404, 'Bu teste erişilemiyor.');
  if (action === 'disable') {
    const { rowCount } = await db.query('UPDATE friendverse.quizzes SET active=false WHERE id=$1 AND owner_hash=$2', [body.id, owner]);
    if (!rowCount) fail(404, 'Bu teste erişilemiyor.');
    return {};
  }
  const { rows: [quiz] } = await db.query(`SELECT ${cardFields} FROM friendverse.quizzes WHERE id=$1 AND owner_hash=$2`, [body.id, owner]);
  if (!quiz) fail(404, 'Bu teste erişilemiyor.');
  const page = body.page ?? 0;
  if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) fail(400, 'Sonuç sayfası geçersiz.');
  const { rows } = await db.query(
    `SELECT ${resultFields} FROM friendverse.results WHERE quiz_id=$1 ORDER BY completed_at DESC, submission_id DESC LIMIT 26 OFFSET $2`, [quiz.id, page * 25]);
  const { rows: [count] } = await db.query('SELECT count(*)::integer AS total FROM friendverse.results WHERE quiz_id=$1', [quiz.id]);
  return { quiz, results: rows.slice(0, 25), more: rows.length > 25, count: count.total };
}

export async function handleQuiz(req, res, database) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const action = req.query?.action;
    if (req.method !== 'POST' || typeof action !== 'string' || !Object.hasOwn(limits, action)) {
      fail(405, 'Bu işlem kullanılamıyor.');
    }
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '') && !process.env.VERCEL;
    const origin = `${local ? 'http' : 'https'}://${req.headers.host}`;
    if (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Bu istek kabul edilmedi.');
    const body = readBody(req);
    if (!body) fail(400, 'İstek verileri geçersiz.');
    if (!database && !process.env.DATABASE_URL) fail(503, 'Test servisi henüz veri tabanına bağlanmadı.');
    const db = database ?? productionDatabase();
    const cookie = local ? 'fv-owner-local' : '__Host-fv-owner';
    res.status(200).json(await run(db, action, req, res, body, ownerFrom(req, cookie), cookie, !local));
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 503;
    if (status === 429) res.setHeader('Retry-After', '3600');
    res.status(status).json({ error: error.status === status ? error.message : 'Test servisine şu anda ulaşılamıyor. Biraz sonra tekrar dene.' });
  }
}

export default function handler(req, res) {
  return handleQuiz(req, res);
}
