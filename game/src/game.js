// Nusa Melayang: game state, HUD, interaction, crystals and the crumbling island.
(function (global) {
  'use strict';

  var NUSA = global.NUSA;
  var CENTER = NUSA.WORLD.CENTER;
  var TOTAL_CRYSTALS = 12;
  var MAX_REACH = 6.5;

  function formatTime(seconds) {
    var total = Math.floor(seconds);
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function Game(seed) {
    this.canvas = document.getElementById('view');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.setSize(global.innerWidth, global.innerHeight, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, global.innerWidth / global.innerHeight, 0.08, 700);
    this.camera.rotation.order = 'YXZ';

    this.textures = NUSA.buildTextures();
    this.sky = NUSA.createSky(this.scene);
    this.audio = new NUSA.Audio();

    this.state = 'title';
    this.time = 0;
    this.collected = 0;
    this.held = { left: false, right: false };
    this.keys = Object.create(null);
    this.actionCooldown = 0;
    this.toastTimer = 0;
    this.crumbleSoundTimer = 0;
    this.titleTime = 0;
    this.frame = 0;
    this.shotMode = null;
    this.shotCamera = null;
    this.shotReady = false;
    this.shotFrames = 0;

    this.inventory = {};
    this.selected = 1;

    this.hud = document.getElementById('hud');
    this.titleScreen = document.getElementById('title-screen');
    this.pauseScreen = document.getElementById('pause-screen');
    this.overScreen = document.getElementById('over-screen');
    this.toastEl = document.getElementById('toast');
    this.integrityFill = document.getElementById('integrity-fill');
    this.hotbarEl = document.getElementById('hotbar');

    this.buildHotbar();
    this.bindEvents();

    this.worldSeed = (seed === undefined || seed === null) ? (Math.random() * 0xffffffff) >>> 0 : seed >>> 0;
    this.createWorld(this.worldSeed);
    this.player = new NUSA.Player(this.world);
    this.resetRun();

    this.clock = new THREE.Clock();
    this.resize = this.resize.bind(this);
    global.addEventListener('resize', this.resize);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- world lifecycle

  Game.prototype.createWorld = function (seed) {
    var self = this;
    if (this.world) {
      Object.keys(this.world.chunks).forEach(function (key) {
        var chunk = self.world.chunks[key];
        self.scene.remove(chunk.mesh);
        chunk.mesh.geometry.dispose();
      });
      Object.keys(this.world.waterChunks).forEach(function (key) {
        var water = self.world.waterChunks[key];
        self.scene.remove(water.mesh);
        water.mesh.geometry.dispose();
      });
      this.scene.remove(this.world.debrisGroup);
      this.world.debrisGroup.traverse(function (child) {
        if (child.isMesh) child.geometry.dispose();
      });
      if (this.world.decorGroup) {
        this.world.decorGroup.traverse(function (child) {
          if (child.isMesh) child.geometry.dispose();
        });
        this.scene.remove(this.world.decorGroup);
      }
      this.world.material.dispose();
      this.world.waterMaterial.dispose();
    }
    if (this.crystalGroup) {
      this.scene.remove(this.crystalGroup);
    }

    this.world = new NUSA.World(this.scene, this.textures, seed);
    this.worldSeed = seed;
    this.buildCrystals();
  };

  Game.prototype.buildCrystals = function () {
    var self = this;
    this.crystalGroup = new THREE.Group();
    this.crystalGroup.name = 'sky-crystals';
    this.crystalEntities = [];
    this.collected = 0;

    var haloTexture = NUSA.radialTexture('rgba(200,255,255,0.5)', 'rgba(70,220,255,0.28)');
    var coreGeometry = new THREE.OctahedronGeometry(0.46, 0);
    var coreMaterial = new THREE.MeshBasicMaterial({ color: 0x86ecff });
    var innerMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var shaftGeometry = new THREE.CylinderGeometry(0.1, 0.16, 9, 6, 1, true);
    var shaftMaterial = new THREE.MeshBasicMaterial({
      color: 0x9ef0ff,
      transparent: true,
      opacity: 0.075,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.world.crystals.forEach(function (spot, index) {
      var group = new THREE.Group();
      group.position.set(spot.x, spot.y, spot.z);

      var core = new THREE.Mesh(coreGeometry, coreMaterial);
      core.scale.set(1, 1.55, 1);
      group.add(core);

      var inner = new THREE.Mesh(coreGeometry, innerMaterial);
      inner.scale.set(0.45, 0.8, 0.45);
      group.add(inner);

      var halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: haloTexture,
        transparent: true,
        depthWrite: false,
        opacity: 0.7,
        color: 0x9ff2ff,
        blending: THREE.AdditiveBlending
      }));
      halo.scale.setScalar(1.9);
      group.add(halo);

      var shaft = new THREE.Mesh(shaftGeometry, shaftMaterial);
      shaft.position.y = 4.0;
      group.add(shaft);

      self.crystalGroup.add(group);
      self.crystalEntities.push({
        group: group,
        core: core,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        phase: index * 0.7,
        collected: false
      });
    });
    this.scene.add(this.crystalGroup);
  };

  Game.prototype.resetRun = function () {
    this.time = 0;
    this.collected = 0;
    this.actionCooldown = 0;
    this.toastTimer = 0;
    this.crumbleSoundTimer = 0;
    this.selected = 1;
    this.inventory = {};
    for (var id in NUSA.STARTING_BLOCKS) {
      if (Object.prototype.hasOwnProperty.call(NUSA.STARTING_BLOCKS, id)) this.inventory[id] = NUSA.STARTING_BLOCKS[id];
    }
    this.held.left = false;
    this.held.right = false;
    this.player.reset(this.world);
    this.crystalEntities.forEach(function (crystal) {
      crystal.collected = false;
      crystal.group.visible = true;
    });
    this.updateHotbar();
    this.updateHud();
  };

  // ---------------------------------------------------------------- UI

  Game.prototype.buildHotbar = function () {
    var self = this;
    this.hotbarEl.innerHTML = '';
    NUSA.BLOCKS.forEach(function (block) {
      if (!block || block.holdable === false) return;
      var slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.id = String(block.id);
      slot.title = block.name;

      var swatch = document.createElement('div');
      swatch.className = 'swatch';
      swatch.style.backgroundImage = 'url(' + self.textures.swatchUrl(block.id) + ')';
      slot.appendChild(swatch);

      var name = document.createElement('div');
      name.className = 'name';
      name.textContent = block.name;
      slot.appendChild(name);

      var count = document.createElement('span');
      count.className = 'count';
      count.dataset.count = String(block.id);
      slot.appendChild(count);

      var key = document.createElement('span');
      key.className = 'key';
      key.textContent = block.key;
      slot.appendChild(key);

      slot.addEventListener('click', function () {
        self.selectBlock(block.id);
      });
      self.hotbarEl.appendChild(slot);
    });
    this.selectBlock(1);
  };

  Game.prototype.selectBlock = function (id) {
    if (!NUSA.BLOCKS[id]) return;
    this.selected = id;
    Array.prototype.forEach.call(this.hotbarEl.children, function (slot) {
      slot.classList.toggle('active', Number(slot.dataset.id) === id);
    });
    this.updateHotbar();
  };

  Game.prototype.updateHotbar = function () {
    var self = this;
    Array.prototype.forEach.call(this.hotbarEl.children, function (slot) {
      var id = Number(slot.dataset.id);
      var count = self.inventory[id] || 0;
      var countEl = slot.querySelector('.count');
      if (countEl) countEl.textContent = count > 0 ? String(count) : '0';
      slot.classList.toggle('empty', count <= 0);
    });
  };

  Game.prototype.updateHud = function () {
    document.getElementById('stat-crystals').textContent = String(this.collected);
    var rounded = Math.max(0, Math.round(this.world.integrity()));
    document.getElementById('stat-integrity').textContent = String(rounded);
    this.integrityFill.style.width = rounded + '%';
    this.integrityFill.className = rounded < 30 ? 'low' : rounded < 60 ? 'mid' : '';
    document.getElementById('stat-time').textContent = formatTime(this.time);
  };

  Game.prototype.showToast = function (message, seconds) {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    this.toastTimer = seconds || 2.6;
  };

  // ---------------------------------------------------------------- events

  Game.prototype.bindEvents = function () {
    var self = this;
    var canvas = this.canvas;

    document.getElementById('start-button').addEventListener('click', function () {
      self.start();
    });
    document.getElementById('restart-button').addEventListener('click', function () {
      self.restart();
    });
    document.getElementById('resume-button').addEventListener('click', function () {
      self.resume();
    });

    canvas.addEventListener('contextmenu', function (event) { event.preventDefault(); });

    canvas.addEventListener('mousedown', function (event) {
      if (self.state !== 'play') return;
      if (document.pointerLockElement !== canvas) {
        self.lockPointer();
        return;
      }
      if (event.button === 0) {
        self.held.left = true;
        self.mine();
        self.actionCooldown = 0.16;
      } else if (event.button === 2) {
        self.held.right = true;
        self.place();
        self.actionCooldown = 0.16;
      }
    });

    global.addEventListener('mouseup', function (event) {
      if (event.button === 0) self.held.left = false;
      if (event.button === 2) self.held.right = false;
    });

    global.addEventListener('blur', function () {
      self.held.left = false;
      self.held.right = false;
    });

    document.addEventListener('mousemove', function (event) {
      if (self.state !== 'play' || document.pointerLockElement !== canvas) return;
      self.player.yaw -= event.movementX * 0.0023;
      self.player.pitch -= event.movementY * 0.0023;
      var limit = Math.PI / 2 - 0.03;
      self.player.pitch = Math.max(-limit, Math.min(limit, self.player.pitch));
    });

    document.addEventListener('pointerlockchange', function () {
      if (document.pointerLockElement === canvas) {
        if (self.state === 'pause') {
          self.state = 'play';
          self.pauseScreen.classList.add('hidden');
          self.hud.classList.remove('hidden');
        }
      } else if (self.state === 'play' && !self.shotMode) {
        self.pause();
      }
    });

    document.addEventListener('pointerlockerror', function () {
      // The game still plays from the keyboard if the browser refuses the lock.
    });

    document.addEventListener('keydown', function (event) {
      self.keys[event.code] = true;
      if (event.code >= 'Digit1' && event.code <= 'Digit9') {
        self.selectBlock(Number(event.code.slice(5)));
      }
      if (event.code === 'Space') event.preventDefault();
    });
    document.addEventListener('keyup', function (event) {
      self.keys[event.code] = false;
    });
  };

  Game.prototype.lockPointer = function () {
    var canvas = this.canvas;
    if (document.pointerLockElement === canvas) return;
    try {
      var result = canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(function () {});
    } catch (err) {
      // Headless browsers and some embeds refuse pointer lock; keyboard play still works.
    }
  };

  // ---------------------------------------------------------------- states

  Game.prototype.start = function () {
    this.audio.resume();
    this.state = 'play';
    this.titleScreen.classList.add('hidden');
    this.overScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.resetRun();
    this.showToast('The edge is already falling — gather all 12 sky crystals.', 3.6);
    this.lockPointer();
    this.updateHud();
  };

  Game.prototype.restart = function () {
    var seed = (Math.random() * 0xffffffff) >>> 0;
    this.createWorld(seed);
    this.player = new NUSA.Player(this.world);
    this.resetRun();
    this.state = 'title';
    this.start();
  };

  Game.prototype.pause = function () {
    if (this.state !== 'play') return;
    this.state = 'pause';
    this.held.left = false;
    this.held.right = false;
    this.pauseScreen.classList.remove('hidden');
    this.hud.classList.add('hidden');
  };

  Game.prototype.resume = function () {
    this.audio.resume();
    this.pauseScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.state = 'play';
    this.lockPointer();
    this.showToast('Back to the island.', 1.6);
  };

  Game.prototype.endRun = function (won) {
    this.state = 'over';
    this.held.left = false;
    this.held.right = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.hud.classList.add('hidden');

    var overlay = this.overScreen;
    overlay.classList.remove('hidden');
    var title = document.getElementById('over-title');
    var eyebrow = document.getElementById('over-eyebrow');
    var text = document.getElementById('over-text');
    title.className = won ? 'win' : 'lose';

    if (won) {
      title.textContent = 'The sky is yours';
      eyebrow.textContent = 'All twelve crystals gathered';
      text.textContent = 'You crossed the crumbling island, bridged the open air and caught every last light. The island can fall now — you are already flying.';
      this.audio.win();
    } else if (this._loseReason === 'integrity') {
      title.textContent = 'The island is gone';
      eyebrow.textContent = 'Nothing left to stand on';
      text.textContent = 'The last of the rock slipped away beneath you. Next time, bridge outward sooner and keep a little island behind you.';
      this.audio.lose();
    } else {
      title.textContent = 'You fell';
      eyebrow.textContent = 'The clouds took you';
      text.textContent = 'The island kept its crystals. Mine, build and jump carefully — a bridge of your own blocks is the only floor out there.';
      this.audio.lose();
    }

    document.getElementById('over-crystals').textContent = this.collected + ' / 12';
    document.getElementById('over-time').textContent = formatTime(this.time);
    document.getElementById('over-integrity').textContent = Math.max(0, Math.round(this.world.integrity())) + '%';
  };

  // ---------------------------------------------------------------- actions

  Game.prototype.mine = function () {
    var hit = NUSA.raycastVoxel(this.world, this.player.eyePosition(), this.player.lookDirection(), MAX_REACH);
    if (!hit) return;
    var type = this.world.get(hit.x, hit.y, hit.z);
    if (type === 0) return;
    this.world.set(hit.x, hit.y, hit.z, 0);
    this.inventory[type] = Math.min(999, (this.inventory[type] || 0) + 1);
    this.audio.mine(type);
    // A couple of chips of the block fly off as feedback.
    for (var i = 0; i < 2; i += 1) this.world.spawnDebris(hit.x, hit.y, hit.z, type);
    this.updateHotbar();
  };

  Game.prototype.place = function () {
    var hit = NUSA.raycastVoxel(this.world, this.player.eyePosition(), this.player.lookDirection(), MAX_REACH);
    if (!hit) return;
    var x = hit.x + hit.nx;
    var y = hit.y + hit.ny;
    var z = hit.z + hit.nz;
    if (!this.world.inBounds(x, y, z)) return;
    if (y < 1 || this.world.get(x, y, z) !== 0) return;

    var id = this.selected;
    if ((this.inventory[id] || 0) <= 0) {
      this.showToast('No ' + NUSA.BLOCKS[id].name.toLowerCase() + ' left — mine some first.', 1.8);
      this.audio.deny();
      return;
    }

    if (this.blockTouchesPlayer(x, y, z)) {
      this.showToast('Too close to build there.', 1.4);
      this.audio.deny();
      return;
    }

    this.world.set(x, y, z, id);
    this.inventory[id] -= 1;
    this.audio.place();
    this.updateHotbar();
  };

  Game.prototype.blockTouchesPlayer = function (x, y, z) {
    var p = this.player.pos;
    var half = NUSA.PLAYER.HALF_WIDTH + 0.02;
    return (x + 1 > p.x - half && x < p.x + half &&
      y + 1 > p.y + 0.02 && y < p.y + NUSA.PLAYER.HEIGHT - 0.02 &&
      z + 1 > p.z - half && z < p.z + half);
  };

  Game.prototype.collectCrystal = function (crystal) {
    crystal.collected = true;
    crystal.group.visible = false;
    this.collected += 1;
    this.audio.collect();
    this.showToast('Sky crystal ' + this.collected + ' of ' + TOTAL_CRYSTALS, 2.2);
    this.updateHud();
    if (this.collected >= TOTAL_CRYSTALS) this.endRun(true);
  };

  // ---------------------------------------------------------------- update

  Game.prototype.update = function (dt, renderTime) {
    this.frame += 1;
    this.sky.update(dt);

    var playing = this.state === 'play';
    if (playing) {
      this.time += dt;
      var input = {
        forward: !!this.keys.KeyW,
        back: !!this.keys.KeyS,
        left: !!this.keys.KeyA,
        right: !!this.keys.KeyD,
        jump: !!this.keys.Space
      };
      this.player.update(this.world, dt, input);
      if (this.player.justJumped) this.audio.jump();
      if (this.player.justLanded) this.audio.land();
      if (this.player.justStepped) this.audio.footstep();

      this.world.update(dt);

      this.actionCooldown -= dt;
      if (this.actionCooldown <= 0) {
        if (this.held.left) {
          this.mine();
          this.actionCooldown = 0.18;
        } else if (this.held.right) {
          this.place();
          this.actionCooldown = 0.2;
        }
      }

      this.crumbleSoundTimer += dt;
      if (this.crumbleSoundTimer > 4.5) {
        this.crumbleSoundTimer = 0;
        this.audio.crumble();
      }

      if (this.player.pos.y < -18) {
        this._loseReason = 'fall';
        this.endRun(false);
      } else if (this.world.integrity() <= 0.01) {
        this._loseReason = 'integrity';
        this.endRun(false);
      }
    }

    // Crystals always turn and bob; only a live run can claim them.
    var t = renderTime;
    for (var i = 0; i < this.crystalEntities.length; i += 1) {
      var crystal = this.crystalEntities[i];
      if (crystal.collected) continue;
      var bob = Math.sin(t * 1.8 + crystal.phase) * 0.16;
      crystal.group.position.y = crystal.y + bob;
      crystal.group.rotation.y += dt * 0.9;
      crystal.core.scale.y = 1.55 + Math.sin(t * 2.4 + crystal.phase) * 0.08;
      if (playing) {
        var dx = crystal.x - this.player.pos.x;
        var dy = crystal.y - (this.player.pos.y + 0.95);
        var dz = crystal.z - this.player.pos.z;
        if (dx * dx + dy * dy + dz * dz < 2.4 * 2.4) this.collectCrystal(crystal);
      }
    }

    if (playing) {
      this.updateHud();
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) this.toastEl.classList.remove('show');
      }
    } else if (this.state === 'title') {
      this.titleTime += dt;
    }
  };

  Game.prototype.render = function () {
    if (this.shotCamera) {
      this.camera.position.copy(this.shotCamera.pos);
      this.camera.lookAt(this.shotCamera.look);
    } else if (this.state === 'title') {
      var angle = this.titleTime * 0.09 + 0.45;
      this.camera.position.set(
        CENTER + Math.cos(angle) * 33,
        24 + Math.sin(this.titleTime * 0.25) * 2.2,
        CENTER + Math.sin(angle) * 33
      );
      this.camera.lookAt(CENTER, 12.5, CENTER);
    } else {
      this.camera.position.copy(this.player.eyePosition());
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
    }
    this.renderer.render(this.scene, this.camera);
  };

  Game.prototype.loop = function () {
    var dt = Math.min(this.clock.getDelta(), 0.05);
    this.update(dt, this.clock.elapsedTime);
    this.render();

    if (this.shotMode) {
      this.shotFrames += 1;
      if (this.shotFrames > 4 && !this.shotReady) {
        this.shotReady = true;
        global.__shotReady = true;
      }
    }
    requestAnimationFrame(this.loop);
  };

  Game.prototype.resize = function () {
    var width = global.innerWidth;
    var height = global.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  // ---------------------------------------------------------------- screenshot scenes

  /**
   * Stage one of the deterministic scenes used for the real screenshots:
   * ?shot=title | play | bridge | crumble. Each builds its scene before the first render.
   */
  Game.prototype.stageShot = function (name) {
    this.shotMode = name;
    this.shotCamera = null;
    this.shotFrames = 0;
    global.__shotReady = false;
    this.audio.ready = false;

    if (name === 'title') {
      this.state = 'title';
      this.hud.classList.add('hidden');
      this.titleScreen.classList.remove('hidden');
      this.overScreen.classList.add('hidden');
      this.titleTime = 1.35;
      return;
    }

    // Every other scene is a live game with the HUD up.
    this.state = 'play';
    this.titleScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.overScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.resetRun();

    if (name === 'play') this.stagePlay();
    else if (name === 'bridge') this.stageBridge();
    else if (name === 'crumble') this.stageCrumble();
    this.updateHud();
  };

  Game.prototype.surfaceStand = function (x, z) {
    var top = this.world.topSolid(Math.floor(x), Math.floor(z));
    return top + 1.05;
  };

  Game.prototype.stagePlay = function () {
    var player = this.player;
    player.teleport(CENTER + 0.5, this.surfaceStand(CENTER, CENTER + 14), CENTER + 14.5);
    player.yaw = -0.11;
    player.pitch = 0.3;
    this.time = 78;
    this.collected = 2;

    // Claim two crystals so the HUD count matches a run in progress.
    var taken = 0;
    for (var i = 0; i < this.crystalEntities.length && taken < 2; i += 1) {
      this.crystalEntities[i].collected = true;
      this.crystalEntities[i].group.visible = false;
      taken += 1;
    }

    // A little evidence of mining, and a short bridge already built at the rim.
    var top = this.world.topSolid(CENTER + 1, CENTER + 3);
    if (top > 0) this.world.set(CENTER + 1, top, CENTER + 3, 0);
    this.inventory[1] = 21;
    this.inventory[3] = 27;
    this.updateHotbar();
    this.buildBridge(this.world.islets[0], 5);
  };

  Game.prototype.stageBridge = function () {
    var islet = this.world.islets[1];
    this.buildBridge(islet, 999);
    var start = this.bridgeStart;
    var mid = this.bridgeMid;
    if (start && mid) {
      var dirX = islet.x + 0.5 - start.x;
      var dirZ = islet.z + 0.5 - start.z;
      var dirLen = Math.sqrt(dirX * dirX + dirZ * dirZ) || 1;
      dirX /= dirLen;
      dirZ /= dirLen;
      this.player.teleport(start.x, start.y + 1.05, start.z);
      this.player.yaw = Math.atan2(-dirX, -dirZ);
      this.player.pitch = -0.12;

      // Side camera above the water line, so the whole span from island to islet reads.
      var midX = (start.x + islet.x + 0.5) / 2;
      var midZ = (start.z + islet.z + 0.5) / 2;
      var sideX = -dirZ * 9.5;
      var sideZ = dirX * 9.5;
      this.shotCamera = {
        pos: new THREE.Vector3(midX + sideX, start.y + 6.2, midZ + sideZ),
        look: new THREE.Vector3(midX, start.y - 1.5, midZ)
      };
    }
    this.time = 131;
    this.inventory[3] = 9;
    this.inventory[2] = 4;
    this.inventory[1] = 14;
    this.selectBlock(4);
    this.updateHotbar();
  };

  Game.prototype.stageCrumble = function () {
    // Fast-forward the real crumble rule so the island really is eaten at its rim.
    for (var i = 0; i < 52; i += 1) this.world.crumble(true);
    this.time = 205;

    // Loosen a few more rim blocks and leave them hanging mid-fall.
    for (var d = 0; d < 30; d += 1) {
      var angle = (d / 30) * Math.PI * 2;
      var radius = 14.5 + Math.random() * 3.2;
      var x = Math.floor(CENTER + Math.cos(angle) * radius);
      var z = Math.floor(CENTER + Math.sin(angle) * radius);
      var top = this.world.topSolid(x, z);
      if (top > 1) {
        var type = this.world.get(x, top, z);
        this.world.setRaw(x, top, z, 0, 0);
        this.world.spawnDebris(x, top, z, type);
        this.world.spawnDebris(x, top - 1, z, type);
      }
    }
    this.world.buildAllChunks();
    this.world.recountIntegrity();
    for (var step = 0; step < 12; step += 1) this.world.updateDebris(0.13);

    var player = this.player;
    player.teleport(CENTER - 2, this.surfaceStand(CENTER - 2, CENTER - 1), CENTER - 1);
    player.pitch = -0.02;
    this.shotCamera = {
      pos: new THREE.Vector3(CENTER + 17, 16.5, CENTER + 17),
      look: new THREE.Vector3(CENTER - 1, 10.5, CENTER - 1)
    };
    this.inventory[1] = 6;
    this.inventory[2] = 0;
    this.inventory[3] = 18;
    this.updateHotbar();
  };

  /** Integer grid line between two columns, 4-connected so no diagonal holes appear in the deck. */
  function lineWalk(x0, z0, x1, z1) {
    var cells = [{ x: x0, z: z0 }];
    var x = x0;
    var z = z0;
    var guard = 0;
    while ((x !== x1 || z !== z1) && guard < 256) {
      guard += 1;
      // Step on the axis with the most ground left to cover, so the path is one
      // cell wide, edge-connected and never diagonal.
      if (Math.abs(x1 - x) >= Math.abs(z1 - z)) x += x1 > x ? 1 : -1;
      else z += z1 > z ? 1 : -1;
      cells.push({ x: x, z: z });
    }
    return cells;
  }

  /** Build a bridge from the island rim toward an islet: a real, walkable line of blocks. */
  Game.prototype.buildBridge = function (islet, limit) {
    var dirX = islet.x + 0.5 - CENTER;
    var dirZ = islet.z + 0.5 - CENTER;
    var length = Math.sqrt(dirX * dirX + dirZ * dirZ);
    dirX /= length;
    dirZ /= length;

    // Walk out from the middle until the ground underfoot runs out: that rim column is
    // where the deck has to start, at the rim's own height, so the bridge joins the island.
    var start = null;
    for (var d = 8; d < length - islet.radius + 1; d += 0.4) {
      var sx = Math.floor(CENTER + dirX * d);
      var sz = Math.floor(CENTER + dirZ * d);
      if (this.world.topSolid(sx, sz) < 0) {
        var behindX = Math.floor(CENTER + dirX * (d - 0.6));
        var behindZ = Math.floor(CENTER + dirZ * (d - 0.6));
        var rimY = this.world.topSolid(behindX, behindZ);
        start = { x: sx, z: sz, y: rimY > 0 ? rimY : 12 };
        break;
      }
    }
    if (!start) return;

    var endX = Math.floor(islet.x + Math.sign(CENTER - islet.x) * (islet.radius - 0.5));
    var endZ = Math.floor(islet.z + Math.sign(CENTER - islet.z) * (islet.radius - 0.5));
    var path = lineWalk(start.x, start.z, endX, endZ);
    var deckTarget = islet.y - 1;
    var edits = [];
    var placed = [];
    var deckCells = {};
    var deckY = start.y;

    for (var i = 0; i < path.length && placed.length < limit; i += 1) {
      var cell = path[i];
      if (!this.world.inBounds(cell.x, deckY, cell.z)) continue;
      // Ramp one block at a time toward the islet's deck height.
      var wanted = Math.round(start.y + (deckTarget - start.y) * (i / Math.max(1, path.length - 1)));
      if (wanted > deckY + 1) wanted = deckY + 1;
      if (wanted < deckY - 1) wanted = deckY - 1;
      deckY = wanted;

      // Never cut into solid island or islet rock.
      if (this.world.get(cell.x, deckY, cell.z) !== 0) continue;
      // A wooden walkway, carried on a stone strut every few cells rather than a solid wall.
      edits.push({ x: cell.x, y: deckY, z: cell.z, type: 4, owner: 0 });
      if (placed.length < 2 || placed.length % 5 === 0) {
        edits.push({ x: cell.x, y: deckY - 1, z: cell.z, type: 3, owner: 0 });
      }
      deckCells[cell.x + ',' + cell.z] = true;
      placed.push({ x: cell.x, y: deckY, z: cell.z, index: i });
    }
    if (placed.length === 0) return;

    this.world.setBlocks(edits);
    this.bridgeStart = { x: start.x + 0.5, z: start.z + 0.5, y: start.y };
    this.bridgeMid = {
      x: (start.x + endX) / 2 + 0.5,
      z: (start.z + endZ) / 2 + 0.5
    };
  };

  NUSA.Game = Game;
})(window);
