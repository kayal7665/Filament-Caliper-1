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

      // Subtle atmospheric tungsten-glow post grade (faint warm core wash + micro scanlines)
      const w = this.logicalWidth;
      const h = this.logicalHeight;

      const grade = ctx.createRadialGradient(
        w * 0.5,
        h * 0.52,
        h * 0.18,
        w * 0.5,
        h * 0.5,
        w * 0.65
      );
      grade.addColorStop(0, 'rgba(255, 130, 28, 0.05)');
      grade.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
      grade.addColorStop(1, 'rgba(2, 6, 12, 0.28)');
      ctx.fillStyle = grade;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }
    }

    /**
     * Layer 4: Screen-space HUD and state overlays.
     */
    drawHUD(ctx, state) {
      // Industrial corner brackets with tungsten-orange & neon-cyan micro ticks
      const pad = 20;
      const len = 20;
      const w = this.logicalWidth;
      const h = this.logicalHeight;
      const { accent, neonCyan, warning } = this.config.render;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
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

      // Subtle glowing tip accents
      ctx.fillStyle = accent;
      ctx.fillRect(pad - 1, pad - 1, 5, 2);
      ctx.fillRect(w - pad - 4, h - pad - 1, 5, 2);
      ctx.fillStyle = neonCyan;
      ctx.fillRect(w - pad - 4, pad - 1, 5, 2);
      ctx.fillRect(pad - 1, h - pad - 1, 5, 2);

      if (state.measurement) {
        state.measurement.renderHUD(ctx, w, Boolean(state.logButtonHovered));
      }

      if (state.mode === 'paused') {
        ctx.fillStyle = 'rgba(6, 8, 12, 0.45)';
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = warning;
        ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillText('SIMULATION PAUSED', w - 34, 30);
      }

      // Subtle controls hint tucked into bottom-right footer
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(245, 200, 145, 0.54)';
      ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText('A/D: MAIN • ←/→: SEC • W/S: Y • ↑/↓: SPAN • SHIFT: FINE • G: SNAP • ENTER: LOG • R: RESET', w - 26, h - 10);
    }

    /**
     * Optional telemetry panel toggled with the D key.
     */
    drawDebugOverlay(ctx, state, alpha, metrics) {
      const x = 26;
      const y = state.measurement ? 128 : 30;
      const lineHeight = 18;
      const rows = [
        ['STATE', state.mode.toUpperCase()],
        ['FPS', metrics.fps.toFixed(1)],
        ['UPS', metrics.ups.toFixed(1)],
        ['DT', `${(metrics.frameDt * 1000).toFixed(2)} ms`],
        ['ALPHA', alpha.toFixed(2)],
        ['TIME', `${state.elapsed.toFixed(2)} s`],
        ['CANVAS', `${this.logicalWidth}x${this.logicalHeight} @${this.dpr.toFixed(2)}x`],
        ['TICKS', `${state.tickCount}`],
      ];

      if (state.caliper) {
        rows.push(['SPAN', `${state.caliper.getMillimeters().toFixed(2)} mm`]);
        rows.push(['MAIN', `${state.caliper.getMainMm().toFixed(2)} mm`]);
        rows.push(['SEC', `${state.caliper.getSecondaryMm().toFixed(2)} mm`]);
        rows.push(['ELEV Y', `${state.caliper.getElevationMm().toFixed(2)} mm`]);
        rows.push(['JAW', (state.caliper.dragTarget || state.caliper.hoveredTarget || state.caliper.lastActiveJaw).toUpperCase()]);
      }
      if (state.input) {
        rows.push(['INPUT', state.input.activeSource.toUpperCase()]);
        rows.push(['FINE', state.input.isPrecision() ? 'ON' : 'OFF']);
        rows.push(['SNAP', state.input.isSnapEnabled() ? '1.00 mm' : 'OFF']);
      }
      if (state.measurement) {
        const sign = state.measurement.live.errorMm >= 0 ? '+' : '';
        rows.push(['TRUE', `${state.measurement.live.trueWidthMm.toFixed(2)} mm`]);
        rows.push(['ERR', `${sign}${state.measurement.live.errorMm.toFixed(2)} mm`]);
      }

      ctx.fillStyle = 'rgba(6, 8, 13, 0.8)';
      ctx.strokeStyle = 'rgba(255, 140, 26, 0.45)';
      ctx.lineWidth = 1;
      const boxWidth = 224;
      const boxHeight = rows.length * lineHeight + 18;
      ctx.fillRect(x, y, boxWidth, boxHeight);
      ctx.strokeRect(x + 0.5, y + 0.5, boxWidth - 1, boxHeight - 1);

      // Top tungsten accent rule
      ctx.fillStyle = this.config.render.accent;
      ctx.fillRect(x, y, boxWidth, 2);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

      for (let i = 0; i < rows.length; i++) {
        const ry = y + 11 + i * lineHeight;
        ctx.fillStyle = this.config.render.accentHot;
        ctx.fillText(rows[i][0], x + 12, ry);
        ctx.fillStyle = this.config.render.neonCyan;
        ctx.fillText(rows[i][1], x + 78, ry);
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
