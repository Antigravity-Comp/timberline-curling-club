// Zero-asset procedural WebAudio synthesizer for Timberline Curling Club:
// Generates pebbled-ice granite sliding rumble, rhythmic twin-broom bristle swoosh,
// multi-mode Ailsa granite collision clacks, and clubhouse end-bell chimes offline.

export function createCurlingAudioEngine() {
  let ctx = null;
  let noiseBuffer = null;
  let slideSource = null;
  let slideGain = null;
  let slideFilter = null;
  let sweepGain = null;
  let sweepFilter = null;
  let muted = false;
  let scrubTickTimer = 0;

  function ensureContext() {
    if (muted || typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;

    if (!ctx) {
      try {
        ctx = new AudioCtor();
        const sampleRate = ctx.sampleRate;
        const length = sampleRate * 2;
        noiseBuffer = ctx.createBuffer(1, length, sampleRate);
        const channel = noiseBuffer.getChannelData(0);
        let brown = 0;
        for (let i = 0; i < length; i += 1) {
          const white = Math.random() * 2 - 1;
          brown = (brown + 0.04 * white) / 1.04;
          channel[i] = brown * 1.9 + white * 0.22;
        }

        slideSource = ctx.createBufferSource();
        slideSource.buffer = noiseBuffer;
        slideSource.loop = true;

        slideFilter = ctx.createBiquadFilter();
        slideFilter.type = 'lowpass';
        slideFilter.frequency.value = 140;
        slideFilter.Q.value = 1.8;

        slideGain = ctx.createGain();
        slideGain.gain.value = 0.0001;

        sweepFilter = ctx.createBiquadFilter();
        sweepFilter.type = 'bandpass';
        sweepFilter.frequency.value = 1850;
        sweepFilter.Q.value = 2.4;

        sweepGain = ctx.createGain();
        sweepGain.gain.value = 0.0001;

        slideSource.connect(slideFilter);
        slideFilter.connect(slideGain);
        slideGain.connect(ctx.destination);

        slideSource.connect(sweepFilter);
        sweepFilter.connect(sweepGain);
        sweepGain.connect(ctx.destination);

        slideSource.start();
      } catch {
        ctx = null;
      }
    }

    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  return {
    unlock() {
      ensureContext();
    },
    isMuted() {
      return muted;
    },
    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (muted && slideGain && sweepGain && ctx) {
        slideGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        sweepGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
      }
      return muted;
    },
    getContext() {
      return ensureContext();
    },
    getNodes() {
      return { ctx, noiseBuffer, slideGain, slideFilter, sweepGain, sweepFilter };
    },
    advanceScrubTimer(dt) {
      scrubTickTimer += dt;
      return scrubTickTimer;
    },
  };
}

export function updateSlidingRoarAndSweepAudio(audio, { maxStoneSpeedFtS, isSweeping, dt }) {
  if (!audio || audio.isMuted()) return;
  const { ctx, slideGain, slideFilter, sweepGain, sweepFilter } = audio.getNodes();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const normSpeed = Math.max(0, Math.min(1, maxStoneSpeedFtS / 24));

  if (normSpeed > 0.02) {
    slideFilter.frequency.setTargetAtTime(95 + normSpeed * 240, now, 0.05);
    slideGain.gain.setTargetAtTime(0.02 + normSpeed * 0.085, now, 0.05);
  } else {
    slideGain.gain.setTargetAtTime(0.0001, now, 0.06);
  }

  if (isSweeping && normSpeed > 0.03) {
    const phase = audio.advanceScrubTimer(dt) * Math.PI * 2 * 7.4;
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(phase));
    sweepFilter.frequency.setTargetAtTime(1500 + pulse * 950, now, 0.02);
    sweepGain.gain.setTargetAtTime(0.045 * pulse, now, 0.02);
  } else {
    sweepGain.gain.setTargetAtTime(0.0001, now, 0.04);
  }
}

export function playGraniteCollisionClack(audio, impactSpeedFtS = 10) {
  if (!audio || audio.isMuted()) return;
  const ctx = audio.getContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const intensity = Math.max(0.12, Math.min(1.0, impactSpeedFtS / 20));
  const modes = [
    { freq: 410, gain: 0.24, decay: 0.14 },
    { freq: 920, gain: 0.30, decay: 0.09 },
    { freq: 1760, gain: 0.20, decay: 0.055 },
    { freq: 2940, gain: 0.12, decay: 0.032 },
  ];

  for (const mode of modes) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(mode.freq * (0.98 + Math.random() * 0.04), now);
    osc.frequency.exponentialRampToValueAtTime(mode.freq * 0.88, now + mode.decay);

    env.gain.setValueAtTime(Math.max(0.001, mode.gain * intensity), now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + mode.decay);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + mode.decay + 0.01);
  }
}

export function playEndScoredBellChime(audio, pointsScored = 1) {
  if (!audio || audio.isMuted()) return;
  const ctx = audio.getContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const notes = pointsScored > 0 ? [523.25, 659.25, 783.99] : [440, 392];

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.09;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    env.gain.setValueAtTime(0.09, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.44);
  });
}
