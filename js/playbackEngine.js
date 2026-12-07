/**
 * High-Performance Temporal Playback Engine (ROADMAP §3.4).
 * Synchronized via requestAnimationFrame with non-accumulating time delta,
 * graceful speed adaptation on modest devices, and strict clean cancellation.
 */

export class TemporalPlaybackEngine {
  constructor(onFrame, onStateChange) {
    this.onFrame = onFrame;
    this.onStateChange = onStateChange;

    this.totalPeriods = 0;
    this.currentIndex = 0;
    this.playing = false;
    this.loop = false;
    this.speedObsPerSec = 20;

    this._rafId = null;
    this._lastTs = 0;
    this._accumMs = 0;

    // Telemetry for real-browser performance & stress verification
    this.telemetry = {
      framesRendered: 0,
      renderTimesMs: [],
      loopsCompleted: 0,
      startedAtMs: 0,
      effectiveObsPerSec: 0,
    };
  }

  configure(totalPeriods, startIndex = 0) {
    this.cancel();
    this.totalPeriods = Math.max(0, totalPeriods);
    this.currentIndex = Math.min(Math.max(0, startIndex), Math.max(0, this.totalPeriods - 1));
    this._notify();
  }

  setSpeed(obsPerSec) {
    this.speedObsPerSec = obsPerSec;
    this._accumMs = 0;
    this._notify();
  }

  setLoop(enabled) {
    this.loop = Boolean(enabled);
    this._notify();
  }

  jumpTo(index) {
    if (!this.totalPeriods) return;
    const clamped = Math.min(Math.max(0, index | 0), this.totalPeriods - 1);
    this.currentIndex = clamped;
    const ms = this.onFrame(this.currentIndex);
    this._recordRender(ms);
    this._notify();
  }

  step(delta) {
    if (!this.totalPeriods) return;
    let next = this.currentIndex + delta;
    if (next < 0) next = this.loop ? this.totalPeriods - 1 : 0;
    if (next >= this.totalPeriods) next = this.loop ? 0 : this.totalPeriods - 1;
    this.jumpTo(next);
  }

  restart() {
    this.jumpTo(0);
  }

  play() {
    if (this.playing || this.totalPeriods <= 1) return;
    if (this.currentIndex >= this.totalPeriods - 1) {
      this.currentIndex = 0;
    }
    this.playing = true;
    this._lastTs = performance.now();
    this._accumMs = 0;
    this.telemetry.startedAtMs = this._lastTs;
    this.telemetry.framesRendered = 0;
    this.telemetry.renderTimesMs = [];
    this._notify();
    this._rafId = requestAnimationFrame((ts) => this._tick(ts));
  }

  pause() {
    this.cancel();
  }

  togglePlay() {
    if (this.playing) this.pause();
    else this.play();
  }

  cancel() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    const wasPlaying = this.playing;
    this.playing = false;
    this._accumMs = 0;
    if (wasPlaying) this._notify();
  }

  _tick(ts) {
    if (!this.playing) return;
    const targetIntervalMs = 1000 / this.speedObsPerSec;
    const dt = ts - this._lastTs;
    this._lastTs = ts;

    // Cap accumulated time to 1 frame interval so modest devices degrade gracefully
    // without ever queuing backlog frames or freezing the UI.
    this._accumMs = Math.min(this._accumMs + dt, targetIntervalMs * 1.5);

    if (this._accumMs >= targetIntervalMs) {
      this._accumMs -= targetIntervalMs;
      let next = this.currentIndex + 1;
      if (next >= this.totalPeriods) {
        this.telemetry.loopsCompleted += 1;
        if (this.loop) {
          next = 0;
        } else {
          this.currentIndex = this.totalPeriods - 1;
          this.cancel();
          return;
        }
      }
      this.currentIndex = next;
      const renderMs = this.onFrame(this.currentIndex);
      this._recordRender(renderMs);
      const elapsedSec = Math.max((performance.now() - this.telemetry.startedAtMs) / 1000, 0.001);
      this.telemetry.effectiveObsPerSec = this.telemetry.framesRendered / elapsedSec;
      this._notify();
    }

    this._rafId = requestAnimationFrame((nextTs) => this._tick(nextTs));
  }

  _recordRender(ms) {
    if (typeof ms === "number" && Number.isFinite(ms)) {
      this.telemetry.framesRendered += 1;
      // Keep rolling window of last 1,000 frame times to guarantee bounded memory
      if (this.telemetry.renderTimesMs.length >= 1000) {
        this.telemetry.renderTimesMs.shift();
      }
      this.telemetry.renderTimesMs.push(ms);
    }
  }

  _notify() {
    this.onStateChange({
      playing: this.playing,
      loop: this.loop,
      speedObsPerSec: this.speedObsPerSec,
      currentIndex: this.currentIndex,
      totalPeriods: this.totalPeriods,
      activeRaf: this._rafId !== null,
    });
  }
}
