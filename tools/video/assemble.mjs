// Narrates each scene with Piper TTS (voice en_US-libritts_r-medium, CC BY 4.0) and assembles the MP4 with ffmpeg.
// Usage: PIPER_PY=/path/to/venv/bin/python VOICE=/path/to/en_US-libritts_r-medium.onnx node assemble.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const B = join(here, 'build');
const scenes = JSON.parse(readFileSync(join(here, 'scenes.json'), 'utf8'));
const PY = process.env.PIPER_PY || 'python3', VOICE = process.env.VOICE, SPK = process.env.SPEAKER || '0';
if (!VOICE) throw new Error('set VOICE to the Piper .onnx voice');
for (const d of ['audio', 'clips']) mkdirSync(join(B, d), { recursive: true });
const ts = (s) => new Date(s * 1000).toISOString().substr(11, 12).replace('.', ',');
let t = 0, srt = '', list = '';
scenes.forEach((s, i) => {
  const wav = join(B, 'audio', s.id + '.wav');
  execFileSync(PY, ['-m', 'piper', '-m', VOICE, '-s', SPK, '--sentence-silence', '0.25', '-f', wav], { input: s.say, stdio: ['pipe', 'ignore', 'ignore'] });
  const a = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString());
  const d = +(a + 1.1).toFixed(2);
  const clip = join(B, 'clips', s.id + '.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-i', join(B, 'frames', s.id + '.png'), '-i', wav,
    '-filter_complex', '[0:v]scale=1920:1080,format=yuv420p,fade=t=in:st=0:d=0.35,fade=t=out:st=' + (d - 0.35).toFixed(2) + ':d=0.35[v];[1:a]adelay=450|450,apad,aresample=48000[a]',
    '-map', '[v]', '-map', '[a]', '-t', String(d), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-ac', '2', clip]);
  list += "file 'clips/" + s.id + ".mp4'\n";
  srt += (i + 1) + '\n' + ts(t + 0.45) + ' --> ' + ts(t + d - 0.3) + '\n' + s.say + '\n\n';
  t += d;
  console.log('scene', s.id, d + 's');
});
writeFileSync(join(B, 'list.txt'), list); writeFileSync(join(B, 'captions.srt'), srt);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(B, 'list.txt'), '-c', 'copy', join(B, 'fixrelay-demo.mp4')]);
console.log('total', t.toFixed(1) + 's -> build/fixrelay-demo.mp4');
