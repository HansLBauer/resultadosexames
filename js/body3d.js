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
  controls.target.set(0, 0.88, 0);
  camera.position.set(0, 0.98, 3.05);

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

  // pele: material translúcido com realce de contorno (efeito "vidro")
  const skinMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xe7c2a4) }, uOp: { value: skinOpacity } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOp; varying vec3 vN; varying vec3 vV;
      void main(){ vec3 n = normalize(vN); vec3 v = normalize(vV); float f = 1.0 - abs(dot(n, v)); float rim = pow(f, 2.2);
        float l = 0.62 + 0.38 * max(dot(n, normalize(vec3(0.3, 0.8, 0.6))), 0.0);
        vec3 c = uColor * l + vec3(0.25, 0.32, 0.4) * rim;
        gl_FragColor = vec4(c, clamp(uOp * (0.35 + 2.2 * rim), 0.0, 0.92)); }`,
    transparent: true, depthWrite: false,
  });

  // ---------------------------------------------------------------- geometria
  const lerp = (a, b, t) => a + (b - a) * t;
  // interpola uma tabela [[t, v], ...] (suave)
  function tab(table, t) {
    if (t <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      if (t <= table[i][0]) {
        const [t0, v0] = table[i - 1]; const [t1, v1] = table[i];
        const k = (t - t0) / (t1 - t0); const s = k * k * (3 - 2 * k);
        return lerp(v0, v1, s);
      }
    }
    return table[table.length - 1][1];
  }
  // esfera deformada por uma função (forma orgânica)
  function blob(f, ws = 30, hs = 20) {
    const g = new THREE.SphereGeometry(1, ws, hs);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const r = f(p.getX(i), p.getY(i), p.getZ(i));
      p.setXYZ(i, r[0], r[1], r[2]);
    }
    g.computeVertexNormals();
    return g;
  }
  // tubo com raio variável ao longo de uma curva (transporte paralelo, extremidades fechadas)
  function tubeV(points, rFn, { sides = 12, seg = 0, ell = 1, closed = false, caps = true } = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed, 'centripetal');
    const n = seg || Math.max(12, Math.round(curve.getLength() * 200));
    const pts = curve.getSpacedPoints(n);
    const tans = pts.map((_, i) => curve.getTangentAt(i / n).normalize());
    let nor = new THREE.Vector3(0, 0, 1);
    if (Math.abs(tans[0].dot(nor)) > 0.9) nor.set(1, 0, 0);
    nor = nor.sub(tans[0].clone().multiplyScalar(nor.dot(tans[0]))).normalize();
    const pos = []; const idx = [];
    for (let i = 0; i <= n; i++) {
      if (i > 0) { // transporte paralelo
        const ax = new THREE.Vector3().crossVectors(tans[i - 1], tans[i]);
        const l = ax.length();
        if (l > 1e-6) nor.applyAxisAngle(ax.normalize(), Math.asin(Math.min(1, l)));
      }
      const bin = new THREE.Vector3().crossVectors(tans[i], nor).normalize();
      const r = rFn(i / n);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const v = pts[i].clone().addScaledVector(nor, Math.cos(a) * r).addScaledVector(bin, Math.sin(a) * r * ell);
        pos.push(v.x, v.y, v.z);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) {
      const a = i * sides + j; const b = i * sides + ((j + 1) % sides); const c = a + sides; const d = b + sides;
      idx.push(a, c, b, b, c, d);
    }
    if (!closed && caps) { // tampas ('start' | 'end' | true)
      const c0 = pos.length / 3; pos.push(pts[0].x, pts[0].y, pts[0].z);
      const c1 = pos.length / 3; pos.push(pts[n].x, pts[n].y, pts[n].z);
      for (let j = 0; j < sides; j++) {
        if (caps !== 'end') idx.push(c0, j, (j + 1) % sides);
        if (caps !== 'start') idx.push(c1, n * sides + ((j + 1) % sides), n * sides + j);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // sólido de revolução a partir de uma esfera (topologia contínua, normais suaves):
  // levels = [{y, rx, rz, x, z}] definem a parede lateral; as extremidades viram cúpulas
  // (domeBot > 0 = base côncava, como a face diafragmática do pulmão).
  function rings(levels, { sides = 32, seg = 40, shape = null, capTop = 0, capBot = 0, cap = 0.16 } = {}) {
    const L = levels.map((l) => ({ x: 0, z: 0, ...l }));
    const key = (k, t) => tab(L.map((l, i) => [i / (L.length - 1), l[k]]), t);
    const g = new THREE.SphereGeometry(1, sides, seg + 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
      const rho = Math.hypot(x, z);
      const c = rho > 1e-9 ? x / rho : 1; const sn = rho > 1e-9 ? z / rho : 0;
      const sp = Math.acos(Math.max(-1, Math.min(1, -y))) / Math.PI; // 0 = polo inferior, 1 = superior
      let u; let q = 1; let Y;
      if (sp < cap) { u = 0; q = sp / cap; Y = L[0].y + capBot * (1 - q * q); }
      else if (sp > 1 - cap) { u = 1; q = (1 - sp) / cap; Y = L[L.length - 1].y + capTop * (1 - q * q); }
      else { u = (sp - cap) / (1 - 2 * cap); Y = key('y', u); }
      const m = shape ? shape(c, sn, u) : 1;
      p.setXYZ(i, key('x', u) + c * key('rx', u) * m * q, Y, key('z', u) + sn * key('rz', u) * m * q);
    }
    g.computeVertexNormals();
    return g;
  }
  const G = (geo, pos, scale, rot) => ({ geo, pos: pos && V(...pos), scale, rot });

  // ---------------------------------------------------------------- pele
  function buildShell() {
    const g = new THREE.Group();
    const bmi = patient.weight / Math.pow(patient.height / 100, 2);
    const wf = Math.max(0.86, Math.min(1.5, 0.86 + (bmi - 20) * 0.03));
    const ab = Math.pow(wf, 1.35); // abdome cresce mais
    const lf = Math.sqrt(wf);
    const fem = patient.sex === 'F';
    const parts = [];
    const add = (geo, pos, scale, rot) => parts.push({ geo, pos: pos && V(...pos), scale, rot });
    // cabeça: crânio + face com mandíbula mais estreita
    add(blob((x, y, z) => {
      const jaw = y < 0 ? 1 + 0.32 * y : 1;
      const face = z > 0 ? 1.06 : 0.98;
      return [x * jaw * (1 - 0.05 * Math.max(0, z)), y, z * face * (y < -0.4 ? 0.9 : 1)];
    }), [0, 1.585, 0.008], [0.081, 0.118, 0.1]);
    add(blob((x, y, z) => [x * (0.6 + 0.4 * Math.max(0, -z)), y, z * 0.35]), [0, 1.575, 0.105], [0.012, 0.022, 0.03]); // nariz
    for (const s of [-1, 1]) add(blob((x, y, z) => [x * 0.35, y, z]), [s * 0.083, 1.585, -0.005], [0.012, 0.028, 0.018]); // orelhas
    // tronco + pescoço
    const sh = fem ? 0.165 : 0.185;
    const T = fem
      ? [{ y: 0.79, rx: 0.05, rz: 0.05, z: 0.0 }, { y: 0.83, rx: 0.12, rz: 0.085, z: -0.008 }, { y: 0.88, rx: 0.165, rz: 0.1, z: -0.01 }, { y: 0.95, rx: 0.165, rz: 0.098 * ab, z: 0 }, { y: 1.02, rx: 0.13 * ab, rz: 0.088 * ab, z: 0.005 },
        { y: 1.1, rx: 0.118 * ab, rz: 0.085 * ab, z: 0.005 }, { y: 1.2, rx: 0.135 * wf, rz: 0.095 * wf, z: 0.0 }, { y: 1.3, rx: 0.145 * wf, rz: 0.1 * wf, z: 0.0 },
        { y: 1.37, rx: sh, rz: 0.085, z: -0.01 }, { y: 1.41, rx: 0.1, rz: 0.06, z: -0.012 }, { y: 1.44, rx: 0.048, rz: 0.048, z: -0.005 }, { y: 1.5, rx: 0.042, rz: 0.045, z: 0.0 }]
      : [{ y: 0.79, rx: 0.05, rz: 0.05, z: 0.0 }, { y: 0.83, rx: 0.115, rz: 0.085, z: -0.008 }, { y: 0.88, rx: 0.152, rz: 0.1, z: -0.01 }, { y: 0.95, rx: 0.152, rz: 0.1 * ab, z: 0 }, { y: 1.02, rx: 0.142 * ab, rz: 0.098 * ab, z: 0.008 },
        { y: 1.1, rx: 0.138 * ab, rz: 0.1 * ab, z: 0.008 }, { y: 1.2, rx: 0.15 * wf, rz: 0.11 * wf, z: 0.005 }, { y: 1.3, rx: 0.163 * wf, rz: 0.115 * wf, z: 0.0 },
        { y: 1.37, rx: sh, rz: 0.095, z: -0.01 }, { y: 1.415, rx: 0.11, rz: 0.065, z: -0.012 }, { y: 1.445, rx: 0.055, rz: 0.055, z: -0.005 }, { y: 1.5, rx: 0.048, rz: 0.05, z: 0.0 }];
    add(rings(T, { sides: 40, seg: 60, capBot: -0.008, capTop: 0.0, shape: (c, s) => (s < 0 ? 0.96 : 1) }));
    if (fem) for (const s of [-1, 1]) add(blob((x, y, z) => [x, y - 0.18 * z * z - 0.1 * Math.max(0, -y) * z, z > 0 ? z : z * 0.3]), [s * 0.072, 1.255, 0.07 * wf], [0.062 * lf, 0.058 * lf, 0.055 * wf]);
    else add(blob((x, y, z) => [x, y, z]), [0, 0.79, 0.055], [0.03, 0.032, 0.03]); // escroto
    // membros superiores
    for (const s of [-1, 1]) {
      add(blob((x, y, z) => [x, y, z]), [s * (sh - 0.004), 1.358, -0.006], [0.05 * lf, 0.048, 0.052 * lf]); // ombro/deltoide
      add(tubeV([[s * (sh + 0.01), 1.37, -0.005], [s * (sh + 0.03), 1.24, -0.012], [s * (sh + 0.042), 1.105, -0.018], [s * (sh + 0.052), 0.98, 0.0], [s * (sh + 0.06), 0.81, 0.025]],
        (t) => tab([[0, 0.05], [0.18, 0.045], [0.46, 0.034], [0.6, 0.037], [0.85, 0.027], [1, 0.022]], t) * lf, { sides: 18, seg: 50, caps: false }));
      add(blob((x, y, z) => [x * (1 - 0.3 * Math.max(0, -y)), y, z * (1 - 0.25 * Math.max(0, -y))]), [s * (sh + 0.061), 0.765, 0.026], [0.018, 0.07, 0.04]); // mão
      // membros inferiores
      const hx = fem ? 0.092 : 0.085;
      add(tubeV([[s * hx * 0.75, 0.985, 0.0], [s * hx, 0.88, 0.003], [s * (hx + 0.004), 0.7, 0.008], [s * 0.085, 0.47, 0.008], [s * 0.083, 0.28, -0.012], [s * 0.082, 0.06, -0.01]],
        (t) => tab([[0, 0.05], [0.1, 0.084], [0.2, 0.078], [0.5, 0.054], [0.56, 0.047], [0.65, 0.05], [0.73, 0.052], [0.91, 0.032], [1, 0.03]], t) * wf, { sides: 20, seg: 70, caps: 'end' }));
      add(blob((x, y, z) => [x * (z > 0 ? 1 : 0.85), y * (z > 0.2 ? 1 - 0.5 * (z - 0.2) : 1), z]), [s * 0.083, 0.035, 0.035], [0.038, 0.035, 0.115]); // pé
    }
    g.add(new THREE.Mesh(mergeParts(parts), skinMat));
    return g;
  }

  // ------------------------------------------------------------------ órgãos
  const tube = (points, r) => tubeV(points, () => r, { sides: 10 });

  function organDefs() {
    const fem = patient.sex === 'F';
    const d = [];
    const o = (id, parts) => d.push({ id, parts });
    const S = [-1, 1];
    const sh = () => (fem ? 0.165 : 0.185);

    // cérebro: hemisférios com fissura longitudinal, base achatada, cerebelo e tronco
    const cer = blob((x, y, z) => {
      let yy = y < -0.4 ? -0.4 + (y + 0.4) * 0.6 : y;
      yy -= 0.07 * Math.exp(-(x * x) / 0.004) * Math.max(0, y); // fissura longitudinal
      const temporal = y < 0 && z > -0.3 && z < 0.5 ? 1 + 0.08 * Math.min(1, -y * 2) : 1;
      const occ = z < 0 && y < 0.1 ? 1 - 0.12 * Math.max(0, -y) : 1; // espaço do cerebelo
      return [x * temporal, yy, z * (z > 0 ? 1 : 1.05) * occ];
    }, 48, 32);
    o('cerebro', [G(cer, [0, 1.61, 0.004], [0.069, 0.064, 0.088]),
      G(blob((x, y, z) => [x, y * (1 - 0.2 * Math.exp(-(x * x) / 0.02)), z]), [0, 1.563, -0.05], [0.05, 0.026, 0.034], [-0.25, 0, 0]),
      G(tubeV([[0, 1.575, -0.012], [0, 1.53, -0.022], [0, 1.49, -0.028]], (t) => lerp(0.013, 0.008, t)))]);

    // tireoide: lobos piriformes + istmo
    const lobe = blob((x, y, z) => { const w = 1 - 0.35 * Math.max(0, y); return [x * w, y, z * w]; });
    o('tireoide', [...S.map((s) => G(lobe, [s * 0.017, 1.408, 0.036], [0.011, 0.024, 0.012], [0, 0, s * 0.18])),
      G(tubeV([[-0.014, 1.396, 0.044], [0, 1.394, 0.05], [0.014, 1.396, 0.044]], () => 0.006, { ell: 0.6 }))]);

    // pulmões (cúpula diafragmática côncava, face medial achatada, incisura cardíaca à esquerda) + traqueia/brônquios
    const lung = (s) => blob((x, y, z) => {
      const rho2 = Math.min(1, x * x + z * z);
      const k = y > 0 ? 1 - 0.68 * Math.pow(y, 1.8) : 1 + 0.12 * Math.min(1, -y * 1.5); // ápice afilado, base larga
      const med = Math.max(0, -x * s);
      let mx = 1 - 0.38 * med * med; // face mediastinal
      if (s > 0 && y < 0.2) mx *= 1 - 0.5 * med * Math.max(0, z) * Math.min(1, (0.2 - y) * 1.6); // incisura cardíaca
      let yy = y;
      if (y < 0) yy = y + 0.6 * (1 - rho2) * Math.pow(-y, 2.5); // cúpula diafragmática (base côncava)
      yy -= 0.18 * Math.max(0, -z) * Math.max(0, -y); // recesso costofrênico posterior mais baixo
      return [x * k * mx, yy, z * k * (z < 0 ? 1.05 : 0.95)];
    }, 40, 32);
    o('pulmoes', [G(lung(-1), [-0.085, 1.27, -0.008], [0.07, 0.15, 0.09]), G(lung(1), [0.085, 1.262, -0.008], [0.066, 0.152, 0.088]),
      G(tubeV([[0, 1.45, 0.022], [0, 1.37, 0.015], [0, 1.3, 0.0]], () => 0.0085, { sides: 12 })),
      ...S.map((s) => G(tubeV([[0, 1.3, 0.0], [s * 0.025, 1.28, -0.008], [s * 0.05, 1.25, -0.012]], (t) => lerp(0.007, 0.005, t))))]);

    // coração: cone com ápice para baixo/esquerda/frente + tronco pulmonar
    const heart = blob((x, y, z) => {
      const k = y < 0 ? 1 - 0.42 * Math.pow(-y, 1.4) : 1 - 0.08 * y;
      const front = z > 0 ? 0.92 : 1; // face esternocostal mais plana
      return [x * k, y, z * k * front];
    }, 40, 28);
    o('coracao', [G(heart, [0.018, 1.195, 0.03], [0.05, 0.066, 0.046], [-0.45, 0.25, 0.95]),
      G(blob((x, y, z) => [x, y, z]), [-0.022, 1.225, 0.01], [0.022, 0.026, 0.024]), // átrio direito
      G(tubeV([[0.012, 1.225, 0.05], [0.016, 1.265, 0.04], [0.012, 1.285, 0.02]], () => 0.009))]);

    // vasos: aorta (arco + descendente + bifurcação), carótidas, subclávias, veias cavas
    const aorta = tubeV([[0.004, 1.215, 0.035], [0.0, 1.27, 0.035], [0.01, 1.305, 0.015], [0.022, 1.3, -0.025], [0.022, 1.25, -0.05], [0.016, 1.12, -0.058], [0.01, 1.0, -0.055], [0.004, 0.945, -0.042]],
      (t) => lerp(0.0125, 0.0085, t), { sides: 14 });
    o('vasos', [G(aorta),
      ...S.map((s) => G(tubeV([[0.004, 0.948, -0.042], [s * 0.03, 0.91, -0.03], [s * 0.058, 0.865, -0.005], [s * 0.07, 0.84, 0.01]], (t) => lerp(0.0068, 0.0058, t)))),
      ...S.map((s) => G(tubeV([[s * 0.008 + 0.004, 1.302, 0.018], [s * 0.022, 1.36, 0.02], [s * 0.026, 1.45, 0.022], [s * 0.03, 1.52, 0.02]], () => 0.0042))),
      ...S.map((s) => G(tubeV([[s * 0.012 + 0.006, 1.302, 0.008], [s * 0.06, 1.335, 0.0], [s * 0.12, 1.36, -0.004], [s * 0.17, 1.35, -0.006]], () => 0.0042))),
      G(tubeV([[-0.022, 0.948, -0.035], [-0.024, 1.05, -0.04], [-0.026, 1.15, -0.03], [-0.022, 1.2, 0.005]], () => 0.0085)), // cava inferior
      G(tubeV([[-0.022, 1.235, 0.012], [-0.024, 1.3, 0.016], [-0.03, 1.33, 0.02]], () => 0.0075)), // cava superior
      ...S.map((s) => G(tubeV([[s * 0.026 - 0.004, 1.33, 0.02], [s * 0.034, 1.42, 0.022], [s * 0.04, 1.5, 0.012]], () => 0.0045)))]);

    if (fem) {
      const br = blob((x, y, z) => [x, y - 0.16 * z * z, z > 0 ? z : z * 0.25]);
      o('mamas', S.map((s) => G(br, [s * 0.075, 1.25, 0.075], [0.052, 0.047, 0.036], [0, s * 0.25, 0])));
    }

    // fígado: cunha – lobo direito espesso, lobo esquerdo fino, face diafragmática em cúpula
    const liver = blob((x, y, z) => {
      const u = (x + 1) / 2; // 0 = direita do paciente, 1 = esquerda
      const th = 1 - 0.72 * Math.pow(u, 0.9);
      let yy = y > 0 ? y * th : y * th * 0.55;
      yy += 0.32 * u - 0.1; // face inferior sobe para a esquerda
      const zz = z * (1 - 0.35 * u) * (y < 0 && z > 0 ? 0.85 : 1);
      return [x * (1 + 0.08 * (1 - u) * Math.max(0, -y)), yy, zz];
    }, 48, 32);
    o('figado', [G(liver, [-0.03, 1.09, 0.012], [0.12, 0.08, 0.09], [0, 0.05, 0.06])]);
    o('vesicula', [G(blob((x, y, z) => { const w = 1 - 0.45 * Math.max(0, y); return [x * w, y, z * w]; }), [-0.05, 1.035, 0.066], [0.014, 0.03, 0.014], [0.7, 0, 0.25]),
      G(tubeV([[-0.045, 1.06, 0.05], [-0.03, 1.065, 0.035], [-0.03, 1.05, 0.02]], () => 0.0025))]);

    // estômago em "J": fundo, corpo, antro e piloro + esôfago
    o('estomago', [G(tubeV([[0.06, 1.17, -0.012], [0.085, 1.135, 0.008], [0.088, 1.09, 0.025], [0.07, 1.05, 0.045], [0.04, 1.033, 0.058], [0.008, 1.04, 0.058], [-0.016, 1.055, 0.045]],
      (t) => tab([[0, 0.026], [0.12, 0.042], [0.35, 0.04], [0.6, 0.032], [0.8, 0.022], [1, 0.011]], t), { sides: 22 })),
    G(tubeV([[0.002, 1.42, -0.03], [0.006, 1.3, -0.04], [0.018, 1.2, -0.03], [0.045, 1.16, -0.015]], () => 0.0055))]);

    // pâncreas: cabeça na alça duodenal, corpo e cauda até o baço (achatado)
    o('pancreas', [G(tubeV([[-0.035, 1.012, 0.012], [-0.01, 1.022, -0.004], [0.03, 1.04, -0.02], [0.07, 1.06, -0.032], [0.1, 1.078, -0.042]],
      (t) => tab([[0, 0.02], [0.2, 0.014], [0.6, 0.012], [1, 0.008]], t), { ell: 0.55, sides: 16 }))]);

    // baço: crescente
    o('baco', [G(blob((x, y, z) => [x * (1 - 0.3 * Math.max(0, -x)) + 0.35 * (y * y), y, z]), [0.118, 1.095, -0.048], [0.024, 0.056, 0.036], [0.2, -0.5, -0.3])]);

    // rins em feijão com hilo medial + ureteres; adrenais triangulares
    const kid = (s) => blob((x, y, z) => {
      const med = Math.max(0, -x * s);
      const hilum = 0.42 * Math.exp(-(y * y) / 0.12) * Math.exp(-(z * z) / 0.5) * med;
      return [x + s * hilum, y, z];
    }, 36, 28);
    o('rins', [...S.map((s) => G(kid(s), [s * 0.07, s < 0 ? 0.998 : 1.014, -0.066], [0.027, 0.053, 0.022], [0, s * -0.35, s * -0.16])),
      ...S.map((s) => G(tubeV([[s * 0.052, 0.995, -0.055], [s * 0.05, 0.94, -0.05], [s * 0.05, 0.89, -0.025], [s * 0.04, 0.862, 0.015], [s * 0.018, 0.852, 0.035]], () => 0.0026)))]);
    const adr = blob((x, y, z) => { const w = 1 - 0.75 * Math.max(0, y); return [x * w, y, z * 0.7]; });
    o('adrenais', S.map((s) => G(adr, [s * 0.062, s < 0 ? 1.06 : 1.075, -0.062], [0.016, 0.016, 0.008], [0, 0, s * 0.3])));

    // intestinos: cólon com haustrações (ceco → reto), duodeno e delgado enovelado
    const colon = tubeV([[-0.085, 0.895, 0.03], [-0.098, 0.94, 0.03], [-0.1, 0.99, 0.03], [-0.092, 1.03, 0.04], [-0.06, 1.012, 0.072], [0.0, 0.995, 0.08], [0.06, 1.01, 0.07],
      [0.098, 1.055, 0.03], [0.11, 1.0, 0.008], [0.105, 0.93, 0.015], [0.085, 0.885, 0.04], [0.04, 0.87, 0.05], [0.012, 0.865, 0.005], [0.0, 0.85, -0.04], [0.0, 0.8, -0.042]],
    (t) => tab([[0, 0.024], [0.12, 0.02], [0.75, 0.016], [0.9, 0.012], [1, 0.015]], t) * (t < 0.88 ? 1 + 0.16 * Math.max(0, Math.sin(t * Math.PI * 2 * 34)) : 1), { sides: 16 });
    const si = [];
    const rows = 7;
    for (let r = 0; r < rows; r++) {
      const y = 0.985 - r * 0.016; const dir = r % 2 ? -1 : 1;
      for (let k = 0; k <= 6; k++) {
        const u = k / 6; const x = dir * lerp(-0.058, 0.058, u);
        si.push([x, y + 0.006 * Math.sin(u * Math.PI * 3 + r), 0.04 + 0.018 * Math.sin(u * Math.PI * 2 + r * 1.3)]);
      }
    }
    o('intestino', [G(colon), G(tubeV(si, () => 0.0095, { sides: 9, seg: 300 })),
      G(tubeV([[-0.016, 1.055, 0.045], [-0.045, 1.05, 0.028], [-0.052, 1.015, 0.01], [-0.04, 0.985, 0.005], [-0.005, 0.99, -0.005], [0.022, 1.005, -0.01]], () => 0.0105))]);

    o('bexiga', [G(blob((x, y, z) => [x, y > 0.3 ? 0.3 + (y - 0.3) * 0.6 : y, z * (y < -0.3 ? 0.9 : 1)]), [0, 0.86, 0.045], [0.036, 0.032, 0.032])]);
    if (fem) {
      const ut = blob((x, y, z) => { const w = 0.55 + 0.45 * Math.pow((y + 1) / 2, 0.7); return [x * w, y, z * w * 0.75]; });
      o('utero', [G(ut, [0, 0.89, 0.018], [0.03, 0.04, 0.026], [0.6, 0, 0]), G(tubeV([[0, 0.86, 0.0], [0, 0.835, -0.012], [0, 0.805, -0.02]], (t) => lerp(0.009, 0.007, t)))]);
      const ov = blob((x, y, z) => [x, y * 0.95, z]);
      o('ovarios', [...S.map((s) => G(ov, [s * 0.056, 0.892, 0.006], [0.015, 0.009, 0.008], [0, s * 0.4, 0])),
        ...S.map((s) => G(tubeV([[s * 0.026, 0.915, 0.03], [s * 0.045, 0.922, 0.028], [s * 0.066, 0.91, 0.016], [s * 0.066, 0.897, 0.004], [s * 0.058, 0.902, 0.0]], (t) => lerp(0.0026, 0.0045, t))))]);
    } else {
      const pr = blob((x, y, z) => { const w = 0.6 + 0.4 * (y + 1) / 2; return [x * w, y, z * w * 0.85]; });
      o('prostata', [G(pr, [0, 0.822, 0.026], [0.021, 0.017, 0.018]),
        ...S.map((s) => G(tubeV([[s * 0.006, 0.835, 0.012], [s * 0.022, 0.845, 0.005], [s * 0.03, 0.855, 0.012]], () => 0.005)))]);
      o('testiculos', [...S.map((s) => G(blob((x, y, z) => [x, y, z]), [s * 0.015, 0.775, 0.06], [0.0135, 0.021, 0.0145], [0.25, 0, 0])),
        ...S.map((s) => G(tubeV([[s * 0.022, 0.79, 0.052], [s * 0.024, 0.775, 0.05], [s * 0.021, 0.758, 0.054]], () => 0.004)))]);
    }

    // coluna: corpos vertebrais com curvaturas fisiológicas + processos espinhosos + sacro
    const vert = [];
    const vb = new THREE.CylinderGeometry(1, 1, 1, 16);
    const sp = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 24; i++) { // C1 (i=0) .. L5 (i=23)
      const cerv = i < 7; const lomb = i >= 19;
      const y = cerv ? 1.475 - i * 0.0135 : lomb ? 1.03 - (i - 19) * 0.03 : 1.38 - (i - 7) * 0.0285;
      const z = cerv ? -0.03 + 0.008 * Math.sin((i / 6) * Math.PI) : lomb ? -0.07 + 0.012 * Math.sin(((i - 19) / 4) * Math.PI) : -0.072 - 0.018 * Math.sin(((i - 7) / 11) * Math.PI);
      const r = cerv ? 0.011 : lomb ? 0.021 : lerp(0.013, 0.018, (i - 7) / 11);
      const h = cerv ? 0.009 : lomb ? 0.022 : 0.019;
      vert.push(G(vb, [0, y, z], [r, h, r * 0.8]));
      vert.push(G(sp, [0, y - h * 0.3, z - r * 0.8 - 0.008], [0.005, h * 0.6, 0.017], [cerv ? 0 : -0.45, 0, 0]));
    }
    vert.push(G(blob((x, y, z) => { const w = 0.5 + 0.5 * (y + 1) / 2; return [x * w, y, z * 0.45 - 0.25 * y * y]; }), [0, 0.92, -0.06], [0.045, 0.055, 0.025], [-0.45, 0, 0]));
    o('coluna', vert);

    // ossos: costelas, esterno-clavículas, escápulas, pelve, fêmur, tíbia/fíbula, úmero, rádio/ulna
    const bones = [];
    for (let i = 0; i < 12; i++) {
      const y0 = 1.375 - i * 0.026;
      const W = tab([[0, 0.055], [2, 0.1], [5, 0.128], [8, 0.13], [11, 0.115]].map(([a, b]) => [a / 11, b]), i / 11);
      const D = tab([[0, 0.05], [3, 0.085], [7, 0.098], [11, 0.09]].map(([a, b]) => [a / 11, b]), i / 11);
      const end = i < 7 ? 1.25 : i < 10 ? 1.05 : 0.45; // costelas flutuantes terminam lateralmente
      for (const s of S) {
        const pts = [];
        for (let k = 0; k <= 10; k++) {
          const ph = -Math.PI / 2 + 0.2 + (k / 10) * (end + Math.PI / 2 - 0.2);
          pts.push([s * (0.02 + W * Math.cos(ph)), y0 - 0.075 * (k / 10) * (0.6 + 0.4 * k / 10), -0.01 + D * Math.sin(ph) - (ph < 0 ? 0.0 : 0.0)]);
        }
        bones.push(G(tubeV(pts, () => 0.0042, { sides: 8, ell: 0.5 })));
      }
    }
    for (const s of S) {
      bones.push(G(tubeV([[s * 0.018, 1.392, 0.068], [s * 0.07, 1.4, 0.06], [s * 0.13, 1.405, 0.03], [s * (sh() - 0.01), 1.41, -0.004]], () => 0.0055))); // clavícula
      bones.push(G(blob((x, y, z) => { const w = 1 - 0.55 * Math.max(0, -y); return [x * w, y, z * 0.18]; }), [s * 0.1, 1.31, -0.095], [0.06, 0.075, 0.06], [0, s * 0.35, 0])); // escápula
      // pelve: asa ilíaca em concha + ramos púbicos + ísquio
      bones.push(G(blob((x, y, z) => [x, y, z * 0.22 - 0.35 * x * x]), [s * 0.085, 0.94, -0.012], [0.062, 0.055, 0.05], [0.15, s * 0.75, s * -0.2]));
      bones.push(G(tubeV([[s * 0.07, 0.9, 0.012], [s * 0.065, 0.865, 0.03], [s * 0.04, 0.85, 0.045], [s * 0.008, 0.848, 0.048]], () => 0.007)));
      bones.push(G(tubeV([[s * 0.072, 0.88, -0.01], [s * 0.065, 0.845, -0.012], [s * 0.04, 0.835, 0.02], [s * 0.015, 0.842, 0.04]], () => 0.007)));
      // fêmur: cabeça, colo, trocânter, diáfise e côndilos
      bones.push(G(blob((x, y, z) => [x, y, z]), [s * 0.07, 0.878, 0.004], [0.02, 0.02, 0.02]));
      bones.push(G(tubeV([[s * 0.072, 0.876, 0.004], [s * 0.095, 0.862, 0.0], [s * 0.106, 0.85, -0.004]], () => 0.011)));
      bones.push(G(tubeV([[s * 0.108, 0.86, -0.004], [s * 0.102, 0.75, 0.006], [s * 0.093, 0.6, 0.01], [s * 0.088, 0.5, 0.004]], (t) => tab([[0, 0.017], [0.15, 0.013], [0.8, 0.012], [1, 0.022]], t), { sides: 12 })));
      bones.push(G(blob((x, y, z) => [x, y, z * 0.5]), [s * 0.086, 0.47, 0.038], [0.017, 0.02, 0.012])); // patela
      bones.push(G(tubeV([[s * 0.087, 0.465, 0.004], [s * 0.086, 0.3, -0.004], [s * 0.084, 0.09, -0.012]], (t) => tab([[0, 0.021], [0.15, 0.014], [0.75, 0.011], [1, 0.015]], t), { sides: 12 })));
      bones.push(G(tubeV([[s * 0.104, 0.45, -0.008], [s * 0.103, 0.28, -0.012], [s * 0.1, 0.08, -0.016]], () => 0.0055)));
      // membro superior
      bones.push(G(blob((x, y, z) => [x, y, z]), [s * (sh() - 0.008), 1.36, -0.006], [0.021, 0.022, 0.021]));
      bones.push(G(tubeV([[s * (sh() - 0.004), 1.36, -0.006], [s * (sh() + 0.025), 1.22, -0.014], [s * (sh() + 0.04), 1.1, -0.02]], (t) => tab([[0, 0.013], [0.2, 0.0095], [0.85, 0.009], [1, 0.015]], t))));
      bones.push(G(tubeV([[s * (sh() + 0.034), 1.095, -0.012], [s * (sh() + 0.046), 0.98, 0.006], [s * (sh() + 0.05), 0.865, 0.03]], () => 0.0065)));
      bones.push(G(tubeV([[s * (sh() + 0.05), 1.1, -0.024], [s * (sh() + 0.062), 0.98, -0.002], [s * (sh() + 0.064), 0.865, 0.018]], () => 0.0058)));
    }
    o('ossos', bones);

    // sangue / medula: esterno, ilíacos (crista), diáfises femorais (medula)
    o('sangue', [G(tubeV([[0, 1.388, 0.07], [0, 1.3, 0.09], [0, 1.2, 0.098], [0, 1.172, 0.094]], (t) => tab([[0, 0.02], [0.2, 0.013], [0.9, 0.012], [1, 0.006]], t), { ell: 0.35, sides: 12 })),
      ...S.map((s) => G(tubeV([[s * 0.102, 0.78, 0.007], [s * 0.093, 0.6, 0.01]], () => 0.006))),
      ...S.map((s) => G(tubeV([[s * 0.04, 0.985, -0.03], [s * 0.09, 0.995, -0.02], [s * 0.13, 0.975, 0.0]], () => 0.005)))]);

    // músculos: quadríceps, isquiotibiais, panturrilhas, bíceps
    const spindle = blob((x, y, z) => { const w = 0.35 + 0.65 * Math.sin(((y + 1) / 2) * Math.PI); return [x * w, y, z * w]; });
    o('musculos', S.flatMap((s) => [G(spindle, [s * 0.09, 0.69, 0.03], [0.05, 0.17, 0.042], [0, 0, s * 0.05]),
      G(spindle, [s * 0.088, 0.67, -0.035], [0.042, 0.15, 0.03]), G(spindle, [s * 0.086, 0.32, -0.038], [0.035, 0.11, 0.03]),
      G(spindle, [s * (sh() + 0.032), 1.22, 0.012], [0.024, 0.075, 0.022], [0, 0, s * 0.12])]));

    // articulações: ombros, cotovelos, quadris, joelhos, tornozelos
    const jt = blob((x, y, z) => [x, y * 0.85, z]);
    o('articulacoes', S.flatMap((s) => [G(jt, [s * (sh() - 0.006), 1.37, -0.004], [0.028, 0.026, 0.028]), G(jt, [s * (sh() + 0.04), 1.098, -0.016], [0.022, 0.02, 0.022]),
      G(jt, [s * 0.072, 0.88, 0.004], [0.028, 0.028, 0.028]), G(jt, [s * 0.087, 0.47, 0.008], [0.032, 0.03, 0.032]), G(jt, [s * 0.084, 0.085, -0.01], [0.022, 0.018, 0.022])]));

    // sistema imune: linfonodos (cervicais, axilares, mediastinais, mesentéricos, inguinais) + timo
    const ln = blob((x, y, z) => [x, y * 0.7, z]);
    const nodes = [];
    for (const [x, y, z, n] of [[-0.035, 1.44, 0.01, 3], [0.035, 1.44, 0.01, 3], [-0.13, 1.32, -0.01, 3], [0.13, 1.32, -0.01, 3], [-0.07, 0.84, 0.05, 3], [0.07, 0.84, 0.05, 3], [0, 0.98, 0.02, 4]]) {
      for (let k = 0; k < n; k++) nodes.push(G(ln, [x + Math.cos(k * 2.1) * 0.01, y + Math.sin(k * 2.1) * 0.012, z + (k % 2) * 0.006], [0.0065, 0.0065, 0.0065]));
    }
    nodes.push(G(blob((x, y, z) => [x * (1 - 0.3 * y), y, z * 0.5]), [0, 1.32, 0.055], [0.022, 0.03, 0.012]));
    o('imune', nodes);

    // vasos dos membros inferiores: femoral, poplítea, tibiais e safena magna
    o('vasos_mmii', S.flatMap((s) => [
      G(tubeV([[s * 0.07, 0.84, 0.012], [s * 0.078, 0.74, 0.035], [s * 0.084, 0.6, 0.02], [s * 0.088, 0.5, -0.025], [s * 0.088, 0.42, -0.035], [s * 0.084, 0.25, -0.02], [s * 0.08, 0.08, 0.0]], (t) => lerp(0.0055, 0.0035, t))),
      G(tubeV([[s * 0.062, 0.84, 0.03], [s * 0.065, 0.7, 0.05], [s * 0.065, 0.5, 0.025], [s * 0.068, 0.3, 0.015], [s * 0.074, 0.08, 0.03]], () => 0.0032))]));
    return d;
  }

  // funde as peças (já transformadas) numa única geometria: 1 chamada de desenho por órgão
  function mergeParts(parts) {
    const pos = []; const nor = []; const idx = []; let off = 0;
    const mtx = new THREE.Matrix4(); const q = new THREE.Quaternion(); const nm = new THREE.Matrix3();
    const v = new THREE.Vector3();
    for (const p of parts) {
      q.setFromEuler(new THREE.Euler(...(p.rot || [0, 0, 0])));
      mtx.compose(p.pos || V(0, 0, 0), q, new THREE.Vector3(...(p.scale || [1, 1, 1])));
      nm.getNormalMatrix(mtx);
      const P = p.geo.attributes.position; const N = p.geo.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(mtx); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
      }
      if (p.geo.index) for (const k of p.geo.index.array) idx.push(k + off);
      else for (let i = 0; i < P.count; i++) idx.push(i + off);
      off += P.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }

  function buildOrgans() {
    const g = new THREE.Group();
    for (const k of Object.keys(organMeshes)) delete organMeshes[k];
    pickables = [];
    for (const def of organDefs()) {
      const mat = new THREE.MeshStandardMaterial({ color: NEUTRAL.clone(), roughness: 0.5, metalness: 0.05, transparent: true, opacity: 0.4, emissive: 0x000000 });
      const geo = mergeParts(def.parts);
      // centraliza para o pulso de destaque escalar em torno do próprio órgão
      geo.computeBoundingBox();
      const c = geo.boundingBox.getCenter(new THREE.Vector3());
      geo.translate(-c.x, -c.y, -c.z);
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(c);
      m.userData.organ = def.id;
      m.renderOrder = 2;
      g.add(m); organMeshes[def.id] = [m]; pickables.push(m);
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

  function flyTo(dir, dist = 3.05, target = V(0, 0.88, 0)) {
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
    setSkin(op) { skinOpacity = op; skinMat.uniforms.uOp.value = op; shell.visible = op > 0.005; },
    setExplore(v) { explore = v; controls.enabled = !v; el.style.cursor = v ? 'crosshair' : 'grab'; },
    view(name) {
      const c = controls.target.clone();
      const d = camera.position.distanceTo(c);
      const dirs = { front: V(0, 0.05, 1), back: V(0, 0.05, -1), left: V(-1, 0.05, 0), right: V(1, 0.05, 0), top: V(0, 1, 0.001), bottom: V(0, -1, 0.001) };
      if (name === 'reset') return flyTo(V(0, 0.03, 1), 3.05, V(0, 0.88, 0));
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
