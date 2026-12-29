(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Core game state and fixed-timestep simulation controller.
   * Keep simulation logic decoupled from DOM and requestAnimationFrame details.
   */
  class Game {
    constructor(config, renderer, input) {
      this.config = config;
      this.renderer = renderer;
      this.input = input || null;
      this.caliper = App.Caliper ? new App.Caliper(config, this.input) : null;
      this.parts = App.PartManager ? new App.PartManager(config) : null;
      this.measurement =
        App.MeasurementSystem && this.caliper && this.parts
          ? new App.MeasurementSystem(config, this.caliper, this.parts)
          : null;
      if (this.caliper && this.measurement) {
        this.caliper.measurement = this.measurement;
      }
      this.reset();
    }

    /**
     * Initialize or reset game state to defaults.
     */
    reset() {
      if (this.caliper) {
        this.caliper.reset();
      }
      if (this.parts) {
        this.parts.reset();
      }
      if (this.measurement) {
        this.measurement.reset();
      }
      if (this.input) {
        this.input.reset();
      }

      const entities = [];
      // Render incoming parts first so the caliper jaws visually clasp around them
      if (this.parts) entities.push(this.parts);
      if (this.caliper) entities.push(this.caliper);

      this.state = {
        mode: 'running', // 'running' | 'paused'
        prevElapsed: 0,
        elapsed: 0,
        tickCount: 0,
        prevPhase: 0,
        phase: 0,
        caliper: this.caliper,
        parts: this.parts,
        measurement: this.measurement,
        input: this.input,
        logButtonHovered: false,
        entities,
        effects: [],
      };
    }

    /**
     * Commit the current vernier caliper measurement for the active incoming part.
     */
    commitMeasurement() {
      if (this.state.mode === 'paused' || !this.measurement) {
        return null;
      }
      return this.measurement.commitMeasurement();
    }

    /**
     * Add a drawable/updatable entity to the world.
     * Expected optional hooks: update(dt, state), render(ctx, alpha).
     */
    addEntity(entity) {
      this.state.entities.push(entity);
      return entity;
    }

    /**
     * Add a visual effect rendered on the effects layer.
     */
    addEffect(effect) {
      this.state.effects.push(effect);
      return effect;
    }

    pause() {
      this.state.mode = 'paused';
    }

    resume() {
      this.state.mode = 'running';
    }

    togglePause() {
      if (this.state.mode === 'paused') {
        this.resume();
      } else {
        this.pause();
      }
      return this.state.mode;
    }

    /**
     * Advance simulation by one fixed timestep.
     * @param {number} dt - Fixed delta time in seconds.
     */
    update(dt) {
      const s = this.state;

      if (s.mode === 'paused') {
        return;
      }

      s.prevElapsed = s.elapsed;
      s.elapsed += dt;
      s.tickCount += 1;

      // Save previous visual phase so the renderer can interpolate smoothly
      s.prevPhase = s.phase;
      s.phase += dt * 1.15;

      for (let i = 0; i < s.entities.length; i++) {
        const entity = s.entities[i];
        if (typeof entity.update === 'function') {
          entity.update(dt, s);
        }
      }

      if (this.measurement) {
        this.measurement.update(dt);
        if (this.input && this.input.pointer.inside) {
          const btn = this.measurement.getLogButtonRect(this.config.canvas.width);
          const px = this.input.pointer.x;
          const py = this.input.pointer.y;
          s.logButtonHovered =
            px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h;
          if (s.logButtonHovered && !this.input.pointer.dragging) {
            this.input.setCursor('pointer');
          }
        } else {
          s.logButtonHovered = false;
        }
      }

      for (let i = s.effects.length - 1; i >= 0; i--) {
        const effect = s.effects[i];
        if (typeof effect.update === 'function') {
          effect.update(dt, s);
        }
        if (effect.done) {
          s.effects.splice(i, 1);
        }
      }
    }

    /**
     * Delegate frame drawing to the renderer.
     */
    render(alpha, metrics) {
      this.renderer.render(this.state, alpha, metrics);
    }
  }

  App.Game = Game;
})(window);
