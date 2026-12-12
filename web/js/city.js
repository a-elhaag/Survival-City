import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { createRescue } from "./rescue.js";
import { makeBlock, decorate, addStreets, lightUp } from "./scenery.js";
import { createDay } from "./day.js";
import { addPlaces, addShop, PLACES } from "./places.js";
import { createDanger } from "./danger.js";
import { createStreetLife } from "./traffic.js";
import { createStation, BAYS, INSIDE } from "./station.js";

// Block bounds on the ground plane. +x runs down-right on screen, +z down-left.
const DISTRICTS = {
  D1: { x: [5, 27], z: [-31, -18.5], cols: 4, rows: 4 },
  D2: { x: [-27, -5], z: [-31, -18.5], cols: 4, rows: 4 },
  D3: { x: [5, 27], z: [5, 28], cols: 4, rows: 4 },
  D4: { x: [-27, -5], z: [5, 28], cols: 4, rows: 4 },
  D5: { x: [-27, -5], z: [-11.5, -5], cols: 4, rows: 2 },
  D6: { x: [16, 27], z: [-11.5, -5], cols: 2, rows: 2 },
};
const BASE_COLORS = ["#cfd8e3", "#efe3cb", "#ddc29c", "#c9987f", "#b7c3bd", "#e6e1d8"];
const KINDS = {
  Fire: { css: "fire" },
  Earthquake: { css: "quake" },
  Flood: { css: "flood" },
};
const WHITE = new THREE.Color("#ffffff");
const ROOF = 0.3; // how far roofs are lightened towards white

// The side of each district that faces the camera and has open ground to work on.
// "start" leads from HQ to the line the vehicles park on, at "park" along that axis.
const OUT = [[BAYS.ambulance, INSIDE], [BAYS.ambulance, -0.8]]; // out of the garage
const FRONTS = {
  D1: { face: "z", park: -13.5, start: [...OUT, [2.4, -0.8], [2.4, -13.5]] },
  D2: { face: "z", park: -13.5, start: [...OUT, [-2.4, -0.8], [-2.4, -13.5]] },
  D3: { face: "z", park: 33.5, start: [...OUT, [2.4, -0.8], [2.4, 33.5]] },
  D4: { face: "z", park: 33.5, start: [...OUT, [-2.4, -0.8], [-2.4, 33.5]] },
  D5: { face: "z", park: -0.8, start: OUT },
  D6: { face: "z", park: -0.8, start: OUT },
};

// Where the door is, where the vehicles stop and the road they take there.
function approach(id, building) {
  const { face, park, start } = FRONTS[id];
  const [width, , depth] = building.size;
  const out = new THREE.Vector3(face === "x" ? 1 : 0, 0, face === "z" ? 1 : 0);
  const door = building.home.clone().addScaledVector(out, (face === "z" ? depth : width) / 2);
  const stop = face === "z"
    ? new THREE.Vector3(building.home.x, 0, park)
    : new THREE.Vector3(park, 0, building.home.z);
  const path = [...start.map(([x, z]) => new THREE.Vector3(x, 0, z)), stop];
  const along = stop.clone().sub(path[path.length - 2]).normalize();
  return { path, spot: { door, out, along, depth: stop.distanceTo(door) } };
}

export function createCity(container, { canHelp, onBuildingClick }) {
  // Seeded, so the city looks the same on every load.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = (min, max) => min + random() * (max - min);
  const pick = (list) => list[Math.floor(random() * list.length)];

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#efe6da");
  scene.fog = new THREE.Fog("#fbf8f3", 140, 220);

  const camera = new THREE.PerspectiveCamera(31, 16 / 9, 10, 600);
  const azimuth = THREE.MathUtils.degToRad(38);
  const polar = THREE.MathUtils.degToRad(62);
  const target = new THREE.Vector3(0, 1.5, 0);
  camera.position.setFromSphericalCoords(102, polar, azimuth).add(target);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.append(renderer.domElement);

  const labels = new CSS2DRenderer();
  // z-index 0 keeps every label inside this layer, so none can cover the game's panels.
  Object.assign(labels.domElement.style, { position: "absolute", top: "0", left: "0", zIndex: "0" });
  container.append(labels.domElement);

  const controls = new OrbitControls(camera, labels.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minPolarAngle = 0.7;
  controls.maxPolarAngle = 1.25;
  controls.minDistance = 55;
  controls.maxDistance = 140;
  controls.update();

  const ambient = new THREE.AmbientLight("#e8eefc", 1.8);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight("#fff2dc", 2.1);
  sun.position.set(30, 45, -22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, far: 160 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun);

  const setDaylight = createDay(scene, sun, ambient);
  let dayGoal = 0.05; // morning
  let day = dayGoal;
  const rainSky = new THREE.Color("#8d9aa8");
  let storm = 0;

  const matte = (color) => new THREE.MeshLambertMaterial({ color });

  function box(width, height, depth, material, x, y, z, parent = scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  box(86, 0.4, 86, matte("#dedacd"), 0, -0.2, 0).castShadow = false;

  addStreets(scene, random, PLACES);
  const places = addPlaces(scene);

  const districts = {};
  let shops = 0;
  for (const [id, block] of Object.entries(DISTRICTS)) {
    const cellX = (block.x[1] - block.x[0]) / block.cols;
    const cellZ = (block.z[1] - block.z[0]) / block.rows;
    const buildings = [];

    for (let col = 0; col < block.cols; col++) {
      for (let row = 0; row < block.rows; row++) {
        const group = new THREE.Group();
        const home = new THREE.Vector3(
          block.x[0] + cellX * (col + 0.5),
          0,
          block.z[0] + cellZ * (row + 0.5),
        );
        group.position.copy(home);
        scene.add(group);

        const base = new THREE.Color(pick(BASE_COLORS));
        const width = cellX * between(0.68, 0.84);
        const depth = cellZ * between(0.68, 0.84);
        const height = between(2.4, 7);
        const roofColor = base.clone().lerp(WHITE, ROOF);
        const [material, roof] = makeBlock(group, base, roofColor, width, height, depth);
        const surfaces = [material, roof];
        let top = height;
        if (random() < 0.2) {
          const extra = between(1.2, 2.4);
          surfaces.push(...makeBlock(group, base, roofColor, width * 0.6, extra, depth * 0.6, height));
          top += extra;
          surfaces.push(...decorate(group, roof, width, depth, height, () => 1));
        } else {
          surfaces.push(...decorate(group, roof, width, depth, height, random));
        }
        buildings.push({ group, home, size: [width, top, depth], body: height, material, surfaces, base, col, row });
      }
    }

    const center = new THREE.Vector3(
      (block.x[0] + block.x[1]) / 2,
      0,
      (block.z[0] + block.z[1]) / 2,
    );

    const element = document.createElement("div");
    element.className = "tag";
    element.dataset.district = id;
    const ring = document.createElement("div"); // a ring that empties as time runs out, with the seconds inside
    ring.className = "ring";
    const secs = document.createElement("b");
    ring.append(secs);
    const caption = document.createElement("span"); // two lines: which district and what is wrong
    const title = document.createElement("b");
    const note = document.createElement("small");
    caption.append(title, note);
    const meter = ring;
    element.append(ring, caption);
    const label = new CSS2DObject(element);
    label.position.set(center.x, 15, center.z);
    label.visible = false;
    scene.add(label);

    // A permanent sign so the player always knows which district is which.
    const sign = document.createElement("div");
    sign.className = "sign";
    sign.textContent = id;
    const signObject = new CSS2DObject(sign);
    signObject.position.set(center.x, Math.max(...buildings.map((one) => one.size[1])) + 1.2, center.z);
    scene.add(signObject);

    // Only buildings on the front edge can be reached by a crew.
    // Shops on the ground floor of the buildings that face the open side.
    const frontage = buildings.filter((one) => (FRONTS[id].face === "z" ? one.row === block.rows - 1 : one.col === block.cols - 1));
    for (const building of frontage) {
      building.surfaces.push(...addShop(building.group, shops++, FRONTS[id].face, building.size[0], building.size[2]));
    }

    const reachable = buildings
      .filter((one) => (FRONTS[id].face === "z" ? one.row === block.rows - 1 : one.col === block.cols - 1))
      .sort((a, b) => b.body - a.body);
    districts[id] = { buildings, reachable, center, label, caption, secs, title, note, meter, danger: null, incident: null };
  }

  const station = createStation(scene);

  // A few lights are shared by all fires, so shaders are never rebuilt.
  const lights = Array.from({ length: 4 }, () => {
    const light = new THREE.PointLight("#ff7a1a", 0, 22, 1.5);
    scene.add(light);
    return light;
  });

  const streetLife = createStreetLife(scene);

  const dangers = () => Object.values(districts).map((district) => district.danger).filter((danger) => danger && !danger.gone);

  function addDanger(id, incident) {
    const district = districts[id];
    district.danger?.dispose();
    const building = district.reachable[Math.floor(Math.random() * 2)];
    const { path, spot } = approach(id, building);
    const used = dangers().map((danger) => danger.light);
    const light = lights.find((item) => !used.includes(item));
    district.danger = Object.assign(createDanger(scene, building, incident.type, spot, light), { light, path, sent: false });
    district.incident = incident.id;
    district.label.position.set(building.home.x, building.size[1] + 3.5, building.home.z);
  }

  function setIncidents(incidents) {
    for (const [id, district] of Object.entries(districts)) {
      const incident = incidents.find((item) => item.district === id);
      district.label.visible = Boolean(incident);
      if (!incident) {
        const { danger } = district;
        if (danger && !danger.sent && !danger.ending) danger.dispose();
        continue;
      }
      if (district.incident !== incident.id) addDanger(id, incident);
      district.danger.setProgress(incident.danger);

      const { element } = district.label;
      const kind = KINDS[incident.type];
      const name = `tag ${kind.css}${incident.urgent ? " urgent" : ""}${incident.severe ? " severe" : ""}`;
      const titleText = `${id} · ${incident.severe ? "SEVERE " : ""}${incident.type}`;
      if (district.title.textContent !== titleText) district.title.textContent = titleText;
      if (district.note.textContent !== incident.note) district.note.textContent = incident.note;
      if (element.className !== name) element.className = name;
      district.meter.style.setProperty("--danger", incident.danger.toFixed(2));
      const seconds = String(incident.seconds ?? "");
      if (district.secs.textContent !== seconds) district.secs.textContent = seconds;
    }
  }

  const collapse = (id) => districts[id].danger?.collapse();

  // Short message that floats up from a district.
  function popup(id, text, bad = false) {
    const holder = document.createElement("div");
    const message = document.createElement("div");
    message.className = bad ? "popup bad" : "popup";
    message.textContent = text;
    holder.append(message);
    const object = new CSS2DObject(holder);
    object.position.set(districts[id].center.x, 10, districts[id].center.z);
    scene.add(object);
    setTimeout(() => scene.remove(object), 1800);
  }

  const rescuers = createRescue(scene);

  function rescue(id, upgrades, { onRescued, onHome }) {
    const { danger } = districts[id];
    danger.sent = true;
    rescuers.start(danger.path, danger, { onRescued, onHome }, upgrades);
  }

  // Undo: take the order back. The vehicles drive home and the district goes back to waiting.
  function undo(id) {
    const { danger } = districts[id];
    if (!danger) return;
    rescuers.cancel(danger);
    danger.sent = false;
    danger.restore();
  }

  function reset() {
    rescuers.reset();
    for (const district of Object.values(districts)) {
      district.danger?.dispose();
      district.danger = district.incident = null;
      district.label.visible = false;
    }
  }

  const raycaster = new THREE.Raycaster();
  const groups = [];
  for (const [id, district] of Object.entries(districts)) {
    district.buildings.forEach((building, index) => {
      Object.assign(building.group.userData, { district: id, index });
      groups.push(building.group);
    });
  }
  const owner = (mesh) => mesh.parent.userData;

  // The first district under the pointer that a team can be sent to.
  function buildingAt(event) {
    const rect = labels.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    ), camera);
    return raycaster
      .intersectObjects(groups, true)
      .map((hit) => owner(hit.object))
      .find((data) => canHelp(data.district));
  }

  // A press that barely moved is a click; anything longer rotates the city.
  let pressed = null;
  labels.domElement.addEventListener("pointerdown", (event) => {
    // Remember the label now: the orbit controls capture the pointer afterwards.
    pressed = { x: event.clientX, y: event.clientY, district: event.target.closest(".tag")?.dataset.district };
  });
  labels.domElement.addEventListener("pointerup", (event) => {
    if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) return;
    const district = canHelp(pressed.district) ? pressed.district : buildingAt(event)?.district;
    if (district) onBuildingClick(district);
  });
  labels.domElement.addEventListener("pointermove", (event) => {
    labels.domElement.style.cursor = buildingAt(event) ? "pointer" : "";
  });

  // Fade the buildings standing between the camera and a rescue.
  const direction = new THREE.Vector3();
  const spot = new THREE.Vector3();
  // Three.js only honours opacity after a material is rebuilt as transparent.
  function setSeeThrough(material) {
    const faded = material.opacity < 0.99;
    if (material.transparent === faded) return;
    material.transparent = faded;
    material.depthWrite = !faded;
    material.needsUpdate = true;
  }

  function seeThrough(blend) {
    const blocking = new Set();
    const burning = dangers().map((danger) => danger.building.group);
    for (const item of [...rescuers.watched(), ...dangers().flatMap((danger) => danger.watched())]) {
      item.getWorldPosition(spot).y += 1.5;
      direction.copy(spot).sub(camera.position);
      raycaster.set(camera.position, direction.clone().normalize());
      raycaster.far = direction.length() - 1;
      for (const hit of raycaster.intersectObjects(groups, true)) blocking.add(hit.object.parent);
    }
    raycaster.far = Infinity;
    for (const district of Object.values(districts)) {
      for (const { group, surfaces } of district.buildings) {
        const goal = blocking.has(group) && !burning.includes(group) ? 0.25 : 1;
        for (const surface of surfaces) {
          surface.opacity += (goal - surface.opacity) * blend;
          setSeeThrough(surface);
        }
      }
    }
  }

  let closeness = 1, heading = null; // set by fly()
  // Lean towards the action when there is nothing left to click.
  let zoom = 1;
  const goal = new THREE.Vector3();
  const shift = new THREE.Vector3();
  function follow(delta) {
    const spots = rescuers.focus();
    // after fly() the view stays on its spot instead of following the vehicles
    const busy = closeness === 1 && spots.length > 0 && !Object.keys(districts).some(canHelp);
    goal.copy(target);
    if (busy) {
      shift.set(0, 0, 0);
      for (const point of spots) shift.addScaledVector(point, 1 / spots.length);
      goal.lerp(shift, 0.45);
    }
    const blend = 1 - Math.exp(-delta * 1.5);
    shift.copy(goal).sub(controls.target).multiplyScalar(blend);
    controls.target.add(shift);
    camera.position.add(shift);
    // Once the entrance has flown closer, that distance stays; otherwise a rescue pulls the view in.
    const next = zoom + ((closeness < 1 ? closeness : busy ? 0.72 : 1) - zoom) * blend;
    camera.position.sub(controls.target).multiplyScalar(next / zoom).add(controls.target);
    if (heading !== null) {
      const view = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      view.theta += Math.atan2(Math.sin(heading - view.theta), Math.cos(heading - view.theta)) * blend;
      camera.position.setFromSpherical(view).add(controls.target);
    }
    zoom = next;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    camera.aspect = width / height;
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(31 / 2));
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(halfHeight * Math.max(1, 16 / 9 / camera.aspect)));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    labels.setSize(width, height);
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const clock = new THREE.Clock();
  let time = 0;

  let paused = false;
  renderer.setAnimationLoop(() => {
    const frameTime = Math.min(clock.getDelta(), 0.1);
    const delta = paused ? 0 : frameTime; // paused: everything stands still, but the picture stays alive
    time += delta;
    const blend = 1 - Math.exp(-delta * 8); // settles in about 500ms

    places.update(time);
    for (const danger of dangers()) danger.update(delta, time);

    day += (dayGoal - day) * Math.min(1, delta * 3);
    const night = setDaylight(day);
    lightUp(night);
    // Rain clouds grey the sky while there is a flood.
    const flooding = dangers().some((danger) => danger.water && !danger.ending);
    storm += ((flooding ? 1 : 0) - storm) * Math.min(1, delta * 1.5);
    scene.background.lerp(rainSky, storm * 0.6 * (1 - night));
    scene.fog.color.copy(scene.background);
    sun.intensity *= 1 - storm * 0.45;
    container.parentElement.classList.toggle("night", night > 0.5);

    rescuers.update(delta);
    const active = rescuers.watched();
    const wheeled = active.filter((item) => item.userData.wheels).map((item) => item.position);
    station.update(delta, time, wheeled, rescuers.focus().length > 0);
    const crowds = dangers().flatMap((danger) => danger.watched());
    streetLife.update(
      delta,
      dangers().filter((danger) => !danger.ending).map((danger) => danger.spot.door),
      [...active, ...crowds].map((item) => item.position).concat(rescuers.stops()),
      wheeled,
      rescuers.walls(),
    );
    follow(delta);
    seeThrough(blend);
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  });

  // The first page: the city turns slowly on its own.
  const attract = (on) => {
    controls.autoRotate = on;
    controls.autoRotateSpeed = 0.7;
    controls.enabled = !on;
  };

  const pause = (on) => (paused = on);

  // The entrance pages: glide to another spot, from closer (under 1) and from a chosen side (degrees).
  const fly = (spot, close = 1, side = null) => {
    target.set(...spot);
    closeness = close;
    heading = side === null ? null : THREE.MathUtils.degToRad(side);
    controls.minDistance = Math.min(55, 70 * close);
  };

  return { pause, attract, fly, setIncidents, popup, rescue, undo, collapse, reset, setDay: (progress) => (dayGoal = progress) };
}
