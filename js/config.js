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

    // Caliper beam geometry, 2-axis travel bounds, spring feel, and precision snap
    caliper: Object.freeze({
      centerX: 640,
      beamLeft: 408,
      beamRight: 872,
      beamY: 499, // Default vertical centerline of the main graduated beam
      initialBeamY: 499,
      minBeamY: 442, // Highest vertical carriage position
      maxBeamY: 540, // Lowest vertical carriage position (keeps lower horns above floor y=612)
      beamHeight: 30,
      railMinX: 432,
      railMaxX: 848,
      minGap: 24, // Minimum jaw separation (6.00 mm)
      maxGap: 380, // Maximum jaw separation (95.00 mm)
      initialMainX: 558, // Left edge aligned with hero chamber glass wall
      initialSecondaryX: 722, // Right edge aligned with hero chamber glass wall
      pxToMm: 0.25, // 1 logical px = 0.25 mm
      keyboardSpeed: 195, // px/s horizontal jaw movement
      verticalSpeed: 135, // px/s vertical beam/jaw movement
      wheelStep: 10, // px per mouse wheel notch
      fineMultiplier: 0.25, // Vernier precision multiplier while holding Shift
      snapStepPx: 4, // 4 px = 1.00 mm exact snap grid (toggled with G)
      springStiffness: 190, // Smooth critically-damped keyboard/wheel spring
      dragStiffness: 360, // Tighter critically-damped spring while dragging
    }),

    // Incoming vacuum-tube laboratory parts
    parts: Object.freeze({
      spawnY: 162,
      inspectY: 382,
      minWidthMm: 14.0,
      maxWidthMm: 64.0,
      widthStepMm: 0.25, // Exact quarter-millimeter steps matching pxToMm
    }),

    // Vernier measurement tolerances & scoring
    measurement: Object.freeze({
      contactTolerancePx: 3.5, // Flush jaw-to-part edge window
      perfectToleranceMm: 0.25,
      passToleranceMm: 0.75,
      marginalToleranceMm: 1.5,
    }),
  });
})(window);
