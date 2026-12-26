import { spawn } from 'node:child_process';
import { resolveFfmpegPath } from '../bootstrap/ffmpeg.mjs';

// Presets are fixed on the server; callers cannot supply ffmpeg arguments.
export const VOICE_EFFECTS = Object.freeze({
  natural: 'anull',
  hacker: 'asetrate=48000*0.82,aresample=48000,atempo=1.22,highpass=f=100,lowpass=f=3000,acrusher=level_in=1:level_out=0.8:bits=9:mix=0.3',
  scary: 'asetrate=48000*0.72,aresample=48000,atempo=1.38,aecho=0.8:0.55:90|180:0.25|0.12',
  robot: 'highpass=f=180,lowpass=f=3500,tremolo=f=35:d=0.7,acrusher=bits=8:mix=0.3',
  funny: 'asetrate=48000*1.35,aresample=48000,atempo=0.74',
  radio: 'highpass=f=450,lowpass=f=2700,acrusher=bits=8:mix=0.45',
});
const MAX_INPUT = 10 * 1024 * 1024;
let busy = false;

export async function convertVoice(input, { effect = 'natural', format = 'wav', ffmpegPath, timeoutMs = 45000 } = {}) {
  if (!Buffer.isBuffer(input) || !input.length || input.length > MAX_INPUT) throw Error('التسجيل فارغ أو أكبر من 10 ميجابايت');
  if (!Object.hasOwn(VOICE_EFFECTS, effect) || !['wav', 'opus'].includes(format)) throw Error('خيار الصوت غير صالح');
  if (busy) throw Error('توجد معالجة صوت جارية، حاول بعد قليل');
  busy = true;
  try {
    const binary = ffmpegPath || resolveFfmpegPath({ externalDepsDir: process.env.BOT_EXTERNAL_DEPS_DIR || '' });
    const output = format === 'wav'
      ? ['-c:a', 'pcm_s16le', '-f', 'wav']
      : ['-c:a', 'libopus', '-b:a', '48k', '-vbr', 'on', '-f', 'ogg'];
    const args = ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'pipe', '-i', 'pipe:0', '-vn', '-t', '120', '-ac', '1', '-ar', '24000', '-af', `aresample=48000,${VOICE_EFFECTS[effect]}`, ...output, 'pipe:1'];
    return await new Promise((resolve, reject) => {
      let child;
      try { child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); }
      catch { reject(Error('FFmpeg غير متوفر؛ أعد تشغيل البوت وتحقق من تنزيله')); return; }
      const chunks = []; let size = 0, stderr = '', failure = '';
      const timer = setTimeout(() => { failure = 'انتهت مهلة معالجة الصوت'; child.kill('SIGKILL'); }, timeoutMs);
      child.stdout.on('data', chunk => {
        size += chunk.length;
        if (size > 13 * 1024 * 1024) { failure = 'نتيجة الصوت أكبر من الحد المسموح'; child.kill('SIGKILL'); }
        else chunks.push(chunk);
      });
      child.stderr.on('data', chunk => { if (stderr.length < 2000) stderr += String(chunk).slice(0, 2000); });
      child.stdin.on('error', () => {});
      child.on('error', () => { failure = 'FFmpeg غير متوفر؛ أعد تشغيل البوت وتحقق من تنزيله'; });
      child.on('close', code => {
        clearTimeout(timer);
        if (failure || code !== 0 || !size) reject(Error(failure || 'تعذّرت معالجة التسجيل؛ جرّب تسجيله مرة أخرى'));
        else resolve(Buffer.concat(chunks));
      });
      child.stdin.end(input);
    });
  } finally { busy = false; }
}
