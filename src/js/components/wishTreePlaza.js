/**
 * 위시트리 뒷배경 — 도리이 광장의 크리스마스 밤.
 *
 * VRChat 광장에서 찍은 사진 9장으로 촬영 자리를 되짚어, 사진의 질감을 실제 거리의 모형에
 * 입혔다. 트리와 함께 돌리므로 어느 쪽으로 돌려도 이어지고 앞뒤가 어긋나 보인다.
 *   plaza-view  : 난간 너머 풍경 한 바퀴(위 반쪽이 0~180°, 아래 반쪽이 180~360°)
 *   plaza-floor : 바닥을 위에서 본 모습
 *   plaza-fence : 난간 한 바퀴(네 줄로 나눔)
 *   plaza-frame : 붉은 도리이 틀의 기둥과 가로대
 *
 * 좌표는 사진에서 잰 값 그대로 쓰고(가운데가 원점, -z 가 도시, +z 가 도리이 문)
 * world 그룹이 장면 크기로 키운다. 사진에는 이미 빛이 들어 있어 톤 매핑을 하지 않는다.
 *
 * 카메라는 늘 +Z 쪽에 있다. 트리보다 앞으로 돌아 나온 틀은 그리지 않아서(GLSL_CLIP)
 * 기둥이 트리를 가리지 않는다. 그 선(uHide)은 넘는 순간이 화면 밖이 되도록 장면이 옮겨 준다.
 */
(function (global) {
  'use strict';

  const PATH = '/offlineSrc/wishtree/';
  const SCALE = 2.57;
  const GROUND = -1.178;     // 바닥 높이(사진 좌표)
  const FLOOR_Y = -0.27;     // 바닥 높이(장면 좌표)
  const EDGE_R = 7.15;       // 난간
  const VIEW_TOP = 34, VIEW_BOTTOM = -7; // plaza-view 가 담은 고도(도)
  const FULL_AT = 50;        // 장식이 모두 나오는 소원 수. wishTreeScene.js 와 같다
  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;

  // 도리이 틀
  const FRAME_X = 4, PILLAR_TOP = 5.0, LEAN = 0.0675, TAPER = 0.034;
  const PILLARS = [{ z: -4.45, r: 0.4, strip: 2 }, { z: 0, r: 0.545, strip: 0 }, { z: 4.45, r: 0.4, strip: 1 }];
  const BEAMS = [{ y0: 0.36, y1: 1.15, half: 0.29, end: 5.25, row: 0, tubes: [0] }, { y0: 2.84, y1: 3.68, half: 0.5, end: 5.3, row: 2, tubes: [-0.36, 0.36] }];

  // 광장 가운데에서 본 방위(도)마다 난간 너머 첫 건물까지의 거리. 풍경은 수직으로 선 벽이다.
  // 높이에 따라 거리를 달리하면 기둥과 건물이 꺾여 보이므로 방위로만 정한다.
  const FAR_AT = [0, 15, 24, 30, 37, 45, 52, 58, 66, 75, 83, 90, 95, 100, 108, 120, 132, 142, 150, 195, 210, 225, 233, 240, 247, 255, 262, 270, 285, 300, 315, 330, 345, 360];
  const FAR = [29, 25, 22.3, 21, 19.8, 19, 18.6, 18.5, 18.7, 19.4, 20.4, 21.8, 22.4, 22, 20.6, 20, 20.6, 21.8, 23.5, 24, 23.5, 23.3, 23, 21.5, 20.3, 19.2, 18.3, 17.6, 17, 16.6, 15.6, 17, 27, 29];
  function distanceAt(a) {
    let i = 1;
    while (i < FAR_AT.length - 1 && a > FAR_AT[i]) i++;
    return FAR[i - 1] + (FAR[i] - FAR[i - 1]) * (a - FAR_AT[i - 1]) / (FAR_AT[i] - FAR_AT[i - 1]);
  }

  const GLSL_NOISE = `
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }`;
  // 아주 넓은 화면에서는 이 선이 화면 안에 들어오므로 뚝 끊지 않고 점점이 사라지게 한다.
  const GLSL_CLIP = 'if (vClip > 1.6 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))))) discard;';
  // 그림을 다 받으면 uFade 가 0 에서 1 로 간다. 그동안은 페이지의 밤하늘 색이 비친다.
  const GLSL_OUT = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor *= uFade;`;

  const MAP_VERT = `
    uniform float uHide;
    varying vec2 vUv; varying vec3 vP; varying float vClip;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vUv = vec2(uv.x, 1.0 - uv.y); vP = position; vClip = wp.z - uHide;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const VIEW_FRAG = `
    uniform sampler2D uMap; uniform float uTime; uniform float uFade;
    varying vec2 vUv; varying vec3 vP;
    void main() {
      // 물은 잔잔히 일렁인다.
      float water = smoothstep(-1.15, -1.5, vP.y);
      vec2 uv = vUv + vec2(sin(vP.y * 34.0 + uTime * 1.3) + sin(vP.y * 61.0 - uTime * 0.9), 0.0) * 0.00035 * water;
      gl_FragColor = vec4(texture2D(uMap, uv).rgb, 1.0) * uFade;
    }`;
  const FENCE_FRAG = `
    uniform sampler2D uMap; uniform float uFade;
    varying vec2 vUv; varying float vClip;
    void main() {
      ${GLSL_CLIP}
      gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0) * uFade;
    }`;
  // 바닥의 눈과 언덕 밑 그늘은 그림에 이미 들어 있다. 여기서는 장식이 늘수록 밝아지는 트리 불빛만 더한다.
  const FLOOR_FRAG = `
    uniform sampler2D uMap; uniform float uGrow; uniform float uFade;
    varying vec2 vUv; varying vec3 vP;
    void main() {
      vec3 c = texture2D(uMap, vUv).rgb;
      c += c * vec3(0.42, 0.20, 0.03) * smoothstep(3.6, 1.0, length(vP.xz)) * (0.25 + 0.75 * min(uGrow / ${FULL_AT}.0, 1.0));
      gl_FragColor = vec4(c, 1.0) * uFade;
    }`;
  // 난간과 물 건너 사이의 물. 위에서 내려다볼 때만 보인다.
  const WATER_FRAG = `
    uniform float uTime; uniform float uFade;
    varying vec3 vP;
    ${GLSL_NOISE}
    void main() {
      float wave = noise(vP.xz * vec2(1.6, 3.4) + uTime * 0.16) * 0.6 + noise(vP.xz * vec2(5.0, 8.0) - uTime * 0.22) * 0.4;
      vec3 c = mix(vec3(0.05, 0.17, 0.27), vec3(0.16, 0.42, 0.54), smoothstep(0.4, 0.85, wave) * 0.8);
      c += vec3(0.5, 0.24, 0.08) * smoothstep(-6.0, -12.0, vP.z) * smoothstep(0.55, 0.85, wave);
      gl_FragColor = vec4(c, 1.0) * uFade;
    }`;

  // 지붕·리스처럼 사진 질감이 없는 것. 색(빛 포함)은 꼭짓점에 구워 두었고 붓 자국만 덧입힌다.
  const PAINT_VERT = `
    uniform float uHide;
    attribute vec3 color; attribute float aBrush;
    varying vec3 vColor; varying vec3 vP; varying float vBrush; varying float vClip;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vColor = color; vP = position; vBrush = aBrush; vClip = wp.z - uHide;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const PAINT_FRAG = `
    uniform float uFade;
    varying vec3 vColor; varying vec3 vP; varying float vBrush; varying float vClip;
    ${GLSL_NOISE}
    void main() {
      ${GLSL_CLIP}
      vec2 q = vec2(vP.x + vP.z * 1.3, vP.y);
      float brush = noise(q * vec2(5.0, 9.0)) * 0.6 + noise(q * vec2(12.0, 40.0)) * 0.4;
      gl_FragColor = vec4(vColor * mix(1.0, 0.45 + brush, vBrush) * 0.55, 1.0); ${GLSL_OUT}
    }`;

  // 네온관. 늘 카메라를 보는 띠 하나에 관과 번지는 빛을 함께 그린다.
  const NEON_VERT = `
    uniform float uHide;
    attribute vec3 aFrom; attribute vec3 aTo;
    varying vec2 vQ; varying float vClip; varying float vLength;
    void main() {
      vec3 a = (modelMatrix * vec4(aFrom, 1.0)).xyz, b = (modelMatrix * vec4(aTo, 1.0)).xyz;
      vec3 dir = normalize(b - a);
      vec3 at = mix(a, b, position.x + 0.5);
      vec3 side = normalize(cross(dir, cameraPosition - at));
      vLength = distance(a, b);
      vQ = vec2((position.x + 0.5) * vLength, position.y * 2.0);
      at += side * position.y * 2.6;
      vClip = at.z - uHide;
      gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    }`;
  const NEON_FRAG = `
    uniform float uFade;
    varying vec2 vQ; varying float vClip; varying float vLength;
    void main() {
      ${GLSL_CLIP}
      float d = abs(vQ.y);
      float ends = smoothstep(0.0, 0.5, min(vQ.x, vLength - vQ.x));
      vec3 c = vec3(0.20, 0.58, 0.36) * (pow(1.0 - d, 2.4) * 0.5 + pow(1.0 - d, 9.0) * 0.6) * ends;
      c += vec3(0.80, 1.0, 0.82) * smoothstep(0.062, 0.036, d);
      gl_FragColor = vec4(c * uFade, 0.0);
    }`;

  // 꼬마전구. aLight: 크기, 깜빡이는 위상, 깜빡이는 정도
  const LAMP_VERT = `
    attribute vec3 aTint; attribute vec3 aLight;
    uniform float uTime; uniform float uScale; uniform float uHide;
    varying vec3 vColor; varying float vClip;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vec4 mv = viewMatrix * wp;
      vClip = wp.z - uHide;
      vColor = aTint * (1.0 - aLight.z * (0.5 + 0.5 * sin(uTime * 1.6 + aLight.y)));
      gl_PointSize = aLight.x * uScale / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const LAMP_FRAG = `
    uniform float uFade;
    varying vec3 vColor; varying float vClip;
    void main() {
      ${GLSL_CLIP}
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = pow(max(1.0 - d, 0.0), 2.6) * 0.75 + smoothstep(0.24, 0.15, d);
      if (a < 0.004) discard;
      gl_FragColor = vec4(vColor * a * uFade, 0.0);
    }`;

  /**
   * ctx: { THREE, parent, shader, random, wake, upload, anisotropy } — 장면(wishTreeScene.js)이 쓰는 것을 빌린다.
   * 돌려주는 tick(dt) 를 프레임마다 부르면 그림이 준비된 뒤 서서히 나타난다.
   */
  function build(ctx) {
    const { THREE, parent, random } = ctx;
    const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const rgb = hex => new THREE.Color(hex);
    const uFade = { value: 0 }, uHide = { value: 1.5 };
    const world = new THREE.Group();
    world.scale.setScalar(SCALE);
    world.position.y = FLOOR_Y - GROUND * SCALE;
    world.visible = false;
    parent.add(world);

    const ADD = {
      transparent: true, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
    };
    function shader(vertex, fragment, map, extra) {
      const material = ctx.shader(vertex, fragment, Object.assign({ side: THREE.DoubleSide }, extra));
      material.uniforms.uFade = uFade;
      material.uniforms.uHide = uHide;
      if (map) material.uniforms.uMap = map;
      return material;
    }
    // 그리는 순서: 트리(0) → 틀 → 난간·바닥 → 풍경. 가까운 것부터 그려 가려질 화소를 칠하지 않는다.
    function add(mesh, order) {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      world.add(mesh);
      return mesh;
    }
    function geometryOf(attributes, index) {
      const g = new THREE.BufferGeometry();
      Object.keys(attributes).forEach(k => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(attributes[k][1]), attributes[k][0])));
      if (index) g.setIndex(index);
      return g;
    }
    // (cols+1)x(rows+1) 꼭짓점의 그물. vertex(i, j) → [x, y, z, u, v]
    function grid(out, cols, rows, vertex) {
      const start = out.position.length / 3;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const [x, y, z, u, v] = vertex(i, j);
        out.position.push(x, y, z);
        out.uv.push(u, v);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const a = start + j * (cols + 1) + i, b = a + cols + 1;
        out.index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const sheet = () => ({ position: [], uv: [], index: [] });
    const meshOf = s => geometryOf({ position: [3, s.position], uv: [2, s.uv] }, s.index);

    // ---- 그림 ----
    // 압축을 푸는 일은 createImageBitmap 이 다른 스레드에서 한다. 그동안 화면이 멈추지 않는다.
    const waiting = [];
    function map(name, mipmap) {
      const uniform = { value: null };
      waiting.push(fetch(PATH + name + '.webp').then(res => {
        if (!res.ok) throw new Error(name + ' ' + res.status);
        return res.blob();
      }).then(blob => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(bitmap => {
        const t = uniform.value = new THREE.CanvasTexture(bitmap);
        t.flipY = false; // 비트맵은 올릴 때 뒤집을 수 없어 MAP_VERT 에서 뒤집는다
        if (mipmap) { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = ctx.anisotropy; }
        else { t.generateMipmaps = false; t.minFilter = t.magFilter; }
        return t;
      }));
      return uniform;
    }

    // ---- 난간 너머 풍경 ----
    function buildView() {
      const s = sheet();
      const rows = [34, 30, 26, 22, 18, 14, 10, 7, 4, 2, 0, -2, -4, -5.5, -7];
      [0, 1].forEach(half => grid(s, 72, rows.length - 1, (i, j) => {
        const a = half * 180 + i * 2.5, e = rows[j], r = distanceAt(a);
        const v = (VIEW_TOP - e) / (VIEW_TOP - VIEW_BOTTOM);
        return [Math.sin(a * RAD) * r, Math.tan(e * RAD) * r, Math.cos(a * RAD) * r, i / 72, 1 - (half + 0.001 + v * 0.998) / 2];
      }));
      add(new THREE.Mesh(meshOf(s), shader(MAP_VERT, VIEW_FRAG, map('plaza-view', false))), 4);
    }

    // ---- 바닥·난간·물 ----
    function ring(from, to, y, uvSize) {
      const s = sheet();
      grid(s, 72, 1, (i, j) => {
        const a = i / 72 * TAU, r = j ? to : from, x = Math.sin(a) * r, z = Math.cos(a) * r;
        return [x, y, z, 0.5 + x / uvSize, 0.5 - z / uvSize];
      });
      return meshOf(s);
    }
    function buildGround() {
      add(new THREE.Mesh(ring(0, EDGE_R, GROUND, 14.4), shader(MAP_VERT, FLOOR_FRAG, map('plaza-floor', true))), 2);
      // 물은 풍경 벽의 아랫단까지 이어진다.
      const water = sheet();
      grid(water, 144, 1, (i, j) => {
        const a = i * 2.5, r = j ? distanceAt(a) : EDGE_R;
        return [Math.sin(a * RAD) * r, j ? Math.tan(VIEW_BOTTOM * RAD) * r : -1.78, Math.cos(a * RAD) * r, 0, 0];
      });
      add(new THREE.Mesh(meshOf(water), shader(MAP_VERT, WATER_FRAG)), 3);
      const s = sheet();
      for (let k = 0; k < 4; k++) grid(s, 24, 1, (i, j) => {
        const a = (k + i / 24) / 4 * TAU;
        return [Math.sin(a) * EDGE_R, j ? GROUND : -0.878, Math.cos(a) * EDGE_R, i / 24, 1 - (k + (j ? 0.97 : 0.02)) / 4];
      });
      add(new THREE.Mesh(meshOf(s), shader(MAP_VERT, FENCE_FRAG, map('plaza-fence', true))), 2);
    }

    // ---- 사진 질감이 없는 부분을 모으는 그릇 ----
    const paint = { position: [], color: [], brush: [] };
    const lamps = { position: [], tint: [], light: [] };
    const neon = { from: [], to: [] };
    const SNOW = rgb('#b4c3e0');
    const P = v3(), N = v3(), C = new THREE.Color(), q = new THREE.Quaternion();
    function at(p, ry, rx, rz) {
      q.setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ'));
      return new THREE.Matrix4().compose(p, q, v3(1, 1, 1));
    }
    // color: 색 또는 함수(위치, 법선, 담을 색). snowy 면 윗면에 눈이 쌓인다.
    function solid(geometry, matrix, color, { snowy = true, brush = 1 } = {}) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      g.applyMatrix4(matrix);
      const p = g.getAttribute('position'), n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        P.fromBufferAttribute(p, i);
        N.fromBufferAttribute(n, i);
        const white = snowy && N.y > 0.3;
        if (typeof color === 'function') color(P, N, C); else C.copy(color).multiplyScalar(0.6 + 0.3 * N.y + 0.3 * Math.max(0, -N.x * Math.sign(P.x)));
        if (white) C.copy(SNOW);
        paint.position.push(P.x, P.y, P.z);
        paint.color.push(C.r, C.g, C.b);
        paint.brush.push(white ? 0 : brush);
      }
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    function lamp(p, tint, size, blink) {
      lamps.position.push(p.x, p.y, p.z);
      lamps.tint.push(tint.r, tint.g, tint.b);
      lamps.light.push(size, random() * TAU, blink);
    }

    // ---- 양옆의 붉은 도리이 틀 ----
    const XMAS = [new THREE.Color(1.0, 0.62, 0.22), new THREE.Color(1.0, 0.16, 0.10), new THREE.Color(1.0, 0.80, 0.42), new THREE.Color(0.18, 0.92, 0.38), new THREE.Color(0.28, 0.55, 1.0)];
    const RED = rgb('#8f3020'), WOOD = rgb('#5a231a'), ROOF = rgb('#241a1c'), UNDER = rgb('#335a43');
    const axisX = (side, y) => side * (FRAME_X - LEAN * (y - GROUND));
    const radiusAt = (r, y) => r * (1 - TAPER * (y - GROUND));
    function buildFrames() {
      const s = sheet();
      [-1, 1].forEach(side => {
        PILLARS.forEach(p => {
          // 사진에 담긴 안쪽 면을 뒤로 돌아가며 뒤집어 잇는다.
          const facing = [1.57, 1.72, 1.35][p.strip];
          grid(s, 24, 5, (i, j) => {
            const y = GROUND + (PILLAR_TOP + 0.05 - GROUND) * (1 - j / 5), r = radiusAt(p.r, y), a = i / 24 * TAU - Math.PI + facing;
            const turn = (i / 24 - 0.5) * TAU / 1.75; // 100° 가 그림 한 폭
            const u = Math.abs(((turn + 0.5) % 2 + 2) % 2 - 1);
            return [axisX(side, y) - side * Math.sin(a) * r, y, p.z + Math.cos(a) * r, (p.strip + 0.03 + (1 - u) * 0.94) * 0.125, 0.004 + 0.992 * (1 - j / 5)];
          });
          const top = PILLAR_TOP, x = axisX(side, top), w = p.r * 1.65;
          solid(box(w * 1.7, 0.2, w * 1.7), at(v3(x, top + 0.06, p.z)), RED);
          solid(box(w * 2.05, 0.26, w * 2.05), at(v3(x, top + 0.28, p.z)), WOOD);
          solid(new THREE.CylinderGeometry(0.06, w * 2.05, 0.5, 4), at(v3(x, top + 0.64, p.z), Math.PI / 4), ROOF, { snowy: false });
          solid(new THREE.CylinderGeometry(0.05, w * 1.72, 0.44, 4), at(v3(x, top + 0.72, p.z), Math.PI / 4), SNOW, { brush: 0 });
          // 가로대 위에 얹힌 작은 지붕
          BEAMS.forEach(b => {
            const bx = axisX(side, b.y1), reach = radiusAt(p.r, b.y1) + 0.2;
            [-1, 1].forEach(k => {
              solid(box(b.half * 1.2, 0.24, 0.3), at(v3(side * FRAME_X, b.y1 + 0.22, p.z + k * reach)), WOOD, { snowy: false });
              solid(box(b.half * 1.9, 0.06, 0.5), at(v3((bx + side * FRAME_X) / 2, b.y1 + 0.39, p.z + k * (reach + 0.05)), 0, k * 0.22), RED);
            });
          });
        });
        BEAMS.forEach(b => {
          const y = b.y0, inner = side * (FRAME_X - b.half), outer = side * (FRAME_X + b.half), row = b.row + (side > 0 ? 4 : 0);
          const spans = [[-4.45, 0, 0], [0, 4.45, 1], [-b.end, -4.45, 0], [4.45, b.end, 1]];
          [inner, outer].forEach(x => spans.forEach(([from, to, half], k) => grid(s, 1, 1, (i, j) => {
            // 양 끝의 짧은 토막은 그림의 끝자락만 쓴다.
            const u = k < 2 ? i : (half ? 0.82 + i * 0.18 : i * 0.18);
            return [x, j ? y : b.y1, i ? to : from, 0.375 + 0.625 * (0.004 + u * 0.992), 1 - (row + half + (j ? 0.985 : 0.015)) / 8];
          })));
          const length = b.end * 2;
          [-1, 1].forEach(k => solid(box(b.half * 2, b.y1 - y, 0.01), at(v3(side * FRAME_X, (y + b.y1) / 2, k * b.end)), WOOD));
          solid(box(b.half * 2, 0.01, length), at(v3(side * FRAME_X, y, 0)), UNDER, { snowy: false, brush: 0.3 });
          solid(box(b.half * 2 + 0.26, 0.11, length + 0.34), at(v3(side * FRAME_X, b.y1 + 0.055, 0)), WOOD);
          b.tubes.forEach(dx => [[-4.05, -0.52], [0.52, 4.05]].forEach(([from, to]) => {
            neon.from.push(side * FRAME_X + dx, y - 0.02, from);
            neon.to.push(side * FRAME_X + dx, y - 0.02, to);
          }));
          // 가로대에 늘어뜨린 꼬마전구
          [-1, 1].forEach(half => {
            for (let i = 0; i <= 26; i++) {
              const u = i / 26, drop = Math.abs(Math.sin(u * Math.PI * 3));
              lamp(v3(inner - side * 0.05, b.y1 - 0.02 - drop * 0.24, half * (0.5 + u * 3.6)), XMAS[i % XMAS.length], 0.36, 0.5);
            }
          });
        });
        // 기둥에 건 리스
        PILLARS.forEach(p => {
          const y = 2.05, x = axisX(side, y), inward = Math.atan2(-x, -p.z), r = radiusAt(p.r, y) + 0.05, size = p.r * 0.54;
          const right = v3(Math.cos(inward), 0, -Math.sin(inward)), front = v3(Math.sin(inward), 0, Math.cos(inward));
          const c = v3(x, y, p.z).addScaledVector(front, r);
          const leaf = (pos, n, out) => out.set('#1d5a2c').multiplyScalar(0.55 + 0.6 * Math.max(0, n.y) + 0.35 * random());
          solid(new THREE.TorusGeometry(size, size * 0.27, 9, 26), at(c, inward), leaf, { snowy: false, brush: 0.6 });
          for (let i = 0; i < 9; i++) {
            const a = i / 9 * TAU + 0.3;
            lamp(c.clone().addScaledVector(right, Math.cos(a) * size).addScaledVector(front, 0.09).add(v3(0, Math.sin(a) * size, 0)), XMAS[i % 3], 0.3, 0.4);
          }
          const bow = rgb('#d3192b').multiplyScalar(1.7), knot = c.clone().addScaledVector(front, 0.1).add(v3(0, -size, 0));
          [-1, 1].forEach(k => {
            solid(box(0.14, 0.09, 0.04), at(knot.clone().addScaledVector(right, k * 0.085), inward, 0, k * 0.35), bow, { snowy: false, brush: 0 });
            solid(box(0.05, 0.21, 0.024), at(knot.clone().addScaledVector(right, k * 0.05).add(v3(0, -0.13, 0)), inward, 0, k * 0.22), bow, { snowy: false, brush: 0 });
          });
        });
      });
      add(new THREE.Mesh(meshOf(s), shader(MAP_VERT, FENCE_FRAG, map('plaza-frame', true))), 1);
    }

    buildFrames();
    buildGround();
    buildView();

    // ---- 그릇에 모은 것을 한 번씩만 그리게 묶는다 ----
    add(new THREE.Mesh(geometryOf({ position: [3, paint.position], color: [3, paint.color], aBrush: [1, paint.brush] }), shader(PAINT_VERT, PAINT_FRAG)), 1);
    const strips = new THREE.PlaneGeometry(1, 1), count = neon.from.length / 3;
    const tubes = new THREE.InstancedMesh(strips, shader(NEON_VERT, NEON_FRAG, null, ADD), count);
    strips.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(neon.from), 3));
    strips.setAttribute('aTo', new THREE.InstancedBufferAttribute(new Float32Array(neon.to), 3));
    add(tubes, 1);
    add(new THREE.Points(geometryOf({ position: [3, lamps.position], aTint: [3, lamps.tint], aLight: [3, lamps.light] }), shader(LAMP_VERT, LAMP_FRAG, null, ADD)), 1);

    let ready = false;
    // 한 프레임에 한 장씩 그래픽 메모리로 올린 뒤에 보여 준다. 한꺼번에 올리면 잠깐 끊긴다.
    const nextFrame = () => new Promise(done => requestAnimationFrame(done));
    Promise.all(waiting).then(async textures => {
      for (const t of textures) { await nextFrame(); ctx.upload(t); }
      ready = world.visible = true;
      ctx.wake();
    }).catch(e => console.warn('[wishtree] 배경 그림을 불러오지 못했습니다', e)); // 페이지의 밤하늘 배경만 남는다
    return {
      tick(dt) { if (ready && uFade.value < 1) uFade.value = Math.min(1, uFade.value + dt * 1.6); },
      // 이보다 카메라 쪽으로 나온 틀은 감춘다
      hideFrom(z) { uHide.value = Math.min(4, Math.max(1.5, z)); },
      get settled() { return !ready || uFade.value === 1; }
    };
  }

  global.WishTreePlaza = { build };
})(window);
