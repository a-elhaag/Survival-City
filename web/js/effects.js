import * as THREE from "three";

// What a disaster looks like: flames, glow and smoke, or cracks, leaning buildings and rubble.
const PUFFS = 16;

function softCircle() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  const fade = pen.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, "rgb(255 255 255 / 0.95)");
  fade.addColorStop(0.6, "rgb(255 255 255 / 0.55)");
  fade.addColorStop(1, "rgb(255 255 255 / 0)");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
const puffTexture = softCircle();

const flameShape = new THREE.ConeGeometry(0.5, 1.6, 7).translate(0, 0.8, 0);
const flamePaints = [["#e2401c", 1, 0.85], ["#ff8a1f", 0.7, 0.9], ["#ffe14d", 0.42, 1]].map(
  ([color, size, opacity]) => ({
    size,
    material: new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false }),
  }),
);
const rubbleShape = new THREE.DodecahedronGeometry(0.5);
const rubblePaints = ["#8d867c", "#a89f92", "#6f6a63", "#b5846c"].map(
  (color) => new THREE.MeshLambertMaterial({ color }),
);
const crackPaint = new THREE.MeshBasicMaterial({ color: "#141414" });

function makeFlame() {
  const flame = new THREE.Group();
  flamePaints.forEach(({ size, material }, i) => {
    const tongue = new THREE.Mesh(flameShape, material);
    tongue.scale.set(size, size, size);
    tongue.position.set(i * 0.08, 0, i * 0.08);
    tongue.renderOrder = i + 1;
    flame.add(tongue);
  });
  return flame;
}

// A zigzag of thin dark strips on the ground.
function makeCrack(random, length) {
  const crack = new THREE.Group();
  let x = -length / 2;
  let z = 0;
  while (x < length / 2) {
    const nextX = x + 0.7 + random() * 0.8;
    const nextZ = (random() - 0.5) * 1.8;
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(Math.hypot(nextX - x, nextZ - z) + 0.15, 0.04, 0.16 + random() * 0.2),
      crackPaint,
    );
    strip.position.set((x + nextX) / 2, 0, (z + nextZ) / 2);
    strip.rotation.y = -Math.atan2(nextZ - z, nextX - x);
    crack.add(strip);
    x = nextX;
    z = nextZ;
  }
  return crack;
}

export function createDisaster(scene, block, buildings, random) {
  const center = new THREE.Vector3((block.x[0] + block.x[1]) / 2, 0, (block.z[0] + block.z[1]) / 2);
  const width = block.x[1] - block.x[0];
  const depth = block.z[1] - block.z[0];
  const hit = [...buildings].sort(() => random() - 0.5).slice(0, 7);
  const root = new THREE.Group();
  const fire = new THREE.Group();
  const quake = new THREE.Group();
  root.add(fire, quake);
  scene.add(root);

  // Flames on the roof and licking out of the two walls that face the camera.
  const flames = hit.flatMap((building) => {
    const [w, h, d] = building.size;
    const { x, z } = building.home;
    return [
      [x, h, z, 1.5],
      [x - w * 0.2, h, z + d * 0.2, 1],
      [x, h * 0.45, z + d / 2 + 0.2, 0.75],
      [x + w / 2 + 0.2, h * 0.6, z, 0.65],
    ].map(([px, py, pz, size]) => {
      const flame = makeFlame();
      flame.position.set(px, py, pz);
      fire.add(flame);
      return { flame, size, phase: random() * 10 };
    });
  });

  // The light is always in the scene (only dimmed), so shaders are not rebuilt.
  const glow = new THREE.PointLight("#ff7a1a", 0, 26, 1.5);
  glow.position.set(center.x, 7, center.z);
  scene.add(glow);

  // Rubble spills around the damaged buildings.
  const rubble = hit.flatMap((building) => {
    const [w, , d] = building.size;
    return Array.from({ length: 12 }, () => {
      const stone = new THREE.Mesh(rubbleShape, rubblePaints[Math.floor(random() * rubblePaints.length)]);
      const angle = random() * Math.PI * 2;
      stone.position.set(
        building.home.x + Math.cos(angle) * (w / 2 + random() * 1.1),
        0.2 + random() * 0.2,
        building.home.z + Math.sin(angle) * (d / 2 + random() * 1.1),
      );
      stone.rotation.set(random() * 3, random() * 3, random() * 3);
      stone.castShadow = true;
      quake.add(stone);
      return { stone, size: 0.8 + random() * 1.3 };
    });
  });

  // Cracks across the road next to the district and through the block.
  const alongZ = block.z[0] > 0;
  const side = Math.sign(center.x);
  const roadZ = center.z > -14 ? -1.6 : -14;
  const onRoad = makeCrack(random, alongZ ? depth * 0.7 : width * 0.7);
  onRoad.position.set(alongZ ? side * 1.8 : center.x, 0.1, alongZ ? center.z : roadZ);
  onRoad.rotation.y = alongZ ? Math.PI / 2 : 0;
  const inBlock = makeCrack(random, width * 0.9);
  inBlock.position.set(center.x, 0.06, center.z);
  inBlock.rotation.y = 0.35;
  const cracks = [onRoad, inBlock];
  quake.add(...cracks);

  const leans = hit.map((building) => ({
    group: building.group,
    x: (random() - 0.5) * 0.34,
    z: (random() < 0.5 ? -1 : 1) * (0.14 + random() * 0.14),
  }));

  const puffs = Array.from({ length: PUFFS }, (_, i) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: puffTexture, transparent: true, depthWrite: false }),
    );
    root.add(sprite);
    const source = hit[i % hit.length];
    return { sprite, source, offset: i / PUFFS };
  });

  let kind = null;
  let strength = 0;

  // next is "Fire", "Earthquake" or null. The old look fades out before it disappears.
  function update(next, time, blend) {
    if (next) kind = next;
    strength += ((next ? 1 : 0) - strength) * blend;
    const visible = strength > 0.01;
    const burning = visible && kind === "Fire";
    const shaken = visible && kind === "Earthquake";
    root.visible = visible;
    fire.visible = burning;
    quake.visible = shaken;
    glow.intensity = burning ? strength * (45 + Math.sin(time * 17) * 9 + Math.sin(time * 29) * 6) : 0;

    for (const lean of leans) {
      lean.group.rotation.x = shaken ? lean.x * strength : 0;
      lean.group.rotation.z = shaken ? lean.z * strength : 0;
    }
    if (!visible) return;

    if (burning) {
      for (const { flame, size, phase } of flames) {
        const flicker = 1 + Math.sin(time * 13 + phase) * 0.18 + Math.sin(time * 23 + phase * 2) * 0.12;
        flame.scale.set(size * strength, size * strength * flicker, size * strength);
        flame.rotation.z = Math.sin(time * 7 + phase) * 0.12;
      }
    } else {
      for (const { stone, size } of rubble) stone.scale.setScalar(size * strength);
      for (const crack of cracks) crack.scale.x = strength;
    }

    for (const { sprite, source, offset } of puffs) {
      const age = (time * (burning ? 0.16 : 0.22) + offset) % 1;
      const rise = burning ? 14 : 7;
      sprite.position.set(
        source.home.x + age * (burning ? 4 : 1.5) + Math.sin(age * 9 + offset * 20) * 0.6,
        source.size[1] * (burning ? 1 : 0.7) + age * rise,
        source.home.z - age * (burning ? 2 : 0),
      );
      sprite.scale.setScalar((burning ? 2 : 3.2) + age * 5);
      sprite.material.color.set(burning ? (age < 0.2 ? "#6b4a38" : "#3f3d3c") : "#bcae98");
      sprite.material.opacity = Math.sin(age * Math.PI) * (burning ? 0.75 : 0.85) * strength;
    }
  }

  return { update };
}
