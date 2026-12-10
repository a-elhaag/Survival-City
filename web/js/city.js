import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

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

export function createCity(container) {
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
  camera.position.setFromSphericalCoords(122, polar, azimuth).add(target);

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
  controls.minDistance = 105;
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
        buildings.push({ group, home, material, roof, base, tint: random(), phase: random() * 10 });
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
      if (incident) {
        district.label.element.className = `tag ${KINDS[incident.type].css}`;
        district.label.element.textContent = `${id} ${incident.type}`;
      }
    }
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    camera.aspect = width / height;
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

    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  });

  return { setIncidents };
}
