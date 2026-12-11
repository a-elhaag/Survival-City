import * as THREE from "three";

// Vehicles, people and stretchers. Everything faces +x.
const materials = new Map();
export const matte = (color) => {
  if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
  return materials.get(color);
};
export const lamps = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
const headlight = new THREE.MeshBasicMaterial({ color: "#fff3b0" });

export function add(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, typeof material === "string" ? matte(material) : material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
export const box = (parent, material, w, h, d, x, y, z) =>
  add(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z);

const wheelShape = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14).rotateX(Math.PI / 2);
const hubShape = new THREE.CylinderGeometry(0.15, 0.15, 0.26, 8).rotateX(Math.PI / 2);

// Wheels, chassis, bumpers and lights shared by every vehicle.
function chassis(group, body, length) {
  const wheels = [];
  for (const x of [-length * 0.3, length * 0.32]) {
    for (const z of [-0.64, 0.64]) {
      const wheel = add(group, wheelShape, "#26282b", x, 0.32, z);
      add(wheel, hubShape, "#b9bec4", 0, 0, 0);
      box(wheel, "#26282b", 0.08, 0.34, 0.27, 0, 0, 0);
      wheels.push(wheel);
    }
  }
  box(group, body, length, 0.5, 1.34, 0, 0.66, 0);
  box(group, "#4b4f55", 0.16, 0.22, 1.36, length / 2, 0.48, 0);
  box(group, "#4b4f55", 0.16, 0.22, 1.36, -length / 2, 0.48, 0);
  for (const z of [-0.45, 0.45]) {
    box(group, headlight, 0.06, 0.16, 0.22, length / 2 + 0.01, 0.74, z);
    box(group, "#c4261d", 0.06, 0.14, 0.2, -length / 2 - 0.01, 0.74, z);
  }
  group.userData.wheels = wheels;
}

// A cab with glass all round.
function cab(group, body, x, length, y = 0.9) {
  box(group, "#9fc3e0", length, 0.55, 1.28, x, y + 0.28, 0);
  box(group, body, length * 0.86, 0.14, 1.3, x - length * 0.04, y + 0.62, 0);
  for (const dx of [-length / 2 + 0.06, 0.02]) box(group, body, 0.09, 0.55, 1.3, x + dx, y + 0.28, 0);
}

function lightbar(group, x, y) {
  [-0.28, 0.28].forEach((z, i) => box(group, lamps[i], 0.24, 0.18, 0.46, x, y, z));
}

export function makeCar(body) {
  const group = new THREE.Group();
  chassis(group, body, 2.3);
  cab(group, body, -0.15, 1.2);
  return group;
}

export function makeVehicle(kind) {
  const group = new THREE.Group();
  if (kind === "police") {
    chassis(group, "#1f2f57", 2.7);
    box(group, "#ffffff", 1.1, 0.5, 1.36, -0.1, 0.67, 0);
    cab(group, "#ffffff", -0.15, 1.45);
    lightbar(group, -0.2, 1.65);
  } else if (kind === "ambulance") {
    chassis(group, "#ffffff", 2.9);
    cab(group, "#ffffff", 0.82, 0.8);
    box(group, "#ffffff", 1.9, 1.15, 1.36, -0.5, 1.45, 0);
    box(group, "#d6403a", 2.92, 0.16, 1.38, 0, 0.78, 0);
    for (const z of [-0.69, 0.69]) {
      box(group, "#d6403a", 0.62, 0.2, 0.02, -0.5, 1.5, z);
      box(group, "#d6403a", 0.2, 0.62, 0.02, -0.5, 1.5, z);
    }
    box(group, "#d6403a", 0.8, 0.04, 0.24, -0.5, 2.04, 0);
    box(group, "#d6403a", 0.24, 0.05, 0.8, -0.5, 2.04, 0);
    lightbar(group, 0.75, 1.65);
  } else {
    chassis(group, "#c8312a", 3.4);
    cab(group, "#c8312a", 1.1, 0.95);
    box(group, "#c8312a", 2.2, 0.55, 1.36, -0.55, 1.18, 0);
    for (const x of [-1.25, -0.55, 0.15]) box(group, "#d9dde2", 0.55, 0.34, 1.38, x, 1.15, 0);
    lightbar(group, 1.05, 1.65);

    // The ladder sits on a turntable so it can swing towards the building and rise.
    const turntable = new THREE.Group();
    turntable.position.set(-1, 1.55, 0);
    group.add(turntable);
    add(turntable, new THREE.CylinderGeometry(0.4, 0.45, 0.2, 14), "#4b4f55", 0, 0, 0);
    const ladder = new THREE.Group();
    ladder.position.y = 0.18;
    turntable.add(ladder);
    for (const z of [-0.26, 0.26]) box(ladder, "#d9dde2", 2.8, 0.1, 0.08, 1.3, 0, z);
    for (let x = 0.1; x < 2.7; x += 0.34) box(ladder, "#d9dde2", 0.07, 0.05, 0.5, x, 0, 0);
    group.userData.ladder = { turntable, ladder, tip: new THREE.Vector3(2.7, 0, 0) };
  }
  group.scale.setScalar(1.35);
  return group;
}

const limbShape = (length, radius) =>
  new THREE.CapsuleGeometry(radius, length - radius * 2, 3, 8).translate(0, -length / 2, 0);
const legShape = limbShape(0.72, 0.13);
const armShape = limbShape(0.66, 0.1);

// A person about two units tall, with arms and legs that swing from hip and shoulder.
export function makePerson(shirt, trousers, hat) {
  const group = new THREE.Group();
  const legs = [-0.16, 0.16].map((z) => {
    const leg = add(group, legShape, trousers, 0, 0.72, z);
    box(leg, "#2b2b2e", 0.3, 0.12, 0.2, 0.06, -0.68, 0);
    return leg;
  });
  box(group, shirt, 0.36, 0.7, 0.6, 0, 1.06, 0);
  const arms = [-0.4, 0.4].map((z) => {
    const arm = add(group, armShape, shirt, 0, 1.36, z);
    add(arm, new THREE.SphereGeometry(0.11, 8, 6), "#e9b48f", 0, -0.68, 0);
    return arm;
  });
  add(group, new THREE.SphereGeometry(0.27, 14, 10), "#e9b48f", 0, 1.7, 0);
  if (hat) {
    add(group, new THREE.SphereGeometry(0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, 1.76, 0);
    box(group, hat, 0.24, 0.05, 0.4, 0.28, 1.77, 0);
  }
  group.scale.setScalar(1.8);
  group.userData.limbs = { legs, arms };
  return group;
}

// An injured person lies along x on the ground, with a red bandage.
export function makeInjured() {
  const group = new THREE.Group();
  const lying = makePerson("#8a7f9e", "#4d5570");
  lying.rotation.z = Math.PI / 2;
  lying.position.set(1.8, 0.55, 0);
  box(lying, "#d6403a", 0.46, 0.2, 0.66, 0, 1.1, 0);
  group.add(lying);
  return group;
}

// Two rescuers holding a stretcher between them.
export function makeStretcher(shirt, trousers, hat) {
  const group = new THREE.Group();
  box(group, "#e8742c", 3.9, 0.14, 1, 0, 1.55, 0);
  for (const z of [-0.55, 0.55]) box(group, "#6b6f75", 5, 0.1, 0.1, 0, 1.55, z);
  const bearers = [-2.5, 2.5].map((x) => {
    const person = makePerson(shirt, trousers, hat);
    person.position.x = x;
    // Reach for the handles: the rear one forwards, the front one back.
    for (const arm of person.userData.limbs.arms) arm.rotation.z = x < 0 ? 0.75 : -0.75;
    group.add(person);
    return person;
  });
  group.userData.walkers = bearers.map((person) => ({ legs: person.userData.limbs.legs, arms: [] }));
  return group;
}

// Swing legs and arms (or spin wheels) by how far something just moved. Zero means standing.
export function walk(object, moved) {
  const walkers = object.userData.walkers ?? (object.userData.limbs ? [object.userData.limbs] : []);
  object.userData.stride = (object.userData.stride ?? 0) + moved * 2.6;
  const swing = moved ? Math.sin(object.userData.stride) * 0.6 : 0;
  for (const { legs, arms } of walkers) {
    legs.forEach((leg, i) => (leg.rotation.z = i ? swing : -swing));
    arms.forEach((arm, i) => {
      arm.rotation.z = i ? -swing : swing;
      arm.rotation.x = 0;
    });
  }
  for (const wheel of object.userData.wheels ?? []) wheel.rotation.z -= moved * 2.3;
}
