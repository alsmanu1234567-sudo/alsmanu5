// tunnel.mjs — المصدر الوحيد للرابط العام
// Cloudflare Quick Tunnel مجاني، HTTPS، بلا حساب وبلا إعداد يدوي.
// لا نستخدم منافذ الاستضافة أو IP:PORT أو مزوداً احتياطياً آخر كرابط للمستخدم.
import { chmodSync, createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createTunnelDiagnostics } from "../services/tunnel-diagnostics.mjs";
import { createTunnelRetryState } from "../services/tunnel-retry-state.mjs";
import { probeTunnelViaDoh } from "../services/tunnel-dns-probe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
// ═══ [AUTO-TUNNEL v8.98.9] 🔴 كان data/bin داخل المشروع ═══
// index.js يمسح المشروع كل إعادة تشغيل ⇒ cloudflared (~30MB) يُنزَّل من
// GitHub في كل إقلاع ⇒ بطء + فشل عند أي عائق شبكة ⇒ لا رابط ⇒ «أعد التشغيل».
// الآن: في bol/ (خارج المشروع) إن وُجد، وإلا data/bin كاحتياطي.
const _extDeps = String(process.env.BOT_EXTERNAL_DEPS_DIR || "").trim();
const BIN_DIR = _extDeps ? join(_extDeps, "bin")
  : (process.env.BOT_BASE_DIR ? join(process.env.BOT_BASE_DIR, "..", "bol", "bin") : join(HERE, "..", "data", "bin"));
const BIN_PATH = join(BIN_DIR, "cloudflared");
// مسار احتياطي قديم (data/bin) — نستخدمه لو كان موجوداً بلا إعادة تنزيل
const LEGACY_BIN = join(HERE, "..", "data", "bin", "cloudflared");
const PROVIDER = "cloudflare-quick-tunnel";
const DIAG_DIR = _extDeps || (process.env.BOT_BASE_DIR ? join(process.env.BOT_BASE_DIR, '..', 'bol') : join(HERE, '..', '..', 'bol'));
const diagnostic = createTunnelDiagnostics({dir:DIAG_DIR,onError:()=>console.error('[TUNNEL-LOG] تعذّر حفظ سجل النفق؛ تحقق من صلاحيات bol والمساحة.')});
const retryState = createTunnelRetryState({dir:DIAG_DIR,onError:()=>diagnostic.write('retry','تعذّر قراءة أو حفظ فترة الانتظار؛ ستُحترم داخل العملية الحالية')});
export function writeTunnelDiagnostic(source,message) { return diagnostic.write(source,message); }
const URL_RE = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i;
// ═══ [AUTO-TUNNEL v8.98.9] 🔴 كان 10 دقائق و3 محاولات/ساعة ═══
// النتيجة: النفق يسقط ⇒ البوت ينتظر 10 دقائق ⇒ يفشل ⇒ ينتظر 20 ⇒ ...
// ثم يتوقف نهائياً عند 3 محاولات ⇒ «لازم أعيد التشغيل عشان الرابط يشتغل».
const RETRY_MS = 60 * 1000;          // سقف الانتظار بين محاولات الإنشاء
const HEALTH_MS = 15 * 1000;         // كشف أسرع من دون قتل النفق عند أول خطأ
const MAX_RECREATES_PER_HOUR = 40;   // حماية من الإنشاء المتكرر بلا حد
// Give cloudflared time to recover after a modem/network interruption before
// destroying its current Quick Tunnel and forcing all clients onto a new URL.
const HEALTH_FAILURES_TO_RECREATE = 6;
const DNS_STARTUP_WAIT_MS = 4 * 60_000;
const REGULAR_STARTUP_WAIT_MS = 50_000;



let currentUrl = null;
let currentProvider = null;
let cloudflared = null;
let pendingProcess = null;
let starting = false;
let stopped = false;
let retryTimer = null;
let healthTimer = null;
let healthBusy = false;
let healthFails = 0;
let recreateAt = [];
let lastFailAt = 0;
let lastFailReason = null;
let urlHook = null;
let failHook = null;
let clearHook = null;
let lastNotifiedUrl = null;
let lastArgs = null;
let consecutiveStartFailures = 0;
let lifecycle = 0;

// لا نرث رابطاً وضعته وحدة قديمة أو إعداداً خارجياً.
try {
  globalThis.__FW_PUBLIC_URL = null;
  globalThis.__FW_PUBLIC_TRUSTED = false;
  globalThis.__FW_TUNNEL_PROVIDER = null;
} catch {}

export function setTunnelUrlHook(fn) { urlHook = typeof fn === "function" ? fn : null; }
export function setTunnelFailHook(fn) { failHook = typeof fn === "function" ? fn : null; }
export function setTunnelClearHook(fn) { clearHook = typeof fn === "function" ? fn : null; }
export function tunnelUrl() { return currentUrl; }
export function tunnelProvider() { return currentProvider; }
export function tunnelPassword() { return null; }
export function tunnelHealth() {
  return { url: currentUrl, provider: currentProvider, fails: healthFails, verified: Boolean(currentUrl && globalThis.__FW_PUBLIC_TRUSTED === true) };
}

function logOf(logger) {
  return (message) => {
    diagnostic.write('manager',message);
    try {
      if (typeof logger === "function") logger(message);
      else if (logger?.info) logger.info(message);
      else console.log(message);
    } catch {}
  };
}

function clearPublicLink() {
  if (currentUrl) try { clearHook?.(); } catch (error) { console.error("[WEBAPP] تعذر تحديث ملف الرابط:", error?.message); }
  currentUrl = null;
  currentProvider = null;
  healthFails = 0;
  lastNotifiedUrl = null;
  try {
    globalThis.__FW_PUBLIC_URL = null;
    globalThis.__FW_PUBLIC_TRUSTED = false;
    globalThis.__FW_TUNNEL_PROVIDER = null;
  } catch {}
}

function validProviderUrl(value) {
  const raw = String(value || "").trim().replace(/\/+$/, "");
  if (!URL_RE.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    // This is Cloudflare's provisioning API, never a user tunnel address.
    if (url.hostname.toLowerCase() === 'api.trycloudflare.com') return null;
    return url.origin;
  } catch {
    return null;
  }
}

function retryDelay(failures = consecutiveStartFailures) {
  return Math.min(RETRY_MS, 5_000 * 2 ** Math.min(4, Math.max(0, failures - 1)));
}

function scheduleRetry(port, logger, onUrl, delay = RETRY_MS) {
  if (stopped || retryTimer || currentUrl) return;
  diagnostic.write('retry',`المحاولة التالية بعد ${Math.max(5000,delay)}ms؛ حالات فشل بدء متتالية=${consecutiveStartFailures}`);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (!stopped && !currentUrl) startTunnel(port, logger, onUrl).catch(() => {});
  }, Math.max(5_000, delay));
  retryTimer.unref?.();
}

function notifyFailure(reason, logger) {
  const now = Date.now();
  if (!failHook || (reason === lastFailReason && now - lastFailAt < 30 * 60 * 1000)) return;
  lastFailAt = now;
  lastFailReason = reason;
  Promise.resolve().then(() => failHook(reason)).catch(() => {});
  logOf(logger)("[PUBLIC-LINK] لا يوجد رابط HTTPS موثّق الآن؛ لن يُرسل رابط محلي أو قديم");
}

function markRecreate() {
  const now = Date.now();
  recreateAt = recreateAt.filter((at) => now - at < 60 * 60 * 1000);
  if (recreateAt.length >= MAX_RECREATES_PER_HOUR) return false;
  recreateAt.push(now);
  return true;
}

async function ensureCloudflared(log) {
  if (existsSync(BIN_PATH)) {
    try {
      if (statSync(BIN_PATH).size > 10_000_000) {
        try { chmodSync(BIN_PATH, 0o755); } catch {}
        return true;
      }
    } catch {}
  }
  // [AUTO-TUNNEL] استخدم النسخة القديمة (data/bin) بدل إعادة تنزيلها
  try {
    if (existsSync(LEGACY_BIN) && statSync(LEGACY_BIN).size > 10_000_000) {
      mkdirSync(BIN_DIR, { recursive: true, mode: 0o700 });
      const { copyFileSync } = await import("node:fs");
      copyFileSync(LEGACY_BIN, BIN_PATH);
      chmodSync(BIN_PATH, 0o755);
      log("[PUBLIC-LINK] نُسخ cloudflared من المسار القديم بدل إعادة التنزيل");
      return true;
    }
  } catch {}
  mkdirSync(BIN_DIR, { recursive: true, mode: 0o700 });
  log(`[PUBLIC-LINK] تنزيل cloudflared لأول مرة؛ المعمارية ${process.arch}`);
  const asset = process.arch === "x64" ? "cloudflared-linux-amd64"
    : process.arch === "arm64" ? "cloudflared-linux-arm64"
    : process.arch === "arm" ? "cloudflared-linux-arm"
    : process.arch === "ia32" ? "cloudflared-linux-386"
    : null;
  if (!asset) throw Error(`معمارية غير مدعومة لمزوّد ${PROVIDER}`);
  const response = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`, {
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
    headers: { "user-agent": "whatsapp-bot-pro/public-link" },
  });
  if (!response.ok || !response.body) throw Error(`تعذر تنزيل cloudflared (${response.status})`);
  const temporary = `${BIN_PATH}.tmp-${process.pid}`;
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary, { mode: 0o700 }));
    renameSync(temporary, BIN_PATH);
    chmodSync(BIN_PATH, 0o755);
    log(`[PUBLIC-LINK] تم تجهيز ${PROVIDER} مرة واحدة`);
    return true;
  } catch (error) {
    try { unlinkSync(temporary); } catch {}
    throw error;
  }
}

async function probeTunnelDetailed(base, timeoutMs = 15_000) {
  const safeBase = validProviderUrl(base);
  if (!safeBase) return {ok:false, reason:'invalid'};
  try {
    const response = await fetch(`${safeBase}/healthz`, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "whatsapp-bot-pro/public-link-check" },
    });
    if (!response.ok) { diagnostic.write('probe',`فشل فحص الصحة: HTTP ${response.status}`); return {ok:false,reason:'http'}; }
    const body = await response.json().catch(() => null);
    if (body?.ok !== true) diagnostic.write('probe','رد فحص الصحة ليس الرد المتوقع');
    return {ok:body?.ok === true,reason:'response'};
  } catch (error) {
    const code=error?.cause?.code || error?.code || '';
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      // A public DNS lookup may recover from a broken/negative local cache.
      // The real HTTPS response and certificate must still be checked.
      const ok=await probeTunnelViaDoh(safeBase,{timeoutMs:Math.min(timeoutMs,4000)});
      if(ok) diagnostic.write('probe','نجح فحص HTTPS بعد استعلام DNS البديل');
      return {ok,reason:ok?'ok':'dns'};
    }
    diagnostic.write('probe',`تعذّر فحص الصحة: ${error?.name || 'Error'} ${code} ${error?.message || ''}`);
    return {ok:false,reason:'network'};
  }
}

async function probeTunnel(base, timeoutMs = 15_000) {
  return (await probeTunnelDetailed(base,timeoutMs)).ok;
}

async function verifyUntilReady(base, deadline, isActive = () => true) {
  const started=Date.now();let attempts=0,lastDnsLog=0,sawDnsFailure=false;
  while (Date.now() < deadline && !stopped && isActive()) {
    const result=await probeTunnelDetailed(base, Math.min(4_000, Math.max(1_000, deadline - Date.now())));
    if (stopped || !isActive()) return false;
    if (result.ok) return true;
    if (result.reason==='dns') {
      sawDnsFailure=true;
      if(!lastDnsLog || Date.now()-lastDnsLog>=30_000){diagnostic.write('probe','تعذّر حل اسم النفق؛ نحتفظ به ونواصل التحقق بدلاً من إنشاء نفق جديد');lastDnsLog=Date.now()}
    } else if(!sawDnsFailure && Date.now()-started>=REGULAR_STARTUP_WAIT_MS) return false;
    attempts++;
    await new Promise((resolve) => setTimeout(resolve, attempts<10?1000:5000));
  }
  return false;
}

function tunnelProtocol(value = process.env.BOT_TUNNEL_PROTOCOL) {
  const protocol = String(value || '').toLowerCase().trim();
  return ['http2', 'quic', 'auto'].includes(protocol) ? protocol : 'auto';
}

function tunnelSpawnArgs(port, protocol) {
  // Like alsmanu6, leave the protocol flag out entirely for the automatic
  // mode. cloudflared chooses QUIC and may fall back to HTTP/2 itself.
  return ["tunnel", "--no-autoupdate", ...(protocol === 'auto' ? [] : ["--protocol", protocol]), "--url", `http://127.0.0.1:${port}`];
}

function isProvisionRateLimit(text) {
  return /(?:quick[ -]?tunnel|tunnelstore)[^\r\n]{0,250}(?:\b429\b|\b1015\b)/i.test(String(text || ''));
}

function spawnCloudflared(port, log, generation) {
  return new Promise(async (resolve) => {
    let proc;
    try {
      await ensureCloudflared(log);
      if (stopped || lifecycle !== generation) { resolve(null); return; }
      const protocol = tunnelProtocol();
      log(`[PUBLIC-LINK] بدء اتصال Cloudflare عبر ${protocol}`);
      proc = spawn(BIN_PATH, tunnelSpawnArgs(port, protocol), {
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, TUNNEL_ORIGIN_CERT: "" },
      });
      pendingProcess = proc;
      diagnostic.write('process',`بدأ cloudflared؛ pid=${proc.pid || 'unknown'}؛ المنفذ المحلي=${port}؛ protocol=${protocol}`);
    } catch (error) {
      log(`[PUBLIC-LINK] تعذر تشغيل ${PROVIDER}: ${error?.message || error}`);
      resolve(null);
      return;
    }

    let done = false;
    let candidate = null;
    let verifying = false;
    let rateLimited = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (pendingProcess === proc) pendingProcess = null;
      if (!result) {
        try { proc.kill("SIGTERM"); } catch {}
      }
      resolve(result ? { url: result, proc } : { url: null, reason: rateLimited ? 'rate-limited' : 'unavailable' });
    };
    const verifyCandidate = async (url) => {
      if (verifying || done) return;
      verifying = true;
      // DNS propagation or a local resolver problem can outlive 50 seconds.
      clearTimeout(timer);
      timer = setTimeout(() => { diagnostic.write('process','انتهت مهلة التحقق الطويلة للنفق'); finish(null); }, DNS_STARTUP_WAIT_MS + 15_000);
      timer.unref?.();
      const ok = await verifyUntilReady(url, Date.now() + DNS_STARTUP_WAIT_MS, () => !done && lifecycle === generation);
      if (done) return;
      if (ok) { diagnostic.write('probe','نجح فحص النفق قبل النشر'); finish(url); }
      else {
        diagnostic.write('probe','انتهت مهلة التحقق من النفق دون نجاح');
        verifying = false;
        if (!done) finish(null);
      }
    };
    let outputTail = '';
    const onData = (chunk) => {
      // Cloudflared output can split an address across stream chunks.
      // Search the whole incoming chunk BEFORE truncating the carry-over.
      // A busy event loop can deliver a large batch whose URL is far from its
      // end; trimming first loses that valid URL and kills a connected tunnel.
      const text = outputTail + chunk.toString();
      if (isProvisionRateLimit(text)) rateLimited = true;
      const url = [...text.matchAll(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/ig)]
        .map(match => validProviderUrl(match[0])).find(Boolean);
      outputTail = text.slice(-2048);
      if (url && !candidate) {
        candidate = url;
        diagnostic.write('process','عُثر على عنوان النفق في المخرجات؛ جارٍ التحقق قبل النشر');
        void verifyCandidate(url);
      }
    };
    const stdoutLog=diagnostic.capture('cloudflared-out'),stderrLog=diagnostic.capture('cloudflared-err');
    proc.stdout?.on("data", chunk=>{stdoutLog.write(chunk);onData(chunk)});
    proc.stderr?.on("data", chunk=>{stderrLog.write(chunk);onData(chunk)});
    proc.stdout?.once('end',()=>stdoutLog.end());proc.stderr?.once('end',()=>stderrLog.end());
    proc.once("error", error => { diagnostic.write('process',`خطأ تشغيل: ${error?.code || ''} ${error?.message || ''}`); finish(null); });
    proc.once("exit", (code,signal) => { diagnostic.write('process',`انتهى cloudflared؛ code=${code} signal=${signal}`); });
    // 'close' waits for stdout/stderr to drain; 429 may be the last line.
    proc.once("close", () => finish(null));
    let timer = setTimeout(() => {diagnostic.write('process','انتهت مهلة تشغيل cloudflared');finish(null)}, 65_000);
    timer.unref?.();
  });
}

function attachProcess(proc, port, logger, onUrl) {
  cloudflared = proc;
  proc.once("exit", () => {
    if (cloudflared !== proc) return;
    cloudflared = null;
    if (stopped) return;
    clearPublicLink();
    logOf(logger)("[PUBLIC-LINK] النفق انتهى؛ أُزيل الرابط القديم وستتم محاولة التجديد تلقائياً");
    consecutiveStartFailures = 1;
    scheduleRetry(port, logger, onUrl, retryDelay());
  });
}

function publishVerified(url, proc, logger, onUrl) {
  const safe = validProviderUrl(url);
  if (!safe || !proc) return null;
  if (retryState.snapshot().failures) retryState.clear();
  currentUrl = safe;
  currentProvider = PROVIDER;
  healthFails = 0;
  consecutiveStartFailures = 0;
  lastFailAt = 0;
  lastFailReason = null;
  try {
    globalThis.__FW_PUBLIC_URL = safe;
    globalThis.__FW_PUBLIC_TRUSTED = true;
    globalThis.__FW_TUNNEL_PROVIDER = PROVIDER;
  } catch {}
  logOf(logger)(`[PUBLIC-LINK] رابط HTTPS موثّق وجاهز (${PROVIDER})`);
  try { onUrl?.(safe, PROVIDER); } catch {}
  try {
    if (urlHook && safe !== lastNotifiedUrl) {
      lastNotifiedUrl = safe;
      Promise.resolve().then(() => urlHook(safe, PROVIDER)).catch(error => { diagnostic.write('publish',`فشل إشعار الرابط: ${error?.message || 'unknown'}`); });
    }
  } catch {}
  return safe;
}

function startHealthWatch() {
  if (healthTimer) return;
  healthTimer = setInterval(async () => {
    // ═══ [AUTO-TUNNEL] كان: `if (... || !currentUrl) return;` ═══
    // ⇒ إذا سقط النفق ولم يوجد رابط، **لا شيء يحدث أبداً** — يبقى البوت بلا
    //    رابط حتى تضغط Restart يدوياً.
    // الآن: إن لم يوجد رابط، نُنشئ واحداً فوراً (هذا هو الإصلاح الجوهري).
    if (healthBusy || stopped) return;
    if (!currentUrl) {
      if (!lastArgs || retryTimer || starting) return;
      healthBusy = true;
      try {
        logOf(lastArgs.logger)("[PUBLIC-LINK] لا رابط — إنشاء تلقائي الآن…");
        await startTunnel(lastArgs.port, lastArgs.logger, lastArgs.onUrl).catch(() => {});
      } finally { healthBusy = false; }
      return;
    }
    healthBusy = true;
    const checkedUrl = currentUrl, checkedProcess = cloudflared, generation = lifecycle;
    try {
      const probe = await probeTunnelDetailed(checkedUrl, 5_000);
      // A late result for a replaced process must not clear the new tunnel.
      if (stopped || lifecycle !== generation || currentUrl !== checkedUrl || cloudflared !== checkedProcess) return;
      if (probe.ok) {
        if (healthFails) diagnostic.write('health',`عاد فحص الصحة للعمل بعد ${healthFails} إخفاقات`);
        healthFails = 0;
        return;
      }
      if (probe.reason === 'dns') {
        diagnostic.write('health','تعذر حل DNS محلياً؛ النفق ما زال يعمل، لن نعيد إنشاءه لهذا السبب وحده');
        healthFails = 0;
        return;
      }
      healthFails += 1;
      diagnostic.write('health',`فشل متتالٍ ${healthFails}/${HEALTH_FAILURES_TO_RECREATE}`);
      if (healthFails < HEALTH_FAILURES_TO_RECREATE) return; // لا نبدّل النفق لفشل عابر
      diagnostic.write('health','بلغت الإخفاقات الحد؛ إعادة إنشاء النفق');
      const old = cloudflared;
      cloudflared = null;
      clearPublicLink();
      if (old) {
        try { old.kill("SIGTERM"); } catch {}
      }
      consecutiveStartFailures = 1;
      scheduleRetry(lastArgs?.port, lastArgs?.logger, lastArgs?.onUrl, retryDelay());
    } finally {
      healthBusy = false;
    }
  }, HEALTH_MS);
  healthTimer.unref?.();
}

export function stopTunnel() {
  if (!stopped) diagnostic.write('manager','إيقاف النفق وعمليات إعادة المحاولة');
  stopped = true;
  lifecycle += 1;
  starting = false;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
  try { cloudflared?.kill("SIGTERM"); } catch {}
  try { pendingProcess?.kill("SIGTERM"); } catch {}
  pendingProcess = null;
  cloudflared = null;
  clearPublicLink();
}

try {
  process.once("exit", stopTunnel);
  process.once("SIGTERM", () => { stopTunnel(); process.exit(0); });
  process.once("SIGINT", () => { stopTunnel(); process.exit(0); });
} catch {}

export async function startTunnel(port, logger, onUrl) {
  if (process.env.DISABLE_TUNNEL === "1") {
    stopTunnel();
    logOf(logger)("[PUBLIC-LINK] أُوقف مزوّد الرابط يدوياً؛ لن يُستخدم رابط محلي");
    return null;
  }
  if (!Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535) return null;
  if (stopped) stopped = false;
  if (currentUrl) return currentUrl;
  if (starting) return null;
  lastArgs = { port: Number(port), logger, onUrl };
  startHealthWatch();
  const cooldown = retryState.remaining();
  if (cooldown > 0) {
    logOf(logger)(`[PUBLIC-LINK] انتظار انتهاء مهلة Cloudflare 429 قبل إعادة المحاولة؛ المتبقي ${Math.ceil(cooldown/1000)} ثانية`);
    scheduleRetry(Number(port), logger, onUrl, cooldown);
    return null;
  }
  if (!markRecreate()) {
    logOf(logger)('[PUBLIC-LINK] تأجيل محاولة النفق مؤقتاً لتجنّب تجاوز حد المحاولات');
    scheduleRetry(Number(port), logger, onUrl, RETRY_MS);
    return null;
  }
  starting = true;
  const generation = lifecycle;
  const log = logOf(logger);
  try {
    log(`[PUBLIC-LINK] إنشاء رابط HTTPS تلقائياً عبر ${PROVIDER}...`);
    const result = await spawnCloudflared(Number(port), log, generation);
    if (stopped || lifecycle !== generation) {
      try { result?.proc?.kill("SIGTERM"); } catch {}
      return null;
    }
    if (!result?.url || !result?.proc) {
      consecutiveStartFailures += 1;
      clearPublicLink();
      if (result?.reason === 'rate-limited') {
        const cooldown = retryState.limited();
        log(`[PUBLIC-LINK] Cloudflare رفض إنشاء النفق برمز 429؛ محاولة جديدة بعد ${Math.ceil(cooldown.delay/1000)} ثانية${cooldown.persisted ? ' (تستمر المهلة بعد إعادة التشغيل)' : ' (تعذّر حفظ المهلة على القرص)'}`);
        notifyFailure('rate-limited', logger);
        scheduleRetry(Number(port), logger, onUrl, cooldown.delay);
      } else {
        notifyFailure("unavailable", logger);
        scheduleRetry(Number(port), logger, onUrl, retryDelay());
      }
      return null;
    }
    if (result.proc.exitCode !== null || result.proc.signalCode !== null) {
      consecutiveStartFailures += 1;
      scheduleRetry(Number(port), logger, onUrl, retryDelay());
      return null;
    }
    attachProcess(result.proc, Number(port), logger, onUrl);
    return publishVerified(result.url, result.proc, logger, onUrl);
  } catch (error) {
    if (stopped || lifecycle !== generation) return null;
    consecutiveStartFailures += 1;
    clearPublicLink();
    log(`[PUBLIC-LINK] فشل الإنشاء: ${error?.message || error}`);
    notifyFailure("unavailable", logger);
    scheduleRetry(Number(port), logger, onUrl, retryDelay());
    return null;
  } finally {
    if (lifecycle === generation) starting = false;
  }
}

export const _test = Object.freeze({ validProviderUrl, probeTunnel, retryDelay, tunnelProtocol, tunnelSpawnArgs, isProvisionRateLimit, verifyUntilReady });
