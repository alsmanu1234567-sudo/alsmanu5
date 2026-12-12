/** Install and repair the bot's dependencies in the dedicated external directory. */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { ok, wrn, section } from '../core/logger.mjs';

// Search is bundled into dist/index.mjs; do not fetch a duplicate npm copy.
const OMITTED_EXTERNAL_PACKAGES = new Set(['yt-search']);
const VALID_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

export function createExternalInstallManifest(manifest) {
  const result = {...manifest, dependencies:{...(manifest.dependencies ?? {})}, optionalDependencies:{...(manifest.optionalDependencies ?? {})}};
  for (const name of OMITTED_EXTERNAL_PACKAGES) { delete result.dependencies[name]; delete result.optionalDependencies[name]; }
  return result;
}
function readManifest(baseDir) { return JSON.parse(readFileSync(join(baseDir, 'package.json'), 'utf8')); }
function syncExternalManifest(baseDir, externalDir) {
  mkdirSync(externalDir, {recursive:true});
  const manifest=readManifest(baseDir), destination=join(externalDir,'package.json');
  if (existsSync(destination)) {
    const existing=JSON.parse(readFileSync(destination,'utf8'));
    if (existing.name !== manifest.name) throw new Error(`مجلد المكتبات الخارجي مستخدم لمشروع آخر (${existing.name ?? 'بدون اسم'}). اختر مجلداً مخصصاً للبوت.`);
  }
  const externalManifest=createExternalInstallManifest(manifest);
  // The install runs from the persistent sibling directory, not from the
  // downloaded project. Rebase vendored `file:` packages so npm can still
  // resolve them after the host gives the project a different folder name.
  for (const section of ['dependencies','optionalDependencies']) {
    for (const [name, spec] of Object.entries(externalManifest[section] ?? {})) {
      if (typeof spec === 'string' && spec.startsWith('file:')) {
        externalManifest[section][name]=`file:${resolve(baseDir,spec.slice(5))}`;
      }
    }
  }
  writeFileSync(destination, JSON.stringify(externalManifest,null,2)+'\n',{mode:0o600});
}

/** يحلّل إصداراً إلى [major, minor, patch, prerelease]. */
function parseVer(v) {
  const m = String(v ?? "").trim().replace(/^v/, "").match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] || null };
}

/** يقارن إصدارين: -1 / 0 / 1. */
function cmpVer(a, b) {
  for (const k of ["major", "minor", "patch"]) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (a.pre === b.pre) return 0;
  if (!a.pre) return 1;      // الإصدار النهائي أعلى من prerelease
  if (!b.pre) return -1;
  return String(a.pre) < String(b.pre) ? -1 : 1;
}

/**
 * هل يطابق `version` النطاق `range`؟
 * يدعم: exact · ^ · ~ · >= · > · <= · < · = · * · x · || · والمسافات (AND).
 * لا يعتمد على semver npm — صفر تبعيات إضافية كما هو مطلوب.
 */
function satisfies(version, range) {
  const v = parseVer(version);
  if (!v) return false;
  const r = String(range ?? "").trim();
  if (!r || r === "*" || r === "x" || r === "latest") return true;

  return r.split("||").some((alt) => {
    const parts = alt.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return true;
    return parts.every((p) => {
      // ^1.2.3 — لا يقل عن، ولا يبلغ major التالي
      let m = p.match(/^\^(\S+)$/);
      if (m) {
        const lo = parseVer(m[1].split("-")[0] === m[1] ? m[1] : m[1]);
        if (!lo) return false;
        const min = parseVer(m[1]);
        if (cmpVer(v, min) < 0) return false;
        if (lo.major > 0) return v.major === lo.major;
        if (lo.minor > 0) return v.major === 0 && v.minor === lo.minor;
        return v.major === 0 && v.minor === 0 && v.patch === lo.patch;
      }
      // ~1.2.3 — يُسمح بتغيير patch فقط
      m = p.match(/^~>?\s*(\S+)$/);
      if (m) {
        const min = parseVer(m[1]);
        if (!min) return false;
        if (cmpVer(v, min) < 0) return false;
        return v.major === min.major && v.minor === min.minor;
      }
      // >= > <= <  =
      m = p.match(/^(>=|<=|>|<|=)\s*(\S+)$/);
      if (m) {
        const t = parseVer(m[2]);
        if (!t) return false;
        const c = cmpVer(v, t);
        return m[1] === ">=" ? c >= 0 : m[1] === ">" ? c > 0 : m[1] === "<=" ? c <= 0 : m[1] === "<" ? c < 0 : c === 0;
      }
      // 7 / 7.x / 7.2.x — wildcards
      if (/^[\d]+(?:\.(?:x|\*|\d+)){0,2}$/.test(p) || /^v?[\d]+$/.test(p)) {
        const nums = p.replace(/^v/, "").split(".");
        const want = [nums[0], nums[1], nums[2]];
        const got = [v.major, v.minor, v.patch];
        for (let i = 0; i < 3; i++) {
          if (want[i] === undefined) return true;
          if (want[i] === "x" || want[i] === "*") return true;
          if (+want[i] !== got[i]) return false;
        }
        return true;
      }
      // مطابقة تامة
      const e = parseVer(p);
      return e ? cmpVer(v, e) === 0 : false;
    });
  });
}

/**
 * فحص توافق Baileys مع بيئة التشغيل — كان مفقوداً تماماً.
 * يُشغَّل قبل/بعد التثبيت ويُسجّل سبباً صريحاً عند عدم التوافق.
 */
export function checkBaileysCompat(externalDir, { nodeVersion = process.versions.node } = {}) {
  const issues = [];
  const dir = join(externalDir, 'node_modules', '@whiskeysockets', 'baileys');
  const pkgFile = join(dir, 'package.json');
  if (!existsSync(pkgFile)) return { ok: false, version: null, issues: ['Baileys غير مثبّت'] };
  let meta;
  try { meta = JSON.parse(readFileSync(pkgFile, 'utf8')); }
  catch { return { ok: false, version: null, issues: ['package.json تالف'] }; }

  // ① توافق Node
  const want = meta.engines?.node;
  if (want) {
    const cleaned = String(want).replace(/^[>=\s]+/, '');   // ">=20.0.0" ⇒ "20.0.0"
    const nodeVer = parseVer(nodeVersion);
    const minVer = parseVer(cleaned);
    if (nodeVer && minVer && cmpVer(nodeVer, minVer) < 0) {
      issues.push(`Node ${nodeVersion} أقدم من المطلوب ${want}`);
    }
  }

  // ② وجود ملفات أساسية (تثبيت مقطوع)
  for (const f of ['lib/index.js', 'lib/Defaults/index.js']) {
    if (!existsSync(join(dir, f))) issues.push(`ملف ناقص: ${f}`);
  }

  // ③ نوع الوحدة (ESM/CJS) — البوت يستوردها ديناميكياً
  const type = meta.type || 'commonjs';
  let entryKind = 'unknown';
  if (meta.exports) {
    const dot = typeof meta.exports === 'object' ? meta.exports['.'] : null;
    const imp = dot?.import || dot?.default || dot;
    entryKind = typeof imp === 'string' ? (imp.endsWith('.mjs') ? 'esm' : 'cjs') : 'unknown';
  } else if (typeof meta.main === 'string') {
    entryKind = meta.main.endsWith('.mjs') ? 'esm' : 'cjs';
  }
  const compatible = type === 'module' ? entryKind !== 'cjs' || true : true;

  return {
    ok: issues.length === 0,
    version: meta.version ?? null,
    type,
    entryKind,
    nodeRange: want ?? null,
    issues,
    compatible,
  };
}

/**
 * سجل التحديثات — كاش خارجي كما هو مطلوب (لا داخل المشروع).
 * يُسجّل كل محاولة تثبيت/إصلاح بنتيجة صريحة، ويُحدّث سقفه تلقائياً.
 */
export function writeDepsLog(externalDir, entry) {
  try {
    const file = join(externalDir, 'deps-history.jsonl');
    const line = JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...entry });
    appendFileSync(file, line + '\n', { mode: 0o600 });
    // نُبقي آخر 2000 سطر فقط — لا نموًّا لا نهائياً
    try {
      const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
      if (lines.length > 2000) {
        writeFileSync(file, lines.slice(-1500).join('\n') + '\n', { mode: 0o600 });
      }
    } catch { }
    return true;
  } catch { return false; }
}

/** يقرأ آخر N سطر من سجل المكتبات. */
export function readDepsLog(externalDir, n = 20) {
  try {
    const file = join(externalDir, 'deps-history.jsonl');
    if (!existsSync(file)) return [];
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-n).map((l) => {
      try { return JSON.parse(l); } catch { return { raw: l }; }
    });
  } catch { return []; }
}

function packagePath(root, name) {
  if (!VALID_NAME.test(name)) throw new Error(`اسم حزمة غير صالح: ${name}`);
  return join(root, ...name.split('/'));
}
function packageProblem(root, name, expected) {
  const dir=packagePath(root,name);
  let meta;
  try { meta=JSON.parse(readFileSync(join(dir,'package.json'),'utf8')); }
  catch { return 'مجلد أو package.json ناقص أو تالف'; }
  if (meta.name !== name || typeof meta.version !== 'string' || !meta.version.trim()) return 'بيانات الحزمة غير صالحة';
  // 🔴 [DEPS-SEMVER v8.99.2] عطل حقيقي: كانت المقارنة حرفية (`meta.version !== expected`)،
  // بينما package.json يعلن نطاقاً مثل `^7.2.1`. النتيجة: التحقق يفشل **دائماً**
  // في الإنتاج ⇒ حذف Baileys وإعادة تثبيت لا نهائية (محاولتان ثم فشل كامل).
  // القياس: تثبيت نظيف حقيقي ⇒ "تعذر تثبيت الحزم بعد محاولتين".
  // الإصلاح: مطابقة نطاق semver فعلياً (^، ~، >=، <=، النطاق، x/*، البادئة v).
  if (expected && !String(expected).startsWith('file:') && !satisfies(meta.version, expected)) {
    return `الإصدار ${meta.version} لا يطابق ${expected}`;
  }
  // Check concrete package-root exports too; a folder and package.json alone do not
  // prove that an interrupted extraction contains the exported entry point.
  const rootExport = meta.exports && (typeof meta.exports === 'string' || Array.isArray(meta.exports) ? meta.exports : (meta.exports['.'] ?? (Object.keys(meta.exports).some(k=>k.startsWith('.')) ? null : meta.exports)));
  function exportPaths(value) {
    if (typeof value === 'string') return value.startsWith('./') && !value.includes('*') ? [value] : [];
    if (!value || typeof value !== 'object') return [];
    return Object.values(value).flatMap(exportPaths);
  }
  const exports = exportPaths(rootExport);
  if (exports.length && !exports.some(entry=>{
    const file=resolve(dir,entry), rel=relative(dir,file);
    return rel !== '..' && !rel.startsWith('..'+sep) && existsSync(file);
  })) return 'ملفات التصدير الرئيسية ناقصة';
  // A declared main that does not exist is a common sign of an interrupted install.
  // Packages with an exports map may intentionally have a legacy main, so avoid false positives.
  if (!meta.exports && typeof meta.main === 'string' && meta.main && !isAbsolute(meta.main)) {
    const main=resolve(dir,meta.main), rel=relative(dir,main);
    if (rel === '..' || rel.startsWith('..'+sep)) return 'مسار الحزمة غير صالح';
    if (![main,main+'.js',main+'.json',main+'.node',join(main,'index.js'),join(main,'index.json')].some(existsSync)) return 'ملف الدخول الرئيسي ناقص';
  }
  return null;
}
export function declaredPackageProblems(baseDir, externalDir) {
  const manifest=readManifest(baseDir), root=join(externalDir,'node_modules');
  return Object.entries(manifest.dependencies ?? {}).filter(([name])=>!OMITTED_EXTERNAL_PACKAGES.has(name)).flatMap(([name, version])=>{
    const reason=packageProblem(root,name,version); return reason ? [{name,reason}] : [];
  });
}
export function missingDeclaredPackages(baseDir, externalDir) {
  return declaredPackageProblems(baseDir,externalDir).map(p=>p.name);
}
function removeDamagedPackage(root,name) {
  const target=packagePath(root,name);
  // Never traverse a symlinked scope directory into some other location.
  if (name.startsWith('@')) {
    const scope=join(root,name.split('/')[0]);
    try { if (lstatSync(scope).isSymbolicLink()) throw new Error(`رُفض إصلاح ${name}: مجلد النطاق رابط رمزي`); }
    catch(error) { if (error.code !== 'ENOENT') throw error; }
  }
  rmSync(target,{recursive:true,force:true});
}
function failurePackage(output, root) {
  for (const line of String(output||'').split(/\r?\n/)) {
    const match=line.match(/(?:npm\s+(?:ERR!|error)\s+path\s+)(.+?)\s*$/i);
    if (!match) continue;
    const rel=relative(resolve(root),resolve(match[1]));
    if (!rel || rel==='..' || rel.startsWith('..'+sep) || isAbsolute(rel)) continue;
    const parts=rel.split(sep), name=parts[0]?.startsWith('@') ? parts.slice(0,2).join('/') : parts[0];
    if (VALID_NAME.test(name)) return name;
  }
  return null;
}
function runNpm(externalDir) {
  return spawnSync(process.platform==='win32'?'npm.cmd':'npm', ['install','--no-package-lock','--no-audit','--no-fund','--prefer-online'], {
    cwd:externalDir, encoding:'utf8', timeout:600_000, maxBuffer:8*1024*1024,
  });
}
/** Repair interrupted installs, retrying once; never remove the complete node_modules tree. */
export async function ensure(baseDir, externalDir=join(baseDir,'..','bol'), {npmRunner=runNpm}={}) {
  syncExternalManifest(baseDir,externalDir);
  section('التبعيات الخارجية');
  const root=join(externalDir,'node_modules');
  let problems=declaredPackageProblems(baseDir,externalDir);
  if (problems.length) wrn('حزم ناقصة أو تالفة: '+problems.map(x=>`${x.name} (${x.reason})`).join('، '));
  // Remove only incomplete directories, not sessions, tokens, or unrelated packages.
  for (const {name} of problems) removeDamagedPackage(root,name);
  // npm's hidden lock may otherwise make an interrupted tree look complete.
  if (problems.length) rmSync(join(root,'.package-lock.json'),{force:true});
  let lastError='';
  for (let attempt=1; attempt<=2; attempt++) {
    wrn(`تثبيت التبعيات من npm — المحاولة ${attempt} من 2`);
    let result;
    try { result=await npmRunner(externalDir); }
    catch (error) { result={status:1,error}; }
    const output=[result?.stdout,result?.stderr].filter(Boolean).join('\n');
    if (result?.status === 0 && !result?.error) {
      problems=declaredPackageProblems(baseDir,externalDir);
      if (!problems.length) {
        ok('اكتمل تثبيت الحزم والتحقق منها ✔');
        // فحص توافق Baileys — كان مفقوداً تماماً
        const compat = checkBaileysCompat(externalDir);
        writeDepsLog(externalDir, { event: 'install-ok', attempt, compat });
        if (!compat.ok) {
          wrn('⚠️ Baileys غير متوافق: ' + compat.issues.join('، '));
        } else {
          ok(`Baileys ${compat.version} · Node ${compat.nodeRange ?? 'غير محدد'} · ${compat.type}`);
        }
        return;
      }
      lastError='حزم ما زالت ناقصة أو تالفة: '+problems.map(x=>x.name).join('، ');
    } else {
      lastError=result?.error?.message || output.slice(-2000).trim() || `npm خرج بالرمز ${result?.status ?? 'غير معروف'}`;
      problems=declaredPackageProblems(baseDir,externalDir);
    }
    if (attempt===1) {
      const failed=failurePackage(output,root);
      const repair=new Set([...problems.map(x=>x.name),...(failed?[failed]:[])]);
      if (repair.size) {
        wrn('إزالة النسخ الناقصة وإعادة تثبيتها: '+[...repair].join('، '));
        for (const name of repair) removeDamagedPackage(root,name);
        rmSync(join(root,'.package-lock.json'),{force:true});
      }
      wrn('فشل التثبيت أو لم يكتمل؛ إعادة المحاولة من جديد.');
    }
  }
  writeDepsLog(externalDir, { event: 'install-failed', attempts: 2, error: String(lastError).slice(0, 500) });
  throw new Error(`تعذر تثبيت الحزم بعد محاولتين. تحقق من الإنترنت والمساحة وسجل npm: ${lastError}`);
}
