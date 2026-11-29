// Boot: build the game, fade the loading cover, and honour ?shot=... for staged scenes.
(function (global) {
  'use strict';

  global.__shotReady = false;
  global.__nusaErrors = [];

  global.addEventListener('error', function (event) {
    global.__nusaErrors.push(String(event.message || event.error || 'unknown error'));
  });
  global.addEventListener('unhandledrejection', function (event) {
    global.__nusaErrors.push('promise: ' + String(event.reason));
  });

  function boot() {
    var loading = document.getElementById('loading');
    try {
      var params = new URLSearchParams(global.location.search);
      var seedParam = params.get('seed');
      var seed = seedParam !== null && seedParam !== '' ? Number(seedParam) : undefined;
      var game = new global.NUSA.Game(seed);
      global.NUSA.game = game;

      var shot = params.get('shot');
      if (shot) game.stageShot(shot);

      global.setTimeout(function () {
        loading.classList.add('done');
      }, 220);
    } catch (err) {
      if (loading) {
        loading.textContent = 'The island failed to form: ' + (err && err.message ? err.message : err);
        loading.style.letterSpacing = '0.05em';
        loading.style.textTransform = 'none';
      }
      global.__nusaErrors.push(String(err && err.stack ? err.stack : err));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
