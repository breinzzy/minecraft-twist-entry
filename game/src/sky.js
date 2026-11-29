// Golden-hour sky: a gradient dome, drifting low-poly clouds and a low sun.
(function (global) {
  'use strict';

  var NUSA = global.NUSA;

  function makeSkyDome() {
    var geometry = new THREE.SphereGeometry(480, 32, 20);
    var material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: true,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x4f9ee8) },
        horizonColor: { value: new THREE.Color(0xffd7a6) },
        bottomColor: { value: new THREE.Color(0xffb47e) }
      },
      vertexShader: [
        'varying vec3 vPos;',
        'void main() {',
        '  vPos = position;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 topColor;',
        'uniform vec3 horizonColor;',
        'uniform vec3 bottomColor;',
        'varying vec3 vPos;',
        'void main() {',
        '  float h = normalize(vPos).y;',
        '  vec3 col = mix(horizonColor, topColor, smoothstep(0.0, 0.62, h));',
        '  col = mix(bottomColor, col, smoothstep(-0.28, 0.03, h));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    var dome = new THREE.Mesh(geometry, material);
    dome.name = 'sky-dome';
    return dome;
  }

  function makeCloud(rng, scale) {
    var group = new THREE.Group();
    var material = new THREE.MeshLambertMaterial({
      color: 0xf2f8ff,
      emissive: 0x6d84a6,
      transparent: true,
      opacity: 0.92,
      fog: false
    });
    var puffs = 4 + Math.floor(rng() * 3);
    for (var i = 0; i < puffs; i += 1) {
      var box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
      var w = 2.4 + rng() * 3.2;
      var h = 1.0 + rng() * 1.4;
      var d = 2.2 + rng() * 2.6;
      box.scale.set(w, h, d);
      box.position.set(
        (i - puffs / 2) * (1.5 + rng() * 1.1),
        rng() * 1.1 - 0.2,
        (rng() - 0.5) * 2.4
      );
      box.rotation.y = rng() * 0.7;
      group.add(box);
    }
    group.scale.setScalar(scale);
    return group;
  }

  function createSky(scene) {
    var rng = NUSA.mulberry32(0x51f1a3);

    scene.fog = new THREE.Fog(0xf6cba2, 85, 250);
    scene.add(makeSkyDome());

    var hemisphere = new THREE.HemisphereLight(0xcfeaff, 0x6b4a2f, 0.82);
    scene.add(hemisphere);

    var sun = new THREE.DirectionalLight(0xffd2a1, 1.18);
    sun.position.set(52, 46, -64);
    scene.add(sun);
    scene.add(sun.target);

    var fill = new THREE.DirectionalLight(0x8fb8ff, 0.22);
    fill.position.set(-40, 20, 50);
    scene.add(fill);

    // A soft disc and a wide halo where the sun hangs.
    var glow = NUSA.radialTexture('rgba(255,252,238,1)', 'rgba(255,201,120,0.55)');
    var sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      opacity: 0.75
    }));
    sunSprite.position.set(185, 92, -250);
    sunSprite.scale.setScalar(34);
    scene.add(sunSprite);

    var clouds = [];
    for (var i = 0; i < 13; i += 1) {
      var angle = rng() * Math.PI * 2;
      var radius = 34 + rng() * 85;
      var cloud = makeCloud(rng, 0.8 + rng() * 1.5);
      cloud.position.set(
        Math.cos(angle) * radius,
        27 + rng() * 18,
        Math.sin(angle) * radius
      );
      cloud.userData.speed = 0.25 + rng() * 0.6;
      cloud.userData.startX = cloud.position.x;
      clouds.push(cloud);
      scene.add(cloud);
    }

    return {
      sun: sun,
      update: function (dt) {
        for (var c = 0; c < clouds.length; c += 1) {
          var cloud = clouds[c];
          cloud.position.x += cloud.userData.speed * dt;
          if (cloud.position.x > 150) cloud.position.x = -150;
        }
      }
    };
  }

  NUSA.createSky = createSky;
})(window);
