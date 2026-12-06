import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LaneScheduler } from '../src/lanes.ts';

const tick = () => new Promise<void>((r) => setImmediate(r));

function gate() {
  let open!: () => void;
  let fail!: (e: Error) => void;
  const p = new Promise<void>((res, rej) => {
    open = res;
    fail = rej;
  });
  return { p, open, fail };
}

for (const cap of [1, 2, 3, 5]) {
  test(`at most ${cap} units run in a lane for cap ${cap}`, async () => {
    const s = new LaneScheduler({ network: cap, heavy: 1 });
    let cur = 0;
    let max = 0;
    const gates = Array.from({ length: 8 }, gate);
    const all = gates.map((g, i) =>
      s.submit('network', `T-${i}`, async () => {
        cur++;
        max = Math.max(max, cur);
        await g.p;
        cur--;
      }),
    );
    await tick();
    assert.equal(cur, Math.min(cap, 8));
    for (const g of gates) {
      g.open();
      await tick();
    }
    await Promise.all(all);
    assert.equal(max, Math.min(cap, 8));
  });
}

test('lanes have separate caps', async () => {
  const s = new LaneScheduler({ network: 1, heavy: 1 });
  const a = gate();
  const b = gate();
  let n = 0;
  let h = 0;
  const pn = s.submit('network', 'A', async () => {
    n++;
    await a.p;
  });
  const ph = s.submit('heavy', 'B', async () => {
    h++;
    await b.p;
  });
  await tick();
  assert.deepEqual([n, h], [1, 1]);
  a.open();
  b.open();
  await Promise.all([pn, ph]);
});

test('units of one task never overlap, units of two tasks do', async () => {
  const s = new LaneScheduler({ network: 5, heavy: 5 });
  const order: string[] = [];
  const g1 = gate();
  const g2 = gate();
  const gb = gate();
  const a1 = s.submit('network', 'A', async () => {
    order.push('a1+');
    await g1.p;
    order.push('a1-');
  });
  const a2 = s.submit('heavy', 'A', async () => {
    order.push('a2+');
    await g2.p;
    order.push('a2-');
  });
  const b1 = s.submit('network', 'B', async () => {
    order.push('b1+');
    await gb.p;
    order.push('b1-');
  });
  await tick();
  assert.deepEqual(order, ['a1+', 'b1+']);
  g1.open();
  await tick();
  assert.deepEqual(order.slice(2), ['a1-', 'a2+']);
  g2.open();
  gb.open();
  await Promise.all([a1, a2, b1]);
});

test('a failing unit is reported to its caller and the others complete', async () => {
  const s = new LaneScheduler({ network: 2, heavy: 1 });
  const g = gate();
  const bad = s.submit('network', 'A', async () => {
    await g.p;
  });
  const badAgain = s.submit('network', 'A', async () => 'second');
  const ok = s.submit('network', 'B', async () => 'ok');
  const thrown = s.submit('heavy', 'C', () => {
    throw new Error('sync boom');
  });
  g.fail(new Error('boom'));
  await assert.rejects(bad, /boom/);
  await assert.rejects(thrown, /sync boom/);
  assert.equal(await ok, 'ok');
  assert.equal(await badAgain, 'second');
  await s.idle();
});

test('idle waits for every submitted unit', async () => {
  const s = new LaneScheduler({ network: 1, heavy: 1 });
  const done: number[] = [];
  for (let i = 0; i < 4; i++)
    s.submit('network', `T-${i}`, async () => {
      await tick();
      done.push(i);
    }).catch(() => {});
  await s.idle();
  assert.deepEqual(done, [0, 1, 2, 3]);
});

test('stop lets running units finish and starts none', async () => {
  const s = new LaneScheduler({ network: 1, heavy: 1 });
  const g = gate();
  let started = 0;
  const first = s.submit('network', 'A', async () => {
    started++;
    await g.p;
    return 'done';
  });
  const queued = s.submit('network', 'B', async () => {
    started++;
  });
  queued.catch(() => {});
  await tick();
  s.stop();
  g.open();
  assert.equal(await first, 'done');
  await s.idle();
  await tick();
  assert.equal(started, 1);
  assert.equal(s.stats().queued, 1);
  s.submit('heavy', 'C', async () => {
    started++;
  }).catch(() => {});
  await tick();
  assert.equal(started, 1);
  assert.equal(s.dropQueued(), 2);
  await assert.rejects(queued, /stopped/);
});

test('units of one task start in submission order across lanes', async () => {
  const s = new LaneScheduler({ network: 1, heavy: 1 });
  const order: string[] = [];
  const g = gate();
  const x = s.submit('network', 'X', async () => {
    order.push('X');
    await g.p;
  });
  const a1 = s.submit('network', 'A', async () => {
    order.push('A1');
  });
  const a2 = s.submit('heavy', 'A', async () => {
    order.push('A2');
  });
  await tick();
  g.open();
  await Promise.all([x, a1, a2]);
  assert.deepEqual(order, ['X', 'A1', 'A2']);
});

test('heavy lane: cap 1 runs setups one after the other, network work is not held; cap 2 overlaps', async () => {
  const { runHeavy, setHeavyCap } = await import('../src/lanes.ts');
  const run = async (cap: number) => {
    setHeavyCap({ dispatcher: { max_heavy_commands: cap } });
    let live = 0;
    let peak = 0;
    const g = gate();
    const unit = () =>
      runHeavy(async () => {
        live++;
        peak = Math.max(peak, live);
        await g.p;
        live--;
      });
    const a = unit();
    const b = unit();
    let netDone = false;
    const net = new LaneScheduler({ network: 2, heavy: 1 }).submit('network', 'C', async () => {
      netDone = true;
    });
    await net;
    await tick();
    assert.ok(netDone);
    g.open();
    await Promise.all([a, b]);
    return peak;
  };
  assert.equal(await run(1), 1);
  assert.equal(await run(2), 2);
});

test('heavy lane: a failing unit rejects and frees its slot', async () => {
  const { runHeavy, setHeavyCap } = await import('../src/lanes.ts');
  setHeavyCap({ dispatcher: { max_heavy_commands: 1 } });
  await assert.rejects(
    runHeavy(async () => {
      throw new Error('boom');
    }),
    /boom/,
  );
  assert.equal(await runHeavy(async () => 7), 7);
});
