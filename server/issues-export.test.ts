import { test, expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('authenticated issue history JSONL export', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nourish-export-'));
  try {
    const proc = Bun.spawn([process.execPath, '--no-env-file', 'run', 'server/issues-export-fixture.ts'], {
      env: { PATH: process.env.PATH, TMPDIR: tmpdir(), TMP: tmpdir(), TEMP: tmpdir(), DATABASE_PATH: join(dir, 'test.sqlite'), ADMIN_USERNAME: 'test', ADMIN_PASSWORD: 'test-password', SESSION_SECRET: 'test-session-secret-at-least-32-characters', ALLOWED_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test', API_TOKEN: 'test-api-token' }, stdout: 'pipe', stderr: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    if (code !== 0) throw new Error(`Export fixture failed (${code}): ${JSON.stringify({ stdout, stderr })}`);
    expect(code).toBe(0);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 20000);
