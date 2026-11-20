/* Kernvault P-01: 3D viewer (three.js r160).
   BUILD    : the v4.1 airframe as printed (GLB exported from the CAD parts).
   PRESSURE : the CFD surface (v4.1, alpha 4, 14 m/s) coloured by Cp.
   FLOW     : the same surface, dimmed, with streamlines from the converged solution, animated along their length.
   Data files hold aircraft axes (x aft, y right, z up, metres); the scene uses x forward, y up, z right, origin at the CG. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const host = document.getElementById("viewer");
if (host) boot();

function boot() {
  const CG = [0.329, -0.0281, 0.002];
  const status = host.querySelector(".status");
  const gate = host.querySelector(".gate");
  const legend = host.querySelector(".legend");
  const fallback = host.querySelector(".fallback");
  const buttons = Array.from(document.querySelectorAll("[data-mode]"));
  const saveData = navigator.connection && navigator.connection.saveData;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer, scene, camera, controls, build, cpMesh, flow, flowMat, started = false, visible = false, mode = "build";
  let clock = new THREE.Clock();

  function say(t) { if (status) status.textContent = t || ""; }

  function start() {
    if (started) return;
    started = true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (e) { say("3D view unavailable on this device"); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute("aria-label", "Interactive 3D view of the aircraft");
    host.insertBefore(renderer.domElement, host.firstChild);
    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x20242b, 1.6));
    const key = new THREE.DirectionalLight(0xfff1e0, 1.4);
    key.position.set(1.2, 2.4, 1.0);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd2ff, 1.1);
    rim.position.set(-2.0, 0.8, -1.6);
    scene.add(rim);
    camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
    camera.position.set(1.3, 0.85, 1.2);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-0.02, 0, -0.05);
    controls.enableDamping = true;
    controls.minDistance = 0.45;
    controls.maxDistance = 5;
    controls.autoRotate = !reduce;
    controls.autoRotateSpeed = 0.6;
    controls.enabled = false;
    resize();
    new ResizeObserver(resize).observe(host);
    loadBuild();
    loop();
  }

  function resize() {
    if (!renderer) return;
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function loop() {
    requestAnimationFrame(loop);
    if (!visible) return;
    const t = clock.getElapsedTime();
    if (flowMat) flowMat.uniforms.uTime.value = t;
    controls.update();
    renderer.render(scene, camera);
  }

  // Binary data, with a base64 twin for hosts that won't serve .bin/.glb (the private preview).
  async function getBuffer(url) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.arrayBuffer();
    } catch (e) { /* fall through */ }
    const r2 = await fetch(url + ".b64.json");
    if (!r2.ok) throw new Error("missing " + url);
    const bin = atob((await r2.json()).data);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }

  async function loadBuild() {
    say("Loading airframe…");
    try {
      const buf = await getBuffer(host.dataset.glb);
      new GLTFLoader().parse(buf, "", (g) => {
        build = g.scene;
        build.traverse((o) => { if (o.isMesh && o.material) o.material.side = THREE.FrontSide; });
        scene.add(build);
        if (fallback) fallback.style.opacity = "0";
        setTimeout(() => { if (fallback) fallback.hidden = true; }, 600);
        say("");
        apply();
      }, () => say("Couldn't load the airframe"));
    } catch (e) { say("Couldn't load the airframe"); }
  }

  // aircraft axes -> scene axes
  function toScene(x, y, z) { return [-(x - CG[0]), z - CG[2], y - CG[1]]; }

  const CP_STOPS = [[0, 0x2b4f8f], [0.23, 0x4f86c6], [0.615, 0xe6e8eb], [0.81, 0xe2747c], [1, 0xb3202c]];
  function ramp(stops, v) {
    v = Math.min(1, Math.max(0, v));
    for (let i = 1; i < stops.length; i++) {
      if (v <= stops[i][0]) {
        const a = new THREE.Color(stops[i - 1][1]), b = new THREE.Color(stops[i][1]);
        return a.lerp(b, (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
      }
    }
    return new THREE.Color(stops[stops.length - 1][1]);
  }

  async function loadCp() {
    if (cpMesh) return;
    say("Loading CFD surface…");
    const [meta, buf] = await Promise.all([
      fetch(host.dataset.cp + ".json").then((r) => r.json()),
      getBuffer(host.dataset.cp + ".bin")
    ]);
    const L = meta.layout, nv = meta.vertices;
    const idx = new Uint32Array(buf, L.index[0], L.index[1] / 4);
    const qp = new Uint16Array(buf, L.position[0], nv * 3);
    const qn = new Int8Array(buf, L.normal[0], nv * 3);
    const qc = new Uint8Array(buf, L.cp[0], nv);
    const lo = meta.bboxMin, hi = meta.bboxMax;
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = lo[0] + qp[3 * i] / 65535 * (hi[0] - lo[0]);
      const y = lo[1] + qp[3 * i + 1] / 65535 * (hi[1] - lo[1]);
      const z = lo[2] + qp[3 * i + 2] / 65535 * (hi[2] - lo[2]);
      const p = toScene(x, y, z);
      pos[3 * i] = p[0]; pos[3 * i + 1] = p[1]; pos[3 * i + 2] = p[2];
      nrm[3 * i] = -qn[3 * i] / 127; nrm[3 * i + 1] = qn[3 * i + 2] / 127; nrm[3 * i + 2] = qn[3 * i + 1] / 127;
      const c = ramp(CP_STOPS, qc[i] / 255);
      c.convertSRGBToLinear();
      col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const cpMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    cpMat.toneMapped = false;
    cpMesh = new THREE.Mesh(g, cpMat);
    scene.add(cpMesh);
    say("");
  }

  async function loadFlow() {
    if (flow) return;
    say("Loading streamlines…");
    const [meta, buf] = await Promise.all([
      fetch(host.dataset.flow + ".json").then((r) => r.json()),
      getBuffer(host.dataset.flow + ".bin")
    ]);
    const n = meta.points, lo = meta.bboxMin, hi = meta.bboxMax;
    const qp = new Uint16Array(buf, meta.layout.position[0], n * 3);
    const qs = new Uint8Array(buf, meta.layout.speed[0], n);
    const pos = new Float32Array(n * 3), arc = new Float32Array(n), spd = new Float32Array(n);
    const index = [];
    meta.lines.forEach(([s, m]) => {
      for (let j = 0; j < m; j++) {
        const i = s + j;
        const x = lo[0] + qp[3 * i] / 65535 * (hi[0] - lo[0]);
        const y = lo[1] + qp[3 * i + 1] / 65535 * (hi[1] - lo[1]);
        const z = lo[2] + qp[3 * i + 2] / 65535 * (hi[2] - lo[2]);
        const p = toScene(x, y, z);
        pos[3 * i] = p[0]; pos[3 * i + 1] = p[1]; pos[3 * i + 2] = p[2];
        arc[i] = j / m;
        spd[i] = meta.speedMin + qs[i] / 255 * (meta.speedMax - meta.speedMin);
        if (j) index.push(i - 1, i);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("arc", new THREE.BufferAttribute(arc, 1));
    g.setAttribute("spd", new THREE.BufferAttribute(spd, 1));
    g.setIndex(index);
    flowMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uRate: { value: reduce ? 0.0 : 0.22 } },
      vertexShader: `attribute float arc; attribute float spd; varying float vArc; varying float vSpd;
        void main(){ vArc = arc; vSpd = spd; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform float uRate; varying float vArc; varying float vSpd;
        vec3 ramp(float v){
          vec3 a=vec3(0.24,0.44,0.82), b=vec3(0.31,0.53,0.78), c=vec3(0.81,0.84,0.89), d=vec3(0.89,0.72,0.49), e=vec3(0.88,0.25,0.30);
          if(v<0.3) return mix(a,b,v/0.3); if(v<0.5) return mix(b,c,(v-0.3)/0.2); if(v<0.7) return mix(c,d,(v-0.5)/0.2); return mix(d,e,(v-0.7)/0.3); }
        void main(){
          float dev = abs(vSpd-14.0)/5.0;
          float pulse = pow(fract(vArc*7.0 - uTime*uRate*7.0), 6.0);
          float a = clamp((0.05 + 0.9*dev) * (0.35 + 2.0*pulse), 0.0, 1.0);
          float fade = smoothstep(0.0, 0.04, vArc) * (1.0 - smoothstep(0.85, 1.0, vArc));
          gl_FragColor = vec4(ramp(clamp((vSpd-9.0)/10.0,0.0,1.0)), a*fade);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    flow = new THREE.LineSegments(g, flowMat);
    scene.add(flow);
    say("");
  }

  async function apply() {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    if (!started) return;
    try {
      if (mode !== "build") await loadCp();
      if (mode === "flow") await loadFlow();
    } catch (e) { say("Couldn't load the CFD data"); return; }
    if (build) build.visible = mode === "build";
    if (cpMesh) {
      cpMesh.visible = mode !== "build";
      cpMesh.material.color.setScalar(mode === "flow" ? 0.35 : 1.0);
    }
    if (flow) flow.visible = mode === "flow";
    if (legend) legend.hidden = mode !== "pressure";
  }

  buttons.forEach((b) => b.addEventListener("click", () => { mode = b.dataset.mode; start(); apply(); }));
  if (gate) gate.addEventListener("click", () => {
    start();
    controls.enabled = !controls.enabled;
    controls.autoRotate = !controls.enabled && !reduce;
    gate.textContent = controls.enabled ? "Done" : "Explore in 3D";
    host.style.touchAction = controls.enabled ? "none" : "pan-y";
  });

  const io = new IntersectionObserver((es) => {
    es.forEach((e) => {
      visible = e.isIntersecting;
      if (visible && !saveData) start();
      if (!visible && controls && controls.enabled) {
        controls.enabled = false; controls.autoRotate = !reduce;
        if (gate) gate.textContent = "Explore in 3D";
        host.style.touchAction = "pan-y";
      }
    });
  }, { rootMargin: "200px 0px" });
  io.observe(host);
}
