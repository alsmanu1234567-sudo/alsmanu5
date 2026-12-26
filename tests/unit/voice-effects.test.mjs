import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { convertVoice, VOICE_EFFECTS } from '../../services/voice-effects.mjs';

const ffmpegPath = process.env.FFMPEG_TEST_PATH;
test('presets validate inputs, constrain formats and handle missing executable', async () => {
  await assert.rejects(convertVoice(Buffer.alloc(0)), /فارغ/);
  await assert.rejects(convertVoice(Buffer.from('a'), {effect:'-i'}), /غير صالح/);
  await assert.rejects(convertVoice(Buffer.from('a'), {format:'mp3'}), /غير صالح/);
  await assert.rejects(convertVoice(Buffer.from('a'), {ffmpegPath:'/no/ffmpeg'}), /FFmpeg/);
});

test('all effects produce actual WAV previews and WhatsApp Opus; reject corrupt audio', {skip: !ffmpegPath}, async () => {
  const raw = execFileSync(ffmpegPath, ['-v','error','-f','lavfi','-i','sine=frequency=440:duration=1','-f','wav','pipe:1']);
  const previews = [];
  for (const effect of Object.keys(VOICE_EFFECTS)) {
    const wav = await convertVoice(raw, {ffmpegPath,effect});
    assert.equal(wav.subarray(0,4).toString(), 'RIFF');
    const opus = await convertVoice(wav, {ffmpegPath,format:'opus'});
    assert.equal(opus.subarray(0,4).toString(), 'OggS');
    previews.push(wav.toString('base64'));
  }
  assert.equal(new Set(previews).size, Object.keys(VOICE_EFFECTS).length);
  await assert.rejects(convertVoice(Buffer.from('not audio'), {ffmpegPath}), /تعذّرت/);
});
