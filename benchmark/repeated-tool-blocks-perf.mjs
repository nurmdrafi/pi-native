#!/usr/bin/env node
// Deterministic offline workload for the repeated tool output analyzer.
import { createHash } from 'node:crypto';
import { repeatedToolBlocks } from './lib/repeated-tool-blocks.mjs';

const previous = Array.from({ length: 80 }, (_, source) =>
  Array.from({ length: 140 }, (_, line) =>
    line >= 70 && line < 80
      ? 'shared diagnostic context '.repeat(3) + line
      : 'source ' + source + ' line ' + line + ' unique output').join('\n'));
const text = Array.from({ length: 180 }, (_, line) =>
  line >= 90 && line < 100
    ? 'shared diagnostic context '.repeat(3) + (line - 20)
    : 'new result line ' + line).join('\n');
const hash = createHash('sha256');
for (let i = 0; i < 20; i++) hash.update(JSON.stringify(repeatedToolBlocks(text, previous)));
console.log(hash.digest('hex'));
