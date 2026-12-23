/**
 * The landing page's hero: a laurel wreath in WebGL (three.js). Its leaves fly in from all sides
 * and settle into the wreath, then it turns gently and leans toward the pointer.
 * Drawn only while the hero is on screen; one still frame for "reduce motion".
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const CORAL = new Color("#FF6845");
const GOLD = new Color("#D8BE8A");

interface Leaf {
  target: Matrix4;
  from: { pos: Vector3; quat: Quaternion; scale: number };
  to: { pos: Vector3; quat: Quaternion; scale: number };
  delay: number;
}

/** A leaf with some thickness, its stem end at the origin, pointing up +Y. */
function leafGeometry() {
  const s = new Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.44, 0.42, 0, 1);
  s.quadraticCurveTo(-0.44, 0.42, 0, 0);
  const g = new ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3, curveSegments: 14 });
  g.translate(0, 0, -0.03);
  // A slight fold along the midrib, so light catches each half differently.
  const pos = g.attributes.position as BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + Math.abs(pos.getX(i)) * 0.35);
  g.computeVertexNormals();
  return g;
}

/** Where every leaf ends up: two branches rising from the bottom, as on the Laurels mark. */
function wreathLayout(radius: number, wide = 1.3) {
  const leaves: { pos: Vector3; quat: Quaternion; scale: number; order: number }[] = [];
  const stems: Vector3[][] = [];
  const perBranch = 13;
  for (const side of [-1, 1]) {
    const stem: Vector3[] = [];
    // From just off the bottom up to about two o'clock (or ten o'clock).
    const start = -Math.PI / 2 + side * 0.12;
    const end = side < 0 ? (Math.PI * 7) / 9 : Math.PI / 9 + 0.12;
    const sweep = side < 0 ? -(start - end + 2 * Math.PI) % (2 * Math.PI) : end - start;
    for (let i = 0; i <= 24; i++) {
      const a = start + (sweep * i) / 24;
      stem.push(new Vector3(Math.cos(a) * radius * wide, Math.sin(a) * radius, 0));
    }
    stems.push(stem);
    for (let i = 0; i < perBranch; i++) {
      const t = (i + 0.6) / (perBranch + 0.4);
      const a = start + sweep * t;
      const on = new Vector3(Math.cos(a) * radius * wide, Math.sin(a) * radius, 0);
      // The direction the branch grows, and outward from the centre (on an ellipse).
      const along = new Vector3(-Math.sin(a) * wide, Math.cos(a), 0).normalize().multiplyScalar(Math.sign(sweep));
      const out = new Vector3(Math.cos(a) / wide, Math.sin(a), 0).normalize();
      const size = MathUtils.lerp(0.62, 0.36, t);
      for (const pair of [1, -1]) {
        const dir = along.clone().multiplyScalar(Math.cos(0.62)).addScaledVector(out, pair * Math.sin(0.62)).normalize();
        const quat = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
        // Leaves tip a little toward and away from the viewer, for depth.
        quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), pair * 0.5 + (i % 2 ? 0.2 : -0.2)));
        leaves.push({ pos: on.clone().addScaledVector(out, pair * 0.04), quat, scale: size * (pair > 0 ? 1 : 0.9), order: t });
      }
    }
    // One leaf at the tip, along the branch.
    const a = start + sweep;
    const tip = new Vector3(Math.cos(a) * radius * wide, Math.sin(a) * radius, 0);
    const along = new Vector3(-Math.sin(a) * wide, Math.cos(a), 0).normalize().multiplyScalar(Math.sign(sweep));
    leaves.push({ pos: tip, quat: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along), scale: 0.4, order: 1 });
  }
  return { leaves, stems };
}

/** A repeatable random number in [0, 1), so the scatter looks the same on every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function startWreath(canvas: HTMLCanvasElement, opts: { still: boolean }): (() => void) | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  scene.add(new HemisphereLight(0xdfe5f0, 0x121c36, 0.6));
  const key = new DirectionalLight(0xfff1e0, 1.6);
  key.position.set(3, 4, 6);
  scene.add(key);
  const rim = new PointLight(CORAL, 40, 12, 2);
  rim.position.set(0, -2.6, 1.6);
  scene.add(rim);
  const back = new DirectionalLight(0x8fa6ff, 1.2);
  back.position.set(-4, 2, -5);
  scene.add(back);

  const wreath = new Group();
  scene.add(wreath);
  const R = 2.15;
  const layout = wreathLayout(R);

  const leafMaterial = new MeshPhysicalMaterial({ color: GOLD, metalness: 0.92, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.75 });
  const mesh = new InstancedMesh(leafGeometry(), leafMaterial, layout.leaves.length);
  wreath.add(mesh);

  const stemMaterial = new MeshStandardMaterial({ color: GOLD, metalness: 0.9, roughness: 0.35 });
  const stems = layout.stems.map((points) => {
    const m = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 48, 0.028, 6), stemMaterial);
    m.scale.setScalar(0.0001);
    wreath.add(m);
    return m;
  });

  // The coral dot where the branches meet, as on the logo.
  const berry = new Mesh(new SphereGeometry(0.16, 32, 16), new MeshStandardMaterial({ color: CORAL, emissive: CORAL, emissiveIntensity: 0.9, roughness: 0.35 }));
  berry.position.set(0, -R - 0.08, 0.1);
  berry.scale.setScalar(0.0001);
  wreath.add(berry);

  const rand = seeded(42);
  const leaves: Leaf[] = layout.leaves.map((l) => {
    const dir = new Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 1.4 - 0.4).normalize();
    const from = {
      pos: l.pos.clone().addScaledVector(dir, 5 + rand() * 6),
      quat: new Quaternion().setFromAxisAngle(new Vector3(rand(), rand(), rand()).normalize(), rand() * Math.PI * 4),
      scale: l.scale * 0.3,
    };
    return { target: new Matrix4(), from, to: { pos: l.pos, quat: l.quat, scale: l.scale }, delay: 0.15 + l.order * 1.1 + rand() * 0.25 };
  });

  // Dust drifting up through the light.
  const DUST = 260;
  const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (rand() * 2 - 1) * 7;
    dustPos[i * 3 + 1] = (rand() * 2 - 1) * 4.5;
    dustPos[i * 3 + 2] = (rand() * 2 - 1) * 3;
  }
  const dustGeo = new BufferGeometry();
  dustGeo.setAttribute("position", new BufferAttribute(dustPos, 3));
  const dust = new Points(dustGeo, new PointsMaterial({ color: 0xffb59f, size: 0.028, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }));
  scene.add(dust);

  const tmp = { pos: new Vector3(), quat: new Quaternion(), scale: new Vector3(), m: new Matrix4() };
  const ease = (t: number) => 1 - Math.pow(1 - t, 4);

  function placeLeaves(time: number) {
    leaves.forEach((l, i) => {
      const k = ease(MathUtils.clamp((time - l.delay) / 1.5, 0, 1));
      tmp.pos.lerpVectors(l.from.pos, l.to.pos, k);
      tmp.quat.slerpQuaternions(l.from.quat, l.to.quat, k);
      tmp.scale.setScalar(MathUtils.lerp(l.from.scale, l.to.scale, k));
      mesh.setMatrixAt(i, tmp.m.compose(tmp.pos, tmp.quat, tmp.scale));
    });
    mesh.instanceMatrix.needsUpdate = true;
    const grow = ease(MathUtils.clamp((time - 0.1) / 1.6, 0, 1));
    stems.forEach((s) => s.scale.setScalar(Math.max(grow, 0.0001)));
    berry.scale.setScalar(Math.max(ease(MathUtils.clamp((time - 1.4) / 0.8, 0, 1)), 0.0001));
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole wreath in view on narrow screens.
    camera.position.z = w / h < 1.2 ? (11 * 1.2) / Math.max(w / h, 0.45) : 11;
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e: PointerEvent) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };

  if (opts.still) {
    placeLeaves(99);
    renderer.render(scene, camera);
    return () => (ro.disconnect(), renderer.dispose());
  }

  window.addEventListener("pointermove", onMove, { passive: true });
  let visible = true;
  // Drawn only while at least a fifth of the hero shows, so the cards below get the whole GPU.
  const io = new IntersectionObserver(
    ([e]) => {
      visible = (e?.intersectionRatio ?? 0) >= 0.2;
      if (visible) frame();
    },
    { threshold: [0, 0.2] },
  );
  io.observe(canvas);

  const t0 = performance.now();
  let raf = 0;
  function frame() {
    cancelAnimationFrame(raf);
    if (!visible || document.hidden) return;
    const time = (performance.now() - t0) / 1000;
    placeLeaves(time);
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    // Scrolling down the hero turns the wreath and lifts it away.
    const scroll = MathUtils.clamp(window.scrollY / window.innerHeight, 0, 1.2);
    wreath.rotation.y = Math.sin(time * 0.35) * 0.22 + pointer.x * 0.35 + scroll * 0.9;
    wreath.rotation.x = pointer.y * 0.22 + scroll * 0.35;
    wreath.rotation.z = Math.sin(time * 0.2) * 0.03;
    wreath.position.y = Math.sin(time * 0.8) * 0.05 + scroll * 1.2;
    rim.intensity = 36 + Math.sin(time * 1.3) * 6;
    const p = dustGeo.attributes.position as BufferAttribute;
    for (let i = 0; i < DUST; i++) {
      let y = p.getY(i) + 0.0025 + (i % 5) * 0.0004;
      if (y > 4.5) y = -4.5;
      p.setY(i, y);
    }
    p.needsUpdate = true;
    dust.rotation.y = time * 0.02;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  const onVisibility = () => !document.hidden && frame();
  document.addEventListener("visibilitychange", onVisibility);
  frame();

  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("visibilitychange", onVisibility);
    renderer.dispose();
  };
}
