(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Fixed-timestep accumulator game loop driven by requestAnimationFrame.
   * Ensures consistent simulation physics across 60Hz, 120Hz, and 144Hz displays
   * while passing an interpolation factor (alpha) to the renderer.
   */
  class GameLoop {
    constructor(options) {
      this.fixedDt = options.fixedDt;
      this.maxFrameDt = options.maxFrameDt;
      this.maxSubSteps = options.maxSubSteps || 6;
      this.metricsSampleWindow = options.metricsSampleWindow || 0.5;
      this.onUpdate = options.onUpdate;
      this.onRender = options.onRender;

      this.running = false;
      this.rafId = null;
      this.lastTimestamp = 0;
      this.accumulator = 0;

      // Rolling frame/update metrics
      this.metricsTimer = 0;
      this.framesInWindow = 0;
      this.updatesInWindow = 0;
      this.metrics = {
        fps: 0,
        ups: 0,
        frameDt: this.fixedDt,
        totalFrames: 0,
      };

      this._tick = this._tick.bind(this);
    }

    start() {
      if (this.running) {
        return;
      }
      this.running = true;
      this.lastTimestamp = performance.now();
      this.accumulator = 0;
      this.rafId = requestAnimationFrame(this._tick);
    }

    stop() {
      this.running = false;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    /**
     * Call when the tab regains focus so elapsed background time doesn't cause a jump.
     */
    resetClock() {
      this.lastTimestamp = performance.now();
      this.accumulator = 0;
    }

    _tick(timestamp) {
      if (!this.running) {
        return;
      }

      const rawDt = (timestamp - this.lastTimestamp) / 1000;
      this.lastTimestamp = timestamp;

      // Clamp delta time to avoid spiral-of-death after pauses or tab switches
      const frameDt = Math.min(Math.max(rawDt, 0), this.maxFrameDt);
      this.accumulator += frameDt;
      this.metrics.frameDt = frameDt;

      let steps = 0;
      while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
        this.onUpdate(this.fixedDt);
        this.accumulator -= this.fixedDt;
        this.updatesInWindow += 1;
        steps += 1;
      }

      // Drop excess accumulated time if we hit the sub-step cap
      if (steps === this.maxSubSteps && this.accumulator > this.fixedDt) {
        this.accumulator = 0;
      }

      // Update smoothed FPS / UPS metrics
      this.framesInWindow += 1;
      this.metrics.totalFrames += 1;
      this.metricsTimer += rawDt > 0 ? Math.min(rawDt, this.maxFrameDt) : 0;

      if (this.metricsTimer >= this.metricsSampleWindow) {
        this.metrics.fps = this.framesInWindow / this.metricsTimer;
        this.metrics.ups = this.updatesInWindow / this.metricsTimer;
        this.metricsTimer = 0;
        this.framesInWindow = 0;
        this.updatesInWindow = 0;
      }

      const alpha = this.accumulator / this.fixedDt;
      this.onRender(alpha, this.metrics);

      this.rafId = requestAnimationFrame(this._tick);
    }
  }

  App.GameLoop = GameLoop;
})(window);
