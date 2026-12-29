(function (global) {
  'use strict';

  const App = (global.GameApp = global.GameApp || {});

  function bootstrap() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) {
      throw new Error('Could not find #game-canvas element.');
    }

    const config = App.CONFIG;
    const renderer = new App.Renderer(canvas, config);
    let game = null;
    let loop = null;

    const input = new App.InputSystem({
      canvas,
      renderer,
      onTogglePause: () => {
        if (game) game.togglePause();
      },
      onToggleDebug: () => renderer.toggleDebug(),
      onReset: () => {
        if (game) game.reset();
        if (loop) loop.resetClock();
      },
      onCommit: () => {
        if (game) game.commitMeasurement();
      },
      onPointerClick: (lx, ly) => {
        if (!game || !game.measurement) return false;
        const btn = game.measurement.getLogButtonRect(config.canvas.width);
        if (lx >= btn.x && lx <= btn.x + btn.w && ly >= btn.y && ly <= btn.y + btn.h) {
          game.commitMeasurement();
          return true;
        }
        return false;
      },
    });

    game = new App.Game(config, renderer, input);
    loop = new App.GameLoop({
      fixedDt: config.loop.fixedDt,
      maxFrameDt: config.loop.maxFrameDt,
      maxSubSteps: config.loop.maxSubSteps,
      metricsSampleWindow: config.loop.metricsSampleWindow,
      onUpdate: (dt) => game.update(dt),
      onRender: (alpha, metrics) => game.render(alpha, metrics),
    });

    // Keep canvas fitted cleanly on window resize
    window.addEventListener('resize', () => renderer.resize());

    // Prevent delta spikes when returning from a background tab
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        loop.resetClock();
      } else {
        input.reset();
      }
    });

    // Expose handles for debugging and future modules
    App.instance = {
      canvas,
      config,
      renderer,
      input,
      parts: game.parts,
      caliper: game.caliper,
      measurement: game.measurement,
      game,
      loop,
    };

    loop.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
