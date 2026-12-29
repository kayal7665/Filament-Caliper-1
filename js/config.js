(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  /**
   * Central configuration for canvas dimensions, timing, and rendering defaults.
   */
  App.CONFIG = Object.freeze({
    // Logical coordinate space (all simulation & drawing use these units)
    canvas: Object.freeze({
      width: 1280,
      height: 720,
      aspectRatio: 1280 / 720,
      maxDpr: 2,
      viewportPadding: 32,
    }),

    // Fixed-timestep simulation timing
    loop: Object.freeze({
      fixedFps: 60,
      fixedDt: 1 / 60,
      maxFrameDt: 0.1, // Clamp delta time to prevent spiral of death
      maxSubSteps: 6,
      metricsSampleWindow: 0.5, // Seconds between FPS/UPS smoothing updates
    }),

    // Rendering defaults and color tokens
    render: Object.freeze({
      background: '#11161f',
      gridMinor: 'rgba(148, 163, 184, 0.06)',
      gridMajor: 'rgba(148, 163, 184, 0.14)',
      gridMinorSize: 32,
      gridMajorEvery: 4, // Every 4th line (128px)
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.18)',
      textPrimary: '#e6edf3',
      textMuted: '#8b98a8',
      warning: '#f59e0b',
      debugDefault: false,
    }),
  });
})(window);
