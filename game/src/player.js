// First-person walker: AABB physics against the voxel grid, plus a precise voxel raycast
// for mining and placing.
(function (global) {
  'use strict';

  var NUSA = global.NUSA;

  var HALF_WIDTH = 0.3;
  var HEIGHT = 1.8;
  var EYE = 1.62;
  var GRAVITY = 26;
  var JUMP_SPEED = 8.7;
  var WALK_SPEED = 5.2;

  function Player(world) {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.justStepped = false;
    this.justJumped = false;
    this.justLanded = false;
    this.stepTimer = 0;
    this.reset(world);
  }

  Player.prototype.reset = function (world) {
    this.pos.set(world.spawn.x, world.spawn.y + 0.05, world.spawn.z);
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI * 0.18;
    this.pitch = -0.06;
    this.onGround = false;
    this.stepTimer = 0;
  };

  Player.prototype.teleport = function (x, y, z) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
  };

  Player.prototype.eyePosition = function () {
    return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z);
  };

  Player.prototype.lookDirection = function () {
    var cp = Math.cos(this.pitch);
    return new THREE.Vector3(
      -Math.sin(this.yaw) * cp,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cp
    );
  };

  Player.prototype.boxBlocked = function (world, px, py, pz) {
    var minX = Math.floor(px - HALF_WIDTH + 0.001);
    var maxX = Math.floor(px + HALF_WIDTH - 0.001);
    var minY = Math.floor(py + 0.001);
    var maxY = Math.floor(py + HEIGHT - 0.001);
    var minZ = Math.floor(pz - HALF_WIDTH + 0.001);
    var maxZ = Math.floor(pz + HALF_WIDTH - 0.001);
    for (var x = minX; x <= maxX; x += 1) {
      for (var y = minY; y <= maxY; y += 1) {
        for (var z = minZ; z <= maxZ; z += 1) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  };

  Player.prototype.update = function (world, dt, input) {
    this.justStepped = false;
    this.justJumped = false;
    this.justLanded = false;

    var forward = input.forward ? 1 : 0;
    var strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    forward -= input.back ? 1 : 0;

    var sin = Math.sin(this.yaw);
    var cos = Math.cos(this.yaw);
    var wishX = -sin * forward + cos * strafe;
    var wishZ = -cos * forward - sin * strafe;
    var len = Math.sqrt(wishX * wishX + wishZ * wishZ);
    if (len > 0) {
      wishX /= len;
      wishZ /= len;
    }

    var accel = Math.min(1, dt * 14);
    this.vel.x += (wishX * WALK_SPEED - this.vel.x) * accel;
    this.vel.z += (wishZ * WALK_SPEED - this.vel.z) * accel;

    if (input.jump && this.onGround) {
      this.vel.y = JUMP_SPEED;
      this.onGround = false;
      this.justJumped = true;
    }

    this.vel.y -= GRAVITY * dt;
    if (this.vel.y < -38) this.vel.y = -38;

    var wasOnGround = this.onGround;
    this.onGround = false;

    var travel = Math.max(Math.abs(this.vel.x), Math.abs(this.vel.z), Math.abs(this.vel.y)) * dt;
    var steps = Math.max(1, Math.min(8, Math.ceil(travel / 0.22)));
    var stepDt = dt / steps;

    for (var i = 0; i < steps; i += 1) {
      this.moveAxis(world, 'x', this.vel.x * stepDt);
      this.moveAxis(world, 'z', this.vel.z * stepDt);
      this.moveAxis(world, 'y', this.vel.y * stepDt);
    }

    if (!wasOnGround && this.onGround) this.justLanded = true;

    var speed = Math.sqrt(this.vel.x * this.vel.x + this.vel.z * this.vel.z);
    if (this.onGround && speed > 1.4) {
      this.stepTimer += dt * speed;
      if (this.stepTimer > 2.1) {
        this.stepTimer = 0;
        this.justStepped = true;
      }
    } else {
      this.stepTimer = Math.min(this.stepTimer, 1.2);
    }
  };

  Player.prototype.moveAxis = function (world, axis, delta) {
    if (delta === 0) return;
    var before = this.pos[axis];
    this.pos[axis] += delta;
    if (this.boxBlocked(world, this.pos.x, this.pos.y, this.pos.z)) {
      this.pos[axis] = before;
      if (axis === 'y') {
        if (delta < 0) this.onGround = true;
        this.vel.y = 0;
      } else {
        this.vel[axis] = 0;
      }
    }
  };

  // ---------------------------------------------------------------- voxel raycast

  /**
   * March a ray through the grid (Amanatides & Woo) and return the first solid cell it
   * enters, with the face normal the ray hit: { x, y, z, nx, ny, nz, distance }.
   */
  function raycastVoxel(world, origin, direction, maxDistance) {
    var dx = direction.x;
    var dy = direction.y;
    var dz = direction.z;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;

    var x = Math.floor(origin.x);
    var y = Math.floor(origin.y);
    var z = Math.floor(origin.z);

    var stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    var stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    var stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

    var tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
    var tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
    var tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

    var tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX;
    var tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY;
    var tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ;

    var nx = 0;
    var ny = 0;
    var nz = 0;
    var distance = 0;

    for (var i = 0; i < 128 && distance <= maxDistance; i += 1) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        distance = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        distance = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        distance = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (distance > maxDistance) break;
      if (world.isSolid(x, y, z)) {
        return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz, distance: distance };
      }
    }
    return null;
  }

  NUSA.Player = Player;
  NUSA.raycastVoxel = raycastVoxel;
  NUSA.PLAYER = { HALF_WIDTH: HALF_WIDTH, HEIGHT: HEIGHT, EYE: EYE };
})(window);
