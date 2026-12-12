import * as THREE from "three";
import { lamps, add, box, makeVehicle, makePerson, makeInjured, makeStretcher, walk } from "./models.js";
import { makeWaver } from "./danger.js";
import { BAYS } from "./station.js";
import { HOSPITAL_X } from "./places.js";

// Rescue teams: who goes where and the script each one follows.
const DRIVE_SPEED = 13;
const WALK_SPEED = 4.2;
const GAP = 5.4; // space between parked vehicles
const FIRE_KIT = ["#e5b531", "#6b5a2a", "#c8312a"];
const MEDIC_KIT = ["#ffffff", "#2f5d8a", "#d6403a"];
const SHIRTS = ["#e46f61", "#8b6fc0", "#4f9fc4"];

// Replaces sharp corners with short curves, so vehicles turn instead of snapping.
function smooth(path) {
  return path.flatMap((corner, i) => {
    if (i === 0 || i === path.length - 1) return [corner];
    const cut = (other) =>
      corner.clone().add(other.clone().sub(corner).setLength(Math.min(2.5, corner.distanceTo(other) / 2)));
    return new THREE.QuadraticBezierCurve3(cut(path[i - 1]), corner, cut(path[i + 1])).getPoints(8);
  });
}

// A striped fence panel with its two feet, running along its own x axis.
function makeBarrier() {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) box(group, i % 2 ? "#ffffff" : "#d6403a", 0.36, 0.4, 0.14, -0.72 + i * 0.36, 0.85, 0);
  for (const x of [-0.8, 0.8]) box(group, "#4b4f55", 0.12, 1, 0.5, x, 0.5, 0);
  box(group, "#ffd23f", 2, 0.08, 0.05, 0, 1.35, 0);
  return group;
}

// A small orange traffic cone with a white stripe.
function makeCone() {
  const group = new THREE.Group();
  box(group, "#3b3f45", 0.5, 0.06, 0.5, 0, 0.03, 0);
  add(group, new THREE.ConeGeometry(0.2, 0.7, 10), "#ff7a1a", 0, 0.4, 0);
  add(group, new THREE.CylinderGeometry(0.12, 0.14, 0.1, 10), "#ffffff", 0, 0.4, 0);
  return group;
}

// Round badges floating over a vehicle, one for each upgrade it carries.
const BADGES = { Oxygen: ["O₂", "#2f6fb0"], "Heavy Tools": ["HT", "#e0802c"], "Medical Kit": ["+", "#3f9a5f"] };
function makeBadges(names) {
  const group = new THREE.Group();
  group.position.y = 2.9;
  names.forEach((name, i) => {
    const [label, colour] = BADGES[name];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#ffffff";
    pen.beginPath(); pen.arc(32, 32, 30, 0, Math.PI * 2); pen.fill();
    pen.fillStyle = colour;
    pen.beginPath(); pen.arc(32, 32, 25, 0, Math.PI * 2); pen.fill();
    pen.fillStyle = "#ffffff";
    pen.font = "bold 28px system-ui";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(label, 32, 34);
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
    badge.position.x = (i - (names.length - 1) / 2) * 1.2;
    badge.scale.setScalar(0.001);
    badge.renderOrder = 5;
    group.add(badge);
  });
  return group;
}

export function createRescue(scene) {
  const jobs = new Set();
  const actors = new Set();
  const dropShape = new THREE.SphereGeometry(0.2, 8, 6);
  let time = 0;

  // Steps run in order: ["move", point, speed], ["wait", seconds] or ["do", fn].
  const act = (job, object, steps) => actors.add({ job, object, steps });

  // A steady jet of drops. from() and aim are world positions.
  function makeJet(root, from, aim) {
    const drops = Array.from({ length: 30 }, () => add(root, dropShape, "#4ba3f0", 0, 0, 0));
    const start = new THREE.Vector3();
    return () => {
      start.copy(from());
      drops.forEach((drop, i) => {
        const t = (time * 1.3 + i / drops.length) % 1;
        drop.position.lerpVectors(start, aim, t);
        drop.position.y += Math.sin(Math.PI * t) * 2.2;
        drop.position.x += Math.sin(i * 7) * t * 0.5;
        drop.position.z += Math.cos(i * 5) * t * 0.5;
      });
    };
  }

  // path ends on the road in front of the building that danger describes.
  function start(path, danger, { onRescued, onHome }, upgrades = {}) {
    const { door, out, along } = danger.spot;
    const target = path[path.length - 1];
    const root = new THREE.Group();
    scene.add(root);
    // walls: [x1, z1, x2, z2] segments that people on foot cannot cross.
    // stops: points that make cars halt in front of the closed-off street.
    const job = { root, danger, focus: door.clone(), watch: [], effects: [], walls: [], stops: [] };
    jobs.add(job);

    const place = (object, position) => {
      object.position.copy(position);
      root.add(object);
      return object;
    };
    const front = (sideways, forward) => door.clone().addScaledVector(along, sideways).addScaledVector(out, forward);

    const vehicles = {};
    const lineup = [["police", "police", GAP], ["ambulance", "ambulance", 0], ["fire", "fire", -GAP]];
    // A severe call sends one more vehicle, which parks behind its twin.
    const { extra } = upgrades;
    if (extra) lineup.push(["extra", extra, extra === "police" ? 2 * GAP : -2 * GAP]);
    for (const [name, kind, ahead] of lineup) {
      const object = makeVehicle(kind);
      // Each vehicle leaves from, and returns to, its own garage bay.
      const road = smooth(path.map((point, i) => (i < 2 ? point.clone().setX(BAYS[kind]) : point)));
      object.visible = false;
      place(object, road[0]);
      object.rotation.y = Math.atan2(road[0].z - road[1].z, road[1].x - road[0].x);
      object.userData.badges = makeBadges(upgrades[kind] || []);
      object.add(object.userData.badges);
      vehicles[name] = { object, road, stop: target.clone().addScaledVector(along, ahead) };
    }

    // Undo: the order is taken back, so every vehicle drives home at once along its own road.
    job.rewind = () => {
      for (const actor of [...actors]) if (actor.job === job) actors.delete(actor);
      job.effects.length = job.walls.length = job.stops.length = job.watch.length = 0;
      for (const child of [...root.children]) {
        if (!Object.values(vehicles).some((one) => one.object === child)) root.remove(child);
      }
      let back = 0;
      for (const { object, road } of Object.values(vehicles)) {
        if (!object.visible) continue;
        back++;
        job.watch.push(object);
        act(job, object, [
          ...[...road].reverse().map((point) => ["move", point, DRIVE_SPEED * 2.2]),
          ["do", () => {
            root.remove(object);
            if (--back > 0) return;
            scene.remove(root);
            jobs.delete(job);
          }],
        ]);
      }
      if (!back) {
        scene.remove(root);
        jobs.delete(job);
      }
    };

    // Equipment badges pop onto each vehicle one by one once it rolls out.
    job.effects.push(() => {
      for (const { object } of Object.values(vehicles)) {
        const badges = object.userData.badges;
        if (!badges || object.userData.shown === undefined) continue;
        badges.children.forEach((badge, i) => {
          const t = Math.min(1, Math.max(0, (time - object.userData.shown - 0.4 - i * 0.35) / 0.35));
          badge.scale.setScalar(Math.max(0.001, t < 1 ? t * 1.3 : 1) * 1.1);
        });
      }
    });

    const drive = (kind, delay, then) => {
      const { object, road, stop } = vehicles[kind];
      act(job, object, [
        ["wait", delay],
        ["do", () => {
          object.visible = true;
          object.userData.shown = time;
          job.watch.push(object);
        }],
        ...[...road.slice(1, -1), stop].map((point) => ["move", point, DRIVE_SPEED]),
        ["do", then],
      ]);
    };

    let remaining = 3; // people still to be brought to the ambulance
    const ambulanceDoor = () => vehicles.ambulance.stop.clone().addScaledVector(out, -1.4);

    // A firefighter goes in, climbs to the window and carries the person out.
    function climb(index, delay) {
      const { person, column, floor } = danger.trapped[index];
      const firefighter = place(makePerson(...FIRE_KIT), front(index ? 1.6 : -1.6, danger.spot.depth - 1.2));
      job.watch.push(firefighter);
      const visitor = place(makeWaver(FIRE_KIT[0], FIRE_KIT[2]), door);
      visitor.rotation.y = danger.facing;
      visitor.visible = false;
      const patient = makeInjured();
      patient.scale.setScalar(1 / firefighter.scale.x);
      patient.position.set(0, 1.55, 0);

      // Glimpses of the firefighter at each window on the way up.
      const stairs = [];
      for (let level = 0; level <= floor; level++) {
        stairs.push(
          ["do", () => {
            visitor.visible = true;
            visitor.position.copy(danger.windowAt(level < floor ? level % 2 : column, level, 0.3));
            if (level === floor) visitor.position.addScaledVector(along, 0.45);
          }],
          ["wait", level === floor ? 1.1 : 0.45],
        );
      }

      act(job, firefighter, [
        ["wait", delay],
        ["move", door, WALK_SPEED],
        ["do", () => (firefighter.visible = false)],
        ...stairs,
        ["do", () => {
          person.visible = false;
          visitor.visible = false;
          firefighter.add(patient);
          firefighter.visible = true;
        }],
        ["move", ambulanceDoor(), WALK_SPEED * 0.8],
        ["do", () => {
          root.remove(firefighter);
          delivered();
        }],
      ]);
    }

    // Paramedics take a stretcher inside and come back with someone on it.
    function paramedics() {
      const { person } = danger.trapped[2];
      const rig = place(makeStretcher(...MEDIC_KIT), ambulanceDoor());
      job.watch.push(rig);
      const patient = makeInjured();
      patient.position.set(0, 1.25, 0);
      const inside = front(0, 1.2);
      act(job, rig, [
        ["move", front(0, danger.spot.depth - 1.6), WALK_SPEED],
        ["move", inside, WALK_SPEED],
        ["do", () => (rig.visible = false)],
        ["wait", 2.6],
        ["do", () => {
          person.visible = false;
          rig.add(patient);
          rig.visible = true;
        }],
        ["move", front(0, danger.spot.depth - 1.6), WALK_SPEED * 0.8],
        ["move", ambulanceDoor(), WALK_SPEED * 0.8],
        ["do", () => {
          root.remove(rig);
          delivered();
        }],
      ]);
    }

    // A boat fetches people off the roof; paramedics wait at the water's edge.
    function boatRescue() {
      const lifter = new THREE.Group(); // floats at the height of the water
      root.add(lifter);
      job.effects.push(() => (lifter.position.y = danger.water.level));

      const boat = new THREE.Group();
      box(boat, "#e8742c", 3.2, 0.3, 1.5, 0, 0.15, 0);
      for (const z of [-0.75, 0.75]) box(boat, "#e8742c", 3.2, 0.45, 0.25, 0, 0.45, z);
      for (const x of [-1.7, 1.7]) box(boat, "#e8742c", 0.25, 0.45, 1.5, x, 0.45, 0);
      for (const x of [-1, 1]) {
        const crew = makeWaver(FIRE_KIT[0], FIRE_KIT[2]);
        crew.position.set(x, 0.75, 0);
        crew.userData.arms.forEach((arm, i) => (arm.rotation.z = i ? -2.4 : 2.4));
        boat.add(crew);
      }
      const shore = front(0, danger.water.edge);
      boat.position.copy(shore);
      lifter.add(boat);
      job.watch.push(boat);

      const rig = place(makeStretcher(...MEDIC_KIT), ambulanceDoor());
      job.watch.push(rig);
      const waiting = front(0, danger.spot.depth - 2.4);

      const trip = (index) => {
        if (index === danger.trapped.length) {
          lifter.remove(boat);
          root.remove(rig);
          return;
        }
        const { person } = danger.trapped[index];
        const passenger = makeWaver(SHIRTS[index]);
        const patient = makeInjured();
        patient.position.set(0, 1.25, 0);
        const wall = front((index - 1) * 1.6, 1);
        act(job, boat, [
          ["move", wall, WALK_SPEED],
          ["wait", 0.7],
          ["do", () => {
            person.visible = false;
            passenger.position.set(0, 0.85, 0);
            boat.add(passenger);
          }],
          ["move", shore, WALK_SPEED],
          ["do", () => {
            boat.remove(passenger);
            rig.add(patient);
            act(job, rig, [
              ["move", ambulanceDoor(), WALK_SPEED],
              ["do", () => {
                rig.remove(patient);
                delivered();
              }],
              ["move", waiting, WALK_SPEED],
              ["do", () => trip(index + 1)],
            ]);
          }],
        ]);
      };
      act(job, rig, [["move", waiting, WALK_SPEED], ["do", () => trip(0)]]);
    }

    // Raise the ladder and hold a hose on the building.
    function fightFire() {
      const truck = vehicles.fire.object;
      const { turntable, ladder, tip } = truck.userData.ladder;
      const aim = danger.windowAt(0, danger.floors - 1, 0);
      const yaw = Math.atan2(-(aim.z - truck.position.z), aim.x - truck.position.x) - truck.rotation.y;
      let raised = 0;

      const hoseman = place(makePerson(...FIRE_KIT), front(-4.2, danger.spot.depth - 1.8));
      hoseman.rotation.y = Math.atan2(-(aim.z - hoseman.position.z), aim.x - hoseman.position.x);
      for (const arm of hoseman.userData.limbs.arms) arm.rotation.z = 1.35;
      job.watch.push(hoseman);

      const nozzle = new THREE.Vector3();
      hoseman.updateMatrixWorld();
      const hand = () => hoseman.localToWorld(nozzle.set(0.8, 1.15, 0));
      const line = new THREE.CatmullRomCurve3([
        truck.position.clone().setY(1),
        truck.position.clone().lerp(hoseman.position, 0.5).setY(0.1),
        hand().clone(),
      ]);
      add(root, new THREE.TubeGeometry(line, 20, 0.13, 6), "#d8c9a3", 0, 0, 0);
      const top = new THREE.Vector3();
      const jets = [makeJet(root, hand, aim), makeJet(root, () => ladder.localToWorld(top.copy(tip)), aim)];

      job.effects.push((delta) => {
        raised = Math.min(1, raised + delta / 1.2);
        turntable.rotation.y = yaw * raised;
        ladder.rotation.z = 0.8 * raised;
        for (const jet of jets) jet();
      });
      danger.douse();
    }

    function delivered() {
      if (--remaining > 0) return;
      job.effects = [];
      const { turntable, ladder } = vehicles.fire.object.userData.ladder;
      turntable.rotation.y = ladder.rotation.z = 0;
      // Anything left besides the vehicles is no longer needed.
      const parked = Object.values(vehicles).map((vehicle) => vehicle.object);
      root.remove(...root.children.filter((child) => !parked.includes(child)));
      danger.cheer();
      onRescued();

      let home = 0;
      for (const [kind, { object, road, stop }] of Object.entries(vehicles)) {
        const back = road.slice(0, -1).reverse().map((point) => ["move", point, DRIVE_SPEED]);
        // The ambulance takes the patients to hospital before going home.
        if (kind === "ambulance") {
          back.splice(-1, 0,
            ["move", new THREE.Vector3(HOSPITAL_X, 0, -0.8), DRIVE_SPEED],
            ["wait", 1.5],
            ["move", new THREE.Vector3(BAYS.ambulance, 0, -0.8), DRIVE_SPEED]);
        }
        act(job, object, [
          ["wait", 0.6],
          ["move", stop, DRIVE_SPEED],
          ...back,
          ["do", () => {
            root.remove(object);
            if (++home < Object.keys(vehicles).length) return;
            scene.remove(root);
            jobs.delete(job);
            onHome();
          }],
        ]);
      }
    }

    // Once both vehicles are in, the open end of the street is closed as well.
    let closeRoad = () => {};
    let parked = 0;
    const arrived = () => {
      if (++parked === 2) closeRoad();
    };

    function crews() {
      if (danger.type === "Flood") {
        drive("ambulance", 0, arrived);
        drive("fire", 0.3, () => {
          arrived();
          boatRescue();
        });
        return;
      }
      drive("ambulance", 0, () => {
        arrived();
        paramedics();
      });
      drive("fire", 0.3, () => {
        arrived();
        if (danger.type === "Fire") fightFire();
        climb(0, 0);
        climb(1, 0.7);
      });
    }

    if (vehicles.extra) drive("extra", 1.2, () => {});

    // Police go first. They stand outside the line, send the crowd back and only then put up the barriers.
    drive("police", 0, () => {
      const { depth } = danger.spot;
      const pavement = depth - 2.4; // where the pavement ends and the road begins
      const roadEnd = depth + 3.7;
      const outside = (side) => front(side * 9.7, pavement);
      const uniform = ["#2b4f9e", "#16294f", "#16294f"];
      const officers = [1, -1].map((side) => {
        const officer = place(makePerson(...uniform), target.clone().addScaledVector(out, -1.6).addScaledVector(along, GAP + side * 0.7));
        job.watch.push(officer);
        return officer;
      });

      // Cars must stop well before either end of the closed-off street.
      for (const side of [1, -1]) {
        for (let at = pavement; at <= roadEnd; at += 1.6) job.stops.push(front(side * 8.6, at));
      }

      const panel = (side, forward) => ["do", () => {
        const position = front(side * 8.2, forward);
        const barrier = place(makeBarrier(), position);
        barrier.rotation.y = Math.atan2(-out.z, out.x);
        const half = out.clone().multiplyScalar(1);
        job.walls.push([position.x - half.x, position.z - half.z, position.x + half.x, position.z + half.z]);
        if (forward > pavement) job.stops.push(position);
      }];
      // From the road inwards, standing just outside the line.
      const run = (side, from, to) => {
        const steps = [];
        for (let forward = from; forward >= to; forward -= 2) {
          steps.push(["move", front(side * 9.7, forward), WALK_SPEED], panel(side, forward), ["wait", 0.25]);
        }
        return steps;
      };

      let ready = 0;
      const lineUp = () => {
        if (++ready === 2) crews();
      };
      // The far end is closed right across the road; the near end stays open for the crews.
      const far = [["move", outside(1), WALK_SPEED], ["when", () => danger.crowdCleared()], ...run(1, roadEnd, 1.2), ["do", lineUp]];
      const near = [["move", outside(-1), WALK_SPEED], ["when", () => danger.crowdCleared()], ...run(-1, pavement, 1.2), ["do", lineUp]];
      act(job, officers[0], [["do", () => danger.clearCrowd()], ...far]);
      act(job, officers[1], near);
      closeRoad = () =>
        act(job, officers[1], [...run(-1, roadEnd, pavement + 1.2).filter(Boolean)]);
      for (const cone of [[-5.6, 1.1], [5.6, 1.1], [-5.6, 4.6], [5.6, 4.6]]) {
        place(makeCone(), front(cone[0], cone[1]));
      }
    });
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
      } else if (kind === "when") {
        if (!value()) break; // wait here until the condition holds
        steps.shift();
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
    walk(object, moved);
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
    cancel(danger) {
      for (const job of [...jobs]) if (job.danger === danger) job.rewind();
    },
    reset() {
      for (const job of jobs) scene.remove(job.root);
      jobs.clear();
      actors.clear();
    },
    // Where each running rescue is, and everything that should stay in view.
    focus: () => [...jobs].map((job) => job.focus),
    walls: () => [...jobs].flatMap((job) => job.walls),
    stops: () => [...jobs].flatMap((job) => job.stops),
    watched: () => [...jobs].flatMap((job) => job.watch.filter((item) => item.parent)),
  };
}
