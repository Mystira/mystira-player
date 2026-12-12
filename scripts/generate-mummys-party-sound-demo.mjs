import { mkdir, rename, stat, unlink, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'scripts/mummys-party-voices.af.config.json'), 'utf8'));
const output = path.join(root, 'public/mummys-party/audio/af');
const clips = [
  ['study-binne-bin.mp3', 'bin'],
  ['study-binne-ne.mp3', 'ne'],
  ['study-binne-blend.mp3', 'binne'],
  ['study-binne-word.mp3', 'binne'],
  ['study-letter-b.mp3', 'B'],
  ['study-letter-i.mp3', 'I'],
  ['study-letter-n.mp3', 'N'],
  ['study-letter-e.mp3', 'E'],
];
const missing = [];
for (const [file, text] of clips) {
  try { if ((await stat(path.join(output, file))).size < 1000) missing.push([file, text]); }
  catch { missing.push([file, text]); }
}
console.log(`Afrikaans sound demo: ${clips.length} clips, ${missing.length} missing, ${missing.reduce((n, [, text]) => n + text.length, 0)} new characters.`);
if (!process.argv.includes('--generate')) process.exit(0);
const key = process.env.ELEVENLABS_API_KEY;
if (missing.length && !key) throw new Error('ELEVENLABS_API_KEY is required.');
await mkdir(output, { recursive: true });
for (const [index, [file, text]] of missing.entries()) {
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.voices.ghost)}?output_format=${encodeURIComponent(config.outputFormat)}`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: config.model, language_code: 'af' }),
  });
  if (!response.ok) throw new Error(`Sound demo generation failed at clip ${index + 1}: HTTP ${response.status}.`);
  if (!(response.headers.get('content-type') ?? '').includes('audio/')) throw new Error(`Clip ${index + 1} was not audio.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1000) throw new Error(`Clip ${index + 1} was unexpectedly short.`);
  const destination = path.join(output, file);
  const temporary = `${destination}.partial`;
  try { await writeFile(temporary, bytes); await rename(temporary, destination); }
  finally { await unlink(temporary).catch(() => {}); }
  console.log(`Saved sound demo clip ${index + 1}/${missing.length}: ${file}`);
}
