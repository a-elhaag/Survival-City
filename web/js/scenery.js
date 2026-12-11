import * as THREE from "three";

// Everything that only makes the city look real: windows, rooftops, doors, streets and trees.
const matte = (color) => new THREE.MeshLambertMaterial({ color });

function add(parent, geometry, material, x, y, z, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (parent, material, w, h, d, x, y, z, shadow) =>
  add(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z, shadow);

// One window, repeated over the walls. The wall colour tints it, so disasters still show.
function windowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, 64, 64);
  pen.fillStyle = "#e4e4e4";
  pen.fillRect(0, 60, 64, 4); // floor line
  pen.fillStyle = "#56687d";
  pen.fillRect(16, 14, 32, 36);
  pen.fillStyle = "#8ea6bd";
  pen.fillRect(18, 16, 13, 32);
  pen.fillStyle = "#ffffff";
  pen.fillRect(31, 14, 2, 36);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
const windows = windowTexture();

// The same layout as the window, black except for the glass, so only windows light up.
function glassTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#000000";
  pen.fillRect(0, 0, 64, 64);
  pen.fillStyle = "#ffffff";
  pen.fillRect(16, 14, 32, 36);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
const glass = glassTexture();
const walls = [];
const lampGlows = [];

// 0 is daylight, 1 is night.
export function lightUp(night) {
  for (const { material, share } of walls) material.emissiveIntensity = night * share;
  for (const glow of lampGlows) glow.opacity = night * 0.85;
}

// A box with windows on its four sides. Returns its [wall, roof] materials.
export function makeBlock(group, color, roofColor, width, height, depth, y = 0) {
  const wall = new THREE.MeshLambertMaterial({
    color, map: windows, emissive: "#ffcf73", emissiveMap: glass, emissiveIntensity: 0,
  });
  // Some buildings have their lights low, so the night city is not uniform.
  walls.push({ material: wall, share: 0.25 + ((walls.length * 7) % 10) / 11 });
  const roof = matte(roofColor);
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const uv = geometry.attributes.uv;
  const floors = Math.max(1, Math.round(height / 1.25));
  // Faces come in the order +x, -x, +y, -y, +z, -z with four corners each.
  [depth, depth, 0, 0, width, width].forEach((span, face) => {
    if (!span) return;
    const columns = Math.max(1, Math.round(span / 1.15));
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * columns, uv.getY(i) * floors);
  });
  add(group, geometry, [wall, wall, roof, wall, wall, wall], 0, y + height / 2, 0);
  return [wall, roof];
}

// Doors, a rim around the roof and a few things on top. Returns the extra materials.
export function decorate(group, roof, width, depth, top, random) {
  const door = matte("#5b4636");
  const metal = matte("#a9aeb4");
  box(group, door, 0.75, 1.05, 0.08, 0, 0.52, depth / 2 + 0.02, false);
  box(group, door, 0.08, 1.05, 0.75, width / 2 + 0.02, 0.52, 0, false);
  for (const side of [-1, 1]) {
    box(group, roof, width, 0.25, 0.14, 0, top + 0.12, side * (depth / 2 - 0.07), false);
    box(group, roof, 0.14, 0.25, depth, side * (width / 2 - 0.07), top + 0.12, 0, false);
  }
  const extra = random();
  if (extra < 0.4) {
    box(group, metal, width * 0.28, 0.4, depth * 0.22, width * 0.2, top + 0.2, -depth * 0.2);
  } else if (extra < 0.55) {
    add(group, new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12), metal, -width * 0.15, top + 0.6, 0);
    add(group, new THREE.ConeGeometry(0.62, 0.4, 12), door, -width * 0.15, top + 1.25, 0);
  }
  return [door, metal];
}

// Asphalt roads with lane lines, sidewalks, street lights and trees.
export function addStreets(scene, random, reserved) {
  const asphalt = matte("#6a6d73");
  const paint = matte("#f4f1e6");
  const yellow = matte("#e8b93c");
  const pavement = matte("#cbc6bb");
  const pole = matte("#4d5258");
  const lamp = new THREE.MeshBasicMaterial({ color: "#ffe7a3" });
  const flat = (material, w, d, x, y, z) => box(scene, material, w, 0.04, d, x, y, z, false);

  // Strips are split around the crossroads so they never overlap.
  flat(asphalt, 76, 6.4, 0, 0.02, 0);
  flat(asphalt, 6.4, 76, 0, 0.025, 0);
  flat(asphalt, 76, 2.6, 0, 0.015, -14);

  for (let at = -36; at <= 36; at += 3) {
    if (Math.abs(at) < 5) continue;
    flat(yellow, 1.6, 0.18, at, 0.07, 0);
    flat(yellow, 0.18, 1.6, 0, 0.07, at);
  }
  for (let stripe = -2.4; stripe <= 2.4; stripe += 0.96) {
    for (const side of [-4.4, 4.4]) {
      flat(paint, 1.6, 0.45, side, 0.07, stripe); // zebra crossings
      flat(paint, 0.45, 1.6, stripe, 0.07, side);
    }
  }

  // Sidewalks on both sides of the wide roads, one piece per quarter.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(scene, pavement, 32.6, 0.12, 0.8, sx * 21.7, 0.06, sz * 3.6, false);
      box(scene, pavement, 0.8, 0.12, 32.6, sx * 3.6, 0.06, sz * 21.7, false);
    }
  }

  for (let at = 11; at <= 35; at += 12) {
    for (const [x, z] of [[at, 3.7], [-at, -3.7], [3.7, -at], [-3.7, at]]) {
      add(scene, new THREE.CylinderGeometry(0.09, 0.12, 3, 8), pole, x, 1.5, z);
      add(scene, new THREE.SphereGeometry(0.28, 10, 8), lamp, x, 3.1, z, false);
      // A soft pool of light on the pavement, only seen after dark.
      const pool = new THREE.MeshBasicMaterial({
        color: "#ffd27a", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      add(scene, new THREE.CircleGeometry(2.2, 24).rotateX(-Math.PI / 2), pool, x, 0.16, z, false);
      lampGlows.push(pool);
    }
  }

  // Trees in the open ground around the city.
  const trunk = matte("#7a5b3e");
  const leaves = ["#5f8f4e", "#74a35a", "#4f7d47"].map(matte);
  const crown = new THREE.IcosahedronGeometry(1, 1);
  const stem = new THREE.CylinderGeometry(0.18, 0.24, 1.2, 8);
  let planted = 0;
  while (planted < 90) {
    const x = random() * 82 - 41;
    const z = random() * 82 - 41;
    // Keep the working space in front of D3 clear as well.
    const inCity = (Math.abs(x) < 29 && z > -33 && z < 30) || (x > 0 && x < 34 && z > 0 && z < 40);
    const onRoad = Math.abs(x) < 6 || Math.abs(z) < 6 || Math.abs(z + 14) < 3;
    const taken = reserved.some(([x0, x1, z0, z1]) => x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1);
    if (inCity || onRoad || taken) continue;
    planted++;
    add(scene, stem, trunk, x, 0.6, z);
    const size = 0.8 + random() * 0.8;
    add(scene, crown, leaves[planted % 3], x, 1.1 + size * 0.8, z).scale.setScalar(size);
  }
}
