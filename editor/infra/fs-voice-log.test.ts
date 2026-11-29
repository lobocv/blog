import { appendFile, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MemoryVoiceLog } from '../app/testing/fakes.ts';
import { proposal, voiceLogContract } from './contracts/voice-log.ts';
import { FsVoiceLog } from './fs-voice-log.ts';

voiceLogContract('memory', async () => new MemoryVoiceLog());
voiceLogContract('file', async () => new FsVoiceLog(await mkdtemp(join(tmpdir(), 'voice-'))));

it('writes one line per entry to writing/voice/feedback.jsonl', async () => {
  const root = await mkdtemp(join(tmpdir(), 'voice-'));
  await new FsVoiceLog(root).add([proposal('k'), proposal('k2')]);
  const lines = (await readFile(join(root, 'writing/voice/feedback.jsonl'), 'utf8')).trimEnd().split('\n');
  expect(lines.map((l) => JSON.parse(l).key)).toEqual(['k', 'k2']);
});

it("skips lines it can't read and keeps the rest, even after a line cut short", async () => {
  const root = await mkdtemp(join(tmpdir(), 'voice-'));
  await mkdir(join(root, 'writing/voice'), { recursive: true });
  await appendFile(join(root, 'writing/voice/feedback.jsonl'), `${JSON.stringify(proposal('k'))}\n${JSON.stringify({ type: 'nope' })}\n{"key": "cut sh`);
  const log = new FsVoiceLog(root);
  await log.add([proposal('after')]);
  expect((await log.list()).map((x) => x.key)).toEqual(['k', 'after']);
});
