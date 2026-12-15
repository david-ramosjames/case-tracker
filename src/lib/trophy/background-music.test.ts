import assert from "node:assert/strict";
import { it } from "node:test";
import { createBackgroundMusic } from "../../components/trophy/background-music";

// A manual audio clock lets us test the mix without opening a sound device.
function room(decode = async () => ({})) {
  const gains: { targets: [number, number][] }[] = [];
  const sources: { loop: boolean; playing: boolean }[] = [];
  const context = {
    currentTime: 7,
    destination: {},
    decodeAudioData: decode,
    createGain() {
      const targets: [number, number][] = [];
      gains.push({ targets });
      return {
        connect: (node: unknown) => node,
        gain: {
          setTargetAtTime: (value: number, at: number) => targets.push([value, at]),
          cancelScheduledValues: (at: number) => {
            while (targets.length && targets[targets.length - 1][1] >= at) targets.pop();
          },
        },
      };
    },
    createBufferSource() {
      const source = {
        loop: false, playing: false,
        connect: (node: unknown) => node,
        start() { source.playing = true; },
        stop() { source.playing = false; },
      };
      sources.push(source);
      return source;
    },
  };
  return { music: createBackgroundMusic(context as unknown as AudioContext), gains, sources, context };
}

it("loads only on demand and restores the selected volume after a fanfare or early close", async t => {
  const fetchTrack = t.mock.method(globalThis, "fetch", async () => new Response("sample"));
  const { music, gains, sources, context } = room();
  assert.equal(fetchTrack.mock.callCount(), 0);
  assert.ok(await music.play(60));
  assert.ok(sources[0].playing && sources[0].loop);
  const [duck, level] = gains;
  music.softenUntil(11);
  assert.ok(duck.targets[0][0] < 1);
  assert.deepEqual(duck.targets.at(-1), [1, 11]);
  context.currentTime = 8;
  music.setVolume(30);
  const quieter = level.targets.at(-1)![0];
  assert.ok(quieter > 0 && quieter < level.targets[0][0]);
  music.restore();
  assert.deepEqual(duck.targets.at(-1), [1, 8]);
  assert.ok(duck.targets.every(([, at]) => at < 11));
  assert.equal(level.targets.at(-1)![0], quieter);
  music.stop();
  assert.equal(sources[0].playing, false);
});

it("never starts a canceled decode, even if the user switches music straight back on", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("sample"));
  let ready!: () => void;
  let finish!: (result: object) => void;
  const decoding = new Promise<void>(resolve => { ready = resolve; });
  const first = new Promise<object>(resolve => { finish = resolve; });
  let count = 0;
  const { music, sources } = room(async () => {
    ready();
    return ++count === 1 ? first : {};
  });
  const pending = music.play(60);
  await decoding;
  music.stop();
  assert.ok(await music.play(50));
  finish({});
  assert.equal(await pending, false);
  assert.equal(sources.length, 1);
  assert.ok(sources[0].playing);
});

it("silences the room during the entrance and restores it without restarting the track", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("sample"));
  const { music, gains, sources, context } = room();
  await music.play(38);
  const [duck, level] = gains;
  const before = level.targets.at(-1);
  const restore = music.hush();
  assert.deepEqual(duck.targets.at(-1), [0, 7]);
  context.currentTime = 14;
  restore();
  assert.deepEqual(duck.targets.at(-1), [1, 14]);
  assert.deepEqual(level.targets.at(-1), before);
  assert.equal(sources.length, 1);
  assert.ok(sources[0].playing);
});

it("can retry after a failed music request", async t => {
  let failed = false;
  t.mock.method(globalThis, "fetch", async () => {
    if (failed) return new Response("sample");
    failed = true;
    return new Response(null, { status: 503 });
  });
  const { music, sources } = room();
  await assert.rejects(music.play(60), /load Trophy Room music/);
  assert.equal(sources.length, 0);
  assert.ok(await music.play(60));
});
