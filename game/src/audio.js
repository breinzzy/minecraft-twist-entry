// All sound is synthesized here with WebAudio: no audio files, no downloads.
(function (global) {
  'use strict';

  var NUSA = global.NUSA;

  function Audio() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.ready = false;
  }

  Audio.prototype.init = function () {
    if (this.ready) return;
    var Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.32;
    this.master.connect(this.ctx.destination);

    // One second of white noise, reused for every percussive sound.
    var length = Math.floor(this.ctx.sampleRate * 1.0);
    var buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    this.ready = true;
  };

  Audio.prototype.resume = function () {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  };

  Audio.prototype.now = function () {
    return this.ctx ? this.ctx.currentTime : 0;
  };

  Audio.prototype.tone = function (freq, duration, type, volume, delay, slideTo) {
    if (!this.ready) return;
    var t0 = this.now() + (delay || 0);
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume || 0.2), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  };

  Audio.prototype.noise = function (duration, cutoff, volume, delay, type) {
    if (!this.ready) return;
    var t0 = this.now() + (delay || 0);
    var source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    var filter = this.ctx.createBiquadFilter();
    filter.type = type || 'lowpass';
    filter.frequency.setValueAtTime(cutoff || 900, t0);
    filter.Q.value = 0.7;
    var gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0002, volume || 0.2), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t0);
    source.stop(t0 + duration + 0.02);
  };

  Audio.prototype.mine = function (blockId) {
    var pitch = blockId === 3 || blockId === 6 ? 620 : 340;
    this.noise(0.13, pitch * 2.2, 0.28);
    this.tone(pitch * 0.5, 0.09, 'triangle', 0.09, 0, pitch * 0.34);
  };

  Audio.prototype.place = function () {
    this.tone(210, 0.08, 'square', 0.07, 0, 160);
    this.noise(0.05, 1800, 0.12, 0, 'bandpass');
  };

  Audio.prototype.jump = function () {
    this.tone(260, 0.13, 'sine', 0.09, 0, 430);
  };

  Audio.prototype.land = function () {
    this.noise(0.09, 500, 0.12);
  };

  Audio.prototype.footstep = function () {
    this.noise(0.045, 700, 0.05);
  };

  Audio.prototype.collect = function () {
    var notes = [784, 1046, 1318];
    for (var i = 0; i < notes.length; i += 1) {
      this.tone(notes[i], 0.5, 'sine', 0.17, i * 0.07);
      this.tone(notes[i] * 2, 0.3, 'triangle', 0.04, i * 0.07);
    }
  };

  Audio.prototype.crumble = function () {
    this.noise(0.75, 260, 0.16, 0, 'lowpass');
    this.noise(0.4, 800, 0.07, 0.08, 'bandpass');
    this.tone(72, 0.6, 'sine', 0.09, 0, 42);
  };

  Audio.prototype.deny = function () {
    this.tone(150, 0.12, 'square', 0.05);
  };

  Audio.prototype.win = function () {
    var notes = [523, 659, 784, 1046, 1318];
    for (var i = 0; i < notes.length; i += 1) {
      this.tone(notes[i], 0.9, 'triangle', 0.15, i * 0.13);
      this.tone(notes[i] * 0.5, 0.9, 'sine', 0.07, i * 0.13);
    }
  };

  Audio.prototype.lose = function () {
    var notes = [392, 330, 262, 196];
    for (var i = 0; i < notes.length; i += 1) {
      this.tone(notes[i], 0.7, 'triangle', 0.13, i * 0.16);
    }
    this.noise(1.4, 220, 0.12, 0, 'lowpass');
  };

  NUSA.Audio = Audio;
})(window);
