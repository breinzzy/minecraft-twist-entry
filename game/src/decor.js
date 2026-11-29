// Painted ornament sprites: small plants that sit on the surface as crossed quads.
// Drawn on tiny canvases at boot, alpha-tested, never downloaded.
(function (global) {
  'use strict';

  var NUSA = global.NUSA;
  var SIZE = 32;

  function fill(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function spriteTexture(draw) {
    var canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
    var texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.encoding = THREE.sRGBEncoding;
    return texture;
  }

  /** A stem with two leaves and five fat petals around a bright eye. */
  function drawFlower(ctx, petal, light, eye) {
    for (var i = 0; i < 14; i += 1) {
      var y = 31 - i;
      var x = 15 + (i > 9 ? 1 : 0);
      fill(ctx, x, y, 2, 1, i % 4 === 0 ? '#3f7a33' : '#4c8f3a');
    }
    fill(ctx, 10, 25, 5, 2, '#4c8f3a');
    fill(ctx, 9, 27, 2, 2, '#3a6f2c');
    fill(ctx, 18, 22, 5, 2, '#589b42');
    fill(ctx, 16, 20, 2, 2, '#3f7a33');

    var petals = [[13, 4], [19, 9], [17, 16], [9, 16], [7, 9]];
    for (var p = 0; p < petals.length; p += 1) {
      fill(ctx, petals[p][0], petals[p][1], 5, 5, petal);
      fill(ctx, petals[p][0] + 1, petals[p][1] + 1, 3, 3, light);
    }
    fill(ctx, 13, 12, 6, 6, eye);
    fill(ctx, 15, 14, 2, 2, '#fff6c8');
    fill(ctx, 13, 12, 1, 1, '#ffffff');
  }

  function drawTuft(ctx) {
    var blades = [
      [5, 12, '#4c8f3a'], [8, 19, '#3f7a33'], [11, 25, '#589b42'], [14, 15, '#3a6f2c'],
      [16, 23, '#4c8f3a'], [19, 17, '#2f6a2c'], [22, 26, '#589b42'], [25, 14, '#3f7a33']
    ];
    for (var i = 0; i < blades.length; i += 1) {
      var x = blades[i][0];
      var h = blades[i][1];
      fill(ctx, x, SIZE - h, 2, h, blades[i][2]);
      var lean = x % 2 === 0 ? 1 : -1;
      fill(ctx, x + (lean > 0 ? 1 : 0), SIZE - h - 3, 1, 4, blades[i][2]);
    }
  }

  function drawMushroom(ctx) {
    fill(ctx, 13, 19, 6, 12, '#f2e4c6');
    fill(ctx, 12, 29, 8, 2, '#ddcaa8');
    fill(ctx, 13, 8, 6, 2, '#e05a4b');
    fill(ctx, 10, 10, 12, 2, '#d94a4a');
    fill(ctx, 8, 12, 16, 4, '#d94a4a');
    fill(ctx, 8, 16, 16, 3, '#b83c3c');
    fill(ctx, 10, 19, 12, 1, '#93322f');
    var spots = [[10, 13], [17, 12], [14, 17], [20, 15], [12, 15]];
    for (var i = 0; i < spots.length; i += 1) {
      fill(ctx, spots[i][0], spots[i][1], 2, 2, '#fff1d6');
    }
  }

  function drawFern(ctx) {
    fill(ctx, 15, 7, 2, 25, '#3a6f2c');
    for (var i = 0; i < 7; i += 1) {
      var y = 10 + i * 3;
      var len = 9 - i;
      fill(ctx, 15 - len, y, len, 2, i % 2 === 0 ? '#4c8f3a' : '#589b42');
      fill(ctx, 17, y + 1, len, 2, i % 2 === 0 ? '#3f7a33' : '#4c8f3a');
    }
    fill(ctx, 15, 5, 2, 3, '#589b42');
  }

  /** One texture per ornament kind; world.js keeps the same order. */
  function buildDecorTextures() {
    return [
      spriteTexture(function (ctx) { drawFlower(ctx, '#ff6f9c', '#ff9fbe', '#ffe27a'); }),
      spriteTexture(function (ctx) { drawFlower(ctx, '#fff2c4', '#ffffff', '#ffb347'); }),
      spriteTexture(function (ctx) { drawFlower(ctx, '#7fb8ff', '#b7d8ff', '#e8ffe0'); }),
      spriteTexture(drawTuft),
      spriteTexture(drawMushroom),
      spriteTexture(drawFern)
    ];
  }

  NUSA.buildDecorTextures = buildDecorTextures;
})(window);
