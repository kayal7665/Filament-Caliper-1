(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Layered HTML5 Canvas rendering system with DPR scaling and aspect-preserving resize.
   * All draw methods operate in logical coordinates (config.canvas.width x height).
   */
  class Renderer {
    constructor(canvas, config) {
      if (!canvas) {
        throw new Error('Renderer requires a valid <canvas> element.');
      }

      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.config = config;

      this.logicalWidth = config.canvas.width;
      this.logicalHeight = config.canvas.height;
      this.dpr = 1;
      this.displayWidth = this.logicalWidth;
      this.displayHeight = this.logicalHeight;

      this.showDebug = Boolean(config.render.debugDefault);

      // Laboratory backdrop (cached static scene + live animated elements)
      this.background = App.LabBackground ? new App.LabBackground(config) : null;

      // Camera transform state (ready for panning, zooming, or screen shake)
      this.camera = {
        x: 0,
        y: 0,
        zoom: 1,
      };

      // Registered draw layers executed in order each frame
      this.layers = [
        (ctx, state, alpha) => this.drawBackground(ctx, state, alpha),
        (ctx, state, alpha) => this.drawWorld(ctx, state, alpha),
        (ctx, state, alpha) => this.drawEffects(ctx, state, alpha),
        (ctx, state, alpha) => this.drawHUD(ctx, state, alpha),
      ];

      this.resize();
    }

    /**
     * Fit the canvas cleanly inside the viewport while preserving logical aspect ratio
     * and backing it with devicePixelRatio for crisp rendering.
     */
    resize() {
      const { aspectRatio, maxDpr, viewportPadding } = this.config.canvas;
      const availableWidth = Math.max(320, window.innerWidth - viewportPadding);
      const availableHeight = Math.max(180, window.innerHeight - viewportPadding);

      let displayWidth = availableWidth;
      let displayHeight = displayWidth / aspectRatio;

      if (displayHeight > availableHeight) {
        displayHeight = availableHeight;
        displayWidth = displayHeight * aspectRatio;
      }

      this.displayWidth = Math.floor(displayWidth);
      this.displayHeight = Math.floor(displayHeight);
      this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

      // CSS display dimensions
      this.canvas.style.width = `${this.displayWidth}px`;
      this.canvas.style.height = `${this.displayHeight}px`;

      // Physical backing buffer dimensions
      const bufferWidth = Math.round(this.logicalWidth * this.dpr);
      const bufferHeight = Math.round(this.logicalHeight * this.dpr);

      if (this.canvas.width !== bufferWidth || this.canvas.height !== bufferHeight) {
        this.canvas.width = bufferWidth;
        this.canvas.height = bufferHeight;
      }
    }

    /**
     * Render a single frame.
     * @param {object} state - Current game state snapshot.
     * @param {number} alpha - Interpolation factor in [0, 1) between fixed steps.
     * @param {object} metrics - Loop timing metrics (fps, ups, frameDt, totalFrames).
     */
    render(state, alpha, metrics) {
      const ctx = this.ctx;

      // Reset transform and map logical coordinates onto the HiDPI backing buffer
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      for (let i = 0; i < this.layers.length; i++) {
        ctx.save();
        this.layers[i](ctx, state, alpha);
        ctx.restore();
      }

      if (this.showDebug && metrics) {
        ctx.save();
        this.drawDebugOverlay(ctx, state, alpha, metrics);
        ctx.restore();
      }
    }

    /**
     * Layer 1: Paint the 2D vacuum tube laboratory background.
     */
    drawBackground(ctx, state, alpha) {
      if (this.background) {
        const smoothTime =
          state.prevElapsed + (state.elapsed - state.prevElapsed) * alpha;
        this.background.render(ctx, smoothTime, this.dpr);
        return;
      }

      const { background, gridMinor, gridMajor, gridMinorSize, gridMajorEvery } =
        this.config.render;
      const w = this.logicalWidth;
      const h = this.logicalHeight;

      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);

      // Fallback reference grid if background module is absent
      ctx.lineWidth = 1;
      for (let x = 0, col = 0; x <= w; x += gridMinorSize, col++) {
        ctx.strokeStyle = col % gridMajorEvery === 0 ? gridMajor : gridMinor;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
        ctx.stroke();
      }

      for (let y = 0, row = 0; y <= h; y += gridMinorSize, row++) {
        ctx.strokeStyle = row % gridMajorEvery === 0 ? gridMajor : gridMinor;
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
        ctx.stroke();
      }
    }

    /**
     * Layer 2: World space rendering (applies camera transform).
     */
    drawWorld(ctx, state, alpha) {
      const w = this.logicalWidth;
      const h = this.logicalHeight;

      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(this.camera.zoom, this.camera.zoom);
      ctx.translate(-w * 0.5 - this.camera.x, -h * 0.5 - this.camera.y);

      // Render registered game entities in world space
      for (let i = 0; i < state.entities.length; i++) {
        const entity = state.entities[i];
        if (typeof entity.render === 'function') {
          ctx.save();
          entity.render(ctx, alpha);
          ctx.restore();
        }
      }
    }

    /**
     * Minimal live marker proving fixed-timestep updates and frame interpolation.
     * Replace or remove once gameplay entities are added.
     */
    drawCalibrationMarker(ctx, state, alpha) {
      const { accent, accentSoft, textPrimary, textMuted } = this.config.render;
      const cx = this.logicalWidth * 0.5;
      const cy = this.logicalHeight * 0.5;

      const prevPhase = state.prevPhase;
      const currPhase = state.phase;
      const smoothPhase = prevPhase + (currPhase - prevPhase) * alpha;
      const pulse = 0.5 + 0.5 * Math.sin(smoothPhase * 2);

      // Outer rotating arc
      const outerRadius = 72 + pulse * 6;
      ctx.strokeStyle = accentSoft;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, smoothPhase, smoothPhase + Math.PI * 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        outerRadius,
        smoothPhase + Math.PI,
        smoothPhase + Math.PI * 1.45
      );
      ctx.stroke();

      // Center crosshair
      const tick = 14;
      ctx.strokeStyle = textPrimary;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - tick, cy);
      ctx.lineTo(cx + tick, cy);
      ctx.moveTo(cx, cy - tick);
      ctx.lineTo(cx, cy + tick);
      ctx.stroke();

      // Title / status readout
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textPrimary;
      ctx.font = '600 22px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('FILAMENT CALIPER', cx, cy + 124);

      ctx.fillStyle = textMuted;
      ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      const statusLabel =
        state.mode === 'paused'
          ? 'PAUSED  •  PRESS SPACE TO RESUME'
          : 'LOOP ACTIVE  •  SPACE: PAUSE   D: DEBUG   R: RESET';
      ctx.fillText(statusLabel, cx, cy + 152);
    }

    /**
     * Layer 3: Particles, lighting passes, or screen-space effects.
     */
    drawEffects(ctx, state, alpha) {
      for (let i = 0; i < state.effects.length; i++) {
        const effect = state.effects[i];
        if (typeof effect.render === 'function') {
          ctx.save();
          effect.render(ctx, alpha);
          ctx.restore();
        }
      }
    }

    /**
     * Layer 4: Screen-space HUD and state overlays.
     */
    drawHUD(ctx, state) {
      // Subtle frame corner brackets
      const pad = 20;
      const len = 18;
      const w = this.logicalWidth;
      const h = this.logicalHeight;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(pad, pad + len);
      ctx.lineTo(pad, pad);
      ctx.lineTo(pad + len, pad);
      // Top-right
      ctx.moveTo(w - pad - len, pad);
      ctx.lineTo(w - pad, pad);
      ctx.lineTo(w - pad, pad + len);
      // Bottom-left
      ctx.moveTo(pad, h - pad - len);
      ctx.lineTo(pad, h - pad);
      ctx.lineTo(pad + len, h - pad);
      // Bottom-right
      ctx.moveTo(w - pad - len, h - pad);
      ctx.lineTo(w - pad, h - pad);
      ctx.lineTo(w - pad, h - pad - len);
      ctx.stroke();

      if (state.mode === 'paused') {
        ctx.fillStyle = 'rgba(11, 14, 19, 0.38)';
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = this.config.render.warning;
        ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillText('SIMULATION PAUSED', w - 34, 30);
      }

      // Subtle controls hint tucked into bottom-right footer
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText('SPACE: PAUSE   D: DEBUG   R: RESET', w - 30, h - 18);
    }

    /**
     * Optional telemetry panel toggled with the D key.
     */
    drawDebugOverlay(ctx, state, alpha, metrics) {
      const x = 32;
      const y = 30;
      const lineHeight = 18;
      const lines = [
        `STATE   ${state.mode.toUpperCase()}`,
        `FPS     ${metrics.fps.toFixed(1)}`,
        `UPS     ${metrics.ups.toFixed(1)}`,
        `DT      ${(metrics.frameDt * 1000).toFixed(2)} ms`,
        `ALPHA   ${alpha.toFixed(2)}`,
        `TIME    ${state.elapsed.toFixed(2)} s`,
        `CANVAS  ${this.logicalWidth}x${this.logicalHeight} @${this.dpr.toFixed(2)}x`,
        `TICKS   ${state.tickCount}`,
      ];

      ctx.fillStyle = 'rgba(11, 14, 19, 0.72)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 1;
      const boxWidth = 212;
      const boxHeight = lines.length * lineHeight + 18;
      ctx.fillRect(x, y, boxWidth, boxHeight);
      ctx.strokeRect(x + 0.5, y + 0.5, boxWidth - 1, boxHeight - 1);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = this.config.render.textPrimary;

      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], x + 12, y + 10 + i * lineHeight);
      }
    }

    toggleDebug() {
      this.showDebug = !this.showDebug;
      return this.showDebug;
    }

    /**
     * Convert client (mouse/pointer) coordinates into logical canvas coordinates.
     */
    clientToLogical(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * this.logicalWidth,
        y: ((clientY - rect.top) / rect.height) * this.logicalHeight,
      };
    }
  }

  App.Renderer = Renderer;
})(window);
