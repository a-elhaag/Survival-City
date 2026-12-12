import * as THREE from "three";
import { add, box, matte, makeCar } from "./models.js";

// Landmarks that make it a real town: hospital, school, mosque, park, river and shops.
// Ground they cover as [x from, x to, z from, z to], so no trees are planted there.
export const PLACES = [
  [29, 42, -14, -3], // hospital
  [-42, -29, -15, -3], // school
  [-42, -29, 5, 19], // mosque
  [29, 42, 6, 28], // park
  [-43, 43, -43, -36], // river
  [-43, 43, 29.5, 44], // Nile waterfront
];
export const HOSPITAL_X = 35.5; // where an ambulance stops on the main road

function signTexture(text, background, colour) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const pen = canvas.getContext("2d");
  pen.fillStyle = background;
  pen.fillRect(0, 0, 256, 64);
  pen.fillStyle = colour;
  pen.font = "bold 40px system-ui, sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(text, 128, 35);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// A flat sign facing +z, or +x when side is true.
function sign(parent, text, width, x, y, z, background, colour, side = false) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width / 4),
    new THREE.MeshBasicMaterial({ map: signTexture(text, background, colour) }),
  );
  mesh.position.set(x, y, z);
  if (side) mesh.rotation.y = Math.PI / 2;
  parent.add(mesh);
  return mesh;
}

function tree(scene, x, z, size = 0.9) {
  add(scene, new THREE.CylinderGeometry(0.16, 0.22, 1.2, 8), "#7a5b3e", x, 0.6, z);
  add(scene, new THREE.IcosahedronGeometry(size, 1), "#5f8f4e", x, 1.1 + size * 0.8, z);
}

// Rows of windows on the front (+z) wall.
function windows(scene, x, z, count, gap, heights) {
  for (const y of heights) {
    for (let i = 0; i < count; i++) {
      box(scene, "#56708a", 0.7, 0.8, 0.06, x + (i - (count - 1) / 2) * gap, y, z);
    }
  }
}

function hospital(scene) {
  const x = HOSPITAL_X;
  box(scene, "#f4f3ef", 8, 5.6, 5, x, 2.8, -8.5);
  box(scene, "#e3e6e8", 3, 4, 6, x + 5, 2, -9);
  box(scene, "#5aa7c9", 8.2, 0.4, 5.2, x, 5.75, -8.5);
  windows(scene, x, -5.97, 6, 1.25, [2.9, 4.4]);
  box(scene, "#9fc3e0", 2.2, 1.8, 0.08, x, 0.9, -5.96); // entrance
  box(scene, "#d6403a", 3.2, 0.2, 1.6, x, 2, -5.2); // canopy
  sign(scene, "HOSPITAL", 4.4, x, 5.2, -5.94, "#ffffff", "#c4261d");
  // Red cross standing on the roof.
  box(scene, "#d6403a", 2.2, 0.65, 0.3, x, 7.1, -8);
  box(scene, "#d6403a", 0.65, 2.2, 0.3, x, 7.1, -8);
}

function school(scene) {
  const x = -35.5;
  box(scene, "#e8c77e", 10, 3.8, 4.5, x, 1.9, -10);
  box(scene, "#a9432f", 10.6, 0.5, 5, x, 4.05, -10);
  box(scene, "#e8c77e", 2.6, 5.4, 2.6, x, 2.7, -9);
  add(scene, new THREE.ConeGeometry(2.1, 1.4, 4).rotateY(Math.PI / 4), "#a9432f", x, 6.1, -9);
  add(scene, new THREE.CylinderGeometry(0.55, 0.55, 0.08, 24).rotateX(Math.PI / 2), "#ffffff", x, 4.5, -7.66);
  box(scene, "#333333", 0.07, 0.4, 0.05, x, 4.65, -7.6);
  box(scene, "#333333", 0.3, 0.07, 0.05, x + 0.12, 4.5, -7.6);
  for (const side of [-3.4, 3.4]) windows(scene, x + side, -7.72, 3, 1.1, [1.2, 2.7]);
  box(scene, "#6b4a32", 1.2, 1.7, 0.08, x, 0.85, -7.66);
  sign(scene, "SCHOOL", 2.4, x, 2.6, -7.64, "#2f4f7d", "#ffffff");
  box(scene, "#c9bfa8", 11, 0.06, 3.4, x, 0.04, -5.6); // yard
  for (let i = 0; i <= 11; i++) box(scene, "#4b5563", 0.1, 0.8, 0.1, x - 5.5 + i, 0.4, -3.9);
  box(scene, "#4b5563", 11, 0.08, 0.08, x, 0.75, -3.9);
}

function mosque(scene) {
  const x = -35;
  const z = 11;
  box(scene, "#efe2c6", 7, 3.4, 7, x, 1.7, z);
  box(scene, "#d9c49a", 7.4, 0.35, 7.4, x, 3.55, z);
  add(scene, new THREE.CylinderGeometry(2.3, 2.3, 0.8, 32), "#efe2c6", x, 4.1, z);
  add(scene, new THREE.SphereGeometry(2.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), "#2f8f7f", x, 4.5, z);
  add(scene, new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), "#e8b93c", x, 7.1, z);
  add(scene, new THREE.TorusGeometry(0.35, 0.09, 8, 20, Math.PI * 1.5), "#e8b93c", x, 7.85, z);
  // Arches along the two walls that face the town.
  for (const offset of [-2.2, 0, 2.2]) {
    const top = new THREE.CircleGeometry(0.55, 20, 0, Math.PI);
    add(scene, top, "#6b5a45", x + offset, 2.1, z + 3.52);
    box(scene, "#6b5a45", 1.1, 1.8, 0.05, x + offset, 1.2, z + 3.5);
    add(scene, top.clone().rotateY(Math.PI / 2), "#6b5a45", x + 3.52, 2.1, z + offset);
    box(scene, "#6b5a45", 0.05, 1.8, 1.1, x + 3.5, 1.2, z + offset);
  }
  // Minaret
  const mx = x + 4.6;
  const mz = z - 3;
  add(scene, new THREE.CylinderGeometry(0.65, 0.8, 9, 16), "#efe2c6", mx, 4.5, mz);
  add(scene, new THREE.CylinderGeometry(1.1, 0.8, 0.5, 16), "#d9c49a", mx, 9, mz);
  add(scene, new THREE.CylinderGeometry(0.5, 0.5, 1.6, 16), "#efe2c6", mx, 10, mz);
  add(scene, new THREE.ConeGeometry(0.7, 1.7, 16), "#2f8f7f", mx, 11.6, mz);
}

function park(scene) {
  box(scene, "#9cc27a", 12, 0.08, 21, 35.5, 0.05, 17);
  box(scene, "#e0d5bc", 1.4, 0.1, 21, 35.5, 0.07, 17);
  box(scene, "#e0d5bc", 12, 0.1, 1.4, 35.5, 0.08, 17);
  add(scene, new THREE.CylinderGeometry(2.4, 2.4, 0.14, 32), "#5aa6d4", 38.5, 0.12, 11);
  add(scene, new THREE.TorusGeometry(2.45, 0.18, 8, 40).rotateX(Math.PI / 2), "#cfc8b8", 38.5, 0.18, 11);
  // Fountain
  add(scene, new THREE.CylinderGeometry(1.2, 1.4, 0.5, 24), "#cfc8b8", 35.5, 0.3, 17);
  add(scene, new THREE.CylinderGeometry(1, 1, 0.1, 24), "#7cc4ea", 35.5, 0.58, 17);
  add(scene, new THREE.ConeGeometry(0.25, 1.4, 10), "#bfe4f7", 35.5, 1.2, 17);
  for (const z of [12, 22]) {
    box(scene, "#8a5a34", 0.6, 0.15, 1.8, 33.9, 0.55, z);
    box(scene, "#8a5a34", 0.12, 0.6, 1.8, 33.6, 0.9, z);
  }
  for (const [x, z] of [[31, 8], [32, 14], [31, 21], [33, 26], [39, 20], [40, 25], [38, 7]]) tree(scene, x, z);
  const petals = ["#e46f61", "#f2c14e", "#d878a8", "#ffffff"];
  for (let i = 0; i < 40; i++) {
    add(scene, new THREE.SphereGeometry(0.16, 6, 4), petals[i % 4], 37 + (i % 8) * 0.45, 0.2, 21.5 + Math.floor(i / 8) * 0.5);
  }
}

function river(scene) {
  box(scene, "#4f9fd0", 86, 0.1, 5, 0, 0.05, -39.5);
  for (const z of [-42.2, -36.8]) box(scene, "#b9ae93", 86, 0.35, 0.5, 0, 0.17, z);
  // The main road crosses on a bridge.
  box(scene, "#6a6d73", 6.4, 0.3, 6.4, 0, 0.12, -39.5);
  for (const x of [-3.2, 3.2]) {
    box(scene, "#d9d3c3", 0.25, 0.15, 6.4, x, 1.1, -39.5);
    for (let z = -42.2; z <= -36.8; z += 1.35) box(scene, "#d9d3c3", 0.2, 0.9, 0.2, x, 0.65, z);
  }
}

// The Nile along the front of the city: a corniche road, a promenade with a low sea wall, palms and sailboats.
function nile(scene) {
  const boats = [];
  box(scene, "#6a6d73", 86, 0.04, 3.4, 0, 0.03, 33.5); // corniche road
  for (let x = -40; x <= 40; x += 4) box(scene, "#f4f1e6", 1.4, 0.04, 0.16, x, 0.07, 33.5);
  box(scene, "#cbc6bb", 86, 0.12, 2.7, 0, 0.06, 36.55); // promenade
  box(scene, "#cbc6bb", 86, 0.12, 3.6, 0, 0.06, 30); // pavement in front of the houses
  const sea = box(scene, "#3d86bd", 86, 0.1, 5, 0, 0.05, 40.7);
  sea.castShadow = false;
  box(scene, "#b9ae93", 86, 0.5, 0.45, 0, 0.25, 38.1); // sea wall
  for (let x = -40; x <= 40; x += 8) {
    const trunk = add(scene, new THREE.CylinderGeometry(0.1, 0.16, 2.6, 6), "#8a6a45", x, 1.3, 36.4);
    trunk.rotation.z = 0.08;
    for (let leaf = 0; leaf < 6; leaf++) {
      const frond = add(scene, new THREE.ConeGeometry(0.22, 1.7, 4), "#4f8f4a", x, 2.7, 36.4);
      frond.rotation.set(1.2 * Math.cos(leaf), 0, 1.2 * Math.sin(leaf));
      frond.position.x += Math.sin(leaf) * 0.7;
      frond.position.z += Math.cos(leaf) * 0.7;
    }
    box(scene, "#8a5a36", 1.6, 0.15, 0.5, x + 4, 0.45, 36.7); // bench
    box(scene, "#8a5a36", 1.6, 0.5, 0.1, x + 4, 0.75, 36.95);
  }
  // Sailboats (feluccas) drifting along the river.
  for (let i = 0; i < 3; i++) {
    const boat = new THREE.Group();
    box(boat, "#f2efe6", 2.6, 0.35, 0.9, 0, 0.25, 0);
    box(boat, "#8a5a36", 0.08, 2.2, 0.08, 0, 1.4, 0);
    const sail = add(boat, new THREE.ConeGeometry(0.9, 2.2, 3), "#fffaf0", 0.3, 1.5, 0);
    sail.rotation.z = -0.25;
    boat.position.set(-30 + i * 26, 0, 40.4 + (i % 2) * 1.5);
    scene.add(boat);
    boats.push({ boat, speed: 0.5 + i * 0.15 });
  }
  return (time) => boats.forEach(({ boat, speed }, i) => {
    boat.position.x = ((time * speed + i * 26 + 43) % 86) - 43;
    boat.position.y = Math.sin(time * 1.6 + i) * 0.05;
    boat.rotation.z = Math.sin(time * 1.3 + i) * 0.04;
  });
}

export function addPlaces(scene) {
  hospital(scene);
  school(scene);
  mosque(scene);
  park(scene);
  river(scene);
  const drift = nile(scene);
  // Cars parked by the hospital and the school.
  [["#e8e6df", 31, -12.5], ["#4f86c6", 33.5, -12.5], ["#b9473f", -41, -5.8], ["#5f9a78", -30.2, -5.8]].forEach(
    ([paint, x, z]) => {
      const car = makeCar(paint);
      car.position.set(x, 0, z);
      car.rotation.y = Math.PI / 2;
      scene.add(car);
    },
  );
  return { update: drift };
}

const SHOPS = [
  ["BAKERY", "#8a4b2a"], ["CAFE", "#2f6b4f"], ["PHARMACY", "#1f7a5a"], ["MARKET", "#a8392f"],
  ["BOOKS", "#2f4f7d"], ["FLOWERS", "#8e4a86"], ["PIZZA", "#b5522b"], ["TOYS", "#2a6f97"],
];

// A shop front with a striped awning. face is "x" or "z". Returns the materials that can fade.
export function addShop(group, index, face, width, depth) {
  const [name, colour] = SHOPS[index % SHOPS.length];
  const front = new THREE.Group();
  group.add(front);
  const span = face === "z" ? width : depth;
  const out = (face === "z" ? depth : width) / 2;
  front.rotation.y = face === "x" ? Math.PI / 2 : 0;
  const glass = matte("#8fb8d0").clone();
  const stripes = [matte(colour).clone(), matte("#f4efe4").clone()];
  box(front, glass, span * 0.8, 0.85, 0.06, 0, 0.5, out + 0.06);
  const count = 6;
  for (let i = 0; i < count; i++) {
    const slat = box(front, stripes[i % 2], (span * 0.9) / count, 0.08, 0.6,
      ((i + 0.5) / count - 0.5) * span * 0.9, 1.15, out + 0.3);
    slat.rotation.x = 0.35;
  }
  const board = sign(front, name, span * 0.85, 0, 1.55, out + 0.1, colour, "#ffffff");
  return [glass, ...stripes, board.material];
}
