// The music and the fanfare share the room's AudioContext. Keeping the volume
// and the temporary fade on separate nodes preserves the listener's setting.
export function createBackgroundMusic(ctx: AudioContext) {
  const duck = ctx.createGain();
  duck.connect(ctx.destination);
  let request: AbortController | undefined;
  let track: { source: AudioBufferSourceNode; level: GainNode } | undefined;
  let volume = 0;

  function setVolume(percent: number) {
    volume = .7 * (percent / 100) ** 2;
    track?.level.gain.setTargetAtTime(volume, ctx.currentTime, .035);
  }

  function stop() {
    request?.abort();
    request = undefined;
    if (!track) return;
    const { source, level } = track;
    track = undefined;
    level.gain.setTargetAtTime(0, ctx.currentTime, .035);
    source.stop(ctx.currentTime + .22);
  }

  async function play(percent: number): Promise<boolean> {
    stop();
    setVolume(percent);
    request = new AbortController();
    const { signal } = request;
    try {
      const response = await fetch("/trophy/starlight.mp3", { signal });
      if (!response.ok) throw new Error("Could not load Trophy Room music");
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      // Decode can finish after a second click or after leaving the Trophy Room.
      if (signal.aborted) return false;

      const source = ctx.createBufferSource();
      const level = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.connect(level).connect(duck);
      source.onended = () => level.disconnect();
      level.gain.value = 0;
      level.gain.setTargetAtTime(volume, ctx.currentTime, .13);
      source.start();
      track = { source, level };
      request = undefined;
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      request = undefined;
      throw error;
    }
  }

  function restore() {
    duck.gain.cancelScheduledValues(ctx.currentTime);
    duck.gain.setTargetAtTime(1, ctx.currentTime, .32);
  }

  function softenUntil(end: number) {
    duck.gain.cancelScheduledValues(ctx.currentTime);
    duck.gain.setTargetAtTime(.13, ctx.currentTime, .025);
    duck.gain.setTargetAtTime(1, end, .35);
  }

  function hush() {
    duck.gain.cancelScheduledValues(ctx.currentTime);
    duck.gain.setTargetAtTime(0, ctx.currentTime, .045);
    return restore;
  }

  return { play, setVolume, stop, softenUntil, restore, hush };
}
