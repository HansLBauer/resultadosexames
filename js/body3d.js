// =============================================================================
// Boneco 3D procedural (Three.js) com órgãos selecionáveis.
// Coordenadas em metros: pés em y=0, paciente olhando para +z.
// O lado DIREITO do paciente fica em x negativo (como numa imagem de frente).
// =============================================================================
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { ORGANS } from './refs.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SPH = new THREE.SphereGeometry(1, 28, 18);
const NEUTRAL = new THREE.Color('#cdbfb2');

export function createBody(container, cb = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.35;
  controls.maxDistance = 6;
  controls.target.set(0, 0.95, 0);
  camera.position.set(0, 1.05, 3.4);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(1.5, 3, 2.5); scene.add(dl);
  const dl2 = new THREE.DirectionalLight(0xbcd4ff, 0.9); dl2.position.set(-2, 1, -2.5); scene.add(dl2);

  // chão sutil
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48), new THREE.MeshBasicMaterial({ color: 0x8899aa, transparent: true, opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.001; scene.add(floor);

  const root = new THREE.Group(); scene.add(root);
  let shell = null; let organGroup = null;
  const organMeshes = {}; // id -> [mesh]
  let pickables = [];
  let states = {};
  let highlighted = null;
  let hovered = null;
  let patient = { sex: 'F', weight: 70, height: 165 };
  let skinOpacity = 0.17;
  let explore = false;

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe9c3a6, roughness: 0.65, metalness: 0, transparent: true, opacity: skinOpacity, depthWrite: false });
  const skinEdge = new THREE.MeshBasicMaterial({ color: 0x9fb7cc, transparent: true, opacity: 0.08, side: THREE.BackSide, depthWrite: false });

  function part(geo, mat, pos, scale = [1, 1, 1], rot = [0, 0, 0]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos); m.scale.set(...scale); m.rotation.set(...rot);
    return m;
  }
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 8, 20);

  function buildShell() {
    const g = new THREE.Group();
    const bmi = patient.weight / Math.pow(patient.height / 100, 2);
    const wf = Math.max(0.86, Math.min(1.45, 0.86 + (bmi - 20) * 0.028));
    const fem = patient.sex === 'F';
    const sh = fem ? 0.92 : 1.05; // largura de ombros
    const hip = fem ? 1.12 : 0.98;
    const add = (m) => { g.add(m); const e = m.clone(); e.material = skinEdge; e.scale.multiplyScalar(1.015); g.add(e); };
    add(part(SPH, skinMat, V(0, 1.585, 0), [0.092, 0.118, 0.105]));
    add(part(new THREE.CylinderGeometry(0.048, 0.055, 0.12, 20), skinMat, V(0, 1.45, 0)));
    add(part(cap(0.165, 0.30), skinMat, V(0, 1.19, 0), [sh * wf, 1, 0.62 * wf]));
    add(part(SPH, skinMat, V(0, 0.94, 0), [0.175 * hip * wf, 0.12, 0.115 * wf]));
    for (const s of [-1, 1]) {
      add(part(SPH, skinMat, V(s * 0.185 * sh, 1.375, 0), [0.06, 0.055, 0.06]));
      add(part(cap(0.044 * Math.sqrt(wf), 0.2), skinMat, V(s * 0.215 * sh, 1.21, 0), [1, 1, 1], [0, 0, s * 0.09]));
      add(part(cap(0.036 * Math.sqrt(wf), 0.2), skinMat, V(s * 0.245 * sh, 0.96, 0.01), [1, 1, 1], [0, 0, s * 0.05]));
      add(part(SPH, skinMat, V(s * 0.255 * sh, 0.8, 0.012), [0.03, 0.055, 0.02]));
      add(part(cap(0.075 * wf, 0.3), skinMat, V(s * 0.09 * hip, 0.66, 0)));
      add(part(cap(0.05 * Math.sqrt(wf), 0.3), skinMat, V(s * 0.09, 0.27, -0.005)));
      add(part(new THREE.BoxGeometry(0.075, 0.05, 0.2), skinMat, V(s * 0.09, 0.025, 0.04)));
    }
    return g;
  }

  // ------------------------------------------------------------------ órgãos
  function tube(points, r, closed = false) {
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed), Math.max(24, points.length * 12), r, 10, closed);
  }

  function organDefs() {
    const fem = patient.sex === 'F';
    const d = [];
    const o = (id, parts) => d.push({ id, parts });
    const e = (pos, s, rot) => ({ geo: SPH, pos: V(...pos), scale: s, rot });
    o('cerebro', [e([0, 1.605, 0.0], [0.072, 0.06, 0.087]), e([0, 1.545, -0.005], [0.012, 0.01, 0.012])]);
    o('tireoide', [e([-0.017, 1.402, 0.038], [0.011, 0.022, 0.011]), e([0.017, 1.402, 0.038], [0.011, 0.022, 0.011]), e([0, 1.394, 0.046], [0.016, 0.006, 0.006])]);
    o('pulmoes', [e([-0.08, 1.25, -0.005], [0.064, 0.125, 0.072]), e([0.08, 1.25, -0.005], [0.06, 0.12, 0.07])]);
    o('coracao', [e([0.024, 1.2, 0.04], [0.046, 0.058, 0.044], [0, 0, -0.45])]);
    o('vasos', [{ geo: tube([[0.012, 1.215, 0.03], [0.004, 1.285, 0.02], [-0.018, 1.275, -0.025], [-0.012, 1.17, -0.055], [-0.004, 1.02, -0.055], [0, 0.94, -0.04]], 0.0085) },
      { geo: tube([[0, 0.945, -0.04], [-0.035, 0.9, -0.02], [-0.065, 0.84, 0.0]], 0.006) }, { geo: tube([[0, 0.945, -0.04], [0.035, 0.9, -0.02], [0.065, 0.84, 0.0]], 0.006) },
      { geo: tube([[-0.006, 1.285, 0.01], [-0.022, 1.36, 0.02], [-0.028, 1.5, 0.015]], 0.004) }, { geo: tube([[0.006, 1.285, 0.01], [0.022, 1.36, 0.02], [0.028, 1.5, 0.015]], 0.004) }]);
    if (fem) o('mamas', [e([-0.085, 1.255, 0.082], [0.058, 0.055, 0.05]), e([0.085, 1.255, 0.082], [0.058, 0.055, 0.05])]);
    o('figado', [e([-0.055, 1.085, 0.02], [0.11, 0.055, 0.075], [0, 0, 0.22])]);
    o('vesicula', [e([-0.045, 1.04, 0.078], [0.012, 0.026, 0.012], [0.4, 0, 0])]);
    o('estomago', [e([0.065, 1.075, 0.035], [0.055, 0.04, 0.04], [0, 0, 0.5])]);
    o('pancreas', [e([0.02, 1.035, -0.01], [0.072, 0.014, 0.018], [0, 0, 0.15])]);
    o('baco', [e([0.118, 1.085, -0.035], [0.027, 0.05, 0.025], [0, 0, -0.3])]);
    o('rins', [e([-0.068, 1.01, -0.062], [0.026, 0.048, 0.024], [0, 0, -0.15]), e([0.068, 1.02, -0.062], [0.026, 0.048, 0.024], [0, 0, 0.15])]);
    o('adrenais', [e([-0.064, 1.066, -0.058], [0.016, 0.011, 0.01]), e([0.064, 1.076, -0.058], [0.016, 0.011, 0.01])]);
    // intestino delgado (serpentina) + cólon
    const si = []; for (let i = 0; i <= 60; i++) { const t = i / 60; si.push([Math.sin(t * Math.PI * 7) * 0.06, 0.995 - t * 0.1, 0.03 + Math.cos(t * Math.PI * 7) * 0.02]); }
    o('intestino', [{ geo: tube(si, 0.011) }, { geo: tube([[-0.1, 0.87, 0.03], [-0.105, 0.95, 0.03], [-0.095, 1.01, 0.04], [0, 1.02, 0.06], [0.095, 1.01, 0.04], [0.105, 0.95, 0.02], [0.095, 0.88, 0.02], [0.04, 0.86, 0.01], [0, 0.85, -0.02]], 0.019) }]);
    o('bexiga', [e([0, 0.855, 0.05], [0.034, 0.03, 0.03])]);
    if (fem) {
      o('utero', [e([0, 0.888, 0.022], [0.026, 0.036, 0.02], [0.5, 0, 0]), e([0, 0.86, 0.008], [0.011, 0.016, 0.011])]);
      o('ovarios', [e([-0.052, 0.896, 0.018], [0.013, 0.009, 0.009]), e([0.052, 0.896, 0.018], [0.013, 0.009, 0.009]),
        { geo: tube([[-0.05, 0.9, 0.02], [-0.03, 0.91, 0.022], [-0.018, 0.9, 0.022]], 0.0025) }, { geo: tube([[0.05, 0.9, 0.02], [0.03, 0.91, 0.022], [0.018, 0.9, 0.022]], 0.0025) }]);
    } else {
      o('prostata', [e([0, 0.818, 0.028], [0.02, 0.016, 0.016])]);
      o('testiculos', [e([-0.017, 0.765, 0.065], [0.016, 0.022, 0.014]), e([0.017, 0.765, 0.065], [0.016, 0.022, 0.014])]);
    }
    // coluna (vértebras)
    const vert = [];
    for (let i = 0; i < 24; i++) { const y = 0.93 + i * 0.024; const z = -0.085 - Math.sin((i / 23) * Math.PI) * 0.012; vert.push({ geo: new THREE.CylinderGeometry(0.016, 0.016, 0.017, 14), pos: V(0, y, z) }); }
    o('coluna', vert);
    // ossos: pelve, costelas, fêmures, tíbias, úmeros
    const bones = [e([-0.075, 0.93, -0.025], [0.06, 0.05, 0.018], [0, 0.6, 0.3]), e([0.075, 0.93, -0.025], [0.06, 0.05, 0.018], [0, -0.6, -0.3])];
    for (let i = 0; i < 8; i++) {
      const r = 0.105 + Math.sin((i / 7) * Math.PI) * 0.025;
      bones.push({ geo: new THREE.TorusGeometry(r, 0.0035, 6, 40, Math.PI * 1.55), pos: V(0, 1.35 - i * 0.032, -0.012), scale: [1, 0.62, 1], rot: [Math.PI / 2, 0, Math.PI * 0.725] });
    }
    for (const s of [-1, 1]) {
      bones.push({ geo: new THREE.CylinderGeometry(0.013, 0.011, 0.4, 10), pos: V(s * 0.09, 0.66, 0.0) });
      bones.push({ geo: new THREE.CylinderGeometry(0.011, 0.009, 0.37, 10), pos: V(s * 0.09, 0.27, 0.0) });
      bones.push({ geo: new THREE.CylinderGeometry(0.01, 0.009, 0.25, 10), pos: V(s * 0.215, 1.21, 0), rot: [0, 0, s * 0.09] });
    }
    o('ossos', bones);
    o('sangue', [{ geo: new THREE.BoxGeometry(0.024, 0.15, 0.012), pos: V(0, 1.255, 0.098) }, { geo: new THREE.CylinderGeometry(0.0065, 0.0065, 0.34, 8), pos: V(-0.09, 0.66, 0.02) }, { geo: new THREE.CylinderGeometry(0.0065, 0.0065, 0.34, 8), pos: V(0.09, 0.66, 0.02) }]);
    o('musculos', [e([-0.095, 0.69, 0.035], [0.05, 0.15, 0.04]), e([0.095, 0.69, 0.035], [0.05, 0.15, 0.04]), e([-0.09, 0.32, -0.035], [0.035, 0.1, 0.03]), e([0.09, 0.32, -0.035], [0.035, 0.1, 0.03])]);
    o('articulacoes', [e([-0.09, 0.47, 0.02], [0.03, 0.028, 0.03]), e([0.09, 0.47, 0.02], [0.03, 0.028, 0.03]), e([-0.2, 1.375, 0.0], [0.028, 0.028, 0.028]), e([0.2, 1.375, 0.0], [0.028, 0.028, 0.028])]);
    const ln = [];
    for (const [x, y, z] of [[-0.04, 1.43, 0.025], [0.04, 1.43, 0.025], [-0.15, 1.31, 0.0], [0.15, 1.31, 0.0], [-0.07, 0.84, 0.055], [0.07, 0.84, 0.055]]) for (let k = 0; k < 3; k++) ln.push(e([x + (k - 1) * 0.008, y + (k % 2) * 0.01, z], [0.007, 0.007, 0.007]));
    o('imune', ln);
    const legv = (s) => ({ geo: tube([[s * 0.065, 0.84, 0.02], [s * 0.08, 0.7, 0.04], [s * 0.095, 0.5, 0.0], [s * 0.1, 0.3, -0.03], [s * 0.095, 0.08, 0.0]], 0.0055) });
    o('vasos_mmii', [legv(-1), legv(1)]);
    return d;
  }

  function buildOrgans() {
    const g = new THREE.Group();
    for (const k of Object.keys(organMeshes)) delete organMeshes[k];
    pickables = [];
    for (const def of organDefs()) {
      const mat = new THREE.MeshStandardMaterial({ color: NEUTRAL.clone(), roughness: 0.5, metalness: 0.05, transparent: true, opacity: 0.4, emissive: 0x000000 });
      organMeshes[def.id] = [];
      for (const p of def.parts) {
        const m = new THREE.Mesh(p.geo, mat);
        if (p.pos) m.position.copy(p.pos);
        if (p.scale) m.scale.set(...p.scale);
        if (p.rot) m.rotation.set(...p.rot);
        m.userData.organ = def.id;
        m.renderOrder = 2;
        g.add(m); organMeshes[def.id].push(m); pickables.push(m);
      }
    }
    return g;
  }

  function rebuild() {
    if (shell) root.remove(shell);
    if (organGroup) root.remove(organGroup);
    shell = buildShell(); shell.renderOrder = 5; shell.children.forEach((c) => (c.renderOrder = 5));
    organGroup = buildOrgans();
    root.add(organGroup); root.add(shell);
    const sc = (patient.height || 165) / 170;
    root.scale.setScalar(sc);
    applyStates();
  }

  function applyStates() {
    for (const [id, meshes] of Object.entries(organMeshes)) {
      const st = states[id];
      const mat = meshes[0].material;
      const dim = highlighted && !highlighted.includes(id);
      if (st) {
        mat.color.set(st.color);
        mat.emissive.set(st.color).multiplyScalar(0.22);
        mat.opacity = dim ? 0.12 : 0.95;
      } else {
        mat.color.copy(NEUTRAL);
        mat.emissive.set(0x000000);
        mat.opacity = dim ? 0.06 : id === 'musculos' || id === 'sangue' ? 0.18 : 0.38;
      }
      mat.depthWrite = !dim && !!st;
    }
  }

  // --------------------------------------------------------- interação
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    const vis = pickables.filter((m) => m.material.opacity > 0.1);
    const hits = ray.intersectObjects(vis, false);
    // prioriza órgãos com resultado
    const withData = hits.find((h) => states[h.object.userData.organ]);
    return (withData || hits[0])?.object.userData.organ || null;
  }

  let down = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (ev) => {
    down = { x: ev.clientX, y: ev.clientY, t: performance.now() };
    if (explore || ev.pointerType === 'touch') setHover(pick(ev.clientX, ev.clientY), ev);
  });
  el.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'mouse' || explore) setHover(pick(ev.clientX, ev.clientY), ev);
  });
  el.addEventListener('pointerup', (ev) => {
    if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 7) {
      const id = pick(ev.clientX, ev.clientY);
      cb.onSelect && cb.onSelect(id);
    }
    down = null;
    if (ev.pointerType !== 'mouse' && !explore) setTimeout(() => setHover(null, ev), 2500);
  });
  el.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') setHover(null, ev); });

  function setHover(id, ev) {
    if (id === hovered && id) { cb.onHover && cb.onHover(id, ev, true); return; }
    hovered = id;
    el.style.cursor = id ? 'pointer' : explore ? 'crosshair' : 'grab';
    cb.onHover && cb.onHover(id, ev, false);
  }

  // --------------------------------------------------------- loop
  const clock = new THREE.Clock();
  function resize() {
    const w = container.clientWidth; const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  let camAnim = null;
  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    if (camAnim) {
      const k = Math.min(1, (performance.now() - camAnim.t0) / 600);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(camAnim.p0, camAnim.p1, e);
      controls.target.lerpVectors(camAnim.c0, camAnim.c1, e);
      if (k >= 1) camAnim = null;
    }
    const pulseIds = new Set([...(highlighted || []), hovered].filter(Boolean));
    for (const [id, meshes] of Object.entries(organMeshes)) {
      const on = pulseIds.has(id);
      const s = on ? 1 + Math.sin(t * 6) * 0.06 + 0.06 : 1;
      for (const m of meshes) {
        if (!m.userData.baseScale) m.userData.baseScale = m.scale.clone();
        m.scale.copy(m.userData.baseScale).multiplyScalar(s);
      }
      const mat = meshes[0].material;
      const st = states[id];
      if (on) mat.emissive.set(st ? st.color : '#ffffff').multiplyScalar(0.45 + Math.sin(t * 6) * 0.2);
      else if (st) mat.emissive.set(st.color).multiplyScalar(0.22);
      else mat.emissive.set(0x000000);
    }
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  function flyTo(dir, dist = 3.4, target = V(0, 0.95, 0)) {
    const p1 = target.clone().add(dir.clone().normalize().multiplyScalar(dist));
    camAnim = { t0: performance.now(), p0: camera.position.clone(), p1, c0: controls.target.clone(), c1: target.clone() };
  }

  function organCenter(id) {
    const ms = organMeshes[id]; if (!ms) return null;
    const box = new THREE.Box3(); ms.forEach((m) => box.expandByObject(m));
    return box.getCenter(new THREE.Vector3());
  }

  rebuild();

  return {
    setPatient(p) {
      const changed = p.sex !== patient.sex || Math.abs((p.weight || 70) - patient.weight) > 0.5 || Math.abs((p.height || 165) - patient.height) > 0.5;
      patient = { sex: p.sex || 'F', weight: p.weight || 70, height: p.height || 165 };
      if (changed) rebuild();
    },
    setStates(s) { states = s || {}; applyStates(); },
    highlight(ids) { highlighted = ids && ids.length ? ids : null; applyStates(); },
    setSkin(op) { skinOpacity = op; skinMat.opacity = op; skinEdge.opacity = op > 0.02 ? 0.08 : 0; shell.visible = op > 0.005; },
    setExplore(v) { explore = v; controls.enabled = !v; el.style.cursor = v ? 'crosshair' : 'grab'; },
    view(name) {
      const c = controls.target.clone();
      const d = camera.position.distanceTo(c);
      const dirs = { front: V(0, 0.05, 1), back: V(0, 0.05, -1), left: V(-1, 0.05, 0), right: V(1, 0.05, 0), top: V(0, 1, 0.001), bottom: V(0, -1, 0.001) };
      if (name === 'reset') return flyTo(V(0, 0.03, 1), 3.4, V(0, 0.95, 0));
      flyTo(dirs[name], d, c);
    },
    focus(id) {
      const c = organCenter(id); if (!c) return;
      c.multiplyScalar(root.scale.x);
      const dir = camera.position.clone().sub(controls.target).normalize();
      flyTo(dir, 1.1, c);
    },
    screenPos(id) {
      const c = organCenter(id); if (!c) return null;
      c.multiplyScalar(root.scale.x).project(camera);
      const r = el.getBoundingClientRect();
      return { x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
    },
    organsAvailable() { return Object.keys(organMeshes); },
    ORGANS,
  };
}
