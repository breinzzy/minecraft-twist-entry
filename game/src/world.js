// The island grid: generation, chunked meshing, the crumbling edge and falling debris.
(function (global) {
  'use strict';

  var NUSA = global.NUSA;
  var W = 64;
  var D = 64;
  var H = 26;
  var CENTER = 32;
  var CHUNK = 8;
  var CHUNK_COLS = W / CHUNK;
  var CHUNK_ROWS = D / CHUNK;

  // Who owns a solid cell: 1 = the main island (counts toward integrity and crumbles),
  // 2 = an outer islet (safe, a place to bridge to).
  var OWNER_MAIN = 1;
  var OWNER_ISLET = 2;

  var FACES = [
    { n: [1, 0, 0], o: [1, 0, 1], u: [0, 0, -1], v: [0, 1, 0] },
    { n: [-1, 0, 0], o: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], o: [0, 1, 1], u: [1, 0, 0], v: [0, 0, -1] },
    { n: [0, -1, 0], o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { n: [0, 0, -1], o: [1, 0, 0], u: [-1, 0, 0], v: [0, 1, 0] }
  ];

  // Cheap deterministic value noise, so the island surface has natural 1-block bumps
  // instead of reading as one smooth staircase.
  function hash2(x, z) {
    var s = Math.sin(x * 127.1 + z * 311.7 + 74.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function smoothNoise(x, z) {
    var xi = Math.floor(x);
    var zi = Math.floor(z);
    var xf = x - xi;
    var zf = z - zi;
    var u = xf * xf * (3 - 2 * xf);
    var v = zf * zf * (3 - 2 * zf);
    var a = hash2(xi, zi);
    var b = hash2(xi + 1, zi);
    var c = hash2(xi, zi + 1);
    var d = hash2(xi + 1, zi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function World(scene, textures, seed) {
    this.scene = scene;
    this.textures = textures;
    this.seed = seed >>> 0;
    this.cells = new Uint8Array(W * H * D);
    this.owner = new Uint8Array(W * H * D);
    // Water lives beside the solid grid: it is drawn and walked through, never mined.
    this.water = new Uint8Array(W * H * D);
    this.waterChunks = {};
    this.solidCount = 0;
    this.mainCount = 0;
    this.mainColumns = 0;
    this._integrity = 100;
    this._integrityTimer = 0;
    this.elapsed = 0;
    this.crumbleTimer = 0;
    this.crumbleInterval = 1.35;
    this.edgeRadius = 26;
    this.debris = [];
    this.crystals = [];
    this.islets = [];
    this.spawn = { x: CENTER + 0.5, y: 0, z: CENTER + 0.5 };
    this.chunks = {};
    this.dust = [];
    this.decorDirty = false;
    this.decorTimer = 0;

    this.material = new THREE.MeshLambertMaterial({ map: textures.texture });
    this.waterMaterial = new THREE.MeshLambertMaterial({
      color: 0x062b38,
      emissive: 0x03161e,
      transparent: true,
      opacity: 0.88
    });
    this.debrisGeometry = new THREE.BoxGeometry(0.92, 0.92, 0.92);
    this.debrisGroup = new THREE.Group();
    this.debrisGroup.name = 'debris';
    scene.add(this.debrisGroup);

    this.generate();
    this.buildAllChunks();
    this.buildDecor();
  }

  World.prototype.index = function (x, y, z) {
    return (y * D + z) * W + x;
  };

  World.prototype.inBounds = function (x, y, z) {
    return x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D;
  };

  World.prototype.get = function (x, y, z) {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return this.cells[(y * D + z) * W + x];
  };

  World.prototype.isSolid = function (x, y, z) {
    return this.get(x, y, z) !== 0;
  };

  World.prototype.waterAt = function (x, y, z) {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return this.water[(y * D + z) * W + x];
  };

  World.prototype.ownerAt = function (x, y, z) {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return this.owner[(y * D + z) * W + x];
  };

  // ---------------------------------------------------------------- generation

  World.prototype.islandRadius = function (x, z) {
    var nx = x - CENTER;
    var nz = z - CENTER;
    var theta = Math.atan2(nz, nx);
    return 16.2 +
      2.2 * Math.sin(theta * 3 + 1.1) +
      1.4 * Math.sin(theta * 5 + 0.4) +
      0.9 * Math.cos(theta * 7 + 2.2);
  };

  World.prototype.surfaceAt = function (x, z) {
    var nx = x - CENTER;
    var nz = z - CENTER;
    var h = 14 +
      1.05 * Math.sin(nx * 0.16 + 0.6) +
      0.85 * Math.cos(nz * 0.15 - 0.4) +
      0.55 * Math.sin((nx + nz) * 0.09) +
      (smoothNoise(nx * 0.42 + 3.1, nz * 0.42 - 2.3) - 0.5) * 2.4;
    // The rim sits a little lower than the middle, like a worn crown.
    var r = Math.sqrt(nx * nx + nz * nz);
    var rim = Math.min(1, r / 18);
    h -= rim * rim * 2.0;
    return Math.round(h);
  };

  /** Surface block for a column: grass, a sand rim, mossy stone shelves or clay scars. */
  World.prototype.surfaceType = function (x, z, r, limit) {
    if (r > limit - 2.2) {
      // A pale sand beach rings the island, broken here and there so it never looks painted on.
      return hash2(x * 1.7 + 4.1, z * 1.3 - 2.2) > 0.2 ? 7 : 1;
    }
    var patch = smoothNoise(x * 0.17 + 11.3, z * 0.17 - 4.7);
    if (patch > 0.66) return 8; // moss stone shelf
    if (patch < 0.29) return 9; // clay / terracotta scar
    return 1;
  };

  World.prototype.fillColumn = function (x, z, top, depth, owner, topType) {
    var surface = topType || 1;
    // Sand is a thin golden crust over stone, clay a seam of its own, moss sits on rock.
    var sub = surface === 9 ? 9 : (surface === 8 ? 3 : (surface === 7 ? 3 : 2));
    for (var y = top; y >= Math.max(1, top - depth); y -= 1) {
      var type;
      if (y === top) type = surface;
      else if (y >= top - 2) type = sub;
      else {
        // Deep rock: grey stone, volcanic slate bands and the odd clay seam.
        var band = smoothNoise(x * 0.31 + 2.7, z * 0.31 + 9.4);
        type = band > 0.73 ? 10 : (band < 0.19 ? 9 : 3);
      }
      var i = this.index(x, y, z);
      if (this.cells[i] === 0) this.solidCount += 1;
      this.cells[i] = type;
      this.owner[i] = owner;
      if (owner === OWNER_MAIN) this.mainCount += 1;
    }
  };

  World.prototype.generate = function () {
    var rng = NUSA.mulberry32(this.seed);
    var x, z, y, nx, nz, r, limit, top, depth, i;
    this.edgeRadius = 20;

    // Main island: a lumpy disc with a tapering stone underside.
    for (x = 0; x < W; x += 1) {
      for (z = 0; z < D; z += 1) {
        nx = x - CENTER;
        nz = z - CENTER;
        r = Math.sqrt(nx * nx + nz * nz);
        limit = this.islandRadius(x, z);
        if (r > limit) continue;
        top = this.surfaceAt(x, z);
        depth = Math.round(2 + 11 * Math.pow(1 - Math.min(1, r / limit), 0.75));
        depth = Math.min(depth, top - 1);
        this.fillColumn(x, z, top, depth, OWNER_MAIN, this.surfaceType(x, z, r, limit));
      }
    }

    // Ore veins in the stone underneath.
    var orePlaced = 0;
    for (var tries = 0; tries < 900 && orePlaced < 46; tries += 1) {
      x = 6 + Math.floor(rng() * (W - 12));
      z = 6 + Math.floor(rng() * (D - 12));
      top = this.topSolid(x, z);
      if (top < 2) continue;
      var vy = Math.max(1, top - 3 - Math.floor(rng() * 7));
      for (var k = 0; k < 3; k += 1) {
        var ox = x + Math.round((rng() - 0.5) * 2);
        var oz = z + Math.round((rng() - 0.5) * 2);
        i = this.index(ox, vy, oz);
        if (this.cells[i] === 3 && this.owner[i] === OWNER_MAIN) {
          this.cells[i] = 6;
          orePlaced += 1;
        }
      }
    }

    // A few leaning trees, mostly toward the middle so the edge cannot take them at once.
    var treeAngles = [0.4, 1.9, 3.2, 4.6, 5.8];
    for (var t = 0; t < treeAngles.length; t += 1) {
      var tr = 3.5 + rng() * 6;
      var tx = Math.round(CENTER + Math.cos(treeAngles[t]) * tr);
      var tz = Math.round(CENTER + Math.sin(treeAngles[t]) * tr);
      this.plantTree(tx, tz, 4 + Math.floor(rng() * 3));
    }

    // Outer islets: small floating shelves, the far crystals sit here.
    var isletSpecs = [
      { angle: 0.55, dist: 28.0, top: 13, radius: 2.4, surface: 1 },
      { angle: 2.25, dist: 27.0, top: 11, radius: 2.1, surface: 7 },
      { angle: 3.95, dist: 29.0, top: 13, radius: 2.6, surface: 8 },
      { angle: 5.35, dist: 27.5, top: 10, radius: 2.0, surface: 9 }
    ];
    var self = this;
    isletSpecs.forEach(function (spec) {
      var cx = Math.round(CENTER + Math.cos(spec.angle) * spec.dist);
      var cz = Math.round(CENTER + Math.sin(spec.angle) * spec.dist);
      for (var dx = -4; dx <= 4; dx += 1) {
        for (var dz = -4; dz <= 4; dz += 1) {
          if (dx * dx + dz * dz > spec.radius * spec.radius) continue;
          var ix = cx + dx;
          var iz = cz + dz;
          if (!self.inBounds(ix, spec.top, iz)) continue;
          self.fillColumn(ix, iz, spec.top, 4, OWNER_ISLET, spec.surface);
        }
      }
      self.islets.push({ x: cx, z: cz, y: spec.top, radius: spec.radius });
    });

    // Twelve sky crystals: five over the home island, seven over the islets.
    var spots = [
      { x: CENTER + 2.5, z: CENTER - 2.0 },
      { x: CENTER - 3.5, z: CENTER + 1.5 },
      { x: CENTER + 1.5, z: CENTER + 7.5 },
      { x: CENTER - 1.5, z: CENTER - 4.5 },
      { x: CENTER + 5.0, z: CENTER + 2.0 }
    ];
    var isletCrystalCounts = [2, 2, 2, 1];
    for (var s = 0; s < spots.length; s += 1) {
      this.crystals.push({ x: spots[s].x + 0.5, y: this.topSolid(spots[s].x, spots[s].z) + 2.15, z: spots[s].z + 0.5 });
    }
    for (var q = 0; q < this.islets.length; q += 1) {
      var isl = this.islets[q];
      var count = isletCrystalCounts[q];
      for (var c = 0; c < count; c += 1) {
        var off = count === 1 ? 0 : (c === 0 ? -0.85 : 0.85);
        this.crystals.push({ x: isl.x + 0.5 + off, y: isl.y + 1.75, z: isl.z + 0.5 });
      }
    }

    // Spawn on the highest clear spot near the middle, facing the sun.
    var spawnX = CENTER;
    var spawnZ = CENTER + 3;
    this.spawn = { x: spawnX + 0.5, y: this.topSolid(spawnX, spawnZ) + 1.05, z: spawnZ + 0.5 };

    // A couple of shallow ponds in flat pockets of the home island.
    var ponds = 0;
    for (var attempt = 0; attempt < 160 && ponds < 2; attempt += 1) {
      var pondAngle = rng() * Math.PI * 2;
      var pondDist = 4.5 + rng() * 6.5;
      var pondX = Math.round(CENTER + Math.cos(pondAngle) * pondDist);
      var pondZ = Math.round(CENTER + Math.sin(pondAngle) * pondDist);
      if (Math.abs(pondX - spawnX) < 4 && Math.abs(pondZ - spawnZ) < 4) continue;
      var nearCrystal = false;
      for (var cs = 0; cs < spots.length; cs += 1) {
        if (Math.abs(pondX - spots[cs].x) < 3 && Math.abs(pondZ - spots[cs].z) < 3) nearCrystal = true;
      }
      if (nearCrystal) continue;
      if (this.carvePond(pondX, pondZ, 2)) ponds += 1;
    }

    // Column census for integrity.
    this.mainColumns = 0;
    for (x = 0; x < W; x += 1) {
      for (z = 0; z < D; z += 1) {
        for (y = H - 1; y >= 0; y -= 1) {
          if (this.ownerAt(x, y, z) === OWNER_MAIN) {
            this.mainColumns += 1;
            break;
          }
        }
      }
    }
    if (this.mainColumns === 0) this.mainColumns = 1;
    this.recountIntegrity();
  };

  /**
   * Dig a flat, shallow pool into the surface: the floor drops one block, the water
   * sits flush with the bank and the surrounding ring stays solid so it holds.
   */
  World.prototype.carvePond = function (cx, cz, radius) {
    var dx, dz, x, z, top, level = H, highest = -1;
    if (cx - radius - 1 < 1 || cx + radius + 1 > W - 2 || cz - radius - 1 < 1 || cz + radius + 1 > D - 2) return false;
    for (dx = -radius; dx <= radius; dx += 1) {
      for (dz = -radius; dz <= radius; dz += 1) {
        if (dx * dx + dz * dz > radius * radius) continue;
        x = cx + dx;
        z = cz + dz;
        top = this.topSolid(x, z);
        if (top < 4 || top >= H - 1) return false;
        var type = this.get(x, top, z);
        // Only untouched ground may hold a pond: no trunks, canopies, ore or built blocks.
        if (type !== 1 && type !== 2 && type !== 7 && type !== 8 && type !== 9 && type !== 3) return false;
        if (top < level) level = top;
        if (top > highest) highest = top;
      }
    }
    if (highest - level > 1) return false;

    // The banks have to be at least as high as the waterline, or the pool would spill.
    for (dx = -radius - 1; dx <= radius + 1; dx += 1) {
      for (dz = -radius - 1; dz <= radius + 1; dz += 1) {
        x = cx + dx;
        z = cz + dz;
        if (this.topSolid(x, z) < level) return false;
      }
    }

    for (dx = -radius; dx <= radius; dx += 1) {
      for (dz = -radius; dz <= radius; dz += 1) {
        if (dx * dx + dz * dz > radius * radius) continue;
        x = cx + dx;
        z = cz + dz;
        top = this.topSolid(x, z);
        for (var y = top; y >= level; y -= 1) this.setRaw(x, y, z, 0, 0);
        if (this.get(x, level - 1, z) === 0) continue;
        this.water[this.index(x, level, z)] = 1;
      }
    }
    return true;
  };

  World.prototype.plantTree = function (x, z, height) {
    var base = this.topSolid(x, z);
    if (base < 2) return;
    var y;
    for (y = base + 1; y <= base + height; y += 1) {
      this.setRaw(x, y, z, 4, OWNER_MAIN);
    }
    var topY = base + height;
    for (var dx = -2; dx <= 2; dx += 1) {
      for (var dz = -2; dz <= 2; dz += 1) {
        var dist = Math.abs(dx) + Math.abs(dz);
        if (dist > 2) continue;
        for (var dy = -1; dy <= 2; dy += 1) {
          if (dist === 2 && dy !== 0) continue;
          var lx = x + dx;
          var ly = topY + dy;
          var lz = z + dz;
          if (dist === 0 && dy <= 0) continue;
          if (this.get(lx, ly, lz) === 0) this.setRaw(lx, ly, lz, 5, OWNER_MAIN);
        }
      }
    }
  };

  /** Topmost solid block in a column, or -1. */
  World.prototype.topSolid = function (x, z) {
    x = Math.floor(x);
    z = Math.floor(z);
    if (x < 0 || x >= W || z < 0 || z >= D) return -1;
    for (var y = H - 1; y >= 0; y -= 1) {
      if (this.cells[(y * D + z) * W + x] !== 0) return y;
    }
    return -1;
  };

  World.prototype.setRaw = function (x, y, z, type, owner) {
    if (!this.inBounds(x, y, z)) return;
    var i = this.index(x, y, z);
    var wasSolid = this.cells[i] !== 0;
    var wasMain = this.owner[i] === OWNER_MAIN;
    this.cells[i] = type;
    this.owner[i] = owner || this.owner[i];
    if (!wasSolid && type !== 0) this.solidCount += 1;
    if (wasSolid && type === 0) this.solidCount -= 1;
    if (wasMain && type === 0) this.mainCount -= 1;
  };

  // ---------------------------------------------------------------- ornaments

  /** Two crossed quads, a little randomised, appended to one merged ornament buffer. */
  function pushCrossQuads(arrays, item) {
    var h = item.size;
    var w = h * 0.92;
    var tint = item.tint;
    for (var p = 0; p < 2; p += 1) {
      var a = item.rot + p * Math.PI * 0.5;
      var dx = Math.cos(a) * w * 0.5;
      var dz = Math.sin(a) * w * 0.5;
      var base = arrays.pos.length / 3;
      var corners = [
        [item.x - dx, item.y, item.z - dz, 0, 0],
        [item.x + dx, item.y, item.z + dz, 1, 0],
        [item.x + dx, item.y + h, item.z + dz, 1, 1],
        [item.x - dx, item.y + h, item.z - dz, 0, 1]
      ];
      var nx = Math.sin(a);
      var nz = -Math.cos(a);
      for (var c = 0; c < 4; c += 1) {
        arrays.pos.push(corners[c][0], corners[c][1], corners[c][2]);
        arrays.nor.push(nx, 0, nz);
        arrays.uv.push(corners[c][3], corners[c][4]);
        arrays.col.push(tint, tint, tint);
      }
      arrays.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  /** Scatter flowers, tufts, mushrooms and ferns over grass, sand and moss. */
  World.prototype.buildDecor = function () {
    this.decorItems = [];
    var rng = NUSA.mulberry32((this.seed ^ 0x5f356495) >>> 0);
    var x, z, top, type, owner;

    outer:
    for (x = 0; x < W; x += 1) {
      for (z = 0; z < D; z += 1) {
        top = this.topSolid(x, z);
        if (top < 0 || top + 1 >= H) continue;
        type = this.get(x, top, z);
        if (type !== 1 && type !== 7 && type !== 8) continue;
        if (this.get(x, top + 1, z) !== 0) continue;
        owner = this.ownerAt(x, top, z);
        if (owner !== OWNER_MAIN && owner !== OWNER_ISLET) continue;

        var roll = rng();
        var meadow = smoothNoise(x * 0.24 + 7.7, z * 0.24 - 3.1);
        var kind = -1;
        if (type === 1) {
          if (meadow > 0.5 && roll < 0.5) kind = Math.floor(hash2(x * 3.7, z * 8.1) * 3);
          else if (roll < 0.36) kind = 3;
          else if (roll < 0.375) kind = 4;
        } else if (type === 8) {
          if (roll < 0.3) kind = roll < 0.08 ? 4 : 5;
        } else if (roll < 0.05) {
          kind = 3;
        }
        if (kind < 0) continue;

        // Flowers stay knee-high, tufts and ferns a little taller, mushrooms squat.
        var size = kind < 3 ? 0.36 + rng() * 0.16 : (kind === 3 ? 0.42 + rng() * 0.22 : (kind === 5 ? 0.5 + rng() * 0.2 : 0.4 + rng() * 0.12));
        this.decorItems.push({
          kind: kind,
          x: x + 0.5 + (rng() - 0.5) * 0.5,
          y: top + 1,
          z: z + 0.5 + (rng() - 0.5) * 0.5,
          rot: rng() * Math.PI,
          size: size,
          tint: 0.86 + rng() * 0.24,
          bx: x, by: top + 1, bz: z
        });
        if (this.decorItems.length >= 1500) break outer;
      }
    }
    this.refreshDecor();
  };

  /** Rebuild the merged ornament meshes, dropping any whose soil has fallen away. */
  World.prototype.refreshDecor = function () {
    if (!this.decorGroup) {
      this.decorGroup = new THREE.Group();
      this.decorGroup.name = 'ornaments';
      this.scene.add(this.decorGroup);
      this.decorMaterials = (this.textures.decor || []).map(function (texture) {
        return new THREE.MeshLambertMaterial({
          map: texture,
          transparent: true,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
          vertexColors: true
        });
      });
    }

    while (this.decorGroup.children.length > 0) {
      var old = this.decorGroup.children.pop();
      old.geometry.dispose();
      this.decorGroup.remove(old);
    }
    if (!this.decorItems || this.decorItems.length === 0) return;

    var buckets = this.decorMaterials.map(function () {
      return { pos: [], nor: [], uv: [], col: [], idx: [] };
    });
    for (var i = 0; i < this.decorItems.length; i += 1) {
      var item = this.decorItems[i];
      if (this.get(item.bx, item.by - 1, item.bz) === 0) continue;
      if (this.get(item.bx, item.by, item.bz) !== 0) continue;
      var arrays = buckets[item.kind];
      if (arrays) pushCrossQuads(arrays, item);
    }

    for (var k = 0; k < buckets.length; k += 1) {
      var b = buckets[k];
      if (b.pos.length === 0) continue;
      var geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geometry.setIndex(b.idx);
      geometry.computeBoundingSphere();
      var mesh = new THREE.Mesh(geometry, this.decorMaterials[k]);
      mesh.name = 'ornament-' + k;
      this.decorGroup.add(mesh);
    }
  };

  // ---------------------------------------------------------------- chunk meshes

  World.prototype.chunkKey = function (cx, cz) {
    return cx + ',' + cz;
  };

  /** One merged mesh per chunk for the pond water: a slightly sunken top and open sides. */
  World.prototype.buildWaterChunk = function (cx, cz) {
    var positions = [];
    var normals = [];
    var indices = [];
    var x0 = cx * CHUNK;
    var z0 = cz * CHUNK;
    var lx, lz, y, f, i;

    for (lx = 0; lx < CHUNK; lx += 1) {
      for (lz = 0; lz < CHUNK; lz += 1) {
        var x = x0 + lx;
        var z = z0 + lz;
        for (y = 0; y < H; y += 1) {
          if (!this.water[(y * D + z) * W + x]) continue;
          var yTop = y + 0.9;

          // The surface, unless a block was placed on top of it.
          if (!this.waterAt(x, y + 1, z) && this.get(x, y + 1, z) === 0) {
            var topBase = positions.length / 3;
            var corner = [
              [x, yTop, z + 1],
              [x + 1, yTop, z + 1],
              [x + 1, yTop, z],
              [x, yTop, z]
            ];
            for (i = 0; i < 4; i += 1) {
              positions.push(corner[i][0], corner[i][1], corner[i][2]);
              normals.push(0, 1, 0);
            }
            indices.push(topBase, topBase + 1, topBase + 2, topBase, topBase + 2, topBase + 3);
          }

          // Sides only where the water has been opened up next to air.
          for (f = 0; f < 6; f += 1) {
            var face = FACES[f];
            if (face.n[1] !== 0) continue;
            var nx = x + face.n[0];
            var nz = z + face.n[2];
            if (this.get(nx, y, nz) !== 0 || this.waterAt(nx, y, nz)) continue;
            var base = positions.length / 3;
            for (i = 0; i < 4; i += 1) {
              var su = (i === 1 || i === 2) ? 1 : 0;
              var sv = (i === 2 || i === 3) ? 0.9 : 0;
              positions.push(
                x + face.o[0] + face.u[0] * su + face.v[0] * sv,
                y + face.o[1] + face.u[1] * su + face.v[1] * sv,
                z + face.o[2] + face.u[2] * su + face.v[2] * sv
              );
              normals.push(face.n[0], face.n[1], face.n[2]);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    var key = this.chunkKey(cx, cz);
    var existing = this.waterChunks[key];
    if (existing) {
      this.scene.remove(existing.mesh);
      existing.mesh.geometry.dispose();
      delete this.waterChunks[key];
    }
    if (positions.length === 0) return;

    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();

    var mesh = new THREE.Mesh(geometry, this.waterMaterial);
    mesh.name = 'water-' + key;
    this.scene.add(mesh);
    this.waterChunks[key] = { mesh: mesh, cx: cx, cz: cz };
  };

  World.prototype.buildChunk = function (cx, cz) {
    this.buildWaterChunk(cx, cz);
    var positions = [];
    var normals = [];
    var uvs = [];
    var indices = [];
    var texture = this.textures;
    var texSize = NUSA.ATLAS_SIZE;
    var tileSize = NUSA.TILE_SIZE;
    var cols = texSize / tileSize;
    var pad = 0.75 / texSize;

    var x0 = cx * CHUNK;
    var z0 = cz * CHUNK;

    for (var lx = 0; lx < CHUNK; lx += 1) {
      for (var lz = 0; lz < CHUNK; lz += 1) {
        var x = x0 + lx;
        var z = z0 + lz;
        for (var y = 0; y < H; y += 1) {
          var type = this.cells[(y * D + z) * W + x];
          if (type === 0) continue;
          var block = NUSA.BLOCKS[type];
          for (var f = 0; f < 6; f += 1) {
            var face = FACES[f];
            var nx = x + face.n[0];
            var ny = y + face.n[1];
            var nz = z + face.n[2];
            if (this.get(nx, ny, nz) !== 0) continue;

            var tile = face.n[1] === 1 ? block.top : (face.n[1] === -1 ? block.bottom : block.side);
            var u0 = (tile % cols) / cols + pad;
            var u1 = ((tile % cols) + 1) / cols - pad;
            var rowFromTop = Math.floor(tile / cols);
            var vTop = 1 - rowFromTop / cols - pad;
            var vBottom = 1 - (rowFromTop + 1) / cols + pad;

            var baseIndex = positions.length / 3;
            var i;
            for (i = 0; i < 4; i += 1) {
              var su = (i === 1 || i === 2) ? 1 : 0;
              var sv = (i === 2 || i === 3) ? 1 : 0;
              positions.push(
                x + face.o[0] + face.u[0] * su + face.v[0] * sv,
                y + face.o[1] + face.u[1] * su + face.v[1] * sv,
                z + face.o[2] + face.u[2] * su + face.v[2] * sv
              );
              normals.push(face.n[0], face.n[1], face.n[2]);
              uvs.push(u0 + (u1 - u0) * su, vBottom + (vTop - vBottom) * sv);
            }
            indices.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex, baseIndex + 2, baseIndex + 3);
          }
        }
      }
    }

    var key = this.chunkKey(cx, cz);
    var existing = this.chunks[key];
    if (existing) {
      this.scene.remove(existing.mesh);
      existing.mesh.geometry.dispose();
      delete this.chunks[key];
    }
    if (positions.length === 0) return;

    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();

    var mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'chunk-' + key;
    this.scene.add(mesh);
    this.chunks[key] = { mesh: mesh, cx: cx, cz: cz };
  };

  World.prototype.buildAllChunks = function () {
    for (var cx = 0; cx < CHUNK_COLS; cx += 1) {
      for (var cz = 0; cz < CHUNK_ROWS; cz += 1) this.buildChunk(cx, cz);
    }
  };

  World.prototype.rebuildAround = function (x, z) {
    var cx = Math.floor(x / CHUNK);
    var cz = Math.floor(z / CHUNK);
    var seen = {};
    for (var ox = -1; ox <= 1; ox += 1) {
      for (var oz = -1; oz <= 1; oz += 1) {
        var ax = x + ox;
        var az = z + oz;
        var ccx = Math.floor(ax / CHUNK);
        var ccz = Math.floor(az / CHUNK);
        if (ccx < 0 || ccx >= CHUNK_COLS || ccz < 0 || ccz >= CHUNK_ROWS) continue;
        if (ccx === cx && ccz === cz) continue;
        var key = ccx + ',' + ccz;
        if (seen[key]) continue;
        seen[key] = true;
        this.buildChunk(ccx, ccz);
      }
    }
    this.buildChunk(cx, cz);
  };

  /** Change one block (mining, building) and refresh the tiles around it. */
  World.prototype.set = function (x, y, z, type) {
    if (!this.inBounds(x, y, z)) return false;
    var i = this.index(x, y, z);
    if (this.cells[i] === type) return false;
    this.setRaw(x, y, z, type, this.owner[i]);
    // Blocks fill a pond cell, and digging the bed drains the water directly above it.
    if (type !== 0) this.water[i] = 0;
    else if (this.waterAt(x, y + 1, z)) this.water[this.index(x, y + 1, z)] = 0;
    this.rebuildAround(x, z);
    this.decorDirty = true;
    return true;
  };

  /** Apply many edits (used by the screenshot staging) with a single mesh rebuild. */
  World.prototype.setBlocks = function (edits) {
    for (var i = 0; i < edits.length; i += 1) {
      var e = edits[i];
      if (!this.inBounds(e.x, e.y, e.z)) continue;
      this.setRaw(e.x, e.y, e.z, e.type, e.owner !== undefined ? e.owner : OWNER_ISLET);
    }
    this.buildAllChunks();
    this.decorDirty = true;
  };

  // ---------------------------------------------------------------- crumble + debris

  /** How much of the island's footprint is still standing, 0-100. Cached; recountIntegrity refreshes it. */
  World.prototype.integrity = function () {
    return this._integrity;
  };

  World.prototype.recountIntegrity = function () {
    var columns = 0;
    var x, z, y;
    for (x = 0; x < W; x += 1) {
      for (z = 0; z < D; z += 1) {
        for (y = H - 1; y >= 0; y -= 1) {
          if (this.cells[(y * D + z) * W + x] !== 0 && this.owner[(y * D + z) * W + x] === OWNER_MAIN) {
            columns += 1;
            break;
          }
        }
      }
    }
    this._integrity = Math.max(0, Math.min(100, (columns / this.mainColumns) * 100));
    return this._integrity;
  };

  World.prototype.crumble = function (deferRebuild) {
    var self = this;
    var candidates = [];
    var x, z, y, dx, dz, r;
    var threshold = Math.max(0, this.edgeRadius - 3.5);

    for (x = 2; x < W - 2; x += 1) {
      for (z = 2; z < D - 2; z += 1) {
        dx = x - CENTER;
        dz = z - CENTER;
        r = Math.sqrt(dx * dx + dz * dz);
        // Only ring near the current edge can crumble: skip the bulk of the island
        // before the (much more expensive) column scan.
        if (r < threshold - 1 || r > threshold + 5) continue;
        var top = this.topSolid(x, z);
        if (top < 0) continue;
        if (this.ownerAt(x, top, z) !== OWNER_MAIN) continue;
        if (r < threshold) continue;
        // Must have an open side, so this really is an edge tile.
        var open = 0;
        if (this.topSolid(x + 1, z) < top) open += 1;
        if (this.topSolid(x - 1, z) < top) open += 1;
        if (this.topSolid(x, z + 1) < top) open += 1;
        if (this.topSolid(x, z - 1) < top) open += 1;
        if (open === 0) continue;
        candidates.push({ x: x, z: z, top: top });
      }
    }

    if (candidates.length === 0) {
      this.edgeRadius = Math.max(0, this.edgeRadius - 0.8);
      return;
    }

    var drops = candidates.length > 60 ? 3 : 2;
    for (var pick = 0; pick < drops && candidates.length > 0; pick += 1) {
      var idx = Math.floor(Math.random() * candidates.length);
      var col = candidates.splice(idx, 1)[0];
      this.collapseColumn(col.x, col.z, deferRebuild);
    }
    this.edgeRadius = Math.max(0, this.edgeRadius - 0.16);
    this.recountIntegrity();
  };

  World.prototype.collapseColumn = function (x, z, deferRebuild) {
    var top = this.topSolid(x, z);
    if (top < 0) return;
    var bottom = top;
    while (bottom > 0 && this.get(x, bottom - 1, z) !== 0) bottom -= 1;
    var removed = 0;
    for (var y = top; y >= bottom; y -= 1) {
      var type = this.get(x, y, z);
      if (type === 0) continue;
      if (this.ownerAt(x, y, z) !== OWNER_MAIN) break;
      this.setRaw(x, y, z, 0, 0);
      this.water[this.index(x, y, z)] = 0;
      if (removed < 7) this.spawnDebris(x, y, z, type);
      removed += 1;
    }
    if (!deferRebuild) this.rebuildAround(x, z);
    this.decorDirty = true;
  };

  World.prototype.spawnDebris = function (x, y, z, type) {
    if (this.debris.length > 190) return;
    var material = this.textures.debrisMaterials[type] || this.textures.debrisMaterials[2];
    var mesh = new THREE.Mesh(this.debrisGeometry, material);
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.rotation.set(Math.random() * 0.6 - 0.3, Math.random() * Math.PI, Math.random() * 0.6 - 0.3);
    mesh.scale.setScalar(0.85 + Math.random() * 0.35);
    this.debrisGroup.add(mesh);
    this.debris.push({
      mesh: mesh,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 0.4 + Math.random() * 1.4,
      vz: (Math.random() - 0.5) * 2.4,
      spin: new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4),
      life: 0
    });
  };

  World.prototype.updateDebris = function (dt) {
    for (var i = this.debris.length - 1; i >= 0; i -= 1) {
      var d = this.debris[i];
      d.life += dt;
      d.vy -= 17 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      if (d.mesh.position.y < -45 || d.life > 14) {
        this.debrisGroup.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }
  };

  World.prototype.update = function (dt) {
    this.elapsed += dt;
    this.crumbleTimer += dt;
    if (this.crumbleTimer >= this.crumbleInterval) {
      this.crumbleTimer -= this.crumbleInterval;
      this.crumble();
      this.crumbleInterval = Math.max(0.55, this.crumbleInterval * 0.995);
    }
    this._integrityTimer += dt;
    if (this._integrityTimer > 0.4) {
      this._integrityTimer = 0;
      this.recountIntegrity();
    }
    // Ornaments are a merged mesh, so rebuilding them is batched instead of per edit.
    this.decorTimer += dt;
    if (this.decorDirty && this.decorTimer > 0.2) {
      this.decorDirty = false;
      this.decorTimer = 0;
      this.refreshDecor();
    }
    this.updateDebris(dt);
  };

  NUSA.World = World;
  NUSA.WORLD = { W: W, D: D, H: H, CENTER: CENTER, CHUNK: CHUNK };
})(window);
