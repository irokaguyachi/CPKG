/**
 * 위시트리 3D 장면 — 크리스마스 트리와 거기 걸린 포스트잇을 그린다.
 * src/js/pages/wishTreePage.js 가 WishTreeScene.create(THREE, canvas, options) 로 만든다.
 *
 * 모델 파일은 없고 전부 여기서 만든다. 난수 씨앗이 고정이라 누구에게나 같은 트리다.
 *
 * 장식은 소원이 모일수록 늘어난다(STAGES). 장식마다 나타날 소원 수(aShow)를 넣어 두고
 * uGrow 하나만 움직이므로, 단계가 바뀌어도 다시 만드는 것이 없다.
 *
 * 휴대폰에서도 돌아가게 하려고 지키는 것:
 * - 실시간 조명·그림자·후처리를 쓰지 않는다. 가지 안쪽의 어두움과 전구 불빛이 잎에
 *   번지는 색은 만들 때 한 번 계산해 인스턴스 속성에 넣는다(seedLight, buildNeedles).
 * - 같은 모양은 InstancedMesh 로 묶어 화면 전체가 드로 콜 12번 안팎이다.
 * - 잎은 반투명 그림이 아니라 불투명 삼각형이라 겹쳐 그리는 비용이 작다.
 * - 초당 60번(휴대폰에서 보기만 할 때는 30번)을 넘겨 그리지 않고, 느리면 해상도를 단계적으로 낮춘다(adaptQuality).
 *   탭이 가려지면 멈춘다. '동작 줄이기' 설정에서는 바뀐 것이 있을 때만 그린다.
 */
(function (global) {
  'use strict';

  // 한 그루에 거는 포스트잇 수. worker/wishApi.js 의 PAGE_SIZE 와 같아야 한다.
  const SLOT_COUNT = 99;
  // 자리를 고르는 동안 보이는 내 포스트잇. 글씨 그림판(10x10)의 마지막 칸을 쓴다.
  const DRAFT = SLOT_COUNT;
  const NOTE_COUNT = SLOT_COUNT + 1;
  const PLACE_MIN = 0.03;
  const PLACE_MAX = 0.87;
  const ATLAS_SIZE = 2048;
  const ATLAS_COLS = 10;
  const CELL = ATLAS_SIZE / ATLAS_COLS;
  const DRAWING_SIZE = 184; // 포스트잇 한 칸에서 그림의 너비
  const PAPERS = ['#ffe780', '#ffc3cf', '#bfe8d2', '#bcdcff', '#ddcbff', '#ffd2a6'];
  const INK = '#33291f', LIGHT_INK = '#fbf6ea';

  // 장식이 나타나는 소원 수. from 에 처음 나타나 to 까지 조금씩 늘어난다.
  const STAGES = {
    baubles: { from: 1, to: 50 },
    lights: { from: 3, to: 18 },
    silverStar: { from: 8, to: 8 },
    garland: { from: 15, to: 28 },
    canes: { from: 24, to: 38 },
    gifts: { from: 35, to: 48 },
    goldStar: { from: 50, to: 50 }
  };
  const FULL_AT = 50; // 이 수에서 장식이 모두 나온다. 바꾸면 위 숫자와 wishTreePlaza.js 의 FULL_AT 도 함께 맞춘다.
  // 한 종류의 장식 중 u(0~1)번째 것이 나타나는 소원 수.
  const showAt = (stage, u) => Math.round(stage.from + (stage.to - stage.from) * u);

  // 새로운 종류의 장식이 생기기까지 남은 소원 수. 더 생길 것이 없으면 0.
  function untilUpgrade(total) {
    const next = Object.values(STAGES).map(s => s.from).filter(from => from > total);
    return next.length ? Math.min(...next) - total : 0;
  }

  // 트리(장식·선물 포함)를 광장 위에서 이만큼 키운다. 아래 치수는 모두 키우기 전 값이고,
  // 포스트잇과 집게는 이 값으로 나눠 실제 크기를 그대로 둔다.
  const TREE_SCALE = 1.4;
  const FLOOR_Y = -0.27; // 키울 때 움직이지 않는 높이(광장 바닥)
  const worldY = y => FLOOR_Y + (y - FLOOR_Y) * TREE_SCALE;
  const TREE_BOTTOM = 1.0;
  const TREE_TOP = 6.35;
  const TREE_RADIUS = 2.15;
  const NOTE_SIZE = 0.37 / TREE_SCALE;
  // 포스트잇끼리 이보다 가까우면 옆 빈자리로 비켜 준다.
  const NOTE_GAP = 0.38 / TREE_SCALE;
  // 멀리서는 광장이 넓게 보이고, 다가가면 포스트잇이 일그러지지 않게 좁아진다.
  const FOV = 42, NEAR_FOV = 28;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const profile = t => TREE_RADIUS * Math.pow(1 - t, 0.9) + 0.05;
  const heightAt = t => lerp(TREE_BOTTOM, TREE_TOP, t);
  // 장면의 높이 y 를 트리의 높이(0 = 맨 아래 가지, 1 = 꼭대기)로 바꾼다.
  const heightOf = y => ((y - FLOOR_Y) / TREE_SCALE + FLOOR_Y - TREE_BOTTOM) / (TREE_TOP - TREE_BOTTOM);
  // 포스트잇이 걸리는 겉면. 장식보다 조금 바깥이다.
  const noteRadius = t => profile(t) * 1.05 + 0.2;

  // 고른 종이 색. 색을 고르는 기능이 생기기 전 소원은 내용으로 정한다.
  function paperOf(wish) {
    if (wish.paper) return wish.paper;
    let sum = 0;
    for (const ch of wish.text + wish.nickname) sum = (sum * 31 + ch.codePointAt(0)) % 9973;
    return PAPERS[sum % PAPERS.length];
  }

  // 종이 위에서 더 잘 보이는 글씨 색
  function inkOf(paper) {
    const [r, g, b] = [1, 3, 5].map(i => Math.pow(parseInt(paper.slice(i, i + 2), 16) / 255, 2.2));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? INK : LIGHT_INK;
  }

  function createRandom(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 원뿔 겉면에 고르게 흩뿌린 자리. i 가 이웃해도 방향은 황금각만큼 떨어진다.
  function surfaceSpot(i, count, from, to, phase) {
    const a = Math.pow(1 - from, 2);
    const b = Math.pow(1 - to, 2);
    const t = 1 - Math.sqrt(lerp(a, b, (i + 0.5) / count));
    return { t, angle: i * GOLDEN_ANGLE + phase };
  }

  // 3D 를 쓸 수 없는 기기에서 대신 골라 주는 자리.
  function randomPlace() {
    const t = 1 - Math.sqrt(lerp(Math.pow(1 - PLACE_MIN, 2), Math.pow(1 - PLACE_MAX, 2), Math.random()));
    return { angle: Math.random() * Math.PI * 2, height: t };
  }

  // 포스트잇 글씨 줄바꿈. 띄어쓰기에서 먼저 끊고, 한 단어가 줄보다 길면 글자에서 끊는다.
  // measure 는 글씨 크기 1 일 때의 폭, width 는 줄 폭을 글씨 크기로 나눈 값이다.
  function wrapText(measure, text, width) {
    const lines = [];
    let line = '', used = 0;
    const space = measure(' ');
    text.split(' ').forEach(word => {
      const w = measure(word);
      if (line && used + space + w <= width) { line += ' ' + word; used += space + w; return; }
      if (line) lines.push(line);
      if (w <= width) { line = word; used = w; return; }
      line = '';
      used = 0;
      Array.from(word).forEach(ch => {
        const c = measure(ch);
        if (line && used + c > width) { lines.push(line); line = ''; used = 0; }
        line += ch;
        used += c;
      });
    });
    if (line) lines.push(line);
    return lines;
  }

  // ---- 셰이더 ----
  // 빛은 화면 기준으로 고정이고 트리가 돌아간다. 어느 쪽으로 돌려도 앞면이 밝다.
  const GLSL_LIGHT = `
    const vec3 KEY = vec3(0.46, 0.62, 0.63);
    vec3 lightOn(vec3 n) {
      float key = max(dot(n, KEY) * 0.72 + 0.28, 0.0);
      vec3 hemi = mix(vec3(0.13, 0.12, 0.21), vec3(0.32, 0.42, 0.66), n.y * 0.5 + 0.5);
      return hemi + vec3(1.12, 0.98, 0.82) * key;
    }`;
  // 소원 수가 at 에 닿으면 0 에서 1 로 살짝 튀며 커진다. at 이 0 이면 늘 보인다.
  const GLSL_SHOW = `
    uniform float uGrow;
    float shown(float at) {
      float s = smoothstep(0.0, 1.0, uGrow - at + 1.0);
      return s * (1.0 + 0.35 * sin(s * 3.1416));
    }`;
  const GLSL_OUT = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>`;

  const NEEDLE_VERT = `
    attribute vec3 aTint; attribute vec3 aGlow; attribute vec3 aShade; attribute float aTip;
    uniform float uTime;
    varying vec3 vColor;
    ${GLSL_LIGHT}${GLSL_SHOW}
    void main() {
      vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vec3 needle = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      vec3 outward = normalize(vec3(wp.x, 0.35, wp.z));
      vec3 n = normalize(needle * 0.75 + outward * 0.6);
      wp.xyz += outward * sin(uTime * 1.1 + wp.y * 2.3 + aShade.y * 6.0) * 0.007;
      vec3 albedo = aTint * mix(0.62, 1.45, aTip);
      float snow = smoothstep(0.35, 0.85, needle.y * 0.75 + aTip * 0.32) * aShade.y;
      albedo = mix(albedo, vec3(0.80, 0.87, 0.95), snow);
      vec3 glow = aGlow * min(shown(aShade.z), 1.0);
      vec3 view = normalize(cameraPosition - wp.xyz);
      float rim = pow(1.0 - abs(dot(outward, view)), 3.0);
      vColor = albedo * lightOn(n) * aShade.x + albedo * glow * 3.0 + glow * 0.03
        + vec3(0.10, 0.17, 0.28) * rim * aTip * aShade.x * 0.6;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const COLOR_FRAG = `
    varying vec3 vColor;
    void main() { gl_FragColor = vec4(vColor, 1.0); ${GLSL_OUT} }`;

  // 줄기·눈·선물·지팡이 사탕처럼 움직이지 않는 것. 색과 그늘은 꼭짓점에 구워 둔다.
  const SOLID_VERT = `
    attribute vec3 color; attribute float aGloss; attribute float aShow; attribute vec3 aPivot; attribute vec2 aDark;
    varying vec3 vColor; varying vec3 vNormal; varying vec3 vWorld; varying float vGloss;
    ${GLSL_SHOW}
    void main() {
      vec4 wp = modelMatrix * vec4(aPivot + (position - aPivot) * shown(aShow), 1.0);
      vWorld = wp.xyz;
      vColor = color * mix(vec3(1.0), vec3(0.36, 0.44, 0.66), aDark.x * min(shown(aDark.y), 1.0)); vGloss = aGloss;
      vNormal = mat3(modelMatrix) * normal;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const SOLID_FRAG = `
    varying vec3 vColor; varying vec3 vNormal; varying vec3 vWorld; varying float vGloss;
    ${GLSL_LIGHT}
    void main() {
      vec3 n = normalize(vNormal);
      vec3 view = normalize(cameraPosition - vWorld);
      float spec = pow(max(dot(n, normalize(KEY + view)), 0.0), 48.0) * vGloss;
      vec3 c = vColor * lightOn(n) + vec3(1.0, 0.9, 0.75) * spec;
      gl_FragColor = vec4(c, 1.0); ${GLSL_OUT}
    }`;

  // 유리구슬·금속. 반사할 주변을 그림으로 두지 않고 방향마다 식으로 계산한다.
  const SHINY_VERT = `
    attribute vec3 aTint; attribute float aRough; attribute float aShow;
    varying vec3 vTint; varying vec3 vNormal; varying vec3 vWorld; varying float vRough;
    ${GLSL_SHOW}
    void main() {
      vec4 wp = modelMatrix * instanceMatrix * vec4(position * shown(aShow), 1.0);
      vWorld = wp.xyz; vTint = aTint; vRough = aRough;
      vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const SHINY_FRAG = `
    varying vec3 vTint; varying vec3 vNormal; varying vec3 vWorld; varying float vRough;
    ${GLSL_LIGHT}
    vec3 around(vec3 d, float rough) {
      vec3 c = mix(vec3(0.05, 0.09, 0.07), vec3(0.20, 0.27, 0.44), smoothstep(-0.5, 0.8, d.y));
      c += vec3(0.42, 0.44, 0.50) * smoothstep(-0.35, -0.95, d.y);
      float e = mix(0.03, 0.35, rough);
      float box = smoothstep(0.30 - e, 0.30 + e, d.x) * smoothstep(0.78 + e, 0.78 - e, d.x)
        * smoothstep(0.30 - e, 0.30 + e, d.y) * smoothstep(0.86 + e, 0.86 - e, d.y) * step(0.0, d.z);
      c += vec3(3.4, 3.0, 2.5) * box * mix(1.0, 0.45, rough);
      c += vec3(0.5, 0.7, 1.1) * smoothstep(-0.55 - e, -0.9, d.x) * smoothstep(-0.6, 0.3, d.y);
      vec2 g = vec2(atan(d.x, d.z) * 2.2, d.y * 3.2);
      vec2 cell = floor(g);
      vec2 h = fract(sin(vec2(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)))) * 43758.5);
      float dots = smoothstep(0.13, 0.02, length(fract(g) - 0.25 - h * 0.5)) * (1.0 - rough) * step(d.y, 0.3) * step(h.x, 0.6);
      return c + vec3(2.2, 1.25, 0.45) * dots;
    }
    void main() {
      vec3 n = normalize(vNormal);
      vec3 view = normalize(cameraPosition - vWorld);
      float ndv = max(dot(n, view), 0.0);
      float fres = pow(1.0 - ndv, 4.0);
      vec3 env = around(reflect(-view, n), vRough);
      vec3 c = vTint * lightOn(n) * mix(0.26, 0.55, vRough);
      c += env * mix(vTint * 1.25 + 0.04, vec3(0.9), fres * 0.7) * mix(0.95, 0.5, vRough);
      gl_FragColor = vec4(c, 1.0); ${GLSL_OUT}
    }`;

  const BULB_VERT = `
    attribute vec3 aTint; attribute float aPhase; attribute float aShow;
    uniform float uTime;
    varying vec3 vColor;
    ${GLSL_SHOW}
    void main() {
      vec4 wp = modelMatrix * instanceMatrix * vec4(position * shown(aShow), 1.0);
      vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      float facing = max(dot(n, normalize(cameraPosition - wp.xyz)), 0.0);
      float blink = 0.8 + 0.2 * sin(uTime * 1.7 + aPhase);
      vColor = (aTint * 2.2 + vec3(1.5, 1.2, 0.8) * pow(facing, 4.0)) * blink;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const GLOW_VERT = `
    attribute vec3 aTint; attribute float aPhase; attribute float aSize; attribute float aShow;
    uniform float uTime; uniform float uScale;
    varying vec3 vColor;
    ${GLSL_SHOW}
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float blink = 0.72 + 0.28 * sin(uTime * 1.7 + aPhase);
      vColor = aTint * blink * shown(aShow);
      gl_PointSize = aSize * uScale / -mv.z;
      mv.xyz += normalize(-mv.xyz) * 0.16;
      gl_Position = projectionMatrix * mv;
    }`;
  const GLOW_FRAG = `
    varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = pow(max(1.0 - d, 0.0), 2.4);
      if (a < 0.004) discard;
      gl_FragColor = vec4(vColor * a, 0.0);
    }`;
  const SNOW_VERT = `
    attribute vec3 aSeed;
    uniform float uTime; uniform float uScale;
    varying float vAlpha;
    void main() {
      vec3 p = position;
      float fall = mod(p.y - uTime * (0.22 + aSeed.x * 0.3), 12.0);
      p.y = fall - 0.6;
      p.x += sin(uTime * 0.5 + aSeed.y * 6.28) * 0.35;
      p.z += cos(uTime * 0.4 + aSeed.z * 6.28) * 0.3;
      vAlpha = smoothstep(0.0, 1.2, fall) * smoothstep(12.0, 10.4, fall) * (0.35 + aSeed.z * 0.5);
      vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_PointSize = (0.03 + aSeed.y * 0.045) * uScale / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const SNOW_FRAG = `
    varying float vAlpha;
    void main() {
      float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(0.93, 0.96, 1.0, a);
    }`;

  // 포스트잇. 글씨가 원래 색 그대로 보이도록 톤 매핑을 하지 않는다.
  const NOTE_VERT = `
    attribute vec2 aCell; attribute vec3 aPaper; attribute vec4 aAnim;
    uniform float uTime;
    varying vec2 vUv; varying vec3 vPaper; varying float vLight;
    void main() {
      vec3 p = position;
      float hang = 0.5 - p.y;
      p.z += hang * hang * (0.16 + 0.05 * sin(uTime * 1.3 + aAnim.y));
      p.z += abs(p.x) * abs(p.x) * hang * 0.22;
      float swing = sin(uTime * 0.9 + aAnim.y) * 0.035 + aAnim.z;
      vec2 pivot = vec2(p.x, p.y - 0.5);
      p.xy = vec2(pivot.x * cos(swing) - pivot.y * sin(swing), pivot.x * sin(swing) + pivot.y * cos(swing) + 0.5);
      p = (p - vec3(0.0, 0.5, 0.0)) * aAnim.x + vec3(0.0, 0.5, 0.0);
      vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
      vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, hang * 0.32, 1.0));
      vLight = 0.80 + 0.22 * max(dot(n, vec3(0.35, 0.45, 0.82)), 0.0) - 0.06 * hang + aAnim.w * 0.1;
      vUv = (aCell + vec2(uv.x, 1.0 - uv.y)) / ${ATLAS_COLS}.0;
      vPaper = aPaper;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const NOTE_FRAG = `
    uniform sampler2D uAtlas;
    varying vec2 vUv; varying vec3 vPaper; varying float vLight;
    void main() {
      vec3 c = gl_FrontFacing ? texture2D(uAtlas, vUv).rgb * vLight : vPaper * 0.42;
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`;

  function create(THREE, canvas, options) {
    const opts = options || {};
    const random = createRandom(20261225);
    const reduceMotion = !!opts.reduceMotion;
    const coarse = global.matchMedia('(pointer: coarse)').matches;
    const linear = hex => new THREE.Color(hex);

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 420);
    const tree = new THREE.Group();
    scene.add(tree);
    // 광장은 tree 에, 트리 자체는 키운 fir 에 담는다.
    const fir = new THREE.Group();
    fir.scale.setScalar(TREE_SCALE);
    fir.position.y = worldY(0);
    tree.add(fir);

    const uTime = { value: 0 };
    const uScale = { value: 1 };
    const uGrow = { value: 0 };
    const dummy = new THREE.Matrix4();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const qA = new THREE.Quaternion();
    const UP = new THREE.Vector3(0, 1, 0);
    const ORIGIN = new THREE.Vector3();
    const NO_DARK = [0, 0];

    function shader(vertexShader, fragmentShader, extra) {
      return new THREE.ShaderMaterial(Object.assign({ vertexShader, fragmentShader, uniforms: { uTime, uScale, uGrow } }, extra));
    }

    function instanced(geometry, material, matrices, attributes) {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      Object.keys(attributes || {}).forEach(name => {
        const [size, values] = attributes[name];
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), size));
      });
      mesh.frustumCulled = false;
      fir.add(mesh);
      return mesh;
    }

    // ---- 움직이지 않는 것들을 한 덩어리로 모으는 그릇 ----
    const solid = { position: [], normal: [], color: [], gloss: [], show: [], pivot: [], dark: [] };
    // paint(정점 위치, 정점 법선) → THREE.Color
    // extra: show 나타나는 소원 수, pivot 커질 때의 중심, dark(정점) → [어두운 정도, 그 그늘이 생기는 소원 수]
    function addSolid(geometry, matrix, paint, gloss, extra) {
      const { show = 0, pivot = ORIGIN, dark } = extra || {};
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      if (matrix) g.applyMatrix4(matrix);
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        vA.fromBufferAttribute(p, i);
        vB.fromBufferAttribute(n, i);
        const c = typeof paint === 'function' ? paint(vA, vB, i) : paint;
        solid.position.push(vA.x, vA.y, vA.z);
        solid.normal.push(vB.x, vB.y, vB.z);
        solid.color.push(c.r, c.g, c.b);
        solid.gloss.push(gloss || 0);
        solid.show.push(show);
        solid.pivot.push(pivot.x, pivot.y, pivot.z);
        const d = dark ? dark(vA) : NO_DARK;
        solid.dark.push(d[0], d[1]);
      }
    }
    function place(x, y, z, ry, rx, rz, s) {
      qA.setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ'));
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), qA, s && s.isVector3 ? s : new THREE.Vector3(s || 1, s || 1, s || 1));
    }

    // ---- 전구 줄 ----
    // 나선으로 감되 가지 사이에서 조금씩 처지게 한다.
    function spiral(turns, count, from, to, phase, sag, lift) {
      const points = [];
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const t = lerp(from, to, 1 - Math.pow(1 - u, 0.72));
        const angle = phase + u * turns * Math.PI * 2;
        const swag = Math.abs(Math.sin(angle * 3.5));
        const r = profile(t) * (0.96 + 0.05 * (1 - swag)) + lift;
        points.push(new THREE.Vector3(Math.sin(angle) * r, heightAt(t) - swag * sag, Math.cos(angle) * r));
      }
      return points;
    }
    const bulbPoints = spiral(8.5, 170, 0.015, 0.95, 0.4, 0.09, 0.0);
    const bulbTints = [linear('#ff9d3c'), linear('#ffb04e'), linear('#ff9d3c'), linear('#ff5b48'), linear('#ffb85e'), linear('#59b4ff')];
    const bulbs = bulbPoints.map((p, i) => ({ p, tint: bulbTints[i % bulbTints.length], phase: random() * 6.28, show: showAt(STAGES.lights, i / (bulbPoints.length - 1)) }));

    // 전구 불빛이 이 자리에 얼마나 번지는지. 만들 때 한 번만 계산한다.
    // 가장 가까운 전구가 켜지는 소원 수를 돌려준다.
    function seedLight(p, out) {
      let nearest = 0, best = Infinity;
      out.setRGB(0, 0, 0);
      for (let i = 0; i < bulbs.length; i++) {
        if (Math.abs(p.y - bulbs[i].p.y) > 0.55) continue; // 대부분은 높이만 보고 거른다
        const d2 = p.distanceToSquared(bulbs[i].p);
        if (d2 > 0.3) continue;
        if (d2 < best) { best = d2; nearest = bulbs[i].show; }
        const k = Math.exp(-d2 * 13);
        out.r += bulbs[i].tint.r * k;
        out.g += bulbs[i].tint.g * k;
        out.b += bulbs[i].tint.b * k;
      }
      // 꼭대기처럼 전구가 촘촘한 곳이 하얗게 타지 않게 누른다.
      const peak = Math.max(out.r, out.g, out.b);
      out.multiplyScalar(1 / (1 + peak * 0.9));
      return nearest;
    }

    // ---- 잎과 가지 ----
    // 잔가지 하나: 길이 1 의 가지(+Z)에 바늘잎을 돌려 붙인 모양. 잎 하나가 삼각형 하나다.
    function twigGeometry(needles) {
      const position = [], normal = [], tip = [];
      const width = 1.75 / needles;
      for (let i = 0; i < needles; i++) {
        const u = (i + 0.5) / needles;
        const around = i * GOLDEN_ANGLE;
        const lean = lerp(1.02, 0.35, u * u);
        const length = lerp(0.36, 0.24, u) * (0.85 + random() * 0.3);
        const dx = Math.cos(around), dy = Math.sin(around);
        const z = u * 0.92;
        const base = [dx * 0.012, dy * 0.012, z];
        const end = [dx * Math.sin(lean) * length, dy * Math.sin(lean) * length * 0.8, z + Math.cos(lean) * length];
        const side = [-dy * width, dx * width, 0];
        position.push(base[0] - side[0], base[1] - side[1], base[2], base[0] + side[0], base[1] + side[1], base[2], end[0], end[1], end[2]);
        for (let k = 0; k < 3; k++) normal.push(dx, dy, 0.25);
        tip.push(0.1 + u * 0.25, 0.1 + u * 0.25, 0.75 + u * 0.25);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
      g.setAttribute('aTip', new THREE.BufferAttribute(new Float32Array(tip), 1));
      return g;
    }

    function buildNeedles() {
      const matrices = [], tints = [], glows = [], shades = [];
      const wood = [];
      const greens = [linear('#1d5a3c'), linear('#236a43'), linear('#2f7a4c'), linear('#195040')];
      const glow = new THREE.Color();
      const forward = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();

      function twig(point, direction, length, outerness, t) {
        forward.copy(direction).normalize();
        side.crossVectors(UP, forward).normalize();
        up.crossVectors(forward, side);
        // 안쪽 깊은 잔가지는 바깥 잎에 가려 보이지 않으니 휴대폰에서는 만들지 않는다.
        if (coarse && outerness < 0.36) return;
        const s = length * (0.9 + random() * 0.2);
        const m = new THREE.Matrix4().makeBasis(side, up, forward);
        m.scale(vC.set(s, s, s)).setPosition(point);
        matrices.push(m);
        const g = greens[(random() * greens.length) | 0];
        const v = 0.85 + random() * 0.3;
        tints.push(g.r * v, g.g * v, g.b * v);
        vC.copy(point).addScaledVector(forward, s * 0.6);
        const lit = seedLight(vC, glow);
        glows.push(glow.r, glow.g, glow.b);
        shades.push(lerp(0.16, 1, smooth(0.3, 0.98, outerness)) * lerp(0.82, 1, t), smooth(0.5, 0.95, outerness) * (0.35 + random() * 0.65), lit);
      }

      const levels = 27;
      const point = new THREE.Vector3(), before = new THREE.Vector3(), heading = new THREE.Vector3(), dir = new THREE.Vector3();
      for (let level = 0; level < levels; level++) {
        const t = Math.pow(level / levels, 0.94);
        const branches = Math.round(lerp(15, 5, t));
        const phase = level * 2.4;
        for (let b = 0; b < branches; b++) {
          const angle = phase + (b + (random() - 0.5) * 0.5) / branches * Math.PI * 2;
          const reach = profile(t) * (0.88 + random() * 0.2);
          const rise = lerp(0.02, 0.5, t), droop = lerp(0.42, 0.12, t);
          const y0 = heightAt(t) + (random() - 0.5) * 0.1 + 0.12;
          const curve = (s, out) => out.set(Math.sin(angle) * reach * s, y0 + reach * (rise * s - droop * s * s + 0.16 * s * s * s), Math.cos(angle) * reach * s);
          const steps = Math.max(2, Math.round(reach / 0.165));
          for (let k = 0; k <= steps; k++) {
            const s = lerp(Math.min(0.3, 0.12 / reach + 0.12), 0.93, k / steps);
            curve(s, point);
            curve(s - 0.04, before);
            heading.subVectors(point, before).normalize();
            const length = lerp(0.56, 0.32, s) * lerp(1, 0.68, t);
            const outerness = s * reach / profile(t);
            side.crossVectors(UP, heading).normalize();
            [-1, 1].forEach(sign => {
              dir.copy(heading).multiplyScalar(0.72 + s * 0.25).addScaledVector(side, sign * (0.8 - s * 0.2));
              dir.y -= 0.1 + random() * 0.14;
              twig(point, dir, length, outerness, t);
            });
            if (k % 2 === 0 || k === steps) {
              dir.copy(heading);
              dir.y += 0.12 + random() * 0.15;
              twig(point, dir, length * 0.95, outerness, t);
            }
          }
          curve(0.02, before);
          curve(0.72, point);
          wood.push([before.clone(), point.clone(), 0.028 * lerp(1, 0.5, t)]);
        }
      }
      // 꼭대기 새순
      for (let i = 0; i < 9; i++) {
        const a = i * GOLDEN_ANGLE;
        twig(point.set(0, TREE_TOP - 0.18 + (i % 3) * 0.05, 0), dir.set(Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35), 0.34, 0.9, 1);
      }

      instanced(twigGeometry(coarse ? 22 : 40), shader(NEEDLE_VERT, COLOR_FRAG, { side: THREE.DoubleSide }), matrices, {
        aTint: [3, tints], aGlow: [3, glows], aShade: [3, shades]
      });
      const bark = linear('#3a2417');
      wood.forEach(([from, to, r]) => {
        const g = new THREE.CylinderGeometry(r * 0.45, r, from.distanceTo(to), 4, 1, true);
        qA.setFromUnitVectors(UP, vC.subVectors(to, from).normalize());
        addSolid(g, new THREE.Matrix4().compose(from.clone().lerp(to, 0.5), qA.clone(), new THREE.Vector3(1, 1, 1)), bark);
      });
    }

    // ---- 줄기, 눈 언덕, 선물 ----
    function buildGround() {
      const barkDark = linear('#2c1a10'), barkLight = linear('#6b4527');
      const trunk = new THREE.CylinderGeometry(0.05, 0.25, TREE_TOP - 0.2, 18, 26);
      const tp = trunk.getAttribute('position');
      for (let i = 0; i < tp.count; i++) {
        const a = Math.atan2(tp.getX(i), tp.getZ(i));
        const k = 1 + 0.1 * Math.sin(a * 7 + tp.getY(i) * 1.7) + 0.06 * Math.sin(a * 13 - tp.getY(i) * 3);
        tp.setX(i, tp.getX(i) * k);
        tp.setZ(i, tp.getZ(i) * k);
      }
      const mixed = new THREE.Color();
      addSolid(trunk, place(0, TREE_TOP / 2 + 0.02, 0), p => mixed.copy(barkDark).lerp(barkLight, 0.5 + 0.5 * Math.sin(Math.atan2(p.x, p.z) * 7 + p.y * 1.7)).multiplyScalar(p.y > 1.2 ? 0.35 : 0.9));

      const gifts = [
        { a: 0.35, r: 1.35, s: [0.78, 0.6, 0.78], box: '#b3202e', band: '#f3d58a' },
        { a: 1.15, r: 1.62, s: [0.56, 0.42, 0.7], box: '#f1e6d2', band: '#b3202e' },
        { a: -0.45, r: 1.72, s: [0.62, 0.36, 0.5], box: '#1f5d57', band: '#f6e7c4' },
        { a: 2.2, r: 1.45, s: [0.7, 0.7, 0.62], box: '#27406f', band: '#f3d58a' },
        { a: 3.05, r: 1.6, s: [0.6, 0.4, 0.8], box: '#b3202e', band: '#ffffff' },
        { a: 3.95, r: 1.4, s: [0.72, 0.54, 0.6], box: '#d9a441', band: '#7d1722' },
        { a: 4.85, r: 1.65, s: [0.55, 0.55, 0.55], box: '#6a4a8f', band: '#f6e7c4' },
        { a: 5.4, r: 1.25, s: [0.6, 0.8, 0.5], box: '#1f5d57', band: '#d9a441' }
      ];
      gifts.forEach((g, i) => { g.show = showAt(STAGES.gifts, i / (gifts.length - 1)); });
      const moundY = r => 0.34 * Math.pow(Math.max(0, 1 - Math.pow(r / 2.8, 2)), 0.8) - 0.12;

      // 눈 언덕: 위는 볼록하고 아래는 둥글게 말린 받침. 배경이 무엇이든 떠 있는 섬으로 보인다.
      const outline = [];
      for (let i = 0; i <= 22; i++) { const r = 2.75 * i / 22; outline.push(new THREE.Vector2(Math.max(r, 0.001), moundY(r))); }
      [[2.81, -0.17], [2.81, -0.24], [2.73, -0.33], [2.5, -0.43], [1.95, -0.53], [1.1, -0.62], [0.001, -0.64]].forEach(p => outline.push(new THREE.Vector2(p[0], p[1])));
      const mound = new THREE.LatheGeometry(outline.reverse(), 112);
      const mp = mound.getAttribute('position');
      for (let i = 0; i < mp.count; i++) {
        const x = mp.getX(i), z = mp.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z);
        const wobble = 1 + smooth(1.8, 2.8, r) * (0.022 * Math.sin(a * 5 + 1) + 0.01 * Math.sin(a * 8));
        mp.setXYZ(i, x * wobble, mp.getY(i) + smooth(0.4, 1.5, r) * (1 - smooth(2.2, 2.8, r)) * 0.05 * Math.sin(x * 2.3 + 1) * Math.cos(z * 2.7), z * wobble);
      }
      mound.computeVertexNormals();
      // 한 바퀴 돌아 만나는 이음매의 법선을 맞춘다. 그냥 두면 세로로 금이 보인다.
      const mn = mound.getAttribute('normal');
      const row = outline.length;
      for (let i = 0; i < row; i++) {
        const j = mp.count - row + i;
        vA.fromBufferAttribute(mn, i).add(vB.fromBufferAttribute(mn, j)).normalize();
        mn.setXYZ(i, vA.x, vA.y, vA.z);
        mn.setXYZ(j, vA.x, vA.y, vA.z);
      }
      const snow = linear('#e4ecf8'), shadow = linear('#5f76a6'), warm = linear('#ffc98a');
      addSolid(mound, null, p => {
        const r = Math.hypot(p.x, p.z);
        let dark = 0.62 * (1 - smooth(0.4, 2.7, r));
        if (p.y < -0.2) dark = Math.max(dark, (1 - smooth(-0.6, -0.2, p.y)) * 0.9);
        return mixed.copy(snow).lerp(shadow, dark).lerp(warm, 0.1 * (1 - smooth(1.4, 2.7, r))).multiplyScalar(0.8);
      }, 0.05, {
        // 선물 밑 그늘은 그 선물이 놓일 때 함께 생긴다.
        dark: p => {
          let best = NO_DARK;
          gifts.forEach(g => {
            const d = Math.hypot(p.x - Math.sin(g.a) * g.r, p.z - Math.cos(g.a) * g.r);
            const amount = 0.7 * (1 - smooth(0.25, 0.75, d));
            if (amount > best[0]) best = [amount, g.show];
          });
          return best;
        }
      });

      gifts.forEach((g, i) => {
        const x = Math.sin(g.a) * g.r, z = Math.cos(g.a) * g.r;
        const [w, h, d] = g.s;
        const y = moundY(g.r) - 0.03;
        const turn = g.a + (i % 2 ? 0.4 : -0.3);
        const root = place(x, y, z, turn);
        const appear = { show: g.show, pivot: new THREE.Vector3(x, y, z) };
        const box = linear(g.box), band = linear(g.band);
        const shade = (c, height) => p => mixed.copy(c).multiplyScalar(lerp(0.42, 1, smooth(y - 0.02, y + height * 0.8, p.y)));
        const part = (geometry, px, py, pz, color, gloss, rx, ry, rz) =>
          addSolid(geometry, new THREE.Matrix4().multiplyMatrices(root, place(px, py, pz, ry, rx, rz)), shade(color, h), gloss, appear);
        part(new THREE.BoxGeometry(w, h * 0.8, d), 0, h * 0.4, 0, box, 0.15);
        part(new THREE.BoxGeometry(w * 1.07, h * 0.22, d * 1.07), 0, h * 0.89, 0, box, 0.15);
        part(new THREE.BoxGeometry(w * 0.16, h * 1.012, d * 1.085), 0, h * 0.506, 0, band, 0.5);
        part(new THREE.BoxGeometry(w * 1.085, h * 1.012, d * 0.16), 0, h * 0.506, 0, band, 0.5);
        [0.7, -0.7, 2.3, -2.3].forEach(a => {
          const loop = new THREE.TorusGeometry(0.1, 0.028, 6, 14);
          loop.applyMatrix4(new THREE.Matrix4().makeScale(1, 0.72, 1.5));
          part(loop, Math.cos(a) * 0.1, h + 0.075, Math.sin(a) * 0.1, band, 0.5, 0, -a, 0.35);
        });
        part(new THREE.SphereGeometry(0.045, 8, 6), 0, h + 0.05, 0, band, 0.5);
      });
    }

    // 지팡이 사탕: 곧은 대와 반원 손잡이를 따라 고리를 세우고 줄무늬를 색으로 넣는다.
    function addCane(matrix, show) {
      const rings = 40, sides = 8, radius = 0.03;
      const red = linear('#c2182b'), white = linear('#fff6ee');
      const position = [], normal = [], colors = [];
      const centre = u => {
        const s = u * 0.62;
        if (s < 0.36) return [0, -0.36 + s, 0, 1];
        const a = (s - 0.36) / 0.085;
        return [0.085 - Math.cos(a) * 0.085, Math.sin(a) * 0.085, Math.sin(a), Math.cos(a)];
      };
      const vertex = (i, j) => {
        const [x, y, tx, ty] = centre(i / rings);
        const a = j / sides * Math.PI * 2;
        const nx = ty * Math.cos(a), ny = -tx * Math.cos(a), nz = Math.sin(a);
        return { p: [x + nx * radius, y + ny * radius, nz * radius], n: [nx, ny, nz] };
      };
      for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
        const stripe = (i + j * 6 / sides) % 6 < 3 ? red : white;
        [[i, j], [i + 1, j + 1], [i + 1, j], [i, j], [i, j + 1], [i + 1, j + 1]].forEach(([a, b]) => {
          const v = vertex(a, b);
          position.push(...v.p);
          normal.push(...v.n);
          colors.push(stripe);
        });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
      addSolid(g, matrix, (p, n, i) => colors[i], 0.9, { show, pivot: new THREE.Vector3().setFromMatrixPosition(matrix) });
    }

    // ---- 장식 ----
    function buildOrnaments() {
      const shiny = shader(SHINY_VERT, SHINY_FRAG);
      const colours = ['#c3122b', '#e0a83a', '#f2ead9', '#8f1230', '#2b6f8f', '#e0a83a', '#c3122b', '#c9d6e6'].map(linear);
      const balls = [], tints = [], rough = [], caps = [], shows = [];
      let cane = 0;
      const canes = 8, total = 84;
      for (let i = 0; i < total; i++) {
        const spot = surfaceSpot(i, total, 0.0, 0.93, 1.9);
        const size = lerp(0.15, 0.085, spot.t) * (0.85 + random() * 0.4);
        const r = profile(spot.t) * 0.97;
        const p = new THREE.Vector3(Math.sin(spot.angle) * r, heightAt(spot.t) - 0.05, Math.cos(spot.angle) * r);
        if (cane < canes && i % 7 === 3) {
          const show = showAt(STAGES.canes, (cane * 5 % canes) / (canes - 1));
          cane++;
          addCane(place(p.x * 1.05, p.y + 0.12, p.z * 1.05, spot.angle + (random() - 0.5) * 0.8, -0.12, (random() - 0.5) * 0.4, 1.05), show);
          continue;
        }
        // 47 은 84 와 서로소라 구슬이 위아래로 흩어지며 하나씩 늘어난다.
        shows.push(STAGES.baubles.from + Math.floor((i * 47 % total) / total * (STAGES.baubles.to - STAGES.baubles.from + 1)));
        const c = colours[(random() * colours.length) | 0];
        balls.push(place(p.x, p.y, p.z, spot.angle, 0, 0, size));
        tints.push(c.r, c.g, c.b);
        rough.push(random() < 0.35 ? 0.85 : 0.06);
        caps.push(place(p.x, p.y + size * 1.03, p.z, spot.angle, 0, 0, size));
      }
      instanced(new THREE.SphereGeometry(1, coarse ? 20 : 28, coarse ? 14 : 20), shiny, balls, { aTint: [3, tints], aRough: [1, rough], aShow: [1, shows] });

      const gold = linear('#d9a441');
      const repeat = (count, values) => { const out = []; for (let i = 0; i < count; i++) out.push(...values); return out; };
      instanced(new THREE.CylinderGeometry(0.2, 0.23, 0.2, 10), shiny, caps, {
        aTint: [3, repeat(caps.length, [gold.r, gold.g, gold.b])], aRough: [1, repeat(caps.length, [0.3])], aShow: [1, shows]
      });

      const beads = spiral(6, 430, 0.03, 0.96, 2.6, 0.2, 0.03).map(p => place(p.x, p.y, p.z, 0, 0, 0, 0.026));
      instanced(new THREE.SphereGeometry(1, coarse ? 6 : 8, coarse ? 4 : 6), shiny, beads, {
        aTint: [3, repeat(beads.length, [gold.r, gold.g * 0.95, gold.b])], aRough: [1, repeat(beads.length, [0.35])],
        aShow: [1, beads.map((b, i) => showAt(STAGES.garland, i / (beads.length - 1)))]
      });

      // 꼭대기 별: 면이 또렷하도록 꼭짓점을 나눠 쓴다.
      const star = [];
      const rim = [];
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.185 : 0.43;
        rim.push([Math.sin(a) * r, Math.cos(a) * r, 0]);
      }
      for (let i = 0; i < 10; i++) {
        const a = rim[i], b = rim[(i + 1) % 10];
        star.push(...b, ...a, 0, 0, 0.13, ...a, ...b, 0, 0, -0.13);
      }
      const starGeometry = new THREE.BufferGeometry();
      starGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(star), 3));
      starGeometry.computeVertexNormals();
      // 은색 별은 나중에 생기는 더 큰 황금별 속에 묻혀 자연스럽게 바뀐다.
      instanced(starGeometry, shiny, [place(0, TREE_TOP + 0.34, 0, 0, 0, 0, 0.72), place(0, TREE_TOP + 0.42, 0, 0, 0, 0, 1.12)], {
        aTint: [3, [0.62, 0.7, 0.82, 1.0, 0.72, 0.26]], aRough: [1, [0.4, 0.5]], aShow: [1, [STAGES.silverStar.from, STAGES.goldStar.from]]
      });
    }

    function buildLights() {
      const matrices = [], tints = [], phases = [], shows = [];
      const glowPosition = [], glowTint = [], glowPhase = [], glowSize = [], glowShow = [];
      bulbs.forEach(b => {
        matrices.push(place(b.p.x, b.p.y, b.p.z, random() * 6, (random() - 0.5) * 1.2, (random() - 0.5) * 1.2, 0.033));
        tints.push(b.tint.r, b.tint.g, b.tint.b);
        phases.push(b.phase);
        glowPosition.push(b.p.x, b.p.y, b.p.z);
        glowTint.push(b.tint.r * 0.8, b.tint.g * 0.8, b.tint.b * 0.8);
        glowPhase.push(b.phase);
        glowSize.push(0.5 * TREE_SCALE);
        shows.push(b.show);
        glowShow.push(b.show);
      });
      glowPosition.push(0, TREE_TOP + 0.42, 0);
      glowTint.push(0.62, 0.42, 0.16);
      glowPhase.push(0);
      glowSize.push(3.4 * TREE_SCALE);
      glowShow.push(STAGES.goldStar.from);
      instanced(new THREE.CapsuleGeometry(0.75, 0.9, 3, 8), shader(BULB_VERT, COLOR_FRAG), matrices, { aTint: [3, tints], aPhase: [1, phases], aShow: [1, shows] });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(glowPosition), 3));
      g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(glowTint), 3));
      g.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(glowPhase), 1));
      g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(glowSize), 1));
      g.setAttribute('aShow', new THREE.BufferAttribute(new Float32Array(glowShow), 1));
      const points = new THREE.Points(g, shader(GLOW_VERT, GLOW_FRAG, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
      points.frustumCulled = false;
      points.renderOrder = 2;
      fir.add(points);
    }

    function buildSnowfall() {
      const count = coarse ? 280 : 540;
      const position = [], seed = [];
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2, r = 0.8 + Math.sqrt(random()) * 9;
        position.push(Math.sin(a) * r, random() * 12, Math.cos(a) * r);
        seed.push(random(), random(), random());
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(seed), 3));
      const points = new THREE.Points(g, shader(SNOW_VERT, SNOW_FRAG, { transparent: true, depthWrite: false }));
      points.frustumCulled = false;
      points.renderOrder = 3;
      scene.add(points);
    }

    buildNeedles();
    buildGround();
    buildOrnaments();
    buildLights();
    buildSnowfall();
    // 뒷배경은 트리와 같은 난수를 쓰지 않는다. 배경을 고쳐도 트리 모양이 바뀌지 않게.
    const plaza = global.WishTreePlaza.build({
      THREE, parent: tree, shader, random: createRandom(1231), wake: () => wake(), upload: t => renderer.initTexture(t),
      anisotropy: Math.min(coarse ? 4 : 8, renderer.capabilities.getMaxAnisotropy())
    });
    (function () {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(solid.position), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(solid.normal), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(solid.color), 3));
      g.setAttribute('aGloss', new THREE.BufferAttribute(new Float32Array(solid.gloss), 1));
      g.setAttribute('aShow', new THREE.BufferAttribute(new Float32Array(solid.show), 1));
      g.setAttribute('aPivot', new THREE.BufferAttribute(new Float32Array(solid.pivot), 3));
      g.setAttribute('aDark', new THREE.BufferAttribute(new Float32Array(solid.dark), 2));
      fir.add(new THREE.Mesh(g, shader(SOLID_VERT, SOLID_FRAG)));
    })();

    // ---- 포스트잇 ----
    const atlas = document.createElement('canvas');
    atlas.width = atlas.height = ATLAS_SIZE;
    const ink = atlas.getContext('2d');
    const texture = new THREE.CanvasTexture(atlas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

    const noteGeometry = new THREE.PlaneGeometry(1, 1, 4, 5);
    const cells = new Float32Array(NOTE_COUNT * 2);
    const papers = new Float32Array(NOTE_COUNT * 3);
    // x: 크기, y: 흔들림 위상, z: 기울기, w: 강조
    const anim = new Float32Array(NOTE_COUNT * 4);
    const cellAttr = new THREE.InstancedBufferAttribute(cells, 2);
    const paperAttr = new THREE.InstancedBufferAttribute(papers, 3);
    const animAttr = new THREE.InstancedBufferAttribute(anim, 4);
    animAttr.setUsage(THREE.DynamicDrawUsage);
    noteGeometry.setAttribute('aCell', cellAttr);
    noteGeometry.setAttribute('aPaper', paperAttr);
    noteGeometry.setAttribute('aAnim', animAttr);
    const noteMaterial = shader(NOTE_VERT, NOTE_FRAG, { side: THREE.DoubleSide });
    noteMaterial.uniforms.uAtlas = { value: texture };
    const noteMesh = new THREE.InstancedMesh(noteGeometry, noteMaterial, NOTE_COUNT);
    noteMesh.frustumCulled = false;
    fir.add(noteMesh);

    // 포스트잇을 집은 나무집게
    const pinGeometry = new THREE.BoxGeometry(0.05, 0.13, 0.05);
    const pinTint = linear('#c98f55');
    const pinMatrices = [];
    const pinTints = [];
    for (let i = 0; i < NOTE_COUNT; i++) {
      cells[i * 2] = i % ATLAS_COLS;
      cells[i * 2 + 1] = Math.floor(i / ATLAS_COLS);
      anim[i * 4 + 1] = random() * 6.28;
      pinMatrices.push(new THREE.Matrix4().makeScale(0, 0, 0));
      pinTints.push(pinTint.r, pinTint.g, pinTint.b);
    }
    const pinMesh = instanced(pinGeometry, shader(SHINY_VERT, SHINY_FRAG), pinMatrices, {
      aTint: [3, pinTints], aRough: [1, pinMatrices.map(() => 1)], aShow: [1, pinMatrices.map(() => 0)]
    });

    function drawCell(i, wish) {
      const x = (i % ATLAS_COLS) * CELL, y = Math.floor(i / ATLAS_COLS) * CELL;
      const paper = paperOf(wish);
      ink.save();
      ink.beginPath();
      ink.rect(x, y, CELL, CELL);
      ink.clip();
      ink.fillStyle = paper;
      ink.fillRect(x, y, CELL, CELL);
      const fold = ink.createLinearGradient(0, y, 0, y + CELL);
      fold.addColorStop(0, 'rgba(70,45,10,0.16)');
      fold.addColorStop(0.16, 'rgba(70,45,10,0.02)');
      fold.addColorStop(0.7, 'rgba(255,255,255,0.14)');
      fold.addColorStop(1, 'rgba(70,45,10,0.1)');
      ink.fillStyle = fold;
      ink.fillRect(x, y, CELL, CELL);

      ink.fillStyle = inkOf(paper);
      ink.textBaseline = 'middle';
      ink.textAlign = 'center';
      if (wish.drawing) global.WishDrawing.paint(ink, wish.drawing, x + (CELL - DRAWING_SIZE) / 2, y + 12, DRAWING_SIZE);
      const pad = 15, width = CELL - pad * 2, height = CELL - 74;
      let size = 44, lines;
      // 크기를 바꿔 가며 맞추지만 폭은 비례하므로 낱말마다 한 번만 잰다.
      const widths = new Map();
      ink.font = '700 100px Gaegu, Pretendard, sans-serif';
      const measure = part => {
        if (!widths.has(part)) widths.set(part, ink.measureText(part).width / 100);
        return widths.get(part);
      };
      do {
        lines = wrapText(measure, wish.text, width / size);
        if (lines.length * size * 0.98 <= height) break;
        size -= 2;
      } while (size > 14);
      ink.font = '700 ' + size + 'px Gaegu, Pretendard, sans-serif';
      const line = size * 0.98;
      const top = y + 28 + (height - lines.length * line) / 2 + line / 2;
      lines.forEach((text, k) => ink.fillText(text, x + CELL / 2, top + k * line));
      ink.globalAlpha = 0.72;
      ink.textAlign = 'right';
      ink.font = '700 21px Gaegu, Pretendard, sans-serif';
      ink.fillText('- ' + wish.nickname, x + CELL - pad, y + CELL - 21, width);
      ink.restore();
      const c = linear(paper);
      papers.set([c.r, c.g, c.b], i * 3);
    }

    const hung = new Array(NOTE_COUNT).fill(null); // 칸마다 { wish, scale, angle, t, centre }
    let hovered = -1;

    // i 번 포스트잇을 트리 겉면의 (방향, 높이)로 옮긴다.
    function moveNote(i, angle, t) {
      const h = hung[i];
      h.angle = angle;
      h.t = clamp(t, PLACE_MIN, PLACE_MAX);
      const lean = -0.3; // 원뿔 기울기를 따라 눕힌다
      const roll = Math.sin(angle * 57 + h.t * 91) * 0.11;
      // 겹쳐 걸렸을 때 면이 깜빡이지 않도록 조금씩 다른 깊이에 둔다.
      const r = noteRadius(h.t) + (i === DRAFT ? 0.17 : (i % 6) * 0.008);
      h.centre = new THREE.Vector3(Math.sin(angle) * r, heightAt(h.t), Math.cos(angle) * r);
      const m = place(h.centre.x, h.centre.y, h.centre.z, angle, lean, 0, NOTE_SIZE);
      noteMesh.setMatrixAt(i, m);
      noteMesh.instanceMatrix.needsUpdate = true;
      const top = new THREE.Vector3(0, 0.5, 0.02).applyMatrix4(m);
      pinMesh.setMatrixAt(i, place(top.x, top.y, top.z, angle, lean, roll, 1 / TREE_SCALE));
      pinMesh.instanceMatrix.needsUpdate = true;
      anim[i * 4 + 2] = roll;
    }

    function hang(wish, from) {
      const i = hung.indexOf(null);
      if (i < 0 || i >= SLOT_COUNT) return -1;
      hung[i] = { wish, scale: from };
      moveNote(i, wish.angle, wish.height);
      drawCell(i, wish);
      return i;
    }

    function unhang(i) {
      hung[i] = null;
      anim[i * 4] = 0;
      pinMesh.setMatrixAt(i, dummy.makeScale(0, 0, 0));
    }

    // 전체 소원 수에 맞춰 장식을 늘린다. 처음 열면 0 에서부터 차례로 꾸며진다.
    let growGoal = 0, growSpeed = 0;
    function setTotal(total) {
      growGoal = Math.min(total, FULL_AT);
      growSpeed = Math.max(1.4, Math.abs(growGoal - uGrow.value) / 2.6);
      if (reduceMotion) uGrow.value = growGoal;
      wake();
    }

    function commitNotes() {
      texture.needsUpdate = true;
      paperAttr.needsUpdate = true;
      animAttr.needsUpdate = true;
      pinMesh.instanceMatrix.needsUpdate = true;
      wake();
    }

    function setWishes(wishes) {
      for (let i = 0; i < SLOT_COUNT; i++) unhang(i);
      wishes.slice(0, SLOT_COUNT).forEach((w, k) => hang(w, reduceMotion ? 1 : -k * 0.035));
      commitNotes();
    }

    // 새 소원을 걸고 그쪽으로 트리를 돌린다. 꽉 찼으면 가장 오래된 것을 내린다.
    function addWish(wish) {
      if (hung.slice(0, SLOT_COUNT).every(Boolean)) {
        let oldest = 0;
        hung.forEach((h, i) => { if (i < SLOT_COUNT && h.wish.id < hung[oldest].wish.id) oldest = i; });
        unhang(oldest);
      }
      const i = hang(wish, 1);
      commitNotes();
      focusSlot(i);
    }

    // 내용이나 색이 바뀐 소원을 제자리에서 다시 그린다.
    function updateWish(wish) {
      const i = hung.findIndex(h => h && h.wish.id === wish.id);
      if (i < 0) return;
      hung[i].wish = wish;
      drawCell(i, wish);
      commitNotes();
    }

    function removeWish(id) {
      const i = hung.findIndex(h => h && h.wish.id === id);
      if (i < 0) return;
      unhang(i);
      commitNotes();
    }

    // 걸려 있으면 그쪽으로 돌려 보여 주고 true, 이 트리에 없으면 false.
    function focusWish(id) {
      const i = hung.findIndex(h => h && h.wish.id === id);
      if (i >= 0) focusSlot(i);
      return i >= 0;
    }

    // 트리 전체가 보이도록 물러난다.
    function showWhole() {
      goal.zoom = goal.side = goal.focus = 0;
      goal.pitch = 0.035;
      wake();
    }

    // ---- 자리 고르기 ----
    // 다른 포스트잇을 가리지 않는 가장 가까운 자리. 원하는 곳에서 소용돌이로 넓혀 가며 찾는다.
    function freeSpot(angle, t) {
      let best = null, bestGap = -1;
      for (let k = 0; k < 260; k++) {
        const spread = 0.045 * Math.sqrt(k);
        const u = clamp(t + Math.sin(k * GOLDEN_ANGLE) * spread / (TREE_TOP - TREE_BOTTOM), PLACE_MIN, PLACE_MAX);
        const r = noteRadius(u);
        const a = angle + Math.cos(k * GOLDEN_ANGLE) * spread / r;
        vB.set(Math.sin(a) * r, heightAt(u), Math.cos(a) * r);
        let gap = Infinity;
        for (let i = 0; i < SLOT_COUNT; i++) if (hung[i]) gap = Math.min(gap, vB.distanceTo(hung[i].centre));
        if (gap >= NOTE_GAP) return { angle: a, t: u };
        if (gap > bestGap) { bestGap = gap; best = { angle: a, t: u }; }
      }
      return best;
    }

    // 화면의 한 점에서 쏜 선이 포스트잇 겉면과 처음 만나는 곳. 트리를 벗어나면 null.
    function surfaceAt(x, y) {
      const rect = canvas.getBoundingClientRect();
      tree.updateMatrixWorld();
      vA.set((x - rect.left) / width * 2 - 1, 1 - (y - rect.top) / height * 2, 0.5).unproject(camera);
      vB.copy(vA).sub(camera.position).normalize();
      const start = Math.hypot(camera.position.x, camera.position.z);
      for (let d = Math.max(0.5, start - 6); d < start + 5; d += 0.02) {
        vC.copy(camera.position).addScaledVector(vB, d);
        const t = heightOf(vC.y);
        if (t < -0.04 || t > 0.96) continue;
        const u = clamp(t, PLACE_MIN, PLACE_MAX);
        if (Math.hypot(vC.x, vC.z) <= noteRadius(u) * TREE_SCALE) return { angle: Math.atan2(vC.x, vC.z) - view.yaw, t: u };
      }
      return null;
    }

    function moveDraft(x, y, settle) {
      let spot = surfaceAt(x, y);
      if (!spot) return;
      if (settle) spot = freeSpot(spot.angle, spot.t);
      moveNote(DRAFT, spot.angle, spot.t);
      wake();
    }

    // 쓴 글을 들고 자리를 고르기 시작한다. 우선 지금 보이는 앞면 가운데에 대어 본다.
    function startPlacing(wish) {
      hung[DRAFT] = { wish, scale: reduceMotion ? 1 : 0 };
      drawCell(DRAFT, wish);
      goal.zoom = clamp(goal.zoom, 0.3, 0.6);
      goal.side = 0;
      goal.yaw = view.yaw;
      spin = 0;
      const spot = freeSpot(-view.yaw, clamp(heightOf(CENTRE_Y + goal.focus), 0.1, 0.8));
      moveNote(DRAFT, spot.angle, spot.t);
      commitNotes();
    }

    // 고른 자리를 서버에 저장할 값으로 돌려준다.
    function draftPlace() {
      const h = hung[DRAFT];
      const turn = Math.PI * 2;
      return { angle: ((h.angle % turn) + turn) % turn % turn, height: h.t };
    }

    function stopPlacing() {
      if (!hung[DRAFT]) return;
      unhang(DRAFT);
      commitNotes();
    }

    // ---- 시점 ----
    // zoom 0 은 트리 전체, 1 은 포스트잇 글씨가 읽히는 거리. side 와 focus 는 보는 곳을 트리 가운데에서 옆과 위로 옮긴 만큼.
    const view = { yaw: 0.25, pitch: 0.035, zoom: 0, side: 0, focus: 0 };
    const goal = { yaw: 0.25, pitch: 0.035, zoom: 0, side: 0, focus: 0 };
    const CENTRE_Y = worldY(3.1);
    const FOCUS_MIN = -2.4 * TREE_SCALE, FOCUS_MAX = 3.6 * TREE_SCALE;
    const FAR_MAX = 17.5; // 이보다 물러나면 난간 밖이라, 모자란 만큼은 화각을 넓힌다
    let spin = 0;
    let far = 15, wide = FOV;
    let width = 1, height = 1;
    let lastTouched = -1e9;

    function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

    function focusSlot(i) {
      const s = hung[i];
      goal.yaw = view.yaw + wrapAngle(-s.angle - view.yaw);
      goal.zoom = Math.max(goal.zoom, 0.62);
      goal.focus = worldY(s.centre.y) - CENTRE_Y;
      goal.side = 0;
      spin = 0;
      lastTouched = performance.now();
      wake();
    }

    const distanceAt = zoom => lerp(far, 5.5, zoom);
    // 트리가 선 자리에서 화면 1px 이 장면에서 차지하는 길이.
    const unitAt = zoom => 2 * Math.tan(lerp(wide, NEAR_FOV, zoom) * Math.PI / 360) * distanceAt(zoom) / height;

    // 화면을 dx, dy 만큼 끌어 보는 곳을 옮긴다. 트리를 잃어버리지 않을 만큼만 간다.
    function pan(dx, dy) {
      const unit = unitAt(goal.zoom);
      const reach = TREE_SCALE * Math.max(2.6, Math.min(3.6, unit * width * 0.4 / TREE_SCALE));
      goal.side = clamp(goal.side - dx * unit, -reach, reach);
      goal.focus = clamp(goal.focus + dy * unit, FOCUS_MIN, FOCUS_MAX);
    }

    // 확대할 때는 (x, y) 에 보이는 것을 그 자리에 둔 채 다가가고, 물러날 때는 트리 가운데로 돌아간다.
    function zoomTo(zoom, x, y) {
      const before = goal.zoom;
      goal.zoom = clamp(zoom, 0, 1);
      if (zoom > before) {
        const rect = canvas.getBoundingClientRect();
        const k = unitAt(before) / unitAt(goal.zoom) - 1;
        pan(-(x - rect.left - width / 2) * k, -(y - rect.top - height / 2) * k);
      } else if (zoom < before) {
        const back = before ? goal.zoom / before : 0.7;
        goal.side *= back;
        goal.focus *= back;
      }
    }

    function applyCamera() {
      const distance = distanceAt(view.zoom);
      const focusY = CENTRE_Y + view.focus;
      tree.rotation.y = view.yaw;
      const fov = lerp(wide, NEAR_FOV, view.zoom);
      if (Math.abs(fov - camera.fov) > 0.001 || resized) {
        resized = false;
        camera.fov = fov;
        camera.updateProjectionMatrix();
        uScale.value = height * ratio / (2 * Math.tan(fov * Math.PI / 360));
      }
      camera.position.set(view.side, focusY + Math.sin(view.pitch) * distance, Math.cos(view.pitch) * distance);
      camera.lookAt(view.side, focusY, 0);
      camera.updateMatrixWorld();
      plaza.hideFrom(camera.position.z - (10 - Math.abs(view.side)) / (Math.tan(fov * Math.PI / 360) * camera.aspect));
    }

    // ---- 해상도 ----
    const maxRatio = Math.min(global.devicePixelRatio || 1, coarse ? 1.75 : 2);
    const MIN_RATIO = 0.75;
    let ratio = maxRatio, resized = true;
    function resize() {
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // 제목과 아래 버튼이 가리는 만큼 비워 두고 트리가 다 들어오는 거리를 잡는다.
      const half = Math.tan(FOV * Math.PI / 360);
      const usable = clamp((height - 170) / height, 0.55, 0.85);
      const need = TREE_SCALE * Math.max(7.9 / (2 * usable), 5.5 / (2 * camera.aspect)); // 화면 절반에 들어와야 하는 길이
      far = Math.min(FAR_MAX, need / half + 1);
      wide = Math.max(FOV, Math.atan(need / (far - 1)) * 360 / Math.PI);
      resized = true;
      // 크기를 바꾸면 캔버스가 비워진다. 창이 열려 멈춰 있을 때(화면 키보드 등)도 한 번은 그린다.
      if (paused) { applyCamera(); renderer.render(scene, camera); }
      wake();
    }

    // 최근 프레임이 계속 느리면 해상도를 한 단계 낮춘다. 다시 올리지는 않는다(오르내림 방지).
    let slow = 0, measured = 0;
    function adaptQuality(delta) {
      measured++;
      if (delta > 27) slow++;
      if (measured < 45) return;
      if (slow > 22 && ratio > MIN_RATIO) {
        ratio = Math.max(MIN_RATIO, ratio - 0.35);
        resize();
      }
      slow = measured = 0;
    }

    // ---- 그리기 ----
    let frame = 0, last = 0, running = false, paused = false, dirty = 0, compiled = false;
    function wake() {
      dirty = 40;
      if (running || paused || !compiled || document.hidden) return;
      running = true;
      last = 0;
      frame = requestAnimationFrame(tick);
    }
    function sleep() {
      cancelAnimationFrame(frame);
      running = false;
    }

    function tick(now) {
      frame = requestAnimationFrame(tick);
      const delta = last ? now - last : 16.7;
      // 휴대폰에서 만지지 않고 보기만 할 때는 초당 30번만 그려 발열과 배터리를 아낀다.
      const calm = coarse && !dragging && now - lastTouched > 2500 && uGrow.value === growGoal && plaza.settled;
      if (last && delta < (calm ? 30 : 13)) return; // 120Hz 화면에서도 60번만 그린다
      last = now;
      if (!calm && delta < 200) adaptQuality(delta);
      const dt = Math.min(delta, 50) / 1000;

      if (!reduceMotion) {
        uTime.value += dt;
        if (!dragging && now - lastTouched > 5000 && goal.zoom < 0.2 && !hung[DRAFT]) goal.yaw += dt * 0.12;
      }
      if (!dragging && Math.abs(spin) > 0.0004) {
        goal.yaw += spin * dt * 60;
        spin *= Math.pow(0.94, dt * 60);
      }
      plaza.tick(dt);
      const grow = growGoal - uGrow.value;
      if (grow) uGrow.value += Math.sign(grow) * Math.min(Math.abs(grow), growSpeed * dt);
      const ease = 1 - Math.pow(0.0008, dt * (dragging ? 2.4 : 1));
      Object.keys(view).forEach(k => { view[k] += (goal[k] - view[k]) * ease; });

      for (let i = 0; i < NOTE_COUNT; i++) {
        const h = hung[i];
        if (!h) continue;
        if (h.scale < 1) h.scale = Math.min(1, h.scale + dt * 1.9);
        const s = clamp(h.scale, 0, 1) - 1;
        const pop = h.scale <= 0 ? 0 : 1 + 2.4 * s * s * s + 1.4 * s * s;
        const lift = anim[i * 4 + 3] + ((i === hovered || i === DRAFT ? 1 : 0) - anim[i * 4 + 3]) * Math.min(1, dt * 12);
        anim[i * 4 + 3] = lift;
        anim[i * 4] = pop * (1 + lift * (i === DRAFT ? 0.45 : 0.14)); // 고르는 중인 내 것은 눈에 띄게 크게
      }
      animAttr.needsUpdate = true;

      applyCamera();
      renderer.render(scene, camera);
      if (reduceMotion && !dragging && --dirty <= 0) sleep();
    }

    // ---- 조작 ----
    // 가까운 쪽(카메라를 보는) 포스트잇만, 화면에 비친 중심에서 가장 가까운 것을 고른다.
    function pick(x, y, slack) {
      const rect = canvas.getBoundingClientRect();
      const px = x - rect.left, py = y - rect.top;
      let best = -1, bestDistance = Infinity;
      tree.updateMatrixWorld();
      const facing = view.yaw - Math.atan2(camera.position.x, camera.position.z);
      // 자리를 고르는 동안에는 내 포스트잇만 잡힌다.
      for (let i = hung[DRAFT] ? DRAFT : 0; i < NOTE_COUNT; i++) {
        if (!hung[i]) continue;
        const angle = hung[i].angle + facing;
        if (Math.cos(angle) < 0.12) continue;
        vA.copy(hung[i].centre).applyMatrix4(fir.matrixWorld);
        const depth = vA.distanceTo(camera.position);
        vA.project(camera);
        const sx = (vA.x + 1) / 2 * width, sy = (1 - vA.y) / 2 * height;
        const half = NOTE_SIZE * TREE_SCALE / 2 * height / (2 * Math.tan(camera.fov * Math.PI / 360) * depth);
        const dx = Math.abs(px - sx), dy = Math.abs(py - sy);
        if (dx > half * Math.max(0.35, Math.cos(angle)) + slack || dy > half + slack) continue;
        const d = dx * dx + dy * dy;
        if (d < bestDistance) { bestDistance = d; best = i; }
      }
      return best;
    }

    const pointers = new Map();
    let dragging = false, carrying = false, panning = false, moved = 0, pinch = null, downAt = 0;

    function touched() { lastTouched = performance.now(); wake(); }
    // 두 손가락의 가운데와 벌어진 거리
    function pinchNow() {
      const [a, b] = Array.from(pointers.values());
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
    }

    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button > 1) return;
      // 휠을 누르고 끌면 옮긴다. 휠 버튼이 없는 노트북에서는 Shift 를 누르고 끈다.
      panning = e.pointerType === 'mouse' && (e.button === 1 || e.shiftKey);
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) { moved = 0; downAt = performance.now(); }
      if (pointers.size === 2) pinch = pinchNow();
      if (pointers.size > 1 || panning) moved = 99; // 누른 것으로 치지 않는다
      // 쪽지는 누른 곳에서 빈자리로 조금 비켜 붙고 손끝보다 작다. 손가락은 근처만 짚어도 잡히게 한다.
      carrying = pointers.size === 1 && !panning && !!hung[DRAFT] && pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 8 : 28) === DRAFT;
      dragging = true;
      spin = 0;
      goal.yaw = view.yaw;
      touched();
    });
    canvas.addEventListener('pointermove', e => {
      const p = pointers.get(e.pointerId);
      if (!p) {
        if (e.pointerType !== 'mouse') return;
        const over = pick(e.clientX, e.clientY, 0);
        if (over !== hovered) {
          hovered = over;
          canvas.classList.toggle('is-over-note', over >= 0);
          wake();
        }
        return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 2) {
        const now = pinchNow();
        pan(now.x - pinch.x, now.y - pinch.y);
        // 나란히 끌 때의 작은 떨림은 확대·축소로 치지 않는다.
        now.zooming = pinch.zooming || Math.abs(now.gap - pinch.gap) > 22;
        if (now.zooming) zoomTo(goal.zoom + (now.gap - pinch.gap) / 260, now.x, now.y);
        else now.gap = pinch.gap;
        pinch = now;
      } else if (panning) {
        pan(dx, dy);
      } else {
        moved += Math.abs(dx) + Math.abs(dy);
        if (carrying) { moveDraft(p.x, p.y, false); touched(); return; }
        const speed = lerp(0.0085, 0.0032, view.zoom);
        goal.yaw += dx * speed;
        spin = dx * speed * 0.8;
        // 멀리서는 위아래로 끌면 내려다보는 각도, 가까이에서는 보는 높이가 바뀐다.
        const near = smooth(0.1, 0.5, view.zoom);
        goal.pitch = clamp(goal.pitch + dy * 0.004 * (1 - near), -0.04, 0.6);
        goal.focus = clamp(goal.focus + dy * 0.0062 * near, FOCUS_MIN, FOCUS_MAX);
      }
      touched();
    });
    function release(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) return;
      dragging = false;
      touched();
      const tapped = e.type === 'pointerup' && moved < 8 && performance.now() - downAt < 600;
      if (hung[DRAFT]) {
        // 끌던 것은 놓은 자리에, 쪽지 바깥을 톡 누르면 누른 자리에 붙인다.
        if (tapped ? pick(e.clientX, e.clientY, 0) !== DRAFT : carrying && moved >= 8) moveDraft(e.clientX, e.clientY, true);
        carrying = false;
        return;
      }
      if (tapped) {
        const i = pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 2 : 10);
        if (i >= 0 && opts.onPick) opts.onPick(hung[i].wish);
      }
    }
    canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // 브라우저의 휠 자동 스크롤을 막는다
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      zoomTo(goal.zoom - e.deltaY * (e.deltaMode ? 0.03 : 0.0011), e.clientX, e.clientY);
      touched();
    }, { passive: false });
    canvas.addEventListener('keydown', e => {
      if (hung[DRAFT] && (e.key === 'Enter' || e.key === ' ')) {
        const rect = canvas.getBoundingClientRect();
        moveDraft(rect.left + width / 2, rect.top + height / 2, true);
        e.preventDefault();
        return;
      }
      const step = { ArrowLeft: ['yaw', 0.3], ArrowRight: ['yaw', -0.3], '+': ['zoom', 0.15], '=': ['zoom', 0.15], '-': ['zoom', -0.15] }[e.key];
      if (step) goal[step[0]] += step[1];
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const sign = e.key === 'ArrowUp' ? 1 : -1;
        if (goal.zoom > 0.3) goal.focus = clamp(goal.focus + sign * 0.35, FOCUS_MIN, FOCUS_MAX);
        else goal.pitch = clamp(goal.pitch + sign * 0.08, -0.04, 0.6);
      } else return;
      goal.zoom = clamp(goal.zoom, 0, 1);
      e.preventDefault();
      touched();
    });

    document.addEventListener('visibilitychange', () => { if (document.hidden) sleep(); else wake(); });
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); sleep(); });
    canvas.addEventListener('webglcontextrestored', () => { texture.needsUpdate = true; wake(); });
    new ResizeObserver(resize).observe(canvas);
    resize();
    // 셰이더는 브라우저가 뒤에서 준비하게 두고, 다 되면 그리기 시작한다.
    const start = () => { compiled = true; wake(); };
    renderer.compileAsync(scene, camera).then(start, start);

    return {
      setWishes,
      setTotal,
      addWish,
      updateWish,
      removeWish,
      focusWish,
      showWhole,
      startPlacing,
      draftPlace,
      stopPlacing,
      // 포스트잇을 펼쳐 읽거나 쓰는 동안은 뒤 화면을 멈춰 배터리와 입력 반응을 아낀다.
      setPaused(value) {
        paused = value;
        if (value) sleep(); else { lastTouched = performance.now(); wake(); }
      },
      info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio }),
      view
    };
  }

  global.WishTreeScene = { create, PAPERS, paperOf, inkOf, randomPlace, untilUpgrade };
})(window);
