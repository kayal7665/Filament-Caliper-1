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
    const game = new App.Game(config, renderer);
    const loop = new App.GameLoop({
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
      }
    });

    // Basic diagnostic keyboard shortcuts
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') {
        event.preventDefault();
        game.togglePause();
      } else if (event.code === 'KeyD') {
        renderer.toggleDebug();
      } else if (event.code === 'KeyR') {
        game.reset();
        loop.resetClock();
      }
    });

    // Expose handles for debugging and future modules
    App.instance = {
      canvas,
      config,
      renderer,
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
