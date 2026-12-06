import { test, expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('timeline migration and API', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nourish-timeline-'));
  try {
    const proc = Bun.spawn([process.execPath, '--no-env-file', 'run', 'server/timeline-fixture.ts'], {
      env: { PATH: process.env.PATH, TMPDIR: tmpdir(), TMP: tmpdir(), TEMP: tmpdir(), DATABASE_PATH: join(dir, 'test.sqlite'), ADMIN_USERNAME: 'test', ADMIN_PASSWORD: 'test-password', SESSION_SECRET: 'test-session-secret-at-least-32-characters', ALLOWED_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test' }, stdout: 'pipe', stderr: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    if (code !== 0) throw new Error(`Timeline fixture failed (${code}): ${JSON.stringify({ stdout, stderr })}`);
    expect(code).toBe(0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
