import { useEffect } from "react";
import { useSettings } from "@/lib/settings";

type Kind = "rain" | "hearth" | "cafe" | "brown";

/** Generates looping ambient noise with Web Audio — no audio files needed. */
function buildGraph(ctx: AudioContext, kind: Kind, out: GainNode) {
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "brown" || kind === "cafe") {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  const stops: Array<() => void> = [];
  if (kind === "rain") {
    filter.type = "bandpass";
    filter.frequency.value = 1400;
    filter.Q.value = 0.5;
  } else if (kind === "hearth") {
    filter.type = "lowpass";
    filter.frequency.value = 600;
    // crackles
    const id = setInterval(() => {
      if (Math.random() > 0.55) return;
      const o = ctx.createBufferSource();
      const b = ctx.createBuffer(1, 600, ctx.sampleRate);
      const cd = b.getChannelData(0);
      for (let i = 0; i < cd.length; i++) cd[i] = (Math.random() * 2 - 1) * (1 - i / cd.length);
      o.buffer = b;
      const g = ctx.createGain();
      g.gain.value = 0.4 + Math.random() * 0.6;
      o.connect(g).connect(out);
      o.start();
    }, 140);
    stops.push(() => clearInterval(id));
  } else if (kind === "cafe") {
    filter.type = "bandpass";
    filter.frequency.value = 500;
    filter.Q.value = 0.8;
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 0.3;
    lg.gain.value = 150;
    lfo.connect(lg).connect(filter.frequency);
    lfo.start();
    stops.push(() => lfo.stop());
  } else {
    filter.type = "lowpass";
    filter.frequency.value = 900;
  }
  src.connect(filter).connect(out);
  src.start();
  return () => {
    src.stop();
    stops.forEach((s) => s());
  };
}

export function AmbientSound() {
  const { ambient, ambientVol } = useSettings();

  useEffect(() => {
    if (ambient === "off") return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    const stop = buildGraph(ctx, ambient, out);
    out.gain.linearRampToValueAtTime(ambientVol * 0.5, ctx.currentTime + 1.2);
    const resume = () => void ctx.resume();
    window.addEventListener("pointerdown", resume, { once: true });
    (window as unknown as { __ambientGain?: GainNode }).__ambientGain = out;
    return () => {
      window.removeEventListener("pointerdown", resume);
      stop();
      void ctx.close();
    };
    // volume handled separately
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ambient]);

  useEffect(() => {
    const g = (window as unknown as { __ambientGain?: GainNode }).__ambientGain;
    if (g) g.gain.setTargetAtTime(ambientVol * 0.5, g.context.currentTime, 0.1);
  }, [ambientVol]);

  return null;
}
