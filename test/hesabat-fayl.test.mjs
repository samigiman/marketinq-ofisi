// Hesabat faylı işçinin qovluğunda qalır: simlink hədəfinə yazılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createComputers } from '../pc.mjs';

test('son.md simlinkdirsə hədəf toxunulmaz qalır, qovluq simlinki rədd olunur', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hesabat-'));
  const root = path.join(dir, 'pc');
  const outside = path.join(dir, 'kənar.txt');
  await writeFile(outside, 'toxunulmaz');
  const pc = createComputers({ team: [{ id: 'seo', engine: 'claude' }, { id: 'copy', engine: 'claude' }], projectRoot: dir, emit() {}, root });
  try {
    await pc.ensure('seo');
    const reportDir = path.join(root, 'seo', 'hesabat');
    await mkdir(reportDir, { recursive: true });
    await symlink(outside, path.join(reportDir, 'son.md'));
    await pc.saveReport('seo', 'real hesabat');
    assert.equal(await readFile(outside, 'utf8'), 'toxunulmaz');
    const link = await lstat(path.join(reportDir, 'son.md'));
    assert.equal(link.isSymbolicLink(), false);
    assert.equal(await readFile(path.join(reportDir, 'son.md'), 'utf8'), 'real hesabat');
    assert.equal(link.mode & 0o777, 0o600);

    await pc.ensure('copy');
    const leak = path.join(dir, 'kənar-qovluq');
    await mkdir(leak);
    await symlink(leak, path.join(root, 'copy', 'hesabat'));
    await assert.rejects(pc.saveReport('copy', 'çıxmasın'), /etibarlı deyil/);
    assert.equal(await readFile(outside, 'utf8'), 'toxunulmaz');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
