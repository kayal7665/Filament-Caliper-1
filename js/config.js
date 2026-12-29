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

    // Caliper beam geometry, movable main/secondary jaws, and input responsiveness
    caliper: Object.freeze({
      centerX: 640,
      beamLeft: 408,
      beamRight: 872,
      beamY: 499, // Vertical centerline of the main graduated beam (y = 484..514)
      beamHeight: 30,
      railMinX: 432,
      railMaxX: 848,
      minGap: 24, // Minimum jaw separation (6.00 mm)
      maxGap: 380, // Maximum jaw separation (95.00 mm)
      initialMainX: 558, // Left edge aligned with hero chamber glass wall
      initialSecondaryX: 722, // Right edge aligned with hero chamber glass wall
      pxToMm: 0.25, // 1 logical px = 0.25 mm
      keyboardSpeed: 195, // px/s when holding keyboard controls
      wheelStep: 10, // px per mouse wheel notch
      fineMultiplier: 0.25, // Vernier precision multiplier while holding Shift
      dragResponsiveness: 34,
      smoothResponsiveness: 18,
    }),
  });
})(window);
