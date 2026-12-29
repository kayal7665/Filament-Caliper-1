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

    // Rendering defaults and tungsten-glow industrial color tokens
    render: Object.freeze({
      background: '#080a0f',
      gridMinor: 'rgba(148, 163, 184, 0.05)',
      gridMajor: 'rgba(255, 140, 26, 0.12)',
      gridMinorSize: 32,
      gridMajorEvery: 4, // Every 4th line (128px)
      accent: '#ff8c1a',
      accentHot: '#ffd485',
      accentDeep: '#ff4d00',
      accentSoft: 'rgba(255, 140, 26, 0.22)',
      neonCyan: '#22e5ff',
      neonTeal: '#2dd4bf',
      neonMint: '#3dff9e',
      textPrimary: '#f5ede0',
      textMuted: '#8a94a6',
      warning: '#ff9c2a',
      debugDefault: false,
    }),
  });
})(window);
