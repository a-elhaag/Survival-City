import * as THREE from "three";
import { matte, lamps, add, box, makeVehicle, makePerson, makeInjured, makeStretcher } from "./models.js";

// Rescue teams: who goes where and the script each one follows.
const DRIVE_SPEED = 11;
const WALK_SPEED = 3.4;
const GAP = 5.4; // space between parked vehicles
const FIRE_KIT = ["#e5b531", "#6b5a2a", "#c8312a"];

// Replaces sharp corners with short curves, so vehicles turn instead of snapping.
function smooth(path) {
  return path.flatMap((corner, i) => {
    if (i === 0 || i === path.length - 1) return [corner];
    const cut = (other) =>
      corner.clone().add(other.clone().sub(corner).setLength(Math.min(2.5, corner.distanceTo(other) / 2)));
    return new THREE.QuadraticBezierCurve3(cut(path[i - 1]), corner, cut(path[i + 1])).getPoints(8);
  });
}

export function createRescue(scene) {
  const jobs = new Set();
  const actors = new Set();
  let time = 0;

  function makeCone() {
    const group = new THREE.Group();
    add(group, new THREE.ConeGeometry(0.4, 1.1, 12), "#f06a1d", 0, 0.55, 0);
    box(group, "#ffffff", 0.45, 0.14, 0.45, 0, 0.55, 0);
    return group;
  }

  // Steps run in order: ["move", point, speed], ["wait", seconds] or ["do", fn].
  const act = (job, object, steps) => actors.add({ job, object, steps });

  const dropShape = new THREE.SphereGeometry(0.2, 8, 6);

  // A steady jet of drops. from() and aim are world positions.
  function makeJet(root, from, aim) {
    const drops = Array.from({ length: 34 }, () => add(root, dropShape, "#4ba3f0", 0, 0, 0));
    const start = new THREE.Vector3();
    return () => {
      start.copy(from());
      drops.forEach((drop, i) => {
        const t = (time * 1.3 + i / drops.length) % 1;
        drop.position.lerpVectors(start, aim, t);
        drop.position.y += Math.sin(Math.PI * t) * 2.4;
        drop.position.x += Math.sin(i * 7) * t * 0.5;
        drop.position.z += Math.cos(i * 5) * t * 0.5;
      });
    };
  }

  // path: road points ending beside the building. away: from the road towards it.
  function start(path, away, type, aim, { onRescued, onHome }) {
    const target = path[path.length - 1];
    const along = target.clone().sub(path[path.length - 2]).normalize();
    const road = smooth(path);
    const root = new THREE.Group();
    scene.add(root);
    const job = { root, focus: target.clone(), watch: [], effects: [] };
    jobs.add(job);

    const place = (object, position) => {
      object.position.copy(position);
      root.add(object);
      return object;
    };
    const offset = (forward, sideways) =>
      target.clone().addScaledVector(along, forward).addScaledVector(away, sideways);

    const injured = [-4.5, 0, 4.5].map((forward, i) => {
      const person = place(makeInjured(), offset(forward, i === 1 ? 3 : 2.4));
      person.rotation.y = (Math.random() - 0.5) * 1.2 + Math.atan2(-along.z, along.x);
      job.watch.push(person);
      return person;
    });

    const vehicles = {};
    for (const [kind, forward] of [["police", GAP], ["ambulance", 0], ["fire", -GAP]]) {
      const object = makeVehicle(kind);
      object.visible = false;
      place(object, road[0]);
      object.rotation.y = Math.atan2(road[0].z - road[1].z, road[1].x - road[0].x);
      vehicles[kind] = { object, stop: offset(forward, 0) };
    }

    const drive = (kind, delay, then) => {
      const { object, stop } = vehicles[kind];
      act(job, object, [
        ["wait", delay],
        ["do", () => {
          object.visible = true;
          job.watch.push(object);
        }],
        ...[...road.slice(1, -1), stop].map((point) => ["move", point, DRIVE_SPEED]),
        ["do", then],
      ]);
    };

    // Two rescuers carry each person from where they lie back to the vehicle.
    function stretcher(kind, kit, people, done) {
      const rig = makeStretcher(...kit);
      const door = vehicles[kind].stop.clone().addScaledVector(away, 1.6);
      place(rig, door);
      job.watch.push(rig);
      const trips = people.flatMap((person) => [
        ["move", person.position.clone(), WALK_SPEED],
        ["wait", 0.4],
        ["do", () => {
          person.position.set(0, 1.25, 0);
          person.rotation.set(0, 0, 0);
          rig.add(person);
        }],
        ["move", door, WALK_SPEED],
        ["wait", 0.2],
        ["do", () => rig.remove(person)],
      ]);
      act(job, rig, [
        ...trips,
        ["do", () => {
          root.remove(rig);
          done();
        }],
      ]);
    }

    // Raise the ladder and hold a hose on the building.
    function fightFire() {
      const truck = vehicles.fire.object;
      const { turntable, ladder, tip } = truck.userData.ladder;
      const yaw = Math.atan2(-(aim.z - truck.position.z), aim.x - truck.position.x) - truck.rotation.y;
      let raised = 0;

      const hoseman = place(makePerson(...FIRE_KIT), offset(-GAP + 2.8, 1.9));
      hoseman.rotation.y = Math.atan2(-(aim.z - hoseman.position.z), aim.x - hoseman.position.x);
      for (const arm of hoseman.userData.limbs.arms) arm.rotation.z = 1.35;
      job.watch.push(hoseman);

      const nozzle = new THREE.Vector3();
      const hand = () => hoseman.localToWorld(nozzle.set(0.8, 1.15, 0));
      hoseman.updateMatrixWorld();
      const hoseLine = new THREE.CatmullRomCurve3([
        truck.position.clone().setY(1),
        truck.position.clone().lerp(hoseman.position, 0.5).setY(0.1),
        hand().clone(),
      ]);
      const hose = add(root, new THREE.TubeGeometry(hoseLine, 20, 0.13, 6), "#d8c9a3", 0, 0, 0);
      const tipPosition = new THREE.Vector3();
      const jets = [
        makeJet(root, hand, aim),
        makeJet(root, () => ladder.localToWorld(tipPosition.copy(tip)), aim),
      ];

      job.effects.push((delta) => {
        raised = Math.min(1, raised + delta / 1.2);
        turntable.rotation.y = yaw * raised;
        ladder.rotation.z = 0.85 * raised;
        for (const jet of jets) jet();
      });
      return () => {
        root.remove(hoseman, hose);
        turntable.rotation.y = ladder.rotation.z = 0;
      };
    }

    let carriers = 2;
    let cones = [];
    let officer;
    let putOut = () => {};

    function leave() {
      onRescued();
      job.effects = [];
      putOut();
      // Anything left in the job besides the vehicles is no longer needed.
      const parked = Object.values(vehicles).map((vehicle) => vehicle.object);
      root.remove(...root.children.filter((child) => !parked.includes(child)));
      let home = 0;
      for (const { object, stop } of Object.values(vehicles)) {
        act(job, object, [
          ["move", stop, DRIVE_SPEED],
          ...road.slice(0, -1).reverse().map((point) => ["move", point, DRIVE_SPEED]),
          ["do", () => {
            root.remove(object);
            if (++home < 3) return;
            scene.remove(root);
            jobs.delete(job);
            onHome();
          }],
        ]);
      }
    }
    const finished = () => {
      if (--carriers === 0) leave();
    };

    function crews() {
      drive("ambulance", 0, () => {
        stretcher("ambulance", ["#ffffff", "#2f5d8a", "#d6403a"], [injured[1], injured[2]], finished);
      });
      drive("fire", 0.4, () => {
        if (type === "Fire") putOut = fightFire();
        stretcher("fire", FIRE_KIT, [injured[0]], finished);
      });
    }

    // Police go first and secure the area, then the others follow.
    drive("police", 0, () => {
      officer = place(makePerson("#2b4f9e", "#16294f", "#16294f"), offset(GAP, 1.6));
      job.watch.push(officer);
      const spots = [offset(-7.5, 1.1), offset(-7.5, 4.6), offset(7.5, 4.6), offset(7.5, 1.1)];
      act(job, officer, [
        ["move", offset(GAP + 2.2, 3.4), WALK_SPEED],
        ...spots.flatMap((spot) => [
          ["do", () => (cones = [...cones, place(makeCone(), spot)])],
          ["wait", 0.2],
        ]),
        ["do", crews],
      ]);
    });
  }

  // Swing legs and arms while moving, and let them rest when standing.
  function animate(object, moved) {
    const walkers = object.userData.walkers ?? (object.userData.limbs ? [object.userData.limbs] : []);
    object.userData.stride = (object.userData.stride ?? 0) + moved * 2.6;
    const swing = moved ? Math.sin(object.userData.stride) * 0.6 : 0;
    for (const { legs, arms } of walkers) {
      legs.forEach((leg, i) => (leg.rotation.z = i ? swing : -swing));
      arms.forEach((arm, i) => (arm.rotation.z = i ? -swing : swing));
    }
    for (const wheel of object.userData.wheels ?? []) wheel.rotation.z -= moved * 2.3;
  }

  function run(actor, delta) {
    let left = delta;
    let moved = 0;
    const { object, steps } = actor;
    while (steps.length) {
      const [kind, value, speed] = steps[0];
      if (kind === "do") {
        steps.shift();
        value();
      } else if (left <= 0) {
        break;
      } else if (kind === "wait") {
        const used = Math.min(left, value);
        steps[0] = ["wait", value - used];
        left -= used;
        if (value - used <= 0) steps.shift();
      } else {
        const distance = object.position.distanceTo(value);
        if (distance > 0.001) {
          object.rotation.y = Math.atan2(object.position.z - value.z, value.x - object.position.x);
        }
        moved += Math.min(distance, speed * left);
        if (distance <= speed * left) {
          object.position.copy(value);
          left -= distance / speed;
          steps.shift();
        } else {
          object.position.lerp(value, (speed * left) / distance);
          left = 0;
        }
      }
    }
    animate(object, moved);
    if (!steps.length) actors.delete(actor);
  }

  return {
    start,
    update(delta) {
      time += delta;
      const red = Math.floor(time * 4) % 2 === 0;
      lamps[0].color.set(red ? "#ff3b30" : "#5a1c1a");
      lamps[1].color.set(red ? "#16325c" : "#3d9bff");
      for (const actor of [...actors]) run(actor, delta);
      for (const job of jobs) for (const effect of job.effects) effect(delta);
    },
    reset() {
      for (const job of jobs) scene.remove(job.root);
      jobs.clear();
      actors.clear();
    },
    // Centre of each running rescue, and everything that should stay in view.
    focus: () => [...jobs].map((job) => job.focus),
    watched: () => [...jobs].flatMap((job) => job.watch.filter((item) => item.parent)),
  };
}
