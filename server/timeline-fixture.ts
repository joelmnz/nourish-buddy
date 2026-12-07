import { Database } from 'bun:sqlite';
import { strict as assert } from 'node:assert';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { Hono } from 'hono';
import { runMigrations } from './db/migrate.ts';
import { issuesRoutes } from './routes/issues.ts';
import { authMiddleware } from './middleware/auth.ts';
import { csrfMiddleware, csrfProtection } from './middleware/csrf.ts';
import { createSession } from './services/session.ts';
import { summarizeWeekday } from '../shared/timeline-patterns.ts';

const path = process.env.DATABASE_PATH;
assert.ok(path);
assert.ok(resolve(dirname(dirname(path))) === resolve(tmpdir()) && basename(dirname(path)).startsWith('nourish-timeline-') && basename(path) === 'test.sqlite');
const original = new Database(path);
original.run("CREATE TABLE issues (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, title TEXT NOT NULL, severity INTEGER NOT NULL CHECK(severity BETWEEN 0 AND 5), description TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
original.run("CREATE INDEX idx_issues_date ON issues(date DESC)");
original.run("INSERT INTO issues VALUES (17,'2024-01-01','Legacy zero',0,'zero note','created1','updated1'), (23,'2024-01-02','Legacy high',5,'high note','created2','updated2'), (90,'2024-01-03','Deleted',1,NULL,'c','u')");
original.run('DELETE FROM issues WHERE id = 90');
original.run("CREATE TABLE weights (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL UNIQUE, kg REAL NOT NULL, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)");
original.run("INSERT INTO weights VALUES (7,'2024-01-01',70,'keep','c','u')");
original.close();
for (let i = 0; i < 2; i++) {
  await runMigrations();
  const db: Database = new Database(path);
  assert.deepEqual(db.query('SELECT * FROM issues ORDER BY id').all(), [
    { id: 17, date: '2024-01-01', title: 'Legacy zero', severity: 0, event_type: 'legacy', description: 'zero note', created_at: 'created1', updated_at: 'updated1' },
    { id: 23, date: '2024-01-02', title: 'Legacy high', severity: 5, event_type: 'legacy', description: 'high note', created_at: 'created2', updated_at: 'updated2' },
  ]);
  assert.deepEqual(db.query('SELECT * FROM weights').get(), { id: 7, date: '2024-01-01', kg: 70, notes: 'keep', created_at: 'c', updated_at: 'u' });
  assert.ok(db.query("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_issues_date'").get());
  assert.equal((db.query("SELECT seq FROM sqlite_sequence WHERE name='issues'").get() as { seq: number }).seq, 90);
  db.close();
}
const app = new Hono();
app.use('*', csrfMiddleware, csrfProtection, authMiddleware);
app.route('/api/issues', issuesRoutes);
const session = await createSession(null, null);
const headers = { cookie: `session=${session.token}; csrf-token=test-token`, 'x-csrf-token': 'test-token', 'content-type': 'application/json' };
const request = (url: string, method = 'GET', body?: unknown) => app.request(`/api/issues${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
assert.equal((await app.request('/api/issues')).status, 401);
assert.equal((await app.request('/api/issues', { method: 'POST', headers: { ...headers, 'x-csrf-token': 'wrong' }, body: '{}' })).status, 403);
const search = await (await request('?search=zero%20note')).json() as { issues: Array<{ id: number }> };
assert.equal(search.issues[0]?.id, 17);
assert.equal((await request('', 'POST', { title: 'Invalid', date: '2024-02-30' })).status, 400);
assert.equal((await request('/17', 'PUT', { date: '2023-02-29' })).status, 400);
assert.equal((await request('', 'POST', { title: 'Leap day', date: '2024-02-29' })).status, 201);
assert.equal((await request('/17', 'PUT', { title: 'Edited', event_type: 'legacy' })).status, 200);
let legacy = await (await request('/17')).json() as { title: string; severity: number | null; event_type: string };
assert.equal(legacy.title, 'Edited'); assert.equal(legacy.severity, 0); assert.equal(legacy.event_type, 'legacy');
assert.equal((await request('/17', 'PUT', { severity: null })).status, 200);
legacy = await (await request('/17')).json() as typeof legacy; assert.equal(legacy.severity, null);
assert.equal((await request('/17', 'PUT', { severity: 0 })).status, 200);
assert.equal((await request('/9999', 'PUT', { event_type: 'legacy' })).status, 404);
assert.equal((await request('', 'POST', { title: 'Forbidden legacy', date: '2024-01-08', event_type: 'legacy' })).status, 400);
const created = await (await request('', 'POST', { title: 'Separate', date: '2024-01-08', event_type: 'win', severity: 0 })).json() as { issue: { id: number } };
const separateUrl = `/${created.issue.id}`;
const before = await (await request(separateUrl)).json();
const rejected = await request(separateUrl, 'PUT', { event_type: 'legacy', title: 'Must not change' });
assert.equal(rejected.status, 400);
assert.match((await rejected.json() as { error: string }).error, /legacy/i);
assert.deepEqual(await (await request(separateUrl)).json(), before);
assert.equal((await request(separateUrl, 'PUT', { event_type: 'observation' })).status, 200);
let separate = await (await request(separateUrl)).json() as { event_type: string | null; severity: number | null };
assert.equal(separate.event_type, 'observation'); assert.equal(separate.severity, 0);
assert.equal((await request(separateUrl, 'PUT', { event_type: null, severity: null })).status, 200);
separate = await (await request(separateUrl)).json() as typeof separate;
assert.equal(separate.event_type, null); assert.equal(separate.severity, null);
assert.equal((await request('/23', 'PUT', { event_type: 'win' })).status, 200);
assert.equal((await (await request('/23')).json() as { event_type: string }).event_type, 'win');
assert.equal((await request('/23', 'PUT', { event_type: null })).status, 200);
assert.equal((await (await request('/23')).json() as { event_type: string | null }).event_type, null);
for (const [title, date, event_type, severity] of [
  ['Appointment', '2024-01-08', 'appointment', null], ['Win', '2024-01-08', 'win', null],
  ['Intense', '2024-01-08', 'hard_moment', 5], ['Mild one', '2024-01-09', 'hard_moment', 1],
  ['Mild two', '2024-01-16', 'hard_moment', 1], ['Unscored', '2024-01-16', 'hard_moment', null],
  ['Zero', '2024-01-16', 'hard_moment', 0], ['Outside', '2024-01-23', 'hard_moment', 5],
] as const) {
  const response = await request('', 'POST', { title, date, event_type, severity });
  assert.equal(response.status, 201);
  const result = await response.json() as { issue: { id: number; severity: number | null; event_type: string } };
  assert.ok(result.issue.id > 90); assert.equal(result.issue.severity, severity); assert.equal(result.issue.event_type, event_type);
  const read = await (await request(`/${result.issue.id}`)).json() as typeof result.issue;
  assert.equal(read.severity, severity); assert.equal(read.event_type, event_type);
}
assert.equal((await request('/patterns?from=2024-02-01&to=2024-01-01')).status, 400);
const historic = await (await request('/patterns?from=2024-01-01&to=2024-01-02')).json() as { records: Array<{ id: number }> };
assert.deepEqual(historic.records.map(r => r.id), [17]);
const pattern = await (await request('/patterns?from=2024-01-08&to=2024-01-16')).json() as { records: Array<{ title: string; date: string; severity: number | null }> };
assert.equal(pattern.records.length, 5);
assert.ok(!pattern.records.some(r => r.title === 'Forbidden legacy' || r.title === 'Must not change' || r.title === 'Separate'));
const monday = summarizeWeekday(pattern.records, 1); const tuesday = summarizeWeekday(pattern.records, 2);
assert.equal(monday.count, 1); assert.equal(monday.mean, 5);
assert.equal(tuesday.count, 4); assert.equal(tuesday.scored, 3); assert.equal(tuesday.mean, 2 / 3);
assert.deepEqual(tuesday.matches.map(r => r.title).sort(), ['Mild one', 'Mild two', 'Unscored', 'Zero']);

// Range is authenticated, inclusive, bounded, complete, and independent of History pagination.
assert.equal((await app.request('/api/issues/range?from=2024-01-01&to=2024-01-30')).status, 401);
for (const query of ['from=2024-01-01&to=2024-01-31', 'from=2024-02-30&to=2024-03-01', 'from=2024-01-02&to=2024-01-01', 'to=2024-01-01']) {
  assert.equal((await request(`/range?${query}`)).status, 400);
}
for (let i = 0; i < 12; i++) assert.equal((await request('', 'POST', { title: `Dense ${i}`, date: '2024-01-16', event_type: 'observation' })).status, 201);
const range = await (await request('/range?from=2024-01-01&to=2024-01-16')).json() as { records: Array<{ id: number; date: string; title: string; event_type: string | null; severity: number | null }> };
assert.ok(range.records.length > 10);
assert.ok(range.records.some(r => r.id === 17 && r.event_type === 'legacy' && r.severity === 0));
assert.ok(range.records.some(r => r.date === '2024-01-16' && r.title === 'Unscored' && r.severity === null));
assert.ok(range.records.some(r => r.title === 'Zero' && r.severity === 0));
for (const type of ['legacy', 'hard_moment', 'appointment', 'win', 'observation', null]) assert.ok(range.records.some(r => r.event_type === type));
assert.ok(!range.records.some(r => r.title === 'Outside'));
assert.equal(range.records.filter(r => r.title.startsWith('Dense ')).length, 12);
assert.equal((await request('/range?from=2024-01-01&to=2024-01-30')).status, 200);
