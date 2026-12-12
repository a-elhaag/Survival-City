import * as THREE from "three";
import { add, box, matte, makePerson, walk } from "./models.js";

// One building in danger: trapped people, climbing fire or a leaning wall, and a worried crowd.
const PUFFS = 14;
const SHIRTS = ["#e46f61", "#58a56f", "#8b6fc0", "#e5a93d", "#4f9fc4", "#d878a8", "#7d8a99"];
const BURNT = new THREE.Color("#5a463c");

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

const flameShape = new THREE.ConeGeometry(0.4, 1.3, 7).translate(0, 0.65, 0);
const flamePaints = [["#e2401c", 1], ["#ff8a1f", 0.7], ["#ffe14d", 0.42]].map(([color, size]) => ({
  size,
  material: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
}));

function makeFlame() {
  const flame = new THREE.Group();
  flamePaints.forEach(({ size, material }, i) => {
    const tongue = new THREE.Mesh(flameShape, material);
    tongue.scale.setScalar(size);
    tongue.position.set(i * 0.06, 0, i * 0.06);
    tongue.renderOrder = i + 1;
    flame.add(tongue);
  });
  return flame;
}

// Head, shoulders and two waving arms leaning out of a window.
export function makeWaver(shirt, hat) {
  const group = new THREE.Group();
  box(group, shirt, 0.55, 0.55, 0.35, 0, 0, 0);
  add(group, new THREE.SphereGeometry(0.24, 12, 10), "#e9b48f", 0, 0.48, 0);
  if (hat) add(group, new THREE.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, 0.52, 0);
  group.userData.arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.33, 0.2, 0);
    box(arm, shirt, 0.14, 0.55, 0.14, 0, 0.25, 0);
    add(arm, new THREE.SphereGeometry(0.1, 8, 6), "#e9b48f", 0, 0.55, 0);
    group.add(arm);
    return arm;
  });
  return group;
}

// spot: { door, out, along, depth } describes the open ground in front of the building.
export function createDanger(scene, building, type, spot, light) {
  const { door, out, along, depth } = spot;
  const [width, , length] = building.size;
  const height = building.body;
  const facing = Math.atan2(out.x, out.z); // turns +z towards the street
  const span = out.z ? width : length;
  const floors = Math.max(2, Math.round(height / 1.25));
  const columns = Math.max(2, Math.round(span / 1.15));
  const root = new THREE.Group();
  scene.add(root);

  const across = new THREE.Vector3(out.z, 0, -out.x); // left to right on the front wall
  const windowAt = (column, floor, lift = 0.25) =>
    door.clone()
      .addScaledVector(across, ((column + 0.5) / columns - 0.5) * span)
      .addScaledVector(out, lift)
      .setY(((floor + 0.45) * height) / floors);

  function roofSpot(i) {
    return door.clone().addScaledVector(across, (i - 1) * span * 0.3).addScaledVector(out, -0.35).setY(height + 0.35);
  }

  const water = type === "Flood" ? makeFlood() : null;

  const trapped = [0, 1, 2].map((i) => {
    const floor = floors - 1 - (i === 2 ? 1 : 0);
    const column = i === 2 ? Math.floor(columns / 2) : i % columns;
    const person = makeWaver(SHIRTS[i * 2]);
    // A flood drives people up to the roof; otherwise they are stuck at the windows.
    if (type === "Flood") person.position.copy(roofSpot(i));
    else person.position.copy(windowAt(column, floor));
    person.rotation.y = facing;
    root.add(person);
    return { person, column, floor };
  });

  const crowd = SHIRTS.map((shirt, i) => {
    const person = makePerson(shirt, "#3f4452");
    const home = door.clone()
      .addScaledVector(along, -4.2 + i * 1.4)
      .addScaledVector(out, 1.4 + ((i * 7) % 5) * Math.max(0.2, (depth - 3) / 5));
    person.position.copy(home);
    person.rotation.y = Math.atan2(out.z, -out.x);
    root.add(person);
    const side = i < SHIRTS.length / 2 ? -1 : 1;
    const safe = door.clone()
      .addScaledVector(along, side * (9.2 + (i % 3) * 0.8))
      .addScaledVector(out, 1 + (i % 4));
    return { person, goal: null, safe, home, phase: i * 1.7 };
  });

  // Flames sit under the windows, one floor above the other, plus the roof.
  const flames = [];
  if (type === "Fire") {
    for (let floor = 0; floor <= floors; floor++) {
      for (let column = 0; column < columns; column++) {
        const flame = makeFlame();
        flame.position.copy(windowAt(column, Math.min(floor, floors - 1), floor === floors ? -0.8 : 0.3));
        flame.position.y = (floor * height) / floors;
        root.add(flame);
        flames.push({ flame, floor, phase: floor * 3 + column * 1.9 });
      }
    }
  }

  if (type === "Earthquake") {
    for (let i = 0; i < 34; i++) {
      const stone = add(root, new THREE.DodecahedronGeometry(0.2 + ((i * 7) % 5) * 0.08),
        ["#8d867c", "#a89f92", "#b5846c"][i % 3], 0, 0.2, 0);
      stone.position.copy(door)
        .addScaledVector(across, (((i * 13) % 17) / 17 - 0.5) * (span + 3))
        .addScaledVector(out, ((i * 5) % 11) / 11 * 1.4);
      stone.position.y = 0.2;
      stone.rotation.set(i, i * 2, i * 3);
    }
  }

  const puffs = Array.from({ length: PUFFS }, (_, i) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: puffTexture, transparent: true, depthWrite: false }),
    );
    root.add(sprite);
    return { sprite, offset: i / PUFFS };
  });

  let progress = 0;
  let heat = 1; // how fierce the fire or dust still is
  let dousing = false;
  let fallen = null;
  let cheering = null;
  let debris = null;
  const lean = out.z ? "z" : "x";

  // Water around the building and out into the street, with rain above it.
  function makeFlood() {
    const wide = Math.max(11, span + 5);
    const back = (out.z ? length : width) + 0.8;
    const reach = back + Math.max(1.5, depth - 2.6);
    const middle = door.clone().addScaledVector(out, reach / 2 - back);
    const size = out.z ? [wide, reach] : [reach, wide];
    const paint = { color: "#3d86bd", transparent: true, depthWrite: false };

    const body = add(root, new THREE.BoxGeometry(size[0], 1, size[1]),
      new THREE.MeshLambertMaterial({ ...paint, opacity: 0.5 }), middle.x, 0, middle.z);
    body.castShadow = false;
    const surface = add(root, new THREE.PlaneGeometry(size[0], size[1], 24, 24).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ ...paint, color: "#6fb4e0", opacity: 0.65 }), middle.x, 0, middle.z);
    surface.castShadow = false;

    const drops = Array.from({ length: 420 }, (_, i) => ({
      x: middle.x + (((i * 61) % 101) / 101 - 0.5) * (size[0] + 8),
      z: middle.z + (((i * 37) % 97) / 97 - 0.5) * (size[1] + 8),
      offset: ((i * 53) % 89) / 89,
    }));
    const streaks = new THREE.BufferGeometry();
    streaks.setAttribute("position", new THREE.BufferAttribute(new Float32Array(drops.length * 6), 3));
    const rain = new THREE.LineSegments(streaks,
      new THREE.LineBasicMaterial({ color: "#b9d6ee", transparent: true, opacity: 0.7 }));
    rain.frustumCulled = false;
    root.add(rain);

    // The wave: water rolls in from the Nile wall and spreads over the street towards the house.
    const dist = out.z ? Math.max(depth + 2, 38.1 - door.z) : depth + 4;
    const across_ = wide + 10;
    const sheetSize = out.z ? [across_, 1, 1] : [1, 1, across_];
    const sheet = add(root, new THREE.BoxGeometry(...sheetSize),
      new THREE.MeshLambertMaterial({ ...paint, opacity: 0.55 }), 0, 0, 0);
    sheet.castShadow = false;
    const foam = add(root, new THREE.BoxGeometry(out.z ? across_ : 0.6, 0.5, out.z ? 0.6 : across_),
      new THREE.MeshLambertMaterial({ color: "#ffffff", transparent: true, opacity: 0.9 }), 0, 0, 0);
    foam.castShadow = false;
    const shoreAt = door.clone().addScaledVector(out, dist);

    return { body, surface, sheet, foam, shoreAt, dist, drops, rain, edge: reach - back, level: 0, street: 0, arrive: 0 };
  }

  function updateFlood(delta, time) {
    water.arrive = Math.min(1, water.arrive + delta / 3.5); // the wave takes a few seconds to arrive
    const reached = water.arrive >= 1;
    let goal = reached ? 0.35 + progress * height * 0.6 : 0;
    let streetGoal = 0.12 + progress * 0.25;
    if (fallen !== null && reached) {
      goal = height + 0.3; // too late: it reaches the roof
      streetGoal = 0.6;
    }
    if (cheering !== null) goal = streetGoal = 0;
    water.level += (goal - water.level) * Math.min(1, delta * 1.4);
    water.street += (streetGoal - water.street) * Math.min(1, delta * 1.4);

    // The street sheet grows from the wall towards the house; foam rides on its front.
    const run = water.dist * water.arrive;
    const slide = water.shoreAt.clone().addScaledVector(out, -run / 2);
    const height_ = Math.max(0.01, water.street * Math.min(1, water.arrive * 3));
    water.sheet.visible = water.arrive > 0.01;
    water.sheet.scale.set(out.z ? 1 : Math.max(0.01, run), height_, out.z ? Math.max(0.01, run) : 1);
    water.sheet.position.set(slide.x, height_ / 2, slide.z);
    const crest = water.shoreAt.clone().addScaledVector(out, -run);
    water.foam.position.set(crest.x, 0.25 + Math.sin(time * 9) * 0.06, crest.z);
    water.foam.visible = cheering === null && water.arrive < 1;

    water.body.scale.y = Math.max(0.01, water.level);
    water.body.position.y = water.level / 2;
    water.surface.position.y = water.level + 0.04;
    const ripples = water.surface.geometry.attributes.position;
    for (let i = 0; i < ripples.count; i++) {
      ripples.setY(i, Math.sin(ripples.getX(i) * 1.7 + time * 3) * 0.08 + Math.cos(ripples.getZ(i) * 2.1 + time * 2.4) * 0.08);
    }
    ripples.needsUpdate = true;

    water.rain.visible = cheering === null;
    const points = water.rain.geometry.attributes.position;
    water.drops.forEach(({ x, z, offset }, i) => {
      const y = 15 * (1 - ((time * 1.1 + offset) % 1));
      points.setXYZ(i * 2, x, y, z);
      points.setXYZ(i * 2 + 1, x + 0.1, y + 0.9, z);
    });
    points.needsUpdate = true;
  }

  function dispose() {
    scene.remove(root);
    building.group.rotation.set(0, 0, 0);
    building.group.scale.y = 1;
    building.group.position.copy(building.home);
    building.material.color.copy(building.base);
    building.group.visible = true;
    if (light) light.intensity = 0;
    danger.gone = true;
  }

  function update(delta, time) {
    if (dousing) heat = Math.max(0, heat - delta / 7);

    for (const { person } of trapped) {
      person.userData.arms.forEach((arm, i) => (arm.rotation.z = (i ? -1 : 1) * (0.5 + Math.sin(time * 11 + i) * 0.45)));
    }

    for (const one of crowd) {
      const { person, goal, phase } = one;
      const { arms } = person.userData.limbs;
      if (goal) {
        const distance = person.position.distanceTo(goal);
        if (distance > 0.05) {
          person.rotation.y = Math.atan2(person.position.z - goal.z, goal.x - person.position.x);
          person.position.lerp(goal, Math.min(1, (delta * 4) / distance));
          walk(person, delta * 4);
          continue;
        }
        one.goal = null;
        person.rotation.y = Math.atan2(person.position.z - door.z, door.x - person.position.x);
        walk(person, 0);
      }
      // Hop and point while worried, jump with both arms up when it ends well.
      const joy = cheering !== null;
      person.position.y = Math.abs(Math.sin(time * (joy ? 9 : 4) + phase)) * (joy ? 0.7 : 0.1);
      arms.forEach((arm, i) => (arm.rotation.x = (i ? 1 : -1) * (joy ? 2.6 : i ? 0 : 1.8 + Math.sin(time * 6 + phase) * 0.4)));
    }

    const strength = progress * heat;
    for (const { flame, floor, phase } of flames) {
      const reached = floor === 0 || strength * (floors + 0.6) > floor;
      const flicker = 1 + Math.sin(time * 13 + phase) * 0.2 + Math.sin(time * 23 + phase * 2) * 0.12;
      const size = reached ? heat * (floor === floors ? 1.7 : 0.9) : 0;
      flame.visible = size > 0.05;
      flame.scale.set(size, size * flicker, size);
    }
    if (type === "Fire") building.material.color.copy(building.base).lerp(BURNT, progress * 0.75);

    const falling = fallen !== null && fallen >= 0;
    if (type === "Earthquake" && !falling) {
      building.group.rotation[lean] = -(0.04 + progress * 0.2);
      const shake = 0.07 * heat;
      building.group.position.x = building.home.x + Math.sin(time * 38) * shake;
      building.group.position.z = building.home.z + Math.cos(time * 31) * shake;
    }
    if (light) {
      light.position.copy(door).addScaledVector(out, 1.5).setY(height * 0.6);
      light.intensity = type === "Fire" ? heat * (18 + progress * 40 + Math.sin(time * 17) * 7) : 0;
    }

    if (water) updateFlood(delta, time);

    for (const { sprite, offset } of puffs) {
      sprite.visible = !water;
      const age = (time * 0.2 + offset) % 1;
      const fire = type === "Fire" && !falling;
      sprite.position.copy(building.home).addScaledVector(along, Math.sin(offset * 40) * span * 0.35);
      sprite.position.y = fire ? height + age * 9 : 0.5 + age * 3;
      if (!fire) sprite.position.addScaledVector(out, span * 0.5 + age * 1.5);
      const burst = falling && fallen < 4 ? 2.8 : 1;
      sprite.scale.setScalar((1.5 + age * (fire ? 4 : 3)) * burst);
      sprite.material.color.set(fire ? "#454140" : "#bcae98");
      sprite.material.opacity = Math.sin(age * Math.PI) * 0.7 * (fallen === null ? Math.max(0.15, heat) : 1);
    }

    // The building comes down: pieces drop, walls tip over and a heap is left behind.
    if (fallen !== null) {
      fallen += delta;
      if (water) {
        for (const { person } of trapped) person.visible = false;
        if (fallen > 6) dispose();
      } else if (fallen >= 0) {
        debris ??= makeDebris();
        for (const { person } of trapped) person.visible = false;
        for (const { flame } of flames) flame.visible = false;
        const drop = Math.min(1, fallen / 1.8);
        building.group.scale.y = Math.max(0.1, 1 - drop * drop);
        building.group.rotation[lean] = -(0.04 + progress * 0.2 + drop * 0.22);
        building.group.position.x = building.home.x + Math.sin(time * 45) * 0.25 * (1 - drop);
        for (const piece of debris) {
          if (fallen < piece.wait || piece.mesh.position.y <= piece.floor) continue;
          piece.speed += 18 * delta;
          piece.mesh.position.y = Math.max(piece.floor, piece.mesh.position.y - piece.speed * delta);
          piece.mesh.position.addScaledVector(piece.drift, delta);
          piece.mesh.rotation.x += delta * 3;
          piece.mesh.rotation.z += delta * 2;
        }
        // The ruin stays for a while before the city rebuilds it.
        if (fallen > 12) dispose();
      }
    }
    if (cheering !== null) {
      cheering += delta;
      if (cheering > 4) {
        for (const { person } of crowd) person.visible = false;
        if (fallen === null) dispose();
      }
    }
  }

  function makeDebris() {
    const wall = `#${building.base.getHexString()}`;
    return Array.from({ length: 60 }, (_, i) => {
      const size = 0.35 + ((i * 7) % 6) * 0.14;
      const mesh = add(root, new THREE.BoxGeometry(size * 1.4, size * 0.7, size),
        matte([wall, wall, "#8d867c", "#6f6a63"][i % 4]), 0, 0, 0);
      mesh.position.copy(building.home)
        .addScaledVector(along, Math.sin(i * 12.9) * span * 0.5)
        .addScaledVector(out, Math.cos(i * 7.3) * span * 0.5);
      mesh.position.y = 1 + ((i * 11) % 10) * (height / 10);
      // Pieces near the middle pile highest.
      return {
        mesh,
        wait: (i % 12) * 0.09,
        speed: 0,
        floor: size * 0.4 + ((i * 5) % 7) * 0.12,
        drift: new THREE.Vector3(Math.sin(i * 3.1), 0, Math.cos(i * 4.7)).multiplyScalar(1.4),
      };
    });
  }

  const danger = {
    water, roofSpot,
    building, type, spot, trapped, windowAt, floors, facing, update, dispose,
    gone: false,
    get ending() {
      return fallen !== null || cheering !== null;
    },
    setProgress: (value) => (progress = value),
    clearCrowd: () => crowd.forEach((one) => (one.goal = one.safe)),
    crowdCleared: () => crowd.every((one) => !one.goal),
    douse: () => (dousing = true),
    // Undo: the crowd walks back, the trapped wave again and the fire is no longer being fought.
    restore: () => {
      dousing = false;
      crowd.forEach((one) => {
        one.goal = null;
        one.person.position.copy(one.home);
        one.person.visible = true;
      });
      trapped.forEach((one) => (one.person.visible = true));
    },
    collapse: () => (fallen = 0),
    cheer: () => {
      cheering = 0;
      // Everyone is out: the shaken building gives way a moment later.
      if (type === "Earthquake") fallen = -1.5;
    },
    // Points that other buildings must not hide.
    watched: () => [...trapped.map((item) => item.person), ...crowd.map((item) => item.person)],
  };
  return danger;
}
