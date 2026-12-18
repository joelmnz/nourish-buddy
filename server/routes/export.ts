import { Hono } from 'hono';
import { getDb } from '../db/index.ts';
import { issues, mealLogs, weights } from '../db/schema.ts';
import { requireAuth } from '../middleware/auth.ts';
import { desc } from 'drizzle-orm';
import { getLocalDateString } from '../utils/date-utils.ts';

type Variables = {
  auth: { authenticated: boolean };
  csrfToken: string;
};

export const exportRoutes = new Hono<{ Variables: Variables }>();

exportRoutes.use('*', requireAuth);

exportRoutes.get('/issues.jsonl', async (c) => {
  const db = await getDb();
  const records = await db.select({
    id: issues.id,
    date: issues.date,
    title: issues.title,
    severity: issues.severity,
    eventType: issues.eventType,
    description: issues.description,
    createdAt: issues.createdAt,
    updatedAt: issues.updatedAt,
  }).from(issues).orderBy(desc(issues.date), desc(issues.id));

  c.header('Content-Type', 'application/x-ndjson; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="nourish-buddy-issues-${getLocalDateString()}.jsonl"`);
  c.header('Cache-Control', 'no-store');
  return c.body(records.length ? records.map((record) => JSON.stringify(record)).join('\n') + '\n' : '');
});

exportRoutes.get('/meals.csv', async (c) => {
  const db = await getDb();

  const logs = await db
    .select({
      id: mealLogs.id,
      date: mealLogs.date,
      slotKey: mealLogs.slotKey,
      size: mealLogs.size,
      completed: mealLogs.completed,
      notes: mealLogs.notes,
      scheduledTimeAtLog: mealLogs.scheduledTimeAtLog,
      createdAt: mealLogs.createdAt,
    })
    .from(mealLogs)
    .orderBy(desc(mealLogs.date), mealLogs.scheduledTimeAtLog);

  const headers = [
    'id',
    'date',
    'slot_key',
    'size',
    'completed',
    'notes',
    'scheduled_time_at_log',
    'created_at'
  ];

  const rows = logs.map((log) => [
    log.id.toString(),
    log.date,
    log.slotKey,
    log.size.toString(),
    log.completed ? 'true' : 'false',
    log.notes ? `"${log.notes.replace(/"/g, '""')}"` : '',
    log.scheduledTimeAtLog,
    log.createdAt,
  ]);

  const csv = [
    headers.join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\n');

  c.header('Content-Type', 'text/csv');
  c.header('Content-Disposition', `attachment; filename="nourish-buddy-meals-${getLocalDateString()}.csv"`);

  return c.body(csv);
});

exportRoutes.get('/weights.csv', async (c) => {
  const db = await getDb();

  const allWeights = await db
    .select({
      id: weights.id,
      date: weights.date,
      kg: weights.kg,
      createdAt: weights.createdAt,
    })
    .from(weights)
    .orderBy(desc(weights.date));

  const headers = ['id', 'date', 'kg', 'created_at'];

  const rows = allWeights.map((w) => [
    w.id.toString(),
    w.date,
    w.kg.toString(),
    w.createdAt,
  ]);

  const csv = [
    headers.join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\n');

  c.header('Content-Type', 'text/csv');
  c.header('Content-Disposition', `attachment; filename="nourish-buddy-weights-${getLocalDateString()}.csv"`);

  return c.body(csv);
});
