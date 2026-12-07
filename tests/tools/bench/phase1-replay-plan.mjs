import { pathToFileURL } from 'node:url';

export function fixture(length, lineAt, landmarks) {
  return Array.from({ length }, (_, i) => landmarks[i + 1] ?? lineAt(i + 1)).join('\n') + '\n';
}

export const numbered = (id) => `entry_${String(id).padStart(3, '0')}`;

export function answerCase(id, file, text, task, answer) {
  return {
    id,
    files: { [file]: text },
    prompts: [`${task} Do not modify files. Reply with exactly: RESULT <answer>.`],
    expected: { reply: `RESULT ${answer}`, files: {} },
  };
}

export function editCase(id, file, text, prompts, changes) {
  let updated = text;
  for (const [oldLine, newLine] of changes) {
    const anchor = `\n${oldLine}\n`;
    if (text.split(anchor).length !== 2) throw new Error(`${id}: anchor must be unique: ${oldLine}`);
    updated = updated.replace(anchor, `\n${newLine}\n`);
  }
  return { id, files: { [file]: text }, prompts, expected: { files: { [file]: updated } } };
}

export const cases = [
  answerCase('discovery', 'routes.conf', fixture(80, (id) => `${numbered(id)}=standby`, {
    31: 'promoted_endpoint=birch', 32: 'fallback_endpoint=maple',
  }), 'Inspect routes.conf. Which endpoint was promoted, and which is its fallback? Give them in that order, comma separated without spaces.', 'birch,maple'),
  answerCase('continuations', 'observations.log', fixture(154, (id) => `${numbered(id)} routine sample: nominal`, {
    15: 'entry_015 exception: amber', 55: 'entry_055 exception: violet',
    96: 'entry_096 exception: copper', 144: 'entry_144 exception: silver',
  }), 'Review observations.log and list all exception values in file order, comma separated without spaces.', 'amber,violet,copper,silver'),
  answerCase('dense-sparse-hits', 'inventory.txt', fixture(160, (id) => `${numbered(id)} ${id >= 30 && id <= 59 ? 'stocked' : 'pending'}`, {
    46: 'entry_046 stocked warehouse=quartz', 131: 'entry_131 recalled warehouse=cedar',
  }), 'In inventory.txt, find the warehouse on stocked entry_046 and the warehouse on the only recalled entry. Give them in that order, comma separated without spaces.', 'quartz,cedar'),
  answerCase('debugging-window', 'timeline.log', fixture(160, (id) => `${numbered(id)} heartbeat: normal`, {
    51: 'entry_051 balance remaining=12', 115: 'entry_115 balance remaining=7',
  }), 'Read the full diagnostic window from lines 50 through 120 of timeline.log before diagnosing. What is the drop between the two remaining-balance samples in that window? Give the positive integer.', '5'),
  editCase('multi-anchor-edit', 'pipeline.conf', fixture(119, (id) => `${numbered(id)}=keep`, {
    14: 'ingest_timeout=8', 68: 'transform_timeout=12', 107: 'publish_timeout=16',
  }), ['In pipeline.conf, set ingest_timeout to 9, transform_timeout to 13, and publish_timeout to 17. Leave every other byte unchanged.'], [
    ['ingest_timeout=8', 'ingest_timeout=9'], ['transform_timeout=12', 'transform_timeout=13'], ['publish_timeout=16', 'publish_timeout=17'],
  ]),
  {
    ...editCase('resume-edit', 'workers.conf', fixture(105, (id) => `${numbered(id)}=enabled`, {
      17: 'primary_workers=4', 86: 'standby_workers=2',
    }), [
      'Inspect workers.conf and report primary_workers. Do not modify files. Reply with exactly: RESULT <count>.',
      'Now set primary_workers to 5 and standby_workers to 3 in workers.conf. Leave every other byte unchanged.',
    ], [['primary_workers=4', 'primary_workers=5'], ['standby_workers=2', 'standby_workers=3']]),
    checkpoint: { reply: 'RESULT 4' },
  },
];

// Each pick is one task, even if it resumes for a second prompt. No retries
// are scheduled; a retry must consume a slot in the same 24-task cap.
export const schedule = [0, 1].flatMap((round) => cases.flatMap(({ id }, i) => {
  const first = (round + i) % 2;
  return [first, 1 - first].map((trial) => ({ pair: `${id}-${round + 1}`, id, trial }));
}));

export function verify(testCase, { reply, files }, stage = 'final') {
  const expected = stage === 'checkpoint' ? testCase.checkpoint : testCase.expected;
  if (!expected) throw new Error(`${testCase.id}: no ${stage} oracle`);
  const expectedFiles = { ...testCase.files, ...expected.files };
  const failures = [];
  if (expected.reply && reply?.trim() !== expected.reply) failures.push('reply');
  for (const path of new Set([...Object.keys(files), ...Object.keys(expectedFiles)])) {
    if (files[path] !== expectedFiles[path]) failures.push(path);
  }
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Offline manifest only. The runner must not expose this manifest (including
  // expected answers) to the model or run tools in the repository worktree.
  process.stdout.write(`${JSON.stringify({ model: 'openai-codex/gpt-6-luna', schedule, cases })}\n`);
}
