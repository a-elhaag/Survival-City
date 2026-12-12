import * as THREE from "three";
import { add, box, makeCar, makePerson, walk } from "./models.js";

// Everyday life: people on the pavements, cars on the roads and the lights at the crossroads.
const END = 37;
const SHIRTS = ["#e46f61", "#58a56f", "#8b6fc0", "#e5a93d", "#4f9fc4", "#d878a8", "#7d8a99", "#f2f0ea"];
const PAINTS = ["#e0a43a", "#4f86c6", "#b9473f", "#5f9a78", "#e8e6df", "#6c6f78", "#8e6bb0", "#3f6f8f"];
// Pavements: [axis walked along, fixed position on the other axis].
const PAVEMENTS = [["x", 3.7], ["x", -3.7], ["z", 3.7], ["z", -3.7], ["x", -15.9], ["x", 36], ["z", 28.6]];
const CYCLE = 14; // seconds for both roads to get a green light
const SPEED = 5.5;

// Do the segments a-b and c-d cross?
const turn = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
const crosses = (a, b, [cx, cz, dx, dz]) =>
  turn(a.x, a.z, b.x, b.z, cx, cz) * turn(a.x, a.z, b.x, b.z, dx, dz) < 0 &&
  turn(cx, cz, dx, dz, a.x, a.z) * turn(cx, cz, dx, dz, b.x, b.z) < 0;

const spotOn = (axis, lane, at, target) =>
  target.set(axis === "x" ? at : lane, 0, axis === "x" ? lane : at);
// Models face +x, so turn them to face the way they travel.
const heading = (axis, way) => (axis === "x" ? (way > 0 ? 0 : Math.PI) : (way > 0 ? -Math.PI / 2 : Math.PI / 2));

export function createStreetLife(scene) {
  const walkers = Array.from({ length: 34 }, (_, i) => {
    const [axis, lane] = PAVEMENTS[i % PAVEMENTS.length];
    const person = makePerson(SHIRTS[i % SHIRTS.length], i % 3 ? "#3f4452" : "#7a6048");
    person.scale.setScalar(1.35);
    scene.add(person);
    return {
      person,
      axis,
      lane: lane + ((i % 3) - 1) * 0.25,
      at: ((i * 29) % 72) - 36,
      way: i % 2 ? 1 : -1,
      pace: 1.2 + (i % 4) * 0.25,
      held: 0,
    };
  });

  const cars = Array.from({ length: 10 }, (_, i) => {
    const axis = i % 2 ? "z" : "x";
    const way = i % 4 < 2 ? 1 : -1;
    const car = makeCar(PAINTS[i % PAINTS.length]);
    car.scale.setScalar(1.1);
    car.rotation.y = heading(axis, way);
    scene.add(car);
    // Drive on the right.
    const lane = (axis === "x" ? way : -way) * 1.6;
    return { car, axis, way, lane, side: lane, at: -30 + i * 7 };
  });

  const lamps = { x: new THREE.MeshBasicMaterial(), z: new THREE.MeshBasicMaterial() };
  for (const [x, z, axis] of [[-4.2, 4.2, "x"], [4.2, -4.2, "x"], [4.2, 4.2, "z"], [-4.2, -4.2, "z"]]) {
    add(scene, new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), "#3d4147", x, 1.6, z);
    box(scene, "#25282c", 0.5, 0.9, 0.5, x, 3.5, z);
    add(scene, new THREE.SphereGeometry(0.28, 10, 8), lamps[axis], x, 3.55, z).scale.set(1.15, 1, 1.15);
  }

  let time = 0;
  const point = new THREE.Vector3();
  const after = new THREE.Vector3();

  // dangers: positions people run from. blockers: things cars must not drive into.
  function update(delta, dangers, blockers, sirens, walls) {
    time += delta;
    const phase = (time % CYCLE) / CYCLE;
    const green = phase < 0.4 ? "x" : phase >= 0.5 && phase < 0.9 ? "z" : null;
    for (const axis of ["x", "z"]) {
      lamps[axis].color.set(green === axis ? "#35d06a" : green ? "#ff3b30" : "#ffc21a");
    }

    for (const walker of walkers) {
      const { person, axis, lane } = walker;
      spotOn(axis, lane, walker.at, point);
      const threat = dangers.find((place) => place.distanceTo(point) < 13);
      let pace = walker.pace;
      if (threat) {
        walker.way = walker.at >= threat[axis] ? 1 : -1;
        pace = 6.5;
      }
      // A barrier stops people on foot: they wait, then turn round.
      spotOn(axis, lane, walker.at, point);
      spotOn(axis, lane, walker.at + walker.way * Math.max(pace * delta, 0.4), after);
      if (walls.some((wall) => crosses(point, after, wall))) {
        pace = 0;
        walker.held += delta;
        if (!threat && walker.held > 1.5) {
          walker.way = -walker.way;
          walker.held = 0;
        }
      } else {
        walker.held = 0;
      }
      walker.at += walker.way * pace * delta;
      if (Math.abs(walker.at) > END) {
        walker.at = Math.sign(walker.at) * END;
        walker.way = -walker.way;
      }
      spotOn(axis, lane, walker.at, person.position);
      person.rotation.y = heading(axis, walker.way);
      walk(person, pace * delta);
      if (threat) person.userData.limbs.arms.forEach((arm, i) => (arm.rotation.x = i ? -2.5 : 2.5));
    }

    for (const car of cars) {
      const { axis, way, lane } = car;
      // Pull in to the kerb while an emergency vehicle is close by.
      const alarmed = sirens.some((siren) => siren.distanceTo(car.car.position) < 11);
      car.side += ((alarmed ? Math.sign(lane) * 2.7 : lane) - car.side) * Math.min(1, delta * 4);

      const ahead = (other) => (other - car.at) * way;
      const toLine = ahead(-way * 5.6);
      const red = green !== axis && toLine >= 0 && toLine < 0.8;
      const queued = cars.some((other) =>
        other !== car && other.axis === axis && other.lane === lane && ahead(other.at) > 0 && ahead(other.at) < 4.2);
      const blocked = blockers.some((thing) => {
        const across = axis === "x" ? thing.z : thing.x;
        const distance = ahead(axis === "x" ? thing.x : thing.z);
        return Math.abs(across - car.side) < 2 && distance > 0 && distance < 7;
      });

      const moved = red || queued || blocked || alarmed ? 0 : SPEED * delta;
      car.at += way * moved;
      if (car.at * way > END) car.at = -way * END;
      spotOn(axis, car.side, car.at, car.car.position);
      walk(car.car, moved);
    }
  }

  return { update };
}
