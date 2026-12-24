import assert from 'node:assert/strict';
import test from 'node:test';
import { logRecords, parseLogRecord, recordCounts } from '../src/index.ts';

const md = `# T

## Details
- 2026-01-01 00:00 assumption: not in the log

## Log

- 2026-12-04 04:02 dispatcher started builder
- 2026-12-04 04:10 assumption: the planner may not edit project.md
- 2026-12-04 04:11 decision: add a decision verb
- 2026-12-04 04:12 assumption:
- 2026-12-04 04:13 notes about an assumption: later
- assumption: no stamp

## Result
- 2026-12-04 04:20 decision: after the log
`;

test('logRecords lists assumptions and decisions of the Log with timestamps', () => {
  assert.deepEqual(logRecords(md), [
    { kind: 'assumption', ts: '2026-12-04 04:10', text: 'the planner may not edit project.md' },
    { kind: 'decision', ts: '2026-12-04 04:11', text: 'add a decision verb' },
    { kind: 'assumption', ts: '', text: 'no stamp' },
  ]);
  assert.deepEqual(recordCounts(logRecords(md)), { assumptions: 2, decisions: 1 });
});

test('parseLogRecord is exact about the prefix', () => {
  assert.equal(parseLogRecord('- 2026-01-01 00:00 Assumption: x'), null);
  assert.equal(parseLogRecord('2026-01-01 00:00 assumption: x'), null);
  assert.equal(parseLogRecord('- 2026-01-01 00:00 assumption: x')?.kind, 'assumption');
});

test('no Log section, no records', () => {
  assert.deepEqual(logRecords('# T\n'), []);
});
