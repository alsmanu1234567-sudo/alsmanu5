import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { resolveExternalDepsDir, markExternalDepsDir, ensureExternalLayout } from "./paths.mjs";

function lstatOrNull(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

/**
 * [SMART-PATHS] يعيد مجلد المكتبات الخارجي بعد اكتشافه ديناميكياً.
 * يعمل حتى لو تغيّر اسم مجلد البوت أو مستوى التعشيش في الاستضافة.
 */
export function getExternalDepsDir(baseDir) {
  const project = resolve(baseDir);
  const configured = process.env.BOT_EXTERNAL_DEPS_DIR?.trim();
  if (configured) {
    const dir = resolve(configured);
    ensureExternalLayout(dir);
    return dir;
  }
  const { dir, source, score } = resolveExternalDepsDir(project);
  ensureExternalLayout(dir);
  try { markExternalDepsDir(dir, project, { source, score }); } catch { }
  return dir;
}

/** يوضّح من أين جاء مسار المكتبات — يظهر في سجل التشغيل */
export function describeExternalDeps(baseDir) {
  const project = resolve(baseDir);
  const { dir, source, score } = resolveExternalDepsDir(project);
  return { project, dir, source, score };
}

export function prepareExternalNodeModules(baseDir, externalDir = getExternalDepsDir(baseDir)) {
  const projectRoot = resolve(baseDir);
  const externalRoot = resolve(externalDir);
  const relativeExternalPath = relative(projectRoot, externalRoot);
  const externalIsInsideProject =
    relativeExternalPath === "" ||
    (relativeExternalPath !== ".." &&
      !relativeExternalPath.startsWith(`..${sep}`) &&
      !isAbsolute(relativeExternalPath));

  if (externalIsInsideProject) {
    throw new Error("مجلد المكتبات يجب أن يكون خارج مجلد البوت.");
  }

  const projectNodeModules = join(projectRoot, "node_modules");
  const externalNodeModules = join(externalRoot, "node_modules");
  mkdirSync(externalRoot, { recursive: true });

  const localInfo = lstatOrNull(projectNodeModules);
  const externalInfo = lstatOrNull(externalNodeModules);
  const healed = [];

  if (localInfo?.isSymbolicLink()) {
    let target = "";
    try { target = resolve(dirname(projectNodeModules), readlinkSync(projectNodeModules)); } catch { }
    if (target && target !== externalNodeModules && existsSync(target)) {
      // رابط سليم يشير لمجلد آخر موجود فعلاً — لا نلمسه (حماية من إتلاف إعداد مقصود)
      throw new Error(
        `node_modules يشير إلى مسار مختلف (${target})؛ لم أغيّر الرابط الموجود.`
      );
    }
    // [SELF-HEAL-DEPS] رابط ميت (هدفه غير موجود) — شائع بعد نقل المشروع أو فكّ
    // الأرشيف من لوحة استضافة — كان يمنع الإقلاع نهائياً. نستبدله برابط صحيح.
    try {
      unlinkSync(projectNodeModules);
      healed.push("dead-symlink");
    } catch (error) {
      throw new Error(`تعذر إصلاح رابط node_modules: ${error.message}`);
    }
  } else if (localInfo) {
    if (!localInfo.isDirectory()) {
      // [SELF-HEAL-DEPS] بعض لوحات الاستضافة تفكّ الرابط الرمزي إلى **ملف نصي**
      // اسمه node_modules ويحتوي المسار فقط، فيتوقف البوت بـ«ليس مجلداً».
      // ننقله جانباً (لا نحذفه) ونكمل بدل الفشل.
      const backup = join(projectRoot, `.node_modules.backup-${Date.now()}`);
      try {
        renameSync(projectNodeModules, backup);
        healed.push(`file→${basename(backup)}`);
        console.warn(`[DEPS-HEAL] node_modules كان ملفاً لا مجلداً — نُقل إلى ${basename(backup)} وأُنشئ رابط صحيح`);
      } catch (error) {
        throw new Error(`node_modules داخل المشروع ليس مجلداً وتعذر نقله جانباً: ${error.message}`);
      }
    } else if (externalInfo) {
      // [SMART-PATHS] وجود الاثنين لا يجب أن يمنع الإقلاع: نُبقي الخارجي ونحفظ الداخلي باسم احتياطي
      const backup = join(projectRoot, `.node_modules.backup-${Date.now()}`);
      try { renameSync(projectNodeModules, backup); } catch { }
    } else {
      renameSync(projectNodeModules, externalNodeModules);
    }
  }

  // هدف الرابط يجب أن يكون مجلداً موجوداً، وإلا فشل require/import لاحقاً بصمت
  if (!existsSync(externalNodeModules)) {
    try { mkdirSync(externalNodeModules, { recursive: true }); } catch { }
  }
  const installedInfo = lstatOrNull(externalNodeModules);
  if (installedInfo && !installedInfo.isDirectory()) {
    throw new Error(`المسار الخارجي ليس مجلداً: ${externalNodeModules}`);
  }

  if (!lstatOrNull(projectNodeModules)) {
    symlinkSync(externalNodeModules, projectNodeModules, process.platform === "win32" ? "junction" : "dir");
  }

  return { externalRoot, externalNodeModules, projectNodeModules, healed };
}

function isInside(parent, candidate) {
  const rel = relative(parent, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function secureSessionTree(directory) {
  chmodSync(directory, 0o700);
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const info = lstatSync(path);
    if (info.isSymbolicLink()) {
      throw new Error(`رُفض رابط رمزي داخل مخزن الجلسات: ${entry.name}`);
    }
    if (info.isDirectory()) {
      secureSessionTree(path);
    } else if (info.isFile()) {
      chmodSync(path, 0o600);
    } else {
      throw new Error(`نوع ملف غير مدعوم داخل مخزن الجلسات: ${entry.name}`);
    }
  }
}

/**
 * Uses one external, private session directory while keeping the bot's existing
 * wa-sessions path working through a symlink. Existing local data is moved,
 * never copied or overwritten.
 */
export function prepareExternalSessionStorage(baseDir, externalDir = getExternalDepsDir(baseDir)) {
  const projectRoot = resolve(baseDir);
  const projectSessions = join(projectRoot, "wa-sessions");
  const externalRoot = resolve(externalDir);
  const configuredSessions = process.env.BOT_EXTERNAL_SESSIONS_DIR?.trim();
  const externalSessions = resolve(configuredSessions || join(externalRoot, "wa-sessions"));

  mkdirSync(externalRoot, { recursive: true });
  mkdirSync(dirname(externalSessions), { recursive: true, mode: 0o700 });
  const realProjectRoot = realpathSync(projectRoot);
  const realSessionsParent = realpathSync(dirname(externalSessions));
  const realExternalSessions = join(realSessionsParent, basename(externalSessions));

  if (
    realExternalSessions === resolve(sep) ||
    isInside(realProjectRoot, realExternalSessions) ||
    isInside(realExternalSessions, realProjectRoot)
  ) {
    throw new Error("مخزن الجلسات يجب أن يكون خارج مجلد البوت.");
  }

  const localInfo = lstatOrNull(projectSessions);
  const externalInfo = lstatOrNull(externalSessions);

  if (externalInfo?.isSymbolicLink()) {
    throw new Error("مخزن الجلسات الخارجي لا يمكن أن يكون رابطاً رمزياً.");
  }
  if (externalInfo && !externalInfo.isDirectory()) {
    throw new Error("مسار مخزن الجلسات الخارجي موجود لكنه ليس مجلداً.");
  }

  if (localInfo?.isSymbolicLink()) {
    const currentTarget = resolve(dirname(projectSessions), readlinkSync(projectSessions));
    if (currentTarget !== externalSessions) {
      // [SMART-PATHS] رابط قديم من استضافة سابقة: نصحّحه للمسار المكتشف حالياً
      try { rmSync(projectSessions, { force: true }); } catch { }
      try { symlinkSync(externalSessions, projectSessions, process.platform === "win32" ? "junction" : "dir"); } catch { }
      return { externalSessions, projectSessions, corrected: currentTarget };
    }
  } else if (localInfo) {
    if (!localInfo.isDirectory()) {
      // ═══ [WA-SESSIONS-STUB v8.98.28] 🔴 عطل إقلاع حقيقي ═══
      // سبب حقيقي حدث ميدانياً: رابط رمزي wa-sessions دُفع إلى Git (120000).
      // عند الاستخراج على السيرفر يُنشئ Git **ملفاً نصياً** يحوي المسار الهدف
      // بدل رابط ⇒ lstat يراه ملفاً عادياً ⇒ هذا الاستثناء ⇒ **البوت لا يقلع**.
      //
      // سلوك جديد آمن: إن كان الملف نصياً صغيراً يشبه مساراً (بقايا رابط)،
      // نقرأه كدليل على الوجهة ثم نحذف الملف ونكمل بالمسار الخارجي المكتشف.
      // لا نحذف أي بيانات جلسات حقيقية — الملف ليس مجلداً أصلاً.
      let stubText = "";
      try {
        const st = lstatOrNull(projectSessions);
        if (st && st.isFile() && st.size > 0 && st.size < 4096) {
          stubText = String(readFileSync(projectSessions, "utf8") || "").trim();
        }
      } catch { }
      const looksLikeSymlinkStub = stubText.length > 0 && stubText.length < 1024
        && !stubText.includes("\n") && /[\\/]/.test(stubText);
      if (looksLikeSymlinkStub) {
        try { rmSync(projectSessions, { force: true }); } catch { }
        try {
          symlinkSync(externalSessions, projectSessions, process.platform === "win32" ? "junction" : "dir");
          return { externalSessions, projectSessions, corrected: stubText, repairedStub: true };
        } catch {
          // تعذّر إنشاء الرابط — نكمل بلا رابط؛ الجلسات تُقرأ من المسار الخارجي.
          return { externalSessions, projectSessions, corrected: stubText, repairedStub: true };
        }
      }
      throw new Error(`wa-sessions داخل المشروع ملف وليس مجلداً (${stubText.slice(0, 120) || "بلا محتوى"})؛ لم أغيّره.`);
    }
    if (externalInfo) {
      // Two real stores are ambiguous: silently merging them can make the
      // operator authenticate with the wrong account. Fail closed and leave
      // both trees untouched so the operator can choose explicitly.
      throw new Error("توجد جلسات داخل البوت وخارجه؛ أوقف أحد مخزني الجلسات قبل المتابعة.");
    }
    if (lstatOrNull(projectSessions)) secureSessionTree(projectSessions);
    try {
      if (lstatOrNull(projectSessions)) renameSync(projectSessions, externalSessions);
    } catch (error) {
      throw new Error(
        `تعذر نقل مجلد الجلسات بأمان إلى ${externalSessions} (${error.code ?? error.message}). ` +
          "لم تُحذف الجلسات الأصلية."
      );
    }
  }

  if (!lstatOrNull(externalSessions)) {
    mkdirSync(externalSessions, { recursive: true, mode: 0o700 });
  }
  secureSessionTree(externalSessions);

  if (!lstatOrNull(projectSessions)) {
    symlinkSync(externalSessions, projectSessions, process.platform === "win32" ? "junction" : "dir");
  }

  // [SESSIONS-FALLBACK] حماية أخيرة: لو بقيت wa-sessions رابطاً معطوباً (هدفٌ غير موجود
  // على سيرفر جديد) نستبدلها بمجلد حقيقي حتى لا يفشل الربط بـ ENOENT.
  try {
    let dangling = false;
    try { dangling = lstatSync(projectSessions).isSymbolicLink() && !existsSync(realpathSync(projectSessions)); } catch { dangling = false; }
    if (dangling) {
      try { rmSync(projectSessions, { force: true }); } catch { }
      try { mkdirSync(projectSessions, { recursive: true, mode: 0o700 }); } catch { }
    }
  } catch { }

  // Baileys creates and updates auth files after this setup.
  process.umask(0o077);
  return { externalSessions, projectSessions };
}


/**
 * [SMART-PATHS] يجعل bot-data (المستخدمون، الردود، سجل الحماية) خارج مجلد البوت
 * بنفس أسلوب الجلسات: نقل آمن مرة واحدة ثم رابط رمزي.
 * بدون ذلك تُفقد البيانات كل مرة يعيد المشغّل تنزيل الكود.
 */
// Preserve the complete old tree before merging. Existing destination files
// always win; conflicting originals remain in a private external archive.
function archiveAndMerge(source, destination, externalRoot, label) {
  const archiveRoot = join(externalRoot, 'preserved-originals');
  mkdirSync(archiveRoot, { recursive: true, mode: 0o700 });
  let archive;
  do { archive = join(archiveRoot, `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`); } while (lstatOrNull(archive));
  // No destructive copy-and-delete fallback: on EXDEV leave the original intact.
  renameSync(source, archive);
  try { cpSync(archive, destination, { recursive: true, force: false, errorOnExist: false }); }
  catch (error) { try { renameSync(archive, source); } catch {} throw error; }
  return archive;
}

export function prepareExternalDataStorage(baseDir, externalDir = getExternalDepsDir(baseDir)) {
  const projectRoot = resolve(baseDir);
  const projectData = join(projectRoot, "bot-data");
  const externalRoot = resolve(externalDir);
  const configured = process.env.BOT_EXTERNAL_DATA_DIR?.trim();
  const externalData = resolve(configured || join(externalRoot, "bot-data"));

  mkdirSync(externalRoot, { recursive: true });
  mkdirSync(dirname(externalData), { recursive: true, mode: 0o700 });

  let archived = null;
  const projectInfo = lstatOrNull(projectData);
  const externalInfo = lstatOrNull(externalData);

  if (externalInfo?.isSymbolicLink()) {
    // المخزن الخارجي نفسه يجب أن يكون مجلداً حقيقياً
    return { externalData, projectData, skipped: true };
  }
  if (externalInfo && !externalInfo.isDirectory()) {
    return { externalData, projectData, skipped: true };
  }

  if (projectInfo?.isSymbolicLink()) {
    const target = resolve(dirname(projectData), readlinkSync(projectData));
    if (target !== externalData) {
      throw new Error('bot-data مرتبط بمخزن مختلف؛ لم نغيّر الرابط أو محتواه');
    }
  } else if (projectInfo) {
    if (!projectInfo.isDirectory()) return { externalData, projectData, skipped: true };
    if (externalInfo) archived = archiveAndMerge(projectData, externalData, externalRoot, 'bot-data');
    else renameSync(projectData, externalData);
  }

  if (!lstatOrNull(externalData)) mkdirSync(externalData, { recursive: true, mode: 0o700 });
  if (!lstatOrNull(projectData)) {
    try { symlinkSync(externalData, projectData, process.platform === "win32" ? "junction" : "dir"); } catch { }
  }
  return { externalData, projectData, archived };
}

/**
 * ═══ [FULL-PERSIST v8.98.9] 🔴 لماذا هذه الدالة؟ ═══
 *
 * القياس على السيرفر (11 ديسمبر 2026):
 *   المُشغّل /home/container/index.js يفعل قبل كل تشغيل:
 *       fs.rmSync("/home/container/alsmanu6", { recursive: true, force: true });
 *       extractZip(نسخة GitHub) → alsmanu6
 *   ⇒ كل ما **داخل** المجلد يُمحى: الكود، وكل مجلد لم يُخرَج برابط رمزي.
 *
 * الوضع قبل هذا الإصلاح:
 *   ✅ bot-data     → /home/container/bol/bot-data     (عبر SMART-PATHS)
 *   ✅ wa-sessions  → /home/container/bol/wa-sessions  (عبر SESSIONS-FALLBACK)
 *   ✅ node_modules → /home/container/bol/node_modules
 *   ❌ channel-images · auto-reply-media · site-projects · member-manager
 *      · developer-media · backups … تبقى **داخل** المستودع ⇒ تُمحى كل إقلاع.
 *
 * الآن: كل مجلد بيانات معروف يُنقل مرة واحدة إلى bol/<name> ثم يُربط رمزياً.
 * لا حذف لأي محتوى: النقل يحدث فقط إن كان الهدف الخارجي غير موجود.
 * وإن كان الرابط موجوداً ويشير لمسار مختلف نُصحّحه (مثل SMART-PATHS).
 */
export const PERSIST_DIRS = [
  "bot-data",
  "wa-sessions",
  "channel-images",
  "auto-reply-media",
  "site-projects",
  "member-manager",
  "developer-media",
  "backups",
  "data-backups",
  // [v8.98.24] 🔴 ملفات كانت تُمحى كل إقلاع (عطل «القنوات والتحويلات تُحذف»):
  //   forward-rules.json · forward-chats.json · dev-automation.json
  //   webapp-open.json · profanity/ · wordlists/
  // الإصلاح الأساسي: الكود يكتب في bot-data مباشرة (forward.mjs · dev-console
  // · webapp-auth). هذه الإضافة تربط المجلدات المتبقية احتياطاً لأي مسار
  // قديم يكتب في data/.
  "profanity",
  "wordlists",
];

export function ensureExternalPersistDirs(baseDir, externalDir = getExternalDepsDir(baseDir)) {
  const projectRoot = resolve(baseDir);
  const externalRoot = resolve(externalDir);
  const moved = [];
  const linked = [];
  const skipped = [];

  try { mkdirSync(externalRoot, { recursive: true }); } catch { return { moved, linked, skipped }; }

  for (const name of PERSIST_DIRS) {
    const projectPath = join(projectRoot, name);
    const externalPath = join(externalRoot, name);

    let pInfo = lstatOrNull(projectPath);
    const eInfo = lstatOrNull(externalPath);

    // مجلد داخلي حقيقي ⇒ انقله للخارج (بلا حذف)
    if (pInfo && !pInfo.isSymbolicLink() && pInfo.isDirectory()) {
      try {
        if (name === 'auto-reply-media' || name === 'channel-images') {
          assertNoNestedSymlinks(projectPath);
          if (eInfo?.isDirectory() && !eInfo.isSymbolicLink()) assertNoNestedSymlinks(externalPath);
        }
        if (!eInfo) { renameSync(projectPath, externalPath); moved.push(name); }
        else if (eInfo.isDirectory() && !eInfo.isSymbolicLink()) { archiveAndMerge(projectPath, externalPath, externalRoot, name); moved.push(name + "(archived-merge)"); }
        else { skipped.push(name); continue; }
      } catch { skipped.push(name); continue; }
      pInfo = null;
    }

    // رابط موجود؟ تحقّق من وجهته
    if (pInfo?.isSymbolicLink()) {
      let target = null;
      try { target = resolve(dirname(projectPath), readlinkSync(projectPath)); } catch { }
      if (target === externalPath) continue;
      skipped.push(name); continue;
    }

    // أنشئ الهدف ثم اربطه
    if (!lstatOrNull(externalPath)) {
      try { mkdirSync(externalPath, { recursive: true, mode: 0o700 }); } catch { skipped.push(name); continue; }
    }
    try {
      symlinkSync(externalPath, projectPath, process.platform === "win32" ? "junction" : "dir");
      linked.push(name);
    } catch { skipped.push(name); }
  }

  if (moved.length || linked.length) {
    try {
      process.stderr.write(
        "[FULL-PERSIST] 🔗 " + (linked.length ? linked.join(",") : "-") +
        (moved.length ? " | نُقلت: " + moved.join(",") : "") +
        (skipped.length ? " | تعذّر: " + skipped.join(",") : "") + "\n"
      );
    } catch { }
  }
  return { moved, linked, skipped };
}

function assertNoNestedSymlinks(root) {
  for (const entry of readdirSync(root, {withFileTypes:true})) {
    const child=join(root,entry.name), info=lstatSync(child);
    if(info.isSymbolicLink())throw Error('مجلد الوسائط يحتوي رابطاً رمزياً داخلياً؛ لم تُنقل البيانات');
    if(info.isDirectory())assertNoNestedSymlinks(child);
    else if(!info.isFile())throw Error('مجلد الوسائط يحتوي نوع ملف غير مدعوم');
  }
}

// The runtime actually reads data/<name>, not the similarly named root folders.
// Keep both old runtime paths and old absolute references working via symlinks.
export function prepareExternalMediaStorage(baseDir, externalDir = getExternalDepsDir(baseDir)) {
  const projectRoot = resolve(baseDir), externalRoot = resolve(externalDir);
  const dataDir = join(projectRoot, 'data'); mkdirSync(dataDir, { recursive: true });
  const results = [];
  for (const name of ['auto-reply-media', 'channel-images']) {
    const local = join(dataDir, name), target = join(externalRoot, name);
    let info = lstatOrNull(local); const dest = lstatOrNull(target);
    if (dest && (!dest.isDirectory() || dest.isSymbolicLink())) throw Error(`مخزن ${name} الخارجي ليس مجلداً آمناً`);
    if (info?.isSymbolicLink()) {
      if (resolve(dirname(local), readlinkSync(local)) !== target) throw Error(`مسار ${name} مربوط بمخزن مختلف؛ لم نغيّره`);
      if (!dest) mkdirSync(target, { recursive: true, mode: 0o700 });
      results.push({name, target, linked:true}); continue;
    }
    if (info && !info.isDirectory()) throw Error(`مسار ${name} المحلي ليس مجلداً؛ لم نغيّره`);
    let archive = null;
    if (info) assertNoNestedSymlinks(local);
    if (dest) assertNoNestedSymlinks(target);
    if (info && dest) archive = archiveAndMerge(local, target, externalRoot, name);
    else if (info) renameSync(local, target);
    else if (!dest) mkdirSync(target, { recursive: true, mode: 0o700 });
    symlinkSync(target, local, process.platform === 'win32' ? 'junction' : 'dir');
    results.push({name, target, linked:true, archive});
  }
  return results;
}
