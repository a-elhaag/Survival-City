import * as THREE from "three";

// The game lasts one day: the sun crosses the sky from morning to night.
// Each key: [progress, sky, sun colour, sun strength, ambient strength, how dark it is].
const KEYS = [
  [0, "#f6e1cd", "#ffd2a1", 1.7, 1.5, 0],
  [0.3, "#dbeaf5", "#fff5e4", 2.2, 1.8, 0],
  [0.6, "#efe6da", "#fff2dc", 2.1, 1.75, 0],
  [0.78, "#f0ad84", "#ff9d5c", 1.6, 1.25, 0.35],
  [0.89, "#26324f", "#9db8ff", 0.75, 0.9, 1],
  [1, "#18213a", "#9db8ff", 0.7, 0.85, 1],
].map(([at, sky, sun, strength, ambient, night]) => ({
  at, strength, ambient, night, sky: new THREE.Color(sky), sun: new THREE.Color(sun),
}));

export function createDay(scene, sun, ambient) {
  // Returns how dark it is, from 0 to 1.
  return function set(progress) {
    const next = KEYS.findIndex((key) => key.at >= progress);
    const b = KEYS[Math.max(1, next === -1 ? KEYS.length - 1 : next)];
    const a = KEYS[KEYS.indexOf(b) - 1];
    const t = THREE.MathUtils.clamp((progress - a.at) / (b.at - a.at), 0, 1);
    const mix = (key) => a[key] + (b[key] - a[key]) * t;

    scene.background.copy(a.sky).lerp(b.sky, t);
    scene.fog.color.copy(scene.background);
    sun.color.copy(a.sun).lerp(b.sun, t);
    sun.intensity = mix("strength");
    ambient.intensity = mix("ambient");

    // Rises on one side and sets on the other, never low enough to lose the shadows.
    const angle = Math.PI * (0.18 + 0.7 * progress);
    sun.position.set(Math.cos(angle) * 48, 18 + Math.sin(angle) * 36, -22);
    return mix("night");
  };
}
