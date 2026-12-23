/** Private, bounded combined log for the bootstrap and its child process. */
import { chmodSync, closeSync, constants, copyFileSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { StringDecoder } from 'node:string_decoder';

const MAX_LINE_CHARS = 256 * 1024;
const MAX_FILE_BYTES = 16 * 1024 * 1024;

// Keep the legacy log untouched, and never replace an existing destination.
export function prepareRuntimeLog({path, legacyPath, controlPath}) {
  mkdirSync(dirname(path), {recursive:true, mode:0o700});
  if (legacyPath) {
    try {
      const stat=lstatSync(legacyPath);
      if (!stat.isFile() || stat.isSymbolicLink()) throw Error('مسار السجل القديم ليس ملفاً عادياً');
      try { copyFileSync(legacyPath,path,constants.COPYFILE_EXCL); chmodSync(path,0o600); }
      catch(error) { if(error.code!=='EEXIST') throw error; }
    } catch(error) { if(error.code!=='ENOENT') throw error; }
  }
  if (controlPath) {
    try { writeFileSync(controlPath,'on\n',{flag:'wx',mode:0o600}); }
    catch(error) { if(error.code!=='EEXIST') throw error; }
  }
}

export function terminalLogEnabled(path) {
  if (!path) return false;
  let fd;
  try {
    fd=openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
    const stat=fstatSync(fd);
    if(!stat.isFile() || stat.size > 64) return false;
    const buf=Buffer.alloc(65), n=readSync(fd,buf,0,buf.length,0);
    return buf.subarray(0,n).toString('utf8').trim().toLowerCase()==='on';
  } catch(error) { return error.code==='ENOENT'; }
  finally { if(fd!==undefined) closeSync(fd); }
}

export function createRuntimeLog({ path, controlPath = null, maxLines = 2000, flushIntervalMs = 500, onError = () => {} }) {
  if (!path || !Number.isInteger(maxLines) || maxLines < 1) throw Error('Invalid runtime log options');
  const lines = [], partials = new Map(), decoders = new Map();
  const terminalOut = process.stdout.write.bind(process.stdout), terminalErr = process.stderr.write.bind(process.stderr);
  let dirty = false, closed = false, warned = false, timer = null, counter = 0, storedBytes = 0;
  const report = error => { if (!warned) { warned = true; try { onError(error); } catch {} } };
  const appendLine = line => { lines.push(line); storedBytes += Buffer.byteLength(line) + 1; while (lines.length > maxLines || storedBytes > MAX_FILE_BYTES) { const old = lines.shift(); storedBytes -= Buffer.byteLength(old) + 1; } };
  const boundedLine = text => text.length > MAX_LINE_CHARS ? '[… سطر طويل مقتطع …] ' + text.slice(-MAX_LINE_CHARS) : text;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  // Retain previous runs. Do not follow a pre-existing symbolic link.
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('مسار السجل ليس ملفاً عادياً');
    const fd = openSync(path, 'r');
    try {
      const size = fstatSync(fd).size, length = Math.min(size, MAX_FILE_BYTES), buf = Buffer.alloc(length);
      const count = readSync(fd, buf, 0, length, Math.max(0, size - length));
      let text = buf.subarray(0, count).toString('utf8');
      if (size > length) text = text.slice(text.indexOf('\n') + 1);
      const old = text.split('\n'); if (old.at(-1) === '') old.pop();
      for (const line of old.slice(-maxLines)) appendLine(boundedLine(line));
    } finally { closeSync(fd); }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const flush = () => {
    if (closed || !dirty) return;
    const current = [...lines, ...[...partials.values()].filter(Boolean)].slice(-maxLines);
    let content = current.length ? current.join('\n') + '\n' : '';
    while (Buffer.byteLength(content) > MAX_FILE_BYTES && current.length > 1) { current.shift(); content = current.join('\n') + '\n'; }
    const tmp = `${path}.${process.pid}.${++counter}.tmp`;
    let fd = null, created = false;
    try {
      fd = openSync(tmp, 'wx', 0o600); created = true;
      writeFileSync(fd, content, { encoding: 'utf8' }); closeSync(fd); fd = null;
      renameSync(tmp, path); created = false; chmodSync(path, 0o600); dirty = false; warned = false;
    } catch (error) {
      if (fd !== null) try { closeSync(fd); } catch {}
      if (created) try { unlinkSync(tmp); } catch {}
      report(error);
    }
  };
  const write = (source, chunk, encoding = 'utf8') => {
    if (closed || chunk == null) return;
    if (source !== 'phases' && controlPath && terminalLogEnabled(controlPath)) {
      try { (source.endsWith('stderr') ? terminalErr : terminalOut)(chunk); } catch {}
    }
    let decoder = decoders.get(source); if (!decoder) { decoder = new StringDecoder('utf8'); decoders.set(source, decoder); }
    const text = typeof chunk === 'string' ? chunk : decoder.write(Buffer.from(chunk));
    const pieces = ((partials.get(source) || '') + text).split('\n');
    partials.set(source, boundedLine(pieces.pop()));
    for (const line of pieces) appendLine(boundedLine(line.replace(/\r$/, '')));
    dirty = true;
  };
  const install = (stdout = process.stdout, stderr = process.stderr) => {
    const originals = [];
    for (const [stream, name] of [[stdout,'bootstrap-stdout'],[stderr,'bootstrap-stderr']]) {
      const original = stream.write; originals.push([stream, original]);
      stream.write = function(chunk, encoding, callback) {
        if (typeof encoding === 'function') { callback = encoding; encoding = 'utf8'; }
        try { write(name, chunk, encoding); if (callback) process.nextTick(callback); }
        catch (error) { report(error); if (callback) process.nextTick(callback, error); }
        return true;
      };
    }
    return () => { for (const [stream, original] of originals) stream.write = original; };
  };
  const close = () => {
    if (closed) return;
    for (const [source, decoder] of decoders) { const end = decoder.end(); if (end) write(source, end); }
    flush(); closed = true; if (timer) clearInterval(timer);
  };
  // Rewrite on startup as well: old logs are immediately reduced to the limit.
  dirty = true; flush();
  if (flushIntervalMs > 0) { timer = setInterval(flush, flushIntervalMs); timer.unref?.(); }
  return { write, flush, close, install };
}
