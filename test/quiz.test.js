import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { handleQuiz } from '../api/quiz.js';

const declaration = { text: '<b>Soru</b>?', options: ['A', 'B', 'C', 'D'], correct: 1 };
const questions = count => Array.from({ length: count }, () => structuredClone(declaration));
const draft = entries => ({ ownerName: 'Fatih', requestId: randomUUID(), questions: entries });

async function call(db, action, body = {}, cookie = '', overrides = {}) {
  const headers = {};
  let status;
  let data;
  await handleQuiz({
    method: 'POST',
    query: { action },
    body,
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'content-type': 'application/json', cookie, ...overrides },
  }, {
    setHeader(name, value) { headers[name] = value; },
    status(value) { status = value; return this; },
    json(value) { data = value; },
  }, db);
  return { status, data, headers, cookie: headers['Set-Cookie']?.split(';')[0] };
}

test('migration, guest ownership, private play and persistent scoring', async t => {
  const engine = await PGlite.create();
  t.after(() => engine.close());
  await engine.exec(await readFile(new URL('../migrations/001_quizzes.sql', import.meta.url), 'utf8'));
  const connection = () => ({
    query: (...args) => engine.query(...args).then(result => ({ ...result, rowCount: result.affectedRows })),
    async connect() { return { query: this.query, release() {} }; },
  });
  const first = connection();
  const second = connection();
  const session = await call(first, 'session');
  assert.match(session.headers['Set-Cookie'], /HttpOnly; SameSite=Strict/);
  const owner = session.cookie;
  const other = (await call(second, 'session')).cookie;
  assert.notEqual(owner, other);
  assert.equal((await call(first, 'create', draft(questions(5)), owner, { origin: 'https://example.org' })).status, 403);
  const tests = [];
  for (const count of [5, 10, 15, 20]) {
    const input = draft(questions(count));
    const { status, data } = await call(first, 'create', input, owner);
    assert.equal(status, 200);
    assert.equal(data.total, count);
    assert.match(data.share_token, /^[A-Za-z0-9_-]{43}$/);
    tests.push(data);
    assert.deepEqual((await call(second, 'create', input, owner)).data, data);
  }
  assert.equal(new Set(tests.map(quiz => quiz.share_token)).size, 4);
  const [quiz] = tests;
  assert.equal((await call(first, 'mine', {}, owner)).data.length, 4);
  assert.equal((await call(second, 'mine', {}, other)).data.length, 0);
  const opened = await call(second, 'play', { token: quiz.share_token });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.data.questions[0], { text: declaration.text, options: declaration.options });
  assert.equal((await call(second, 'play', { token: 'x'.repeat(43) })).status, 404);
  assert.equal((await call(second, 'results', { id: quiz.id, token: quiz.share_token })).status, 403);
  assert.equal((await call(second, 'results', { id: quiz.id }, other)).status, 404);
  assert.equal((await call(second, 'disable', { id: quiz.id }, other)).status, 404);
  const attempt = { token: quiz.share_token, playerName: ' Ayşe ', submissionId: randomUUID(), choices: [1, 1, 0, 2, 1] };
  for (const invalid of [{ ...attempt, correct: 5 }, { ...attempt, playerName: ' ' },
    { ...attempt, choices: [1, 1] }, { ...attempt, choices: [1, 1, 1, 1, 'foreign-id'] }]) {
    assert.equal((await call(second, 'submit', invalid)).status, 400);
  }
  const done = await call(second, 'submit', attempt);
  assert.equal(done.status, 200);
  assert.equal(done.data.player_name, 'Ayşe');
  assert.equal(done.data.correct, 3);
  assert.equal(done.data.percentage, 60);
  assert.deepEqual((await call(first, 'submit', attempt)).data, done.data);
  assert.equal((await call(first, 'results', { id: quiz.id }, owner)).data.count, 1);
  assert.equal((await call(first, 'disable', { id: quiz.id }, owner)).status, 200);
  assert.equal((await call(second, 'play', { token: quiz.share_token })).status, 404);
  assert.equal((await call(second, 'submit', { ...attempt, submissionId: randomUUID() })).status, 404);
  assert.equal((await call(first, 'results', { id: quiz.id }, owner)).data.count, 1);
  assert.equal((await call(first, 'create', draft(questions(5)), owner)).status, 429);
  assert.equal((await call(second, 'create', draft(questions(5)), owner)).status, 429);
  await engine.exec('CREATE ROLE guest; SET ROLE guest');
  await assert.rejects(engine.query('SELECT questions FROM friendverse.quizzes'), /permission denied/);
  await assert.rejects(engine.query('SELECT player_name FROM friendverse.results'), /permission denied/);
  await engine.exec('RESET ROLE');
});

test('rejects malformed drafts and gracefully reports missing database setup', async t => {
  const engine = await PGlite.create();
  t.after(() => engine.close());
  await engine.exec(await readFile(new URL('../migrations/001_quizzes.sql', import.meta.url), 'utf8'));
  const owner = (await call(engine, 'session')).cookie;
  for (const entries of [questions(4), [{ ...declaration, text: ' ' }, ...questions(4)],
    [{ ...declaration, options: ['A', '', 'C', 'D'] }, ...questions(4)],
    [{ ...declaration, correct: -1 }, ...questions(4)]]) {
    assert.equal((await call(engine, 'create', draft(entries), owner)).status, 400);
  }
  if (!process.env.DATABASE_URL) assert.equal((await call(undefined, 'session')).status, 503);
});
