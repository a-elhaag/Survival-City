import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { add, box, makeVehicle } from "./models.js";

// The rescue headquarters: three garage bays, a watch tower, a helicopter and a flag.
const FRONT = -6.8;
// Where each vehicle's garage bay is, and how far back inside it waits.
export const BAYS = { police: 7, ambulance: 9.8, fire: 12.6 };
export const INSIDE = -9.2;

export function createStation(scene) {
  const station = new THREE.Group();
  scene.add(station);
  const brick = "#b5523f";
  const trim = "#f1ece2";
  const dark = "#2e3238";

  box(station, brick, 8.8, 3.6, 4.4, 9.8, 1.8, -9.1);
  box(station, trim, 9.2, 0.35, 4.8, 9.8, 3.75, -9.1);
  box(station, "#cfd2d6", 10, 0.08, 2.4, 9.8, 0.06, -5.7); // forecourt

  const doors = Object.values(BAYS).map((x) => {
    box(station, dark, 2.4, 2.7, 0.06, x, 1.35, FRONT + 0.02);
    // Slats hang from the lintel and roll up into it.
    const door = new THREE.Group();
    door.position.set(x, 2.75, FRONT + 0.1);
    for (let i = 0; i < 6; i++) box(door, "#e6e8ea", 2.3, 0.4, 0.08, 0, -0.23 - i * 0.45, 0);
    box(door, "#7fa7c9", 1.7, 0.22, 0.1, 0, -0.68, 0);
    station.add(door);
    box(station, trim, 2.6, 0.16, 0.2, x, 2.82, FRONT + 0.08);
    return { x, door };
  });

  // Watch tower with a siren light.
  box(station, brick, 1.9, 6.6, 1.9, 4.9, 3.3, -9.8);
  box(station, "#9fc3e0", 2, 1, 2, 4.9, 5.9, -9.8);
  box(station, trim, 2.4, 0.3, 2.4, 4.9, 6.75, -9.8);
  const siren = new THREE.MeshBasicMaterial({ color: "#7a2a22" });
  add(station, new THREE.SphereGeometry(0.35, 12, 10), siren, 4.9, 7.2, -9.8);

  // Helipad and a parked helicopter.
  add(station, new THREE.CylinderGeometry(2.1, 2.1, 0.12, 32), "#4b5058", 10.6, 3.98, -9.1);
  add(station, new THREE.TorusGeometry(1.75, 0.07, 8, 40).rotateX(Math.PI / 2), "#ffd23f", 10.6, 4.06, -9.1);
  const helicopter = new THREE.Group();
  helicopter.position.set(10.6, 4.05, -9.1);
  station.add(helicopter);
  add(helicopter, new THREE.SphereGeometry(0.75, 16, 12), "#d6403a", 0, 0.9, 0).scale.set(1.35, 0.95, 1);
  add(helicopter, new THREE.SphereGeometry(0.5, 14, 10), "#9fc3e0", 0.65, 0.95, 0);
  box(helicopter, "#d6403a", 1.8, 0.22, 0.2, -1.5, 1, 0);
  box(helicopter, "#ffffff", 0.35, 0.7, 0.1, -2.35, 1.2, 0);
  for (const z of [-0.5, 0.5]) box(helicopter, dark, 1.7, 0.1, 0.1, 0.05, 0.12, z);
  for (const x of [-0.4, 0.5]) box(helicopter, dark, 0.08, 0.5, 1.05, x, 0.37, 0);
  box(helicopter, dark, 0.14, 0.4, 0.14, 0, 1.75, 0);
  const rotor = new THREE.Group();
  rotor.position.y = 2;
  box(rotor, dark, 3.8, 0.05, 0.22, 0, 0, 0);
  box(rotor, dark, 0.22, 0.05, 3.8, 0, 0, 0);
  helicopter.add(rotor);

  // Flag
  add(station, new THREE.CylinderGeometry(0.07, 0.09, 6, 8), "#8d939a", 14.5, 3, -7.4);
  const cloth = new THREE.PlaneGeometry(1.9, 1.1, 12, 1).translate(0.95, 0, 0);
  const rest = cloth.attributes.position.array.slice();
  const flag = add(station, cloth, new THREE.MeshLambertMaterial({ color: "#2f6fd6", side: THREE.DoubleSide }), 14.55, 5.35, -7.4);
  box(flag, "#ffffff", 0.55, 0.16, 0.12, 0.8, 0, 0);
  box(flag, "#ffffff", 0.16, 0.55, 0.12, 0.8, 0, 0);

  const spare = makeVehicle("police");
  spare.position.set(14.2, 0, -10);
  spare.rotation.y = -Math.PI / 2;
  station.add(spare);

  const element = document.createElement("div");
  element.className = "tag hq";
  element.textContent = "Rescue HQ";
  const label = new CSS2DObject(element);
  label.position.set(8.2, 6, FRONT);
  station.add(label);

  // vehicles: positions of every rescue vehicle that is out. busy: a team is on a call.
  function update(delta, time, vehicles, busy) {
    for (const { x, door } of doors) {
      const near = vehicles.some((at) => Math.abs(at.x - x) < 1.6 && at.z < -2.5 && at.z > -10);
      door.scale.y += ((near ? 0.08 : 1) - door.scale.y) * Math.min(1, delta * 7);
    }
    siren.color.set(busy && Math.floor(time * 5) % 2 === 0 ? "#ff3b30" : "#7a2a22");
    rotor.rotation.y += delta * (busy ? 14 : 0.6);

    const points = cloth.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const x = rest[i * 3];
      points.setZ(i, Math.sin(x * 3.5 - time * 6) * 0.14 * x);
    }
    points.needsUpdate = true;
  }

  return { update };
}
