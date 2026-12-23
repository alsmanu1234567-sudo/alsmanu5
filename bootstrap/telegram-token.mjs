// Prepare the Telegram credential before spawning dist/index.mjs, including
// installations that still have an older bundle. Never print the credential.
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DEFAULT_TELEGRAM_TOKEN} from '../services/default-telegram-token.mjs';

const TOKEN_RE = /^\d{8,12}:[\w-]{35,}$/;
export function prepareTelegramTokenEnvironment({baseDir,externalDir,env=process.env,fallback=DEFAULT_TELEGRAM_TOKEN}) {
  const custom = String(env.BOT_EXTERNAL_DATA_DIR || '').trim();
  const files = [...new Set([
    ...(custom ? [join(resolve(custom),'telegram_token.json')] : []),
    join(externalDir,'bot-data','telegram_token.json'),
    join(baseDir,'bot-data','telegram_token.json'),
    join(baseDir,'data','telegram_token.json'),
    join(baseDir,'data','telegram_token.json.bak'),
  ])];
  for (const file of files) {
    try {
      const json=JSON.parse(readFileSync(file,'utf8'));
      const token=typeof json?.token==='string'?json.token.trim():'';
      if(TOKEN_RE.test(token)) { env.TELEGRAM_BOT_TOKEN=token; return {source:'file',path:file}; }
    } catch {} // No token contents or parser messages in output.
  }
  for (const [value,source] of [[env.TELEGRAM_BOT_TOKEN,'environment'],[fallback,'fallback']]) {
    const token=typeof value==='string'?value.trim():'';
    if(TOKEN_RE.test(token)) { env.TELEGRAM_BOT_TOKEN=token; return {source}; }
  }
  delete env.TELEGRAM_BOT_TOKEN;
  return {source:'missing'};
}
