/* =========================================================================
 * Abyss Survivor v7.2 (Web Edition) - js/audio.js
 * - Procedural Web Audio API SFX Engine (exact DSP port of CoreSystems.cs)
 * - 12-Step Rising Pitch XP Gem Scale, Blade/Crit/Zap/Meteor/Execute/Shrine
 * - Dual HTMLAudioElement BGM Player (bgm_abyss.wav & bgm_boss.wav)
 * ========================================================================= */
(function () {
  "use strict";

  const SaveSystem = window.SaveSystem;
  const SFX_SR = 44100;

  let ctx = null;
  let unlocked = false;
  let bgmNormal = null;
  let bgmBoss = null;
  let isBossBgmActive = false;
  let lastNonZeroBgmVol = 7;
  let lastNonZeroSfxVol = 8;

  let lastHitTick = 0;
  let lastXpTick = 0;
  let xpPitchStep = 0;
  let priorityUntilTick = 0;
  let hitCursor = 0;
  let critCursor = 0;

  // Pre-rendered AudioBuffers
  const buffers = {
    bladeHits: [null, null, null, null],
    crits: [null, null],
    xpNotes: new Array(12).fill(null),
    zapHit: null,
    meteorBoom: null,
    execute: null,
    perfectDash: null,
    brk: null,
    bomb: null,
    shrine: null,
    diamond: null,
    levelUp: null,
    legendary: null,
    curse: null,
    bossWarn: null,
    jackpot: null,
    revive: null,
    dash: null,
    click: null,
    buy: null
  };

  function seededRand(seed) {
    let s = seed | 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      return ((s >>> 0) / 4294967296);
    };
  }

  function toBuffer(samples) {
    if (!ctx) return null;
    const buf = ctx.createBuffer(1, samples.length, SFX_SR);
    buf.copyToChannel(samples, 0);
    return buf;
  }

  function buildBladeHit(pitch, seed) {
    const count = (SFX_SR * 0.068) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(seed);
    let phBody = 0, phWarm = 0, lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const atk = Math.min(1, t / 0.0032);
      const env = atk * Math.exp(-p * 4.8);

      // Smooth warm low-mid thump instead of clipped distortion
      const fBody = (72 + 128 * Math.exp(-t * 58)) * pitch;
      phBody += (2 * Math.PI * fBody) / SFX_SR;
      const body = Math.sin(phBody) * 0.54 * env;

      // Gentle woody/velvet harmonic overtone
      const fWarm = (240 + 180 * Math.exp(-t * 75)) * pitch;
      phWarm += (2 * Math.PI * fWarm) / SFX_SR;
      const warm = Math.sin(phWarm) * 0.20 * atk * Math.exp(-p * 6.5);

      // Softly low-passed air transient (no harsh metallic hiss)
      const white = rnd() * 2 - 1;
      lp += 0.14 * (white - lp);
      const air = lp * 0.22 * atk * Math.exp(-p * 8.5);

      out[i] = Math.tanh((body + warm + air) * 0.95) * 0.62;
    }
    return toBuffer(out);
  }

  function buildCritCleave(pitch, seed) {
    const count = (SFX_SR * 0.098) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(seed);
    let phBody = 0, phBell1 = 0, phBell2 = 0, lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const atk = Math.min(1, t / 0.0028);
      const env = atk * Math.exp(-p * 4.2);

      // Round punchy low-end
      const fBody = (64 + 165 * Math.exp(-t * 52)) * pitch;
      phBody += (2 * Math.PI * fBody) / SFX_SR;
      const body = Math.sin(phBody) * 0.56 * env;

      // Soft low-passed swoosh
      const white = rnd() * 2 - 1;
      lp += 0.18 * (white - lp);
      const cleave = lp * 0.20 * atk * Math.exp(-p * 7.2);

      // Pleasant warm harmonic chime (not piercing)
      phBell1 += (2 * Math.PI * 587.33 * pitch) / SFX_SR;
      phBell2 += (2 * Math.PI * 880.0 * pitch) / SFX_SR;
      const ring = (Math.sin(phBell1) * 0.18 + Math.sin(phBell2) * 0.11) * atk * Math.exp(-t * 28);

      out[i] = Math.tanh((body + cleave + ring) * 0.96) * 0.68;
    }
    return toBuffer(out);
  }

  function buildLightningZap() {
    const count = (SFX_SR * 0.090) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(2049);
    let ph = 0, phHi = 0, lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const atk = Math.min(1, t / 0.0025);
      const env = atk * Math.exp(-p * 4.4);

      const white = rnd() * 2 - 1;
      lp += 0.20 * (white - lp);

      const fHum = 140 + 260 * Math.exp(-t * 42);
      ph += (2 * Math.PI * fHum) / SFX_SR;
      phHi += (2 * Math.PI * (740 + 420 * Math.exp(-t * 55))) / SFX_SR;
      const tone = Math.sin(ph) * 0.36 + Math.sin(phHi) * 0.16;
      const spark = lp * 0.30 * Math.exp(-p * 6.0);
      out[i] = Math.tanh((tone + spark) * 0.95) * env * 0.60;
    }
    return toBuffer(out);
  }

  function buildMeteorBoom() {
    const count = (SFX_SR * 0.155) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(5521);
    let ph = 0, lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const atk = Math.min(1, t / 0.004);
      const env = atk * Math.exp(-p * 3.8);
      const f = 46 + 110 * Math.exp(-p * 7.5);
      ph += (2 * Math.PI * f) / SFX_SR;
      const sub = Math.sin(ph) * 0.64;

      const white = rnd() * 2 - 1;
      lp += 0.10 * (white - lp);
      out[i] = Math.tanh((sub + lp * 0.34) * 1.05) * env * 0.68;
    }
    return toBuffer(out);
  }

  function buildExecuteSlash() {
    const count = (SFX_SR * 0.11) | 0;
    const out = new Float32Array(count);
    let ph1 = 0, ph2 = 0;
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const atk = Math.min(1, t / 0.003);
      const env = atk * Math.exp(-p * 4.0);
      ph1 += (2 * Math.PI * (520 - 340 * p)) / SFX_SR;
      ph2 += (2 * Math.PI * (980 - 460 * p)) / SFX_SR;
      out[i] = Math.tanh((Math.sin(ph1) * 0.62 + Math.sin(ph2) * 0.28) * 1.05) * env * 0.66;
    }
    return toBuffer(out);
  }

  function buildXpNote(freq) {
    const count = (SFX_SR * 0.055) | 0;
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const atk = Math.min(1, t / 0.0018);
      const env = atk * Math.exp(-p * 5.2);
      const sig = Math.sin(2 * Math.PI * freq * t) * 0.72 + Math.sin(4 * Math.PI * freq * t) * 0.24;
      out[i] = sig * 0.48 * env;
    }
    return toBuffer(out);
  }

  function buildCrystalBreak() {
    const count = (SFX_SR * 0.115) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(4411);
    let ph1 = 0, ph2 = 0, bpLow = 0, bpBand = 0;
    for (let i = 0; i < count; i++) {
      const t = i / SFX_SR;
      const p = i / count;
      const env = Math.exp(-p * 4.2);
      const white = rnd() * 2 - 1;
      const fSvf = 2 * Math.sin(Math.PI * 1650 / SFX_SR);
      bpLow += fSvf * bpBand;
      bpBand += fSvf * (white - bpLow - 0.35 * bpBand);

      const f1 = t < 0.045 ? 1046.5 : 1567.98;
      ph1 += (2 * Math.PI * f1) / SFX_SR;
      ph2 += (2 * Math.PI * (f1 * 1.5)) / SFX_SR;
      const chime = (Math.sin(ph1) * 0.34 + Math.sin(ph2) * 0.20) * env;
      const crunch = bpBand * 0.55 * Math.exp(-p * 6.0);
      out[i] = Math.max(-0.9, Math.min(0.9, (chime + crunch) * 0.74));
    }
    return toBuffer(out);
  }

  function buildWhooshDash() {
    const count = (SFX_SR * 0.085) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(9012);
    let bpLow = 0, bpBand = 0, ph = 0;
    for (let i = 0; i < count; i++) {
      const p = i / count;
      const env = Math.sin(Math.PI * p);
      const white = rnd() * 2 - 1;
      const fSvf = 2 * Math.sin(Math.PI * (420 + 1100 * (1 - p)) / SFX_SR);
      bpLow += fSvf * bpBand;
      bpBand += fSvf * (white - bpLow - 0.55 * bpBand);
      ph += (2 * Math.PI * (320 - 190 * p)) / SFX_SR;
      out[i] = (bpBand * 0.58 + Math.sin(ph) * 0.35) * env * 0.65;
    }
    return toBuffer(out);
  }

  function buildSoulBomb() {
    const count = (SFX_SR * 0.26) | 0;
    const out = new Float32Array(count);
    const rnd = seededRand(7717);
    let ph = 0, phChoir = 0, bpLow = 0, bpBand = 0;
    for (let i = 0; i < count; i++) {
      const p = i / count;
      const env = Math.exp(-p * 3.4);
      ph += (2 * Math.PI * (44 + 190 * Math.exp(-p * 7))) / SFX_SR;
      phChoir += (2 * Math.PI * 880) / SFX_SR;
      const white = rnd() * 2 - 1;
      const fSvf = 2 * Math.sin(Math.PI * (500 + 1200 * (1 - p)) / SFX_SR);
      bpLow += fSvf * bpBand;
      bpBand += fSvf * (white - bpLow - 0.5 * bpBand);
      const boom = Math.tanh(Math.sin(ph) * 2.3) * 0.62 + bpBand * 0.35 + Math.sin(phChoir) * 0.18;
      out[i] = Math.max(-0.92, Math.min(0.92, boom * env * 0.80));
    }
    return toBuffer(out);
  }

  function buildChimeSeq(freqs, durs, vol) {
    let totalSec = 0;
    for (let i = 0; i < durs.length; i++) totalSec += durs[i];
    const totalSamples = (SFX_SR * totalSec) | 0;
    const out = new Float32Array(totalSamples);
    let idx = 0;
    for (let n = 0; n < freqs.length; n++) {
      const count = (SFX_SR * durs[n]) | 0;
      const f = freqs[n];
      for (let s = 0; s < count && idx < totalSamples; s++, idx++) {
        const p = s / Math.max(1, count);
        const atk = Math.min(1, s / (SFX_SR * 0.002));
        const env = atk * (1 - p * 0.68);
        const t = s / SFX_SR;
        const w = Math.sin(2 * Math.PI * f * t + 0.35 * Math.sin(4 * Math.PI * f * t)) * 0.72
                + Math.sin(4 * Math.PI * f * t) * 0.22;
        out[idx] = Math.max(-0.92, Math.min(0.92, w * vol * env * 0.92));
      }
    }
    return toBuffer(out);
  }

  function ensureBuffers() {
    if (buffers.click || !ctx) return;
    const pitches = [0.90, 0.97, 1.04, 1.12];
    for (let i = 0; i < 4; i++) buffers.bladeHits[i] = buildBladeHit(pitches[i], 3100 + i * 797);
    buffers.crits[0] = buildCritCleave(0.96, 8191);
    buffers.crits[1] = buildCritCleave(1.06, 13107);
    buffers.zapHit = buildLightningZap();
    buffers.meteorBoom = buildMeteorBoom();
    buffers.execute = buildExecuteSlash();
    buffers.perfectDash = buildChimeSeq([783.99, 1174.66, 1567.98], [0.025, 0.025, 0.075], 0.27);

    const xpFreqs = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98, 1760.0, 1975.53, 2349.32, 2637.02];
    for (let i = 0; i < 12; i++) buffers.xpNotes[i] = buildXpNote(xpFreqs[i]);

    buffers.brk = buildCrystalBreak();
    buffers.bomb = buildSoulBomb();
    buffers.shrine = buildChimeSeq([523.25, 659.25, 783.99, 1046.5, 1318.51], [0.048, 0.048, 0.048, 0.07, 0.18], 0.28);
    buffers.diamond = buildChimeSeq([987.77, 1318.51, 1760.0], [0.032, 0.032, 0.075], 0.24);
    buffers.levelUp = buildChimeSeq([523.25, 659.25, 783.99, 1046.5], [0.050, 0.050, 0.050, 0.14], 0.25);
    buffers.legendary = buildChimeSeq([587.33, 880.0, 1174.66, 1479.98, 1760.0], [0.045, 0.045, 0.045, 0.06, 0.22], 0.29);
    buffers.curse = buildChimeSeq([311.13, 277.18, 220.0, 164.81], [0.055, 0.055, 0.07, 0.18], 0.26);
    buffers.bossWarn = buildChimeSeq([196.0, 146.83, 196.0, 130.81], [0.13, 0.13, 0.13, 0.22], 0.30);
    buffers.jackpot = buildChimeSeq([523.25, 659.25, 783.99, 1046.5, 987.77, 1318.51, 1567.98], [0.045, 0.045, 0.045, 0.06, 0.05, 0.07, 0.24], 0.30);
    buffers.revive = buildChimeSeq([440, 554.37, 659.25, 880, 1108.73], [0.055, 0.055, 0.055, 0.075, 0.18], 0.28);
    buffers.dash = buildWhooshDash();
    buffers.click = buildChimeSeq([880, 1174.66], [0.020, 0.028], 0.19);
    buffers.buy = buildChimeSeq([659.25, 880, 1318.51], [0.036, 0.036, 0.095], 0.25);
  }

  function playBuf(buf, priorityMs) {
    if (SaveSystem.SfxVolume <= 0 || !ctx || !buf) return;
    const now = performance.now();
    if (priorityMs === 0 && now < priorityUntilTick) return;
    if (priorityMs > 0) priorityUntilTick = now + priorityMs;
    try {
      if (ctx.state === "suspended") ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      const norm = SaveSystem.SfxVolume / 10.0;
      g.gain.value = norm * (0.45 + 0.55 * norm) * 0.55;
      src.connect(g);
      g.connect(ctx.destination);
      src.start();
    } catch (e) { /* ignore */ }
  }

  function applyBgm() {
    if (!unlocked) return;
    const curve = [0, 0.07, 0.145, 0.23, 0.325, 0.43, 0.54, 0.655, 0.77, 0.885, 1.0];
    const vol = curve[SaveSystem.BgmVolume] * 0.48;

    const active = isBossBgmActive ? bgmBoss : bgmNormal;
    const inactive = isBossBgmActive ? bgmNormal : bgmBoss;

    if (inactive) {
      try { inactive.pause(); inactive.currentTime = 0; } catch (e) {}
    }
    if (!active) return;

    if (SaveSystem.BgmVolume <= 0) {
      try { active.pause(); } catch (e) {}
      return;
    }
    active.volume = vol;
    if (active.paused) {
      active.play().catch(() => {});
    }
  }

  const AudioEngine = {
    get BgmMuted() { return SaveSystem.BgmVolume <= 0; },
    get SfxMuted() { return SaveSystem.SfxVolume <= 0; },

    Init: function () {
      if (SaveSystem.BgmVolume > 0) lastNonZeroBgmVol = SaveSystem.BgmVolume;
      if (SaveSystem.SfxVolume > 0) lastNonZeroSfxVol = SaveSystem.SfxVolume;
      try {
        bgmNormal = new Audio("assets/bgm_abyss.wav");
        bgmNormal.loop = true;
        bgmNormal.preload = "auto";
        bgmBoss = new Audio("assets/bgm_boss.wav");
        bgmBoss.loop = true;
        bgmBoss.preload = "auto";
      } catch (e) {}
    },

    Unlock: function () {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          try {
            ctx = new AC();
            ensureBuffers();
          } catch (e) {}
        }
      }
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (!unlocked) {
        unlocked = true;
        applyBgm();
      }
    },

    SetBossMusic: function (bossActive) {
      if (isBossBgmActive === !!bossActive) return;
      isBossBgmActive = !!bossActive;
      applyBgm();
    },

    SetBgmVolume: function (vol) {
      const clamped = Math.max(0, Math.min(10, vol | 0));
      if (clamped > 0) lastNonZeroBgmVol = clamped;
      SaveSystem.BgmVolume = clamped;
      SaveSystem.Save();
      applyBgm();
    },

    SetSfxVolume: function (vol) {
      const clamped = Math.max(0, Math.min(10, vol | 0));
      if (clamped > 0) lastNonZeroSfxVol = clamped;
      SaveSystem.SfxVolume = clamped;
      SaveSystem.Save();
    },

    ToggleBgm: function () {
      if (SaveSystem.BgmVolume > 0) this.SetBgmVolume(0);
      else this.SetBgmVolume(Math.max(1, lastNonZeroBgmVol));
    },

    ToggleSfx: function () {
      if (SaveSystem.SfxVolume > 0) this.SetSfxVolume(0);
      else this.SetSfxVolume(Math.max(1, lastNonZeroSfxVol));
    },

    PlayWeaponHit: function (crit, weaponKind) {
      if (SaveSystem.SfxVolume <= 0 || !ctx) return;
      const now = performance.now();
      if (now < priorityUntilTick) return;
      if (weaponKind === 2) {
        if (now - lastHitTick < 70) return;
        lastHitTick = now;
        playBuf(buffers.meteorBoom, 65);
        return;
      }
      if (weaponKind === 1) {
        if (now - lastHitTick < 62) return;
        lastHitTick = now;
        playBuf(buffers.zapHit, 45);
        return;
      }
      if (crit) {
        if (now - lastHitTick < 54) return;
        lastHitTick = now;
        critCursor = (critCursor + 1) & 1;
        playBuf(buffers.crits[critCursor], 35);
      } else {
        if (now - lastHitTick < 68) return;
        lastHitTick = now;
        hitCursor = (hitCursor + 1) & 3;
        playBuf(buffers.bladeHits[hitCursor], 0);
      }
    },

    PlayXpGemPickup: function () {
      if (SaveSystem.SfxVolume <= 0 || !ctx) return;
      const now = performance.now();
      if (now < priorityUntilTick) return;
      if (now - lastXpTick < 46) return;
      if (now - lastXpTick > 650) xpPitchStep = 0;
      else if (xpPitchStep < 11) xpPitchStep++;
      lastXpTick = now;
      playBuf(buffers.xpNotes[xpPitchStep], 0);
    },

    PlayHitSample: function () { hitCursor = (hitCursor + 1) & 3; playBuf(buffers.bladeHits[hitCursor], 80); },
    PlayExecute: function () { playBuf(buffers.execute, 65); },
    PlayPerfectDash: function () { playBuf(buffers.perfectDash, 140); },
    PlayBreak: function () { playBuf(buffers.brk, 95); },
    PlayBomb: function () { playBuf(buffers.bomb, 240); },
    PlayShrine: function () { playBuf(buffers.shrine, 300); },
    PlayDiamond: function () { playBuf(buffers.diamond, 130); },
    PlayLevelUp: function () { playBuf(buffers.levelUp, 260); },
    PlayLegendaryOpen: function () { playBuf(buffers.legendary, 320); },
    PlayCurseOpen: function () { playBuf(buffers.curse, 280); },
    PlayBossWarn: function () { playBuf(buffers.bossWarn, 450); },
    PlayJackpot: function () { playBuf(buffers.jackpot, 420); },
    PlayRevive: function () { playBuf(buffers.revive, 380); },
    PlayDash: function () { playBuf(buffers.dash, 75); },
    PlayClick: function () { playBuf(buffers.click, 55); },
    PlayBuy: function () { playBuf(buffers.buy, 160); }
  };

  window.AudioEngine = AudioEngine;
})();
