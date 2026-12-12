/**
 * اختبار نظام المكتبات — نطاقات semver + توافق Baileys + السجل الخارجي.
 *
 * 🔴 [DEPS-SEMVER] هذا الاختبار يحمي عطلاً حقيقياً كان في الإنتاج:
 * كانت `packageProblem` تقارن `meta.version !== expected` حرفياً، بينما
 * package.json يعلن نطاقاً مثل `^7.2.1`. النتيجة: **كل تثبيت نظيف يفشل**،
 * ثم تُحذف Baileys وتُعاد المحاولة، ثم يفشل البوت بالكامل.
 * القياس الفعلي قبل الإصلاح: "تعذر تثبيت الحزم بعد محاولتين".
 */
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const {
  missingDeclaredPackages,
  checkBaileysCompat,
  writeDepsLog,
  readDepsLog,
} = await import('../../infrastructure/package-manager.mjs');

/** يبني مجلد مكتبات وهمياً بحزمة واحدة. */
function fixture(version, range, extra = {}) {
  const base = mkdtempSync(join(tmpdir(), 'pm-base-'));
  const ext = mkdtempSync(join(tmpdir(), 'pm-ext-'));
  const dir = join(ext, 'node_modules', '@whiskeysockets', 'baileys');
  mkdirSync(join(dir, 'lib', 'Defaults'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: '@whiskeysockets/baileys', version, main: 'lib/index.js',
    engines: extra.engines, type: extra.type, ...(extra.pkg || {}),
  }));
  writeFileSync(join(dir, 'lib', 'index.js'), '');
  writeFileSync(join(dir, 'lib', 'Defaults', 'index.js'), '');
  writeFileSync(join(base, 'package.json'), JSON.stringify({
    name: 'test-bot', dependencies: { '@whiskeysockets/baileys': range },
  }));
  return { base, ext, dir, cleanup: () => { rmSync(base, { recursive: true, force: true }); rmSync(ext, { recursive: true, force: true }); } };
}

test('semver: نطاق ^ يستدعي الإصدار المطابق (العطل الأصلي)', () => {
  const f = fixture('7.2.1', '^7.2.1');
  try {
    assert.deepStrictEqual(missingDeclaredPackages(f.base, f.ext), [],
      'الإصدار 7.2.1 يجب أن يطابق ^7.2.1 — هذا ما كان يفشل');
  } finally { f.cleanup(); }
});

test('semver: ^ يقبل minor أعلى ويرفض major أعلى', () => {
  const a = fixture('7.9.0', '^7.2.1');
  try { assert.deepStrictEqual(missingDeclaredPackages(a.base, a.ext), [], '^7.2.1 يشمل 7.9.0'); }
  finally { a.cleanup(); }

  const b = fixture('8.0.0', '^7.2.1');
  try {
    assert.strictEqual(missingDeclaredPackages(b.base, b.ext).length, 1, '^7.2.1 لا يشمل 8.0.0');
  } finally { b.cleanup(); }
});

test('semver: ~ يرفض minor أعلى', () => {
  const f = fixture('7.3.0', '~7.2.1');
  try { assert.strictEqual(missingDeclaredPackages(f.base, f.ext).length, 1, '~7.2.1 لا يشمل 7.3.0'); }
  finally { f.cleanup(); }
});

test('semver: الإصدار الأقل من الحد يُرفض', () => {
  const f = fixture('7.2.0', '^7.2.1');
  try { assert.strictEqual(missingDeclaredPackages(f.base, f.ext).length, 1); }
  finally { f.cleanup(); }
});

test('semver: مواصفات >= و wildcards', () => {
  for (const [v, r, shouldBeOk] of [
    ['21.0.0', '>=20.0.0', true],
    ['18.0.0', '>=20.0.0', false],
    ['7.9.9', '7', true],
    ['7.2.1', '7.2.x', true],
  ]) {
    const f = fixture(v, r);
    try {
      assert.strictEqual(missingDeclaredPackages(f.base, f.ext).length === 0, shouldBeOk, `${v} مقابل ${r}`);
    } finally { f.cleanup(); }
  }
});

test('semver: file: يُتجاوز الفحص', () => {
  const f = fixture('0.0.1-anything', 'file:../vendored/baileys');
  try { assert.deepStrictEqual(missingDeclaredPackages(f.base, f.ext), []); }
  finally { f.cleanup(); }
});

test('compat: يقرأ الإصدار ومدى Node ونوع الوحدة', () => {
  const f = fixture('7.2.1', '^7.2.1', { engines: { node: '>=20.0.0' }, type: 'module' });
  try {
    const c = checkBaileysCompat(f.ext);
    assert.strictEqual(c.ok, true);
    assert.strictEqual(c.version, '7.2.1');
    assert.strictEqual(c.nodeRange, '>=20.0.0');
    assert.deepStrictEqual(c.issues, []);
  } finally { f.cleanup(); }
});

test('compat: Node أقدم من المطلوب ⇒ issue صريحة', () => {
  const f = fixture('7.2.1', '^7.2.1', { engines: { node: '>=20.0.0' } });
  try {
    const c = checkBaileysCompat(f.ext, { nodeVersion: '18.20.0' });
    assert.strictEqual(c.ok, false);
    assert.match(c.issues[0], /أقدم من المطلوب/);
  } finally { f.cleanup(); }
});

test('compat: تثبيت مقطوع (ملف ناقص) يُكتشف', () => {
  const f = fixture('7.2.1', '^7.2.1');
  try {
    rmSync(join(f.dir, 'lib', 'Defaults', 'index.js'));
    const c = checkBaileysCompat(f.ext);
    assert.strictEqual(c.ok, false);
    assert.ok(c.issues.some((i) => i.includes('lib/Defaults/index.js')));
  } finally { f.cleanup(); }
});

test('compat: Baileys غير مثبّت', () => {
  const base = mkdtempSync(join(tmpdir(), 'pm-b-'));
  const ext = mkdtempSync(join(tmpdir(), 'pm-e-'));
  try {
    const c = checkBaileysCompat(ext);
    assert.strictEqual(c.ok, false);
    assert.match(c.issues[0], /غير مثبّت/);
  } finally { rmSync(base, { recursive: true, force: true }); rmSync(ext, { recursive: true, force: true }); }
});

test('سجل المكتبات: يُكتب ويُقرأ ولا ينمو بلا حد', () => {
  const base = mkdtempSync(join(tmpdir(), 'pm-b-'));
  const ext = mkdtempSync(join(tmpdir(), 'pm-e-'));
  try {
    for (let i = 0; i < 2100; i++) writeDepsLog(ext, { event: 'e', i });
    const raw = readFileSync(join(ext, 'deps-history.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.ok(raw.length <= 2001, `السجل يجب أن يُقصّ: ${raw.length}`);
    const last = readDepsLog(ext, 1)[0];
    assert.ok(last.at && last.pid, 'يجب أن يحمل الوقت وpid');
  } finally { rmSync(base, { recursive: true, force: true }); rmSync(ext, { recursive: true, force: true }); }
});

test('لا يحذف شجرة node_modules السليمة عند وجود حزمة تالفة واحدة', () => {
  const f = fixture('7.2.1', '^7.2.1');
  try {
    // نضيف حزمة أخرى سليمة + واحدة تالفة
    mkdirSync(join(f.ext, 'node_modules', 'pino'), { recursive: true });
    writeFileSync(join(f.ext, 'node_modules', 'pino', 'package.json'), JSON.stringify({ name: 'pino', version: '9.0.0', main: 'p.js' }));
    writeFileSync(join(f.ext, 'node_modules', 'pino', 'p.js'), '');
    writeFileSync(join(f.base, 'package.json'), JSON.stringify({
      name: 'test-bot', dependencies: { '@whiskeysockets/baileys': '^7.2.1', pino: '^9.0.0', broken: '^1.0.0' },
    }));
    const missing = missingDeclaredPackages(f.base, f.ext);
    assert.deepStrictEqual(missing, ['broken'], 'الحزم السليمة يجب ألا تُمسّ');
    assert.ok(existsSync(join(f.ext, 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'index.js')));
  } finally { f.cleanup(); }
});
