/**
 * services/developer/cleanup.mjs — [v8.99.8] 🧹 مركز التنظيف
 * ═══════════════════════════════════════════════════════════════════════════
 * المسؤولية: عرض أحجام الملفات القابلة للحذف الآمن وحذفها بضغطة واحدة.
 * تعتمد على: node:fs/promises فقط (بلا تبعيات خارجية).
 *
 * لماذا وُجدت: القياس على الإنتاج (13 ديسمبر 2026):
 *   data/persist-backups    → 1.3 GB  (5 نسخ × ~260MB)
 *   bot-data/developer-media → 257 MB (374 ملفاً)
 *   المجموع 1.56 GB على قرص 153GB = 94% مستخدم.
 *
 * قبل هذه الوحدة كان الحذف ممكناً فقط عبر الشِل (أمر واحد لكل شيء) أو
 * مدير الملفات (مجلداً مجلداً). الآن: مقاييس مباشرة + حذف آمن بضغطة.
 *
 * 🔒 حدود الأمان (لا تتجاوزها هذه الوحدة أبداً):
 *   • لا تحذف إلا من مسارات مُدرَجة في TARGETS — لا مسار من المستخدم
 *   • تحتفظ دائماً بأحدث نسخة احتياطية (keepLatest)
 *   • لا تلمس: wa-sessions · forward-rules.json · numbers.json · dev-key.txt
 *   • كل عملية حذف تتطلب تأكيداً نصياً من الواجهة (confirmation)
 * ═══════════════════════════════════════════════════════════════════════════
 */
import { readdir, stat, rm, unlink } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_HOME = process.env.BOT_BASE_DIR || process.cwd();

/** الأهداف المسموح حذفها — مسارات نسبية من جذر البوت فقط. */
function targetDefs(root) {
  return [
    {
      id: 'backups',
      label: 'النسخ الاحتياطية',
      icon: '📦',
      // data/persist-backups — archiving of bot-data every 30 min
      dir: path.join(root, 'data', 'persist-backups'),
      pattern: /\.snap\.gz$/i,
      // نحتفظ بأحدث نسخة دائماً — بـkeepLatest=1
      keepLatest: 1,
      // استثنِ من الإحصاء أي ملف لا يطابق النمط
      note: 'نسخ دورية لبيانات البوت. نحتفظ بالأحدث فقط — الباقي يمكن استعادته من GitHub.',
    },
    {
      id: 'dev-media',
      label: 'وسائط واجهة المطوّر',
      icon: '🖼️',
      // bot-data/developer-media — encrypted temp store for the dev console
      dir: path.join(root, 'bot-data', 'developer-media'),
      pattern: /\.bin$/i,
      keepLatest: 0,   // كل الملفات قابلة للحذف (مؤقتة بطبعها)
      note: 'وسائط مشفّرة مؤقتة تنشأ من تشخيص المطوّر. لا قيمة لها بعد الجلسة.',
    },
    {
      id: 'logs',
      label: 'سجلات قديمة',
      icon: '📊',
      dir: path.join(root, 'data', 'logs'),
      pattern: /\.log$|\.log\.\d+$/i,
      keepLatest: 0,
      note: 'سجلات تشغيل. سجل التشغيل الحالي في المخزن الخارجي (bot.log) لا يُمسّ.',
    },
  ];
}

/**
 * يحسب حجم ملف أو مجلد (recursive) — بلا تحميل أي بايت في الذاكرة.
 * @returns {Promise<{bytes:number, files:number}>}
 */
async function measure(p) {
  try {
    const st = await stat(p);
    if (st.isFile()) return { bytes: st.size, files: 1 };
    if (!st.isDirectory()) return { bytes: 0, files: 0 };
    const entries = await readdir(p, { withFileTypes: true });
    let bytes = 0, files = 0;
    for (const e of entries) {
      const sub = await measure(path.join(p, e.name));
      bytes += sub.bytes; files += sub.files;
    }
    return { bytes, files };
  } catch { return { bytes: 0, files: 0 }; }
}

/**
 * لقطة شاملة لكل الأهداف: الحجم والعدد وكم يمكن تحريره.
 * @returns {Promise<{targets:Array, totalBytes:number, totalFiles:number, freeableBytes:number, freeableFiles:number}>}
 */
export async function overview({ root = DEFAULT_HOME } = {}) {
  const defs = targetDefs(root);
  const targets = [];
  let totalBytes = 0, totalFiles = 0, freeableBytes = 0, freeableFiles = 0;

  for (const def of defs) {
    let entries = [];
    try { entries = await readdir(def.dir, { withFileTypes: true }); } catch { entries = []; }

    // نُبقي ملفات النمط فقط، مرتّبة من الأحدث إلى الأقدم
    const matched = [];
    for (const e of entries) {
      if (!e.isFile() && !e.isDirectory()) continue;
      if (def.pattern && !def.pattern.test(e.name)) continue;
      const full = path.join(def.dir, e.name);
      const m = await measure(full);
      let mtime = 0;
      try { mtime = (await stat(full)).mtimeMs; } catch { }
      matched.push({ name: e.name, path: full, bytes: m.bytes, files: m.files, mtime });
    }
    matched.sort((a, b) => b.mtime - a.mtime);

    const targetBytes = matched.reduce((s, x) => s + x.bytes, 0);
    const targetFiles = matched.reduce((s, x) => s + x.files, 0);
    const removable = matched.slice(def.keepLatest);
    const removableBytes = removable.reduce((s, x) => s + x.bytes, 0);
    const removableFiles = removable.reduce((s, x) => s + x.files, 0);

    targets.push({
      id: def.id,
      label: def.label,
      icon: def.icon,
      note: def.note,
      path: def.dir,
      exists: entries.length >= 0 && (await stat(def.dir).then(() => true).catch(() => false)),
      bytes: targetBytes,
      files: targetFiles,
      freeableBytes: removableBytes,
      freeableFiles: removableFiles,
      keepLatest: def.keepLatest,
      entries: matched.slice(0, 20).map((x) => ({ name: x.name, bytes: x.bytes, mtime: x.mtime })),
      entryCount: matched.length,
    });

    totalBytes += targetBytes;
    totalFiles += targetFiles;
    freeableBytes += removableBytes;
    freeableFiles += removableFiles;
  }

  return {
    root,
    targets,
    totalBytes,
    totalFiles,
    freeableBytes,
    freeableFiles,
    generatedAt: Date.now(),
  };
}

/**
 * ينفّذ الحذف لهدف واحد أو أكثر.
 * لا يرمي على فشل جزئي — يُعيد تقريراً كاملاً.
 *
 * @param {object} args
 * @param {string[]} args.ids          معرّفات الأهداف ('backups' | 'dev-media' | 'logs')
 * @param {string} args.confirmation   يجب أن يساوي 'حذف' بالضبط
 * @param {string} [args.root]
 * @returns {Promise<{ok:boolean, results:Array, freedBytes:number, freedFiles:number}>}
 */
export async function purge({ ids = [], confirmation, root = DEFAULT_HOME } = {}) {
  // 🔒 تأكيد نصي إلزامي — لا حذف بلا كتابة الكلمة
  if (String(confirmation || '').trim() !== 'حذف') {
    throw new Error("اكتب كلمة «حذف» بالضبط للتأكيد");
  }
  const wanted = new Set((Array.isArray(ids) ? ids : []).map(String));
  const defs = targetDefs(root).filter((d) => wanted.has(d.id));
  if (!defs.length) throw new Error('اختر هدفاً واحداً على الأقل');

  const results = [];
  let freedBytes = 0, freedFiles = 0;

  for (const def of defs) {
    const result = { id: def.id, label: def.label, removed: 0, failed: 0, bytes: 0, errors: [] };
    let entries = [];
    try { entries = await readdir(def.dir, { withFileTypes: true }); } catch { entries = []; }
    const matched = [];
    for (const e of entries) {
      if (def.pattern && !def.pattern.test(e.name)) continue;
      const full = path.join(def.dir, e.name);
      let mtime = 0, m = { bytes: 0, files: 0 };
      try {
        mtime = (await stat(full)).mtimeMs;
        m = await measure(full);
      } catch { }
      matched.push({ name: e.name, path: full, bytes: m.bytes, files: m.files, mtime });
    }
    matched.sort((a, b) => b.mtime - a.mtime);

    // 🔒 احتفظ بأحدث N دائماً
    for (const entry of matched.slice(def.keepLatest)) {
      try {
        const st = await stat(entry.path);
        if (st.isSymbolicLink()) { result.errors.push(`${entry.name}: رابط رمزي — تُخطّي`); continue; }
        if (st.isDirectory()) await rm(entry.path, { recursive: true, force: false });
        else await unlink(entry.path);
        result.removed += 1;
        result.bytes += entry.bytes;
      } catch (e) {
        result.failed += 1;
        result.errors.push(`${entry.name}: ${String(e?.message || e).slice(0, 100)}`);
      }
    }

    freedBytes += result.bytes;
    freedFiles += result.removed;
    results.push(result);
  }

  return {
    ok: results.every((r) => r.failed === 0),
    results,
    freedBytes,
    freedFiles,
    at: Date.now(),
  };
}

/** المعرّفات المتاحة — للواجهة. */
export function targetIds() {
  return targetDefs(DEFAULT_HOME).map((d) => ({ id: d.id, label: d.label, icon: d.icon }));
}
