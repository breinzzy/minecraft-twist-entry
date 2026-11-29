// Block types and their procedurally painted textures.
// Everything here is drawn pixel by pixel on a canvas at load time: no image files,
// no downloads, and the same seed always paints the same 32x32 tiles.
(function (global) {
  'use strict';

  var NUSA = global.NUSA = global.NUSA || {};

  var TILE_SIZE = 32;
  var ATLAS_COLS = 8;
  var ATLAS_SIZE = TILE_SIZE * ATLAS_COLS;

  // Position of each painted tile inside the atlas, row-major from the top.
  var TILE = {
    GRASS_TOP: 0,
    GRASS_SIDE: 1,
    DIRT: 2,
    STONE: 3,
    WOOD_SIDE: 4,
    WOOD_TOP: 5,
    LEAVES: 6,
    ORE: 7,
    SAND: 8,
    MOSS_STONE: 9,
    CLAY: 10,
    BASALT: 11
  };
  var TILE_COUNT = 12;

  // id 0 is air. Holdable blocks come first, in hotbar order; Basalt is terrain only.
  var BLOCKS = [
    null,
    { id: 1, name: 'Grass', key: '1', top: TILE.GRASS_TOP, side: TILE.GRASS_SIDE, bottom: TILE.DIRT, color: '#6faa43' },
    { id: 2, name: 'Dirt', key: '2', top: TILE.DIRT, side: TILE.DIRT, bottom: TILE.DIRT, color: '#8a5a36' },
    { id: 3, name: 'Stone', key: '3', top: TILE.STONE, side: TILE.STONE, bottom: TILE.STONE, color: '#969ca6' },
    { id: 4, name: 'Wood', key: '4', top: TILE.WOOD_TOP, side: TILE.WOOD_SIDE, bottom: TILE.WOOD_TOP, color: '#8d6134' },
    { id: 5, name: 'Leaves', key: '5', top: TILE.LEAVES, side: TILE.LEAVES, bottom: TILE.LEAVES, color: '#4c8f3a' },
    { id: 6, name: 'Crystal ore', key: '6', top: TILE.ORE, side: TILE.ORE, bottom: TILE.ORE, color: '#63e8ff' },
    { id: 7, name: 'Sand', key: '7', top: TILE.SAND, side: TILE.SAND, bottom: TILE.SAND, color: '#e6cf95' },
    { id: 8, name: 'Moss stone', key: '8', top: TILE.MOSS_STONE, side: TILE.MOSS_STONE, bottom: TILE.STONE, color: '#5a9a72' },
    { id: 9, name: 'Clay', key: '9', top: TILE.CLAY, side: TILE.CLAY, bottom: TILE.CLAY, color: '#b9614a' },
    { id: 10, name: 'Basalt', key: '', top: TILE.BASALT, side: TILE.BASALT, bottom: TILE.BASALT, color: '#4b5060', holdable: false }
  ];

  var STARTING_BLOCKS = { 1: 24, 2: 24, 3: 24, 4: 12, 5: 12, 6: 0, 7: 16, 8: 16, 9: 12 };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fill(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  // Scatter single pixels of the given colours across the tile.
  function speckle(ctx, rng, colors, amount) {
    for (var i = 0; i < amount; i += 1) {
      var x = Math.floor(rng() * TILE_SIZE);
      var y = Math.floor(rng() * TILE_SIZE);
      fill(ctx, x, y, 1, 1, colors[Math.floor(rng() * colors.length)]);
    }
  }

  // Paint soft 2-4 pixel patches instead of single-pixel noise, so a tile reads as
  // hand-made pixel art rather than television static.
  function patches(ctx, rng, color, count) {
    for (var i = 0; i < count; i += 1) {
      var w = 2 + Math.floor(rng() * 3);
      var h = 2 + Math.floor(rng() * 3);
      var x = Math.floor(rng() * (TILE_SIZE - w));
      var y = Math.floor(rng() * (TILE_SIZE - h));
      fill(ctx, x, y, w, h, color);
    }
  }

  function paintDirt(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#8a5a36');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#82522f', 12);
    patches(ctx, rng, '#96623c', 10);
    patches(ctx, rng, '#74482a', 6);
    speckle(ctx, rng, ['#6b4226', '#9d6a44'], 26);
    ctx.restore();
  }

  function paintGrassTop(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#6faa43');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#7ab64c', 10);
    patches(ctx, rng, '#649b3c', 8);
    patches(ctx, rng, '#82c253', 5);
    // Short blades, light and dark, for a grassy grain.
    for (var i = 0; i < 18; i += 1) {
      var x = Math.floor(rng() * 30);
      var y = Math.floor(rng() * 29);
      fill(ctx, x, y, 1, 2, rng() > 0.5 ? '#8ccb5c' : '#557f31');
    }
    ctx.restore();
  }

  function paintGrassSide(ctx, rng, ox, oy) {
    paintDirt(ctx, rng, ox, oy);
    var depthAt = [];
    for (var x = 0; x < TILE_SIZE; x += 1) depthAt.push(6 + Math.floor(rng() * 5));
    for (var col = 0; col < TILE_SIZE; col += 1) {
      var d = depthAt[col];
      fill(ctx, ox + col, oy, 1, d, '#6faa43');
      fill(ctx, ox + col, oy + d - 1, 1, 1, '#578733');
      if (rng() > 0.55) fill(ctx, ox + col, oy + d, 1, 1, '#5f953a');
      if (rng() > 0.72) fill(ctx, ox + col, oy + 1, 1, 2, '#7fbb4c');
    }
  }

  function paintStone(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#969ca6');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#8d939d', 9);
    patches(ctx, rng, '#a1a7b0', 8);
    patches(ctx, rng, '#7f858f', 5);
    // A few short cracks, so the stone reads as rock rather than noise.
    for (var i = 0; i < 5; i += 1) {
      var x = 3 + Math.floor(rng() * 22);
      var y = 3 + Math.floor(rng() * 22);
      var len = 3 + Math.floor(rng() * 5);
      for (var s = 0; s < len; s += 1) {
        fill(ctx, x + s, y + (rng() > 0.6 ? 1 : 0), 1, 1, '#6e747d');
      }
    }
    ctx.restore();
  }

  function paintWoodSide(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#8d6134');
    for (var x = 0; x < TILE_SIZE; x += 1) {
      if (x % 5 === 0) fill(ctx, ox + x, oy, 1, TILE_SIZE, '#6a4523');
      else if (x % 7 === 3) fill(ctx, ox + x, oy, 1, TILE_SIZE, '#9d7040');
    }
    for (var i = 0; i < 26; i += 1) {
      fill(ctx, ox + Math.floor(rng() * 32), oy + Math.floor(rng() * 32), 1, 2 + Math.floor(rng() * 3), '#7a5129');
    }
  }

  function paintWoodTop(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#b98a52');
    var cx = ox + 16;
    var cy = oy + 16;
    for (var r = 13; r > 2; r -= 4) {
      ctx.strokeStyle = '#8d6134';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    fill(ctx, cx - 1, cy - 1, 2, 2, '#6a4523');
    speckle(ctx, rng, ['#a97a44', '#c79a60'], 30);
  }

  function paintLeaves(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#4c8f3a');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#427f32', 9);
    patches(ctx, rng, '#589b42', 8);
    patches(ctx, rng, '#2f5e26', 5);
    for (var i = 0; i < 14; i += 1) {
      var x = Math.floor(rng() * 30);
      var y = Math.floor(rng() * 30);
      fill(ctx, x, y, 2, 1, rng() > 0.5 ? '#6cb04c' : '#3a6f2c');
    }
    ctx.restore();
  }

  function paintSand(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#e6cf95');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#dfc686', 10);
    patches(ctx, rng, '#f0ddaa', 9);
    patches(ctx, rng, '#d3b87a', 5);
    speckle(ctx, rng, ['#c9ad6f', '#f7e8bd', '#e9d59c'], 34);
    ctx.restore();
  }

  // Grey stone wearing patches of rain-forest moss: teal cushions with ragged edges.
  function paintMossStone(ctx, rng, ox, oy) {
    paintStone(ctx, rng, ox, oy);
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#3f7d5c', 10);
    patches(ctx, rng, '#59a374', 8);
    patches(ctx, rng, '#2f6047', 5);
    for (var i = 0; i < 16; i += 1) {
      var x = Math.floor(rng() * 30);
      var y = Math.floor(rng() * 30);
      fill(ctx, x, y, 1, 2, rng() > 0.45 ? '#74bf8b' : '#2a5540');
    }
    ctx.restore();
  }

  // Warm terracotta with sediment bands, the reddish patches across the island top.
  function paintClay(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#b9614a');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#a9533f', 9);
    patches(ctx, rng, '#c97256', 8);
    patches(ctx, rng, '#9c4a37', 5);
    for (var y = 3; y < TILE_SIZE; y += 7) {
      if (rng() > 0.35) fill(ctx, 0, y, TILE_SIZE, 1, '#cf7d5e');
    }
    speckle(ctx, rng, ['#8d4231', '#d98a69'], 24);
    ctx.restore();
  }

  // Dark volcanic slate for the deep underside and the underside of the islets.
  function paintBasalt(ctx, rng, ox, oy) {
    fill(ctx, ox, oy, TILE_SIZE, TILE_SIZE, '#4b5060');
    ctx.save();
    ctx.translate(ox, oy);
    patches(ctx, rng, '#454a59', 9);
    patches(ctx, rng, '#565d6e', 8);
    patches(ctx, rng, '#3c404e', 5);
    for (var i = 0; i < 6; i += 1) {
      var x = 3 + Math.floor(rng() * 24);
      var y = 2 + Math.floor(rng() * 26);
      var len = 3 + Math.floor(rng() * 6);
      for (var s = 0; s < len; s += 1) {
        fill(ctx, x + s, y + (s % 3 === 0 ? 1 : 0), 1, 1, '#6b7386');
      }
    }
    ctx.restore();
  }

  function paintOre(ctx, rng, ox, oy) {
    paintStone(ctx, rng, ox, oy);
    // Crystal clusters: pale cyan shards with a hot pink glint.
    for (var i = 0; i < 7; i += 1) {
      var px = ox + 4 + Math.floor(rng() * 24);
      var py = oy + 4 + Math.floor(rng() * 24);
      var r = 2 + Math.floor(rng() * 3);
      fill(ctx, px, py - r, 1, r * 2, '#63e8ff');
      fill(ctx, px - r, py, r * 2, 1, '#63e8ff');
      fill(ctx, px, py, 1, 1, '#e8ffff');
      fill(ctx, px + 1, py + 1, 1, 1, '#2fb4d8');
    }
    for (var j = 0; j < 5; j += 1) {
      fill(ctx, ox + Math.floor(rng() * 32), oy + Math.floor(rng() * 32), 2, 1, '#ff9fd0');
    }
  }

  /** Paint a single atlas tile, at its place in the atlas. */
  function paintTile(ctx, index, rng) {
    var ox = (index % ATLAS_COLS) * TILE_SIZE;
    var oy = Math.floor(index / ATLAS_COLS) * TILE_SIZE;
    switch (index) {
      case TILE.GRASS_TOP: return paintGrassTop(ctx, rng, ox, oy);
      case TILE.GRASS_SIDE: return paintGrassSide(ctx, rng, ox, oy);
      case TILE.DIRT: return paintDirt(ctx, rng, ox, oy);
      case TILE.STONE: return paintStone(ctx, rng, ox, oy);
      case TILE.WOOD_SIDE: return paintWoodSide(ctx, rng, ox, oy);
      case TILE.WOOD_TOP: return paintWoodTop(ctx, rng, ox, oy);
      case TILE.LEAVES: return paintLeaves(ctx, rng, ox, oy);
      case TILE.ORE: return paintOre(ctx, rng, ox, oy);
      case TILE.SAND: return paintSand(ctx, rng, ox, oy);
      case TILE.MOSS_STONE: return paintMossStone(ctx, rng, ox, oy);
      case TILE.CLAY: return paintClay(ctx, rng, ox, oy);
      case TILE.BASALT: return paintBasalt(ctx, rng, ox, oy);
      default: return undefined;
    }
  }

  /** The atlas texture (one NearestFilter map shared by every chunk) and per-block swatches for the hotbar. */
  function buildTextures() {
    var canvas = document.createElement('canvas');
    canvas.width = ATLAS_SIZE;
    canvas.height = ATLAS_SIZE;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    fill(ctx, 0, 0, ATLAS_SIZE, ATLAS_SIZE, '#000');

    var tileCanvases = {};
    for (var t = 0; t < TILE_COUNT; t += 1) {
      paintTile(ctx, t, mulberry32(0x9e3779b9 + t * 2654435761));
      var tileCanvas = document.createElement('canvas');
      tileCanvas.width = TILE_SIZE;
      tileCanvas.height = TILE_SIZE;
      tileCanvas.getContext('2d').drawImage(
        canvas,
        (t % ATLAS_COLS) * TILE_SIZE, Math.floor(t / ATLAS_COLS) * TILE_SIZE, TILE_SIZE, TILE_SIZE,
        0, 0, TILE_SIZE, TILE_SIZE
      );
      tileCanvases[t] = tileCanvas;
    }

    var texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.encoding = THREE.sRGBEncoding;

    // One flat material per block, for falling debris boxes and the crosshair preview.
    var debrisMaterials = {};
    for (var id = 1; id < BLOCKS.length; id += 1) {
      var block = BLOCKS[id];
      var swatch = new THREE.CanvasTexture(tileCanvases[block.side]);
      swatch.magFilter = THREE.NearestFilter;
      swatch.minFilter = THREE.NearestFilter;
      swatch.generateMipmaps = false;
      swatch.encoding = THREE.sRGBEncoding;
      debrisMaterials[id] = new THREE.MeshLambertMaterial({ map: swatch });
    }

    return {
      texture: texture,
      tileCanvases: tileCanvases,
      debrisMaterials: debrisMaterials,
      decor: NUSA.buildDecorTextures(),
      swatchUrl: function (blockId) {
        return tileCanvases[BLOCKS[blockId].side].toDataURL('image/png');
      }
    };
  }

  /** Soft round glow used for crystal halos, sun and dust. */
  function radialTexture(inner, outer) {
    var size = 128;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, outer);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    var texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    return texture;
  }

  NUSA.TILE = TILE;
  NUSA.TILE_SIZE = TILE_SIZE;
  NUSA.ATLAS_SIZE = ATLAS_SIZE;
  NUSA.BLOCKS = BLOCKS;
  NUSA.STARTING_BLOCKS = STARTING_BLOCKS;
  NUSA.mulberry32 = mulberry32;
  NUSA.buildTextures = buildTextures;
  NUSA.radialTexture = radialTexture;
})(window);
