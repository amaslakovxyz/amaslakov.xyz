// Background GPU scene: Three.js WebGPURenderer (auto WebGL2 fallback), TSL node materials,
// GPU compute particles, bloom + film grain. The page is fully usable without it:
// any failure removes the canvas. Decisions (on/off/static, budgets) live in fx-core.js.

const PRESETS = {
  //        orb amp, speed, intensity dark/light, bloom dark/light, orb kind
  hero: { amp: 0.28, speed: 1.0, intensity: [1.0, 0.8], bloom: [0.8, 0.25], orb: 'solid' },
  ambient: { amp: 0, speed: 0.5, intensity: [0.45, 0.35], bloom: [0.5, 0.15], orb: null },
  void: { amp: 0.6, speed: 0.3, intensity: [0.8, 0.7], bloom: [0.8, 0.2], orb: 'wire' },
};
const PALETTE = {
  hero: ['--c-violet', '--c-blue', '--c-cyan'],
  ambient: ['--c-violet', '--c-blue', '--c-cyan'],
  void: ['--c-red', '--c-pink', '--c-violet'],
};
const CAM_Z = 9;

const canvas = document.getElementById('fx');
if (canvas) start(canvas);

async function start(canvas) {
  try {
    const mq = (q) => window.matchMedia(q).matches;
    const query = new URLSearchParams(location.search).get('fx');
    const gpu = 'gpu' in navigator;
    const mode = window.FXCore.fxMode({
      preset: document.body.dataset.fx,
      reducedMotion: mq('(prefers-reduced-motion: reduce)'),
      saveData: !!(navigator.connection && navigator.connection.saveData),
      gpu,
      webgl2: gpu || !!document.createElement('canvas').getContext('webgl2'),
      query,
    });
    if (mode === 'off') { canvas.remove(); return; }

    const preset = PRESETS[document.body.dataset.fx] ? document.body.dataset.fx : 'ambient';
    const P = PRESETS[preset];
    const animated = mode !== 'static';
    const coarse = mq('(pointer: coarse)');

    // Heavy work (≈1.3 MB of modules) starts after `load` and on idle, so it never competes
    // with first paint or LCP. The home hero holds its LCP in a ≈0.9 s rise animation; wait it out.
    if (document.readyState !== 'complete') {
      await new Promise((r) => window.addEventListener('load', r, { once: true }));
    }
    if (document.querySelector('.anim')) await new Promise((r) => setTimeout(r, 1200));
    await new Promise((r) => (window.requestIdleCallback || setTimeout)(r, { timeout: 1000 }));
    const [THREE, TSL, { bloom }, { film }] = await Promise.all([
      import('three/webgpu'),
      import('three/tsl'),
      import('three/addons/tsl/display/BloomNode.js'),
      import('three/addons/tsl/display/FilmNode.js'),
    ]);
    const {
      Fn, uniform, instancedArray, instanceIndex, hash, mx_noise_float, mx_noise_vec3,
      positionLocal, normalLocal, normalView, positionViewDirection, time, vec3, float,
      mix, pow, abs, dot, sin, cos, acos, smoothstep, length, shapeCircle, pass, PI2,
    } = TSL;

    // --- theme ---------------------------------------------------------------
    const isDark = () => document.documentElement.dataset.theme !== 'light';
    const cssColor = (name) => new THREE.Color(
      getComputedStyle(document.documentElement).getPropertyValue(name).trim());

    // --- renderer, scene, camera --------------------------------------------
    // Size from the canvas box, not innerHeight: on mobile the two differ while the URL bar shows.
    const boxW = () => canvas.clientWidth || innerWidth;
    const boxH = () => canvas.clientHeight || innerHeight;
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: query === 'webgl' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset === 'hero' ? 1.5 : 1));
    renderer.setSize(boxW(), boxH(), false);
    await renderer.init();
    if (query === 'webgl') console.info('fx: webgl backend', !!renderer.backend.isWebGLBackend);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, boxW() / boxH(), 0.1, 100);
    camera.position.set(0, 0, CAM_Z);
    camera.lookAt(0, 0, 0);

    // --- uniforms ------------------------------------------------------------
    const uColA = uniform(new THREE.Color());
    const uColB = uniform(new THREE.Color());
    const uColC = uniform(new THREE.Color());
    const uIntensity = uniform(1);
    const uScroll = uniform(0);
    const uPulse = uniform(0);
    const uSpeed = uniform(P.speed);
    const uAmp = uniform(P.amp);
    const uPointer = uniform(new THREE.Vector3(0, 0, 100));
    const uPointerOn = uniform(0);
    const uSize = uniform(0.022);
    const uGain = uniform(1); // particle brightness: additive blending in dark mode stacks up
    const uAlpha = uniform(0.9); // particle opacity
    const uOrbAlpha = uniform(1);
    const grain = uniform(0.12);
    let baseIntensity = 1;

    // Division-safe direction: a zero vector must not turn a particle into NaN forever.
    const dirOf = (v) => v.div(length(v).add(1e-4));

    // --- orb (hero, void) ------------------------------------------------------
    let orb = null;
    if (P.orb) {
      const m = new THREE.MeshBasicNodeMaterial();
      const n = mx_noise_float(positionLocal.mul(1.2).add(vec3(0, time.mul(0.25).mul(uSpeed), 0)));
      m.positionNode = positionLocal.add(normalLocal.mul(
        n.mul(uAmp).mul(float(1).add(uPulse.mul(1.5)).add(uScroll.mul(1.2)))));
      const fres = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), 2);
      const bands = sin(n.mul(6).add(fres.mul(8)).add(time.mul(0.6))).mul(0.5).add(0.5);
      m.colorNode = mix(uColA, uColB, bands).mul(0.35)
        .add(uColC.mul(pow(fres, 3)).mul(2.2)).mul(uIntensity);
      m.opacityNode = float(1).sub(uScroll.mul(0.85)).mul(uOrbAlpha);
      m.transparent = true;
      m.wireframe = P.orb === 'wire';
      orb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 48), m);
      scene.add(orb);
    }

    // --- particles: GPU compute -----------------------------------------------
    const N = window.FXCore.particleCount(preset, coarse);
    const positions = instancedArray(N, 'vec3');
    const velocities = instancedArray(N, 'vec3');
    const homeRadius = () => mix(float(2.2), float(7.0), pow(hash(instanceIndex), 0.6));

    const computeInit = Fn(() => {
      const theta = hash(instanceIndex.add(1)).mul(PI2);
      const phi = acos(hash(instanceIndex.add(2)).mul(2).sub(1));
      positions.element(instanceIndex).assign(
        vec3(sin(phi).mul(cos(theta)), cos(phi).mul(0.55), sin(phi).mul(sin(theta))).mul(homeRadius()));
      velocities.element(instanceIndex).assign(vec3(0));
    })().compute(N);

    const flowK = preset === 'hero' ? float(0.0035).add(uScroll.mul(0.004)) : float(0.0035);
    const computeUpdate = Fn(() => {
      const pos = positions.element(instanceIndex);
      const vel = velocities.element(instanceIndex);
      const p = pos.toVar();
      const flow = mx_noise_vec3(p.mul(0.25).add(time.mul(0.04))).mul(flowK).mul(uSpeed);
      const swirl = dirOf(vec3(p.z.negate(), 0, p.x)).mul(0.0022).mul(uSpeed);
      const spring = dirOf(p).mul(homeRadius().sub(length(p))).mul(0.0009);
      const d = p.sub(uPointer);
      const repel = dirOf(d).mul(float(1).sub(smoothstep(0, 1.6, length(d)))).mul(0.012).mul(uPointerOn);
      const pulse = dirOf(p).mul(uPulse).mul(0.06).mul(hash(instanceIndex.add(5)));
      const v = vel.mul(0.955).add(flow).add(swirl).add(spring).add(repel).add(pulse).toVar();
      vel.assign(v);
      pos.assign(p.add(v));
    })().compute(N);

    const pm = new THREE.SpriteNodeMaterial();
    pm.positionNode = positions.toAttribute();
    pm.scaleNode = uSize.mul(hash(instanceIndex.add(7)).mul(0.8).add(0.4));
    pm.colorNode = mix(uColA, uColC, hash(instanceIndex.add(3))).mul(uIntensity).mul(uGain);
    pm.opacityNode = shapeCircle().mul(uAlpha);
    pm.transparent = true;
    pm.depthWrite = false;
    const sprite = new THREE.Sprite(pm);
    sprite.count = N;
    sprite.frustumCulled = false;
    scene.add(sprite);

    // --- post: bloom + film grain ----------------------------------------------
    const pipeline = new THREE.RenderPipeline(renderer);
    const color = pass(scene, camera).getTextureNode('output');
    const bloomPass = bloom(color, 1, 0.4, 0.15);
    pipeline.outputNode = film(color.add(bloomPass), grain);

    function applyTheme() {
      const dark = isDark();
      const [a, b, c] = PALETTE[preset];
      uColA.value.copy(cssColor(a));
      uColB.value.copy(cssColor(b));
      uColC.value.copy(cssColor(c));
      scene.background = cssColor('--bg');
      baseIntensity = P.intensity[dark ? 0 : 1];
      bloomPass.strength.value = P.bloom[dark ? 0 : 1];
      // A light background sits far above a dark-mode threshold and would bloom as a whole.
      bloomPass.threshold.value = dark ? 0.3 : 0.95;
      grain.value = dark ? 0.12 : 0.06;
      pm.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      // Dark: additive glow, so dim each sprite. Light: normal blending, so thin the field out.
      uGain.value = dark ? 0.18 : 1;
      uAlpha.value = dark ? 0.9 : 0.35;
      uOrbAlpha.value = dark ? 1 : 0.75;
      pm.needsUpdate = true;
    }

    // --- camera, orb placement, input state -----------------------------------
    const ndc = { x: 0, y: 0 }; // raw pointer
    const sm = { x: 0, y: 0 }; // smoothed pointer
    const par = { x: 0, y: 0 }; // camera parallax
    let scroll = 0;
    const ray = new THREE.Vector3();

    function place() {
      const wide = camera.aspect > 1.1;
      if (orb) {
        if (wide) { orb.position.set(2.9, 0.6, 0); orb.scale.setScalar(1); }
        else { orb.position.set(0, 1.2, 0); orb.scale.setScalar(0.8); }
        orb.position.y += scroll * 2.5;
      }
      uIntensity.value = baseIntensity * (orb && !wide ? 0.7 : 1);
      const angle = preset === 'hero' ? 0 : scroll * 0.6;
      camera.position.set(Math.sin(angle) * CAM_Z + par.x, par.y, Math.cos(angle) * CAM_Z);
      camera.lookAt(0, 0, 0);
    }

    function onScroll() {
      const y = window.scrollY;
      scroll = preset === 'hero'
        ? Math.min(1, Math.max(0, y / (innerHeight * 0.9)))
        : y / Math.max(1, document.documentElement.scrollHeight - innerHeight);
      uScroll.value = scroll;
    }

    // A still scene (reduced motion, or a slow GPU) renders only on resize and theme change.
    let still = !animated;
    function renderStill() { place(); pipeline.render(); }

    function onResize() {
      camera.aspect = boxW() / boxH();
      camera.updateProjectionMatrix();
      renderer.setSize(boxW(), boxH(), false);
      if (still) renderStill();
    }

    applyTheme();
    renderer.compute(computeInit);
    // Reduced motion: let the field settle a little, then keep one still frame.
    for (let i = 0; i < (animated ? 1 : 60); i++) renderer.compute(computeUpdate);
    // The first render builds every node graph. It runs here, inside the try, so a build
    // error disables the scene. In the animation loop the same error would repeat each frame.
    renderStill();
    canvas.classList.add('on');

    window.addEventListener('resize', onResize);
    new MutationObserver(() => { applyTheme(); if (still) renderStill(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (!animated) return;

    window.addEventListener('pointermove', (e) => {
      ndc.x = (e.clientX / innerWidth) * 2 - 1;
      ndc.y = -(e.clientY / innerHeight) * 2 + 1;
      if (!coarse) uPointerOn.value = 1;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { uPointerOn.value = 0; });
    if (P.orb) {
      // `click`, not `pointerdown`: a touch pan must not fire a shockwave.
      window.addEventListener('click', (e) => {
        if (!e.target.closest('a,button,input,textarea')) uPulse.value = 1;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // --- loop + one-shot quality guard -----------------------------------------
    // If the median frame of frames 30–120 is slower than ≈36 fps, stop the loop and keep
    // a still frame: on a slow GPU that is the only cut that removes most of the load.
    let frameNo = 0;
    let last = 0;
    const deltas = [];
    function frame() {
      const now = performance.now();
      if (last && frameNo >= 30 && frameNo < 120) deltas.push(now - last);
      last = now;
      if (++frameNo === 120) {
        deltas.sort((a, b) => a - b);
        if (deltas[deltas.length >> 1] > 28) {
          still = true;
          renderer.setAnimationLoop(null);
          return;
        }
      }

      sm.x += (ndc.x - sm.x) * 0.08;
      sm.y += (ndc.y - sm.y) * 0.08;
      par.x += (ndc.x * 0.6 - par.x) * 0.05;
      par.y += (ndc.y * 0.4 - par.y) * 0.05;
      uPulse.value *= 0.93;
      place();
      if (orb) orb.rotation.y += 0.002 * P.speed;

      // Pointer ray hits the z = 0 plane: particles and pointer share world space.
      ray.set(sm.x, sm.y, 0.5).unproject(camera).sub(camera.position).normalize();
      const t = -camera.position.z / ray.z;
      uPointer.value.copy(camera.position).addScaledVector(ray, t);

      renderer.compute(computeUpdate);
      pipeline.render();
    }
    renderer.setAnimationLoop(frame);
    document.addEventListener('visibilitychange', () => {
      // Pause timing too, so the guard never measures a hidden tab.
      last = 0;
      if (!still) renderer.setAnimationLoop(document.hidden ? null : frame);
    });
  } catch (err) {
    // Nothing above starts the loop or adds listeners before the last fallible step.
    console.warn('fx: disabled', err);
    canvas.remove();
  }
}
