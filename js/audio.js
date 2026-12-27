window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.AudioFX = (function () {
  let ctx = null;

  function getContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function isEnabled() {
    const s = window.TrackerApp.Storage.getState();
    return s.settings.soundEnabled !== false;
  }

  function toggle() {
    const s = window.TrackerApp.Storage.getState();
    s.settings.soundEnabled = !isEnabled();
    window.TrackerApp.Storage.save();
    if (s.settings.soundEnabled) play('click');
    return s.settings.soundEnabled;
  }

  function tone(freq, startOffset, duration, type, volume) {
    const c = getContext();
    if (!c) return;
    const now = c.currentTime + startOffset;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function play(effect) {
    if (!isEnabled()) return;
    try {
      switch (effect) {
        case 'gain':
          tone(587.33, 0, 0.12, 'triangle', 0.09);
          tone(880, 0.09, 0.18, 'triangle', 0.09);
          break;
        case 'complete':
          tone(523.25, 0, 0.12, 'triangle', 0.09);
          tone(659.25, 0.09, 0.12, 'triangle', 0.09);
          tone(783.99, 0.18, 0.14, 'triangle', 0.09);
          tone(1046.5, 0.28, 0.28, 'sine', 0.11);
          break;
        case 'spend':
          tone(440, 0, 0.1, 'sine', 0.07);
          tone(329.63, 0.08, 0.16, 'sine', 0.07);
          break;
        case 'penalty':
          tone(220, 0, 0.16, 'sawtooth', 0.06);
          tone(164.81, 0.14, 0.24, 'sawtooth', 0.06);
          break;
        case 'click':
        default:
          tone(660, 0, 0.05, 'sine', 0.04);
          break;
      }
    } catch (e) {
      // Ignore audio errors on restricted autoplay
    }
  }

  return { play, toggle, isEnabled };
})();
