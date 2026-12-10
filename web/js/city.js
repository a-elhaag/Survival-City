import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { createRescue } from "./rescue.js";

// Block bounds on the ground plane. +x runs down-right on screen, +z down-left.
const DISTRICTS = {
  D1: { x: [5, 27], z: [-31, -16], cols: 4, rows: 4 },
  D2: { x: [-27, -5], z: [-31, -16], cols: 4, rows: 4 },
  D3: { x: [5, 27], z: [5, 28], cols: 4, rows: 4 },
  D4: { x: [-27, -5], z: [5, 28], cols: 4, rows: 4 },
  D5: { x: [-27, -5], z: [-12, -5], cols: 4, rows: 2 },
  D6: { x: [5, 27], z: [-12, -5], cols: 4, rows: 2 },
};
const BASE_COLORS = ["#d8dde5", "#f3e7d1", "#e9d4b2"];
const KINDS = {
  Fire: { css: "fire", colors: ["#f6d29a", "#f3bc81", "#f0a868"] },
  Earthquake: { css: "quake", colors: ["#f3b0a6", "#ee9b90", "#e8857a"] },
};
const ROAD = "#e6dccb";
const PUFFS = 9;
const WHITE = new THREE.Color("#ffffff");
const ROOF = 0.75; // how far roofs are lightened towards white

// Road points from HQ to the spot on the road beside a building.
function route(id, home) {
  const block = DISTRICTS[id];
  const x = (block.x[0] + block.x[1]) / 2;
  const z = (block.z[0] + block.z[1]) / 2;
  const side = Math.sign(x) * 2.4;
  // Stay far enough from the junction for three vehicles to queue.
  const reach = (value) => Math.sign(value) * Math.max(Math.abs(value), 12);
  let points;
  let away;
  if (z > 0) {
    points = [[side, 2.4], [side, reach(home.z)]];
    away = [Math.sign(x), 0];
  } else if (z > -14) {
    points = [[side, -2.4], [reach(home.x), -2.4]];
    away = [0, -1];
  } else {
    points = [[side, -2.4], [side, -14], [reach(home.x), -14]];
    away = [0, -1];
  }
  return {
    path: points.map(([px, pz]) => new THREE.Vector3(px, 0, pz)),
    away: new THREE.Vector3(away[0], 0, away[1]),
  };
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
  Object.assign(labels.domElement.style, { position: "absolute", top: "0", left: "0" });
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

  scene.add(new THREE.AmbientLight("#f6f8ff", 2.35));
  const sun = new THREE.DirectionalLight("#fffdf8", 1.75);
  sun.position.set(30, 45, -22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, far: 160 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun);

  const matte = (color) => new THREE.MeshLambertMaterial({ color });

  function box(width, height, depth, material, x, y, z, parent = scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  box(86, 0.4, 86, matte("#fffdf9"), 0, -0.2, 0).castShadow = false;

  // Roads: two wide ones crossing at HQ and one thin side street.
  const road = matte(ROAD);
  const line = matte("#ffffff");
  const strip = (width, depth, x, z, y, material) => {
    box(width, 0.02, depth, material, x, y, z).castShadow = false;
  };
  strip(76, 6, 0, 0, 0.02, road);
  strip(6, 76, 0, 0, 0.03, road);
  strip(76, 2.4, 0, -14, 0.02, road);
  strip(76, 0.25, 0, 0, 0.05, line);
  strip(0.25, 76, 0, 0, 0.06, line);

  const districts = {};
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
        const material = matte(base);
        const roof = matte(base.clone().lerp(WHITE, ROOF));
        const faces = [material, material, roof, material, material, material];
        const width = cellX * between(0.68, 0.86);
        const depth = cellZ * between(0.68, 0.86);
        const height = between(2, 7);
        box(width, height, depth, faces, 0, height / 2, 0, group);
        if (random() < 0.2) {
          const top = between(1, 2.2);
          box(width * 0.6, top, depth * 0.6, faces, 0, height + top / 2, 0, group);
        }
        buildings.push({ group, home, size: [width, height, depth], material, roof, base, tint: random(), phase: random() * 10 });
      }
    }

    const center = new THREE.Vector3(
      (block.x[0] + block.x[1]) / 2,
      0,
      (block.z[0] + block.z[1]) / 2,
    );

    const element = document.createElement("div");
    element.className = "tag";
    const label = new CSS2DObject(element);
    label.position.set(center.x, 15, center.z);
    label.visible = false;
    scene.add(label);

    const puffs = Array.from({ length: PUFFS }, (_, i) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 16, 12),
        new THREE.MeshLambertMaterial({ color: "#9a9794", transparent: true, depthWrite: false }),
      );
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, offset: i / PUFFS, x: between(-5, 5), z: between(-3, 3) };
    });

    districts[id] = { buildings, center, label, puffs, kind: null, strength: 0 };
  }

  // HQ
  const hq = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.8, 11, 32),
    new THREE.MeshStandardMaterial({ color: "#2f6fd6", roughness: 0.25, metalness: 0.1 }),
  );
  hq.position.y = 5.5;
  hq.castShadow = true;
  scene.add(hq);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), matte("#5ea8f5"));
  cap.rotation.x = -Math.PI / 2;
  cap.position.y = 11.01;
  scene.add(cap);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(3, 4, 48),
    new THREE.MeshBasicMaterial({ color: "#8fbdf0", transparent: true, opacity: 0.55 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  scene.add(ring);
  const hqElement = document.createElement("div");
  hqElement.className = "tag hq";
  hqElement.textContent = "HQ";
  const hqLabel = new CSS2DObject(hqElement);
  hqLabel.position.set(0, 13.6, 0);
  scene.add(hqLabel);

  // Vehicles
  const white = matte("#ffffff");
  const red = matte("#d6403a");
  const vehicles = [
    { axis: "x", lane: 2.4, at: -20, speed: 3.5 },
    { axis: "z", lane: -2.4, at: 14, speed: -2.8 },
  ].map((route) => {
    const group = new THREE.Group();
    group.scale.setScalar(0.85);
    box(2.2, 0.8, 1.1, white, 0, 0.65, 0, group);
    box(1.2, 0.45, 1.05, white, -0.3, 1.25, 0, group);
    box(2.24, 0.2, 1.14, red, 0, 0.65, 0, group);
    box(0.4, 0.2, 0.4, red, -0.3, 1.57, 0, group);
    const heading = route.speed > 0 ? 0 : Math.PI;
    group.rotation.y = route.axis === "x" ? heading : heading - Math.PI / 2;
    scene.add(group);
    return { ...route, group };
  });

  function setIncidents(incidents) {
    for (const [id, district] of Object.entries(districts)) {
      const incident = incidents.find((item) => item.district === id);
      district.kind = incident?.type ?? null;
      district.label.visible = Boolean(incident);
      if (!incident) continue;
      const { element } = district.label;
      const name = `tag ${KINDS[incident.type].css}${incident.urgent ? " urgent" : ""}`;
      const text = `${id} ${incident.type} · ${incident.note}`;
      if (element.className !== name) element.className = name;
      if (element.textContent !== text) element.textContent = text;
    }
  }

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
  const outlines = new Set();

  // Blue shell around the chosen building.
  function outline(building) {
    const [width, height, depth] = building.size;
    const shape = new THREE.BoxGeometry(width + 0.5, height + 0.5, depth + 0.5);
    const shell = new THREE.Mesh(
      shape,
      new THREE.MeshBasicMaterial({ color: "#2f6fd6", transparent: true, opacity: 0.28, depthWrite: false }),
    );
    shell.add(new THREE.LineSegments(new THREE.EdgesGeometry(shape), new THREE.LineBasicMaterial({ color: "#1b4fa8" })));
    shell.position.set(building.home.x, height / 2, building.home.z);
    scene.add(shell);
    outlines.add(shell);
    return shell;
  }

  function rescue(id, building, type, { onRescued, onHome }) {
    const chosen = districts[id].buildings[building];
    const shell = outline(chosen);
    const { path, away } = route(id, chosen.home);
    rescuers.start(path, away, type, {
      onRescued() {
        scene.remove(shell);
        outlines.delete(shell);
        onRescued();
      },
      onHome,
    });
  }

  function reset() {
    rescuers.reset();
    for (const shell of outlines) scene.remove(shell);
    outlines.clear();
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

  // The first building under the pointer that a team can be sent to.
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
    pressed = { x: event.clientX, y: event.clientY };
  });
  labels.domElement.addEventListener("pointerup", (event) => {
    if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) return;
    const found = buildingAt(event);
    if (found) onBuildingClick(found.district, found.index);
  });
  labels.domElement.addEventListener("pointermove", (event) => {
    labels.domElement.style.cursor = buildingAt(event) ? "pointer" : "";
  });

  // Fade the buildings standing between the camera and a rescue.
  const direction = new THREE.Vector3();
  const spot = new THREE.Vector3();
  function seeThrough(blend) {
    const blocking = new Set();
    for (const item of rescuers.watched()) {
      item.getWorldPosition(spot).y += 1.5;
      direction.copy(spot).sub(camera.position);
      raycaster.set(camera.position, direction.clone().normalize());
      raycaster.far = direction.length() - 1;
      for (const hit of raycaster.intersectObjects(groups, true)) blocking.add(hit.object.parent);
    }
    raycaster.far = Infinity;
    for (const district of Object.values(districts)) {
      for (const { group, material, roof } of district.buildings) {
        const goal = blocking.has(group) ? 0.25 : 1;
        for (const surface of [material, roof]) {
          surface.opacity += (goal - surface.opacity) * blend;
          surface.transparent = surface.opacity < 0.99;
          surface.depthWrite = !surface.transparent;
        }
      }
    }
  }

  // Lean towards the action when there is nothing left to click.
  let zoom = 1;
  const goal = new THREE.Vector3();
  const shift = new THREE.Vector3();
  function follow(delta) {
    const spots = rescuers.focus();
    const busy = spots.length > 0 && !Object.keys(districts).some(canHelp);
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
    const next = zoom + ((busy ? 0.85 : 1) - zoom) * blend;
    camera.position.sub(controls.target).multiplyScalar(next / zoom).add(controls.target);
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

  const color = new THREE.Color();
  const clock = new THREE.Clock();
  let time = 0;

  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.1);
    time += delta;
    const blend = 1 - Math.exp(-delta * 8); // settles in about 500ms

    for (const district of Object.values(districts)) {
      const { kind } = district;
      district.strength += ((kind ? 1 : 0) - district.strength) * blend;
      const shake = kind === "Earthquake" ? district.strength * 0.09 : 0;

      for (const building of district.buildings) {
        if (kind) {
          const shades = KINDS[kind].colors;
          color.set(shades[Math.floor(building.tint * shades.length)]);
        } else {
          color.copy(building.base);
        }
        building.material.color.lerp(color, blend);
        building.roof.color.copy(building.material.color).lerp(WHITE, ROOF);
        building.group.position.x = building.home.x + Math.sin(time * 38 + building.phase) * shake;
        building.group.position.z = building.home.z + Math.cos(time * 31 + building.phase) * shake;
      }

      for (const puff of district.puffs) {
        const age = (time * 0.18 + puff.offset) % 1;
        puff.mesh.visible = district.strength > 0.01;
        puff.mesh.position.set(
          district.center.x + puff.x,
          6 + age * 10,
          district.center.z + puff.z,
        );
        puff.mesh.scale.setScalar(1.1 + age * 1.8);
        puff.mesh.material.opacity = Math.sin(age * Math.PI) * 0.5 * district.strength;
      }
    }

    for (const vehicle of vehicles) {
      vehicle.at += vehicle.speed * delta;
      if (Math.abs(vehicle.at) > 36) vehicle.at = -Math.sign(vehicle.speed) * 36;
      const alongX = vehicle.axis === "x";
      vehicle.group.position.set(alongX ? vehicle.at : vehicle.lane, 0, alongX ? vehicle.lane : vehicle.at);
    }

    rescuers.update(delta);
    // Hide the passing traffic so it is not mistaken for the rescue teams.
    for (const vehicle of vehicles) vehicle.group.visible = !rescuers.focus().length;
    follow(delta);
    seeThrough(blend);
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  });

  return { setIncidents, popup, rescue, reset };
}
