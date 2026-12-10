import * as THREE from "three";

// Rescue teams: vehicles, rescuers, injured people and the script each one follows.
const DRIVE_SPEED = 11;
const WALK_SPEED = 2.8;
const GAP = 4.8; // space between parked vehicles
const PERSON_SIZE = 2;
const VEHICLE_SIZE = 1.4;

export function createRescue(scene) {
  const materials = new Map();
  const matte = (color) => {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
    return materials.get(color);
  };
  const jobs = new Set();
  const actors = new Set();
  const lamps = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  let time = 0;

  function add(parent, geometry, color, x, y, z) {
    const mesh = new THREE.Mesh(geometry, matte(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (parent, color, w, h, d, x, y, z) =>
    add(parent, new THREE.BoxGeometry(w, h, d), color, x, y, z);

  function makeVehicle(kind) {
    const group = new THREE.Group();
    const body = { ambulance: "#ffffff", fire: "#d63a2f", police: "#2b4f9e" }[kind];
    for (const x of [-0.8, 0.8]) {
      for (const z of [-0.6, 0.6]) box(group, "#333333", 0.45, 0.45, 0.2, x, 0.25, z);
    }
    box(group, body, 2.6, 0.7, 1.3, 0, 0.75, 0);
    if (kind === "ambulance") {
      box(group, "#ffffff", 1.7, 0.8, 1.3, -0.45, 1.5, 0);
      box(group, "#d6403a", 2.62, 0.18, 1.32, 0, 0.8, 0);
      box(group, "#d6403a", 0.8, 0.08, 0.25, -0.45, 1.94, 0);
      box(group, "#d6403a", 0.25, 0.09, 0.8, -0.45, 1.94, 0);
    } else if (kind === "fire") {
      box(group, body, 0.8, 0.7, 1.3, 0.9, 1.45, 0);
      for (const z of [-0.3, 0.3]) box(group, "#d9dde2", 2, 0.1, 0.1, -0.4, 1.55, z);
      for (let x = -1.2; x <= 0.4; x += 0.4) box(group, "#d9dde2", 0.1, 0.08, 0.6, x, 1.55, 0);
    } else {
      box(group, "#ffffff", 1.3, 0.6, 1.25, -0.2, 1.4, 0);
      [-0.25, 0.25].forEach((z, i) => {
        box(group, "#ffffff", 0.25, 0.22, 0.45, -0.2, 1.8, z).material = lamps[i];
      });
    }
    group.scale.setScalar(VEHICLE_SIZE);
    return group;
  }

  function makePerson(bodyColor, hatColor) {
    const group = new THREE.Group();
    add(group, new THREE.CapsuleGeometry(0.34, 0.7, 4, 10), bodyColor, 0, 0.7, 0);
    add(group, new THREE.SphereGeometry(0.3, 14, 10), "#e9b48f", 0, 1.65, 0);
    if (hatColor) add(group, new THREE.CylinderGeometry(0.3, 0.34, 0.24, 14), hatColor, 0, 1.95, 0);
    group.scale.setScalar(PERSON_SIZE);
    return group;
  }

  // An injured person lies on the ground with a red bandage.
  function makeInjured() {
    const group = new THREE.Group();
    const lying = makePerson("#8a7f9e");
    lying.rotation.z = Math.PI / 2;
    lying.position.set(PERSON_SIZE, 0.35 * PERSON_SIZE, 0);
    box(lying, "#d6403a", 0.75, 0.22, 0.75, 0, 0.8, 0);
    group.add(lying);
    return group;
  }

  function makeCone() {
    const group = new THREE.Group();
    add(group, new THREE.ConeGeometry(0.4, 1.1, 12), "#f06a1d", 0, 0.55, 0);
    box(group, "#ffffff", 0.45, 0.14, 0.45, 0, 0.55, 0);
    return group;
  }

  // Steps run in order: ["move", point, speed], ["wait", seconds] or ["do", fn].
  const act = (job, object, steps) => actors.add({ job, object, steps });

  // path: road points ending beside the building. away: from the road towards it.
  function start(path, away, type, { onRescued, onHome }) {
    const target = path[path.length - 1];
    const along = target.clone().sub(path[path.length - 2]).normalize();
    const root = new THREE.Group();
    scene.add(root);
    const job = { root, focus: target.clone(), watch: [] };
    jobs.add(job);

    const place = (object, position) => {
      object.position.copy(position);
      root.add(object);
      return object;
    };
    const offset = (forward, sideways) =>
      target.clone().addScaledVector(along, forward).addScaledVector(away, sideways);

    const injured = [-3.2, 0, 3.2].map((forward) => {
      const person = place(makeInjured(), offset(forward, 2.8));
      person.rotation.y = Math.random() * Math.PI;
      job.watch.push(person);
      return person;
    });

    const vehicles = {};
    for (const [kind, forward] of [["police", GAP], ["ambulance", 0], ["fire", -GAP]]) {
      const stop = offset(forward, 0);
      const vehicle = makeVehicle(kind);
      vehicle.visible = false;
      place(vehicle, path[0]);
      vehicles[kind] = { object: vehicle, stop };
    }

    const drive = (kind, delay, then) => {
      const { object, stop } = vehicles[kind];
      act(job, object, [
        ["wait", delay],
        ["do", () => {
          object.visible = true;
          job.watch.push(object);
        }],
        ...[...path.slice(1, -1), stop].map((point) => ["move", point, DRIVE_SPEED]),
        ["do", then],
      ]);
    };

    // Walk to each person in turn and bring them back to the vehicle.
    function fetch(kind, body, hat, people, before, done) {
      const rescuer = makePerson(body, hat);
      const door = vehicles[kind].stop.clone().addScaledVector(away, 1.4);
      place(rescuer, door);
      job.watch.push(rescuer);
      const trips = people.flatMap((person) => [
        ["move", person.position.clone(), WALK_SPEED],
        ["wait", 0.3],
        ["do", () => {
          person.scale.setScalar(1 / PERSON_SIZE); // do not enlarge twice
          person.position.set(0, 2.1, 0);
          person.rotation.set(0, 0, 0);
          rescuer.add(person);
        }],
        ["move", door, WALK_SPEED],
        ["do", () => rescuer.remove(person)],
      ]);
      act(job, rescuer, [
        ...before(rescuer),
        ...trips,
        ["do", () => {
          root.remove(rescuer);
          done();
        }],
      ]);
    }

    // An arc of drops from the firefighter to the fire.
    function spray(from) {
      const top = from.position.clone().add(new THREE.Vector3(0, 2.6, 0));
      const aim = offset(-1, 6).setY(3);
      for (let i = 0; i < 28; i++) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), matte("#4ba3f0"));
        drop.visible = false;
        root.add(drop);
        const fly = (t) => ["do", () => {
          drop.visible = t < 1;
          drop.position.lerpVectors(top, aim, t);
          drop.position.y += Math.sin(Math.PI * t) * 2.5;
        }];
        const steps = [["wait", i * 0.05]];
        for (let k = 0; k <= 12; k++) steps.push(fly(k / 12), ["wait", 0.045]);
        act(job, drop, steps);
      }
    }

    let carriers = 2;
    let cones = [];
    let officer;

    function leave() {
      onRescued();
      root.remove(officer, ...cones);
      let home = 0;
      for (const { object, stop } of Object.values(vehicles)) {
        act(job, object, [
          ["move", stop, DRIVE_SPEED],
          ...path.slice(0, -1).reverse().map((point) => ["move", point, DRIVE_SPEED]),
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

    function medics() {
      drive("ambulance", 0, () => {
        fetch("ambulance", "#ffffff", "#d6403a", [injured[1], injured[2]], () => [], finished);
      });
      drive("fire", 0.4, () => {
        const water = (rescuer) =>
          type === "Fire" ? [["do", () => spray(rescuer)], ["wait", 1.6]] : [];
        fetch("fire", "#f08a24", "#ffd23f", [injured[0]], water, finished);
      });
    }

    // Police go first and secure the area, then the others follow.
    drive("police", 0, () => {
      officer = place(makePerson("#2b4f9e", "#16294f"), offset(GAP, 1.4));
      job.watch.push(officer);
      const spots = [offset(-5.4, 1.2), offset(-5.4, 4.6), offset(5.4, 4.6), offset(5.4, 1.2)];
      act(job, officer, [
        ["move", offset(GAP, 3.5), WALK_SPEED],
        ...spots.flatMap((spot) => [
          ["do", () => (cones = [...cones, place(makeCone(), spot)])],
          ["wait", 0.2],
        ]),
        ["do", medics],
      ]);
    });
  }

  function run(actor, delta) {
    let left = delta;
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
