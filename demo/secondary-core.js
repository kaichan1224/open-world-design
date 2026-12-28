// 揺れものの図3つで共有する部品。
//   Sway.Piece … 揺れの計算。C# の SpringMath / SpringSolver と同じ式を、同じ順番で並べたもの
//   Sway.Toon  … アニメ調の小さな立体描画（2段の陰、輪郭線）
//   Sway.Person … 図に出てくる人物。骨と、体・髪・服の形
const Sway = (() => {
  const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---- ベクトルと四元数 ----
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const length = (a) => Math.hypot(a[0], a[1], a[2]);
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const unit = (a, fallback = [0, 0, 0]) => { const l = length(a); return l > 1e-8 ? mul(a, 1 / l) : fallback; };
  const NONE = [0, 0, 0, 1];
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
  const qunit = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
  const rotate = (q, v) => {
    const t = mul(cross(q, v), 2);
    return add(add(v, mul(t, q[3])), cross(q, t));
  };
  const axisAngle = (axis, angle) => [...mul(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
  const euler = (x, y, z) => qmul(qmul(axisAngle([0, 1, 0], y), axisAngle([1, 0, 0], x)), axisAngle([0, 0, 1], z));
  const nlerp = (a, b, t) => {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    return qunit(a.map((v, i) => lerp(v, b[i] * s, t)));
  };
  const perpendicular = (axis) => unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]);
  const fromTo = (from, to) => {
    const c = dot(from, to);
    return c < -0.9999 ? axisAngle(perpendicular(from), Math.PI) : qunit([...cross(from, to), 1 + c]);
  };
  const join = (parent, position, rotation = NONE) => ({
    p: add(parent.p, rotate(parent.q, position)), q: qmul(parent.q, rotation),
  });

  // ---- SpringMath と同じ式 ----
  const PI2 = Math.PI * 2, GRAVITY = 9.81, DOWN = [0, -1, 0];
  const stepCount = (dt, perSecond, max) => (dt <= 0 ? 0 : clamp(Math.round(dt * perSecond), 1, max));
  const strengthOf = (frequency, ratio, dt) => { const a = PI2 * frequency * dt; return [a * a, 2 * ratio * a]; };
  const pushOut = (position, start, end, radius) => {
    const axis = sub(end, start);
    const along = clamp(dot(sub(position, start), axis) / Math.max(dot(axis, axis), 1e-8));
    const nearest = add(start, mul(axis, along)), offset = sub(position, nearest), d2 = dot(offset, offset);
    if (d2 >= radius * radius) return null;
    const normal = d2 > 1e-8 ? mul(offset, 1 / Math.sqrt(d2)) : perpendicular(unit(axis, [0, 1, 0]));
    return { position: add(nearest, mul(normal, radius)), normal, along };
  };
  const limitAngle = (direction, axis, max) => {
    const c = dot(direction, axis);
    if (c >= Math.cos(max)) return direction;
    const side = unit(sub(direction, mul(axis, c)), perpendicular(axis));
    return add(mul(axis, Math.cos(max)), mul(side, Math.sin(max)));
  };

  // ---- 部品1つ ----
  class Piece {
    /** chains: [{ anchor, position, rotation, bones, spacing, outward }]。anchor は人物の骨の名前 */
    constructor({ chains, settings, carrier, linked = false, loop = false, layers = [], lead = 0 }) {
      Object.assign(this, { settings, carrier, layers, lead, linked, points: [], links: [], starts: [], isReset: true });
      for (const chain of chains) {
        const start = this.points.length;
        this.starts.push(start);
        for (let i = 0; i <= chain.bones; i++) {
          this.points.push({
            parent: i ? start + i - 1 : -1, anchor: chain.anchor, depth: i / chain.bones,
            rest: i ? [0, -chain.spacing, 0] : chain.position, base: i ? NONE : chain.rotation || NONE,
            outward: chain.outward || null, x: [0, 0, 0], v: [0, 0, 0], target: [0, 0, 0], frame: NONE, from: [0, 0, 0],
          });
        }
      }
      if (!linked) return;
      const pairs = loop ? chains.length : chains.length - 1;
      const rest = this.points.map((point, i) => this.#restPosition(i, chains));
      for (let c = 0; c < pairs; c++) {
        const next = (c + 1) % chains.length;
        for (let r = 1; r <= Math.min(chains[c].bones, chains[next].bones); r++) {
          const a = this.starts[c] + r, b = this.starts[next] + r;
          this.links.push({ a, b, rest: length(sub(rest[a], rest[b])) });
        }
      }
    }

    #restPosition(index, chains) {
      const chain = chains[this.starts.findLastIndex((start) => start <= index)];
      const row = index - this.starts.findLast((start) => start <= index);
      return add(chain.position, rotate(chain.rotation || NONE, [0, -chain.spacing * row, 0]));
    }

    world(index) { return add(this.origin, this.points[index].x); }
    chain(index) { const s = this.starts[index], e = this.starts[index + 1] ?? this.points.length; return Array.from({ length: e - s }, (_, i) => this.world(s + i)); }

    /** bones: { 名前: { p, q } }、capsules: [{ a, b, r, layer, thigh }] */
    update(dt, bones, capsules, { wind = [0, 0, 0], gust = () => 1, stepsPerSecond = 120, method = 'implicit', maxSteps = 16 } = {}) {
      const carrier = bones[this.carrier];
      this.bones = bones;
      this.origin = carrier.p;
      this.wind = wind; this.gust = gust; this.method = method;
      const s = this.settings;
      if (this.isReset) {
        this.#gather(capsules, null);
        this.#reset();
        this.isReset = false;
      } else {
        const move = sub(carrier.p, this.lastCarrier.p), turn = qmul(carrier.q, qinv(this.lastCarrier.q));
        const isWhole = dt <= 0 || length(move) > 2;
        let delayed = isWhole ? [0, 0, 0] : mul(move, s.inertia);
        const limit = s.maxSpeed * dt, l = length(delayed);
        if (l > limit && l > 0) delayed = mul(delayed, limit / l);
        const carried = isWhole ? turn : this.#carriedTurn(turn, s.inertia, dt);
        for (const point of this.points) {
          point.x = sub(rotate(carried, point.x), delayed);
          point.target = sub(rotate(carried, point.target), delayed);
          point.v = rotate(carried, point.v);
          point.frame = qmul(carried, point.frame);
        }
        this.#gather(capsules, (p) => sub(rotate(carried, sub(p, this.lastCarrier.p)), delayed), dt);
        this.#advance(dt, stepCount(dt, stepsPerSecond, maxSteps));
      }
      this.lastCarrier = carrier;
      this.lastCapsules = capsules;
    }

    /** 計算せず、作った形のまま体に付ける。次に update したときは、この形から始まる */
    hold(bones) {
      this.bones = bones; this.origin = bones[this.carrier].p; this.capsules = []; this.isReset = true;
      this.points.forEach((point, i) => {
        if (point.parent < 0) ({ x: point.x, frame: point.frame } = this.#placeRoot(point));
        else { point.x = this.#rest(i); point.frame = qmul(this.points[point.parent].frame, point.base); }
      });
    }

    #carriedTurn(turn, inertia, dt) {
      const angle = 2 * Math.acos(Math.min(Math.abs(turn[3]), 1));
      if (angle < 1e-4) return turn;
      return nlerp(NONE, turn, 1 - Math.min(angle * inertia, 12 * dt) / angle);
    }

    #gather(capsules, carry, dt) {
      this.capsules = capsules.map((capsule, i) => {
        const goalA = sub(capsule.a, this.origin), goalB = sub(capsule.b, this.origin), last = this.lastCapsules?.[i];
        const a = carry && last ? carry(last.a) : goalA, b = carry && last ? carry(last.b) : goalB;
        const rate = carry && dt > 0 ? 1 / dt : 0;
        return { a, b, goalA, goalB, va: mul(sub(goalA, a), rate), vb: mul(sub(goalB, b), rate), r: capsule.r,
          thigh: capsule.thigh, solid: this.layers.includes(capsule.layer) };
      });
    }

    #reset() {
      this.points.forEach((point, i) => {
        if (point.parent < 0) ({ x: point.x, frame: point.frame } = this.#placeRoot(point));
        else { point.x = this.#rest(i); point.frame = qmul(this.points[point.parent].frame, point.base); }
        point.target = point.x; point.v = [0, 0, 0];
      });
      const settings = this.settings, method = this.method;
      this.settings = { ...settings, damping: 1 }; this.method = 'implicit';
      this.#advance(1.5, 90);
      this.settings = settings; this.method = method;
    }

    #advance(dt, steps) {
      if (!steps) return;
      const s = this.settings, h = dt / steps, w = PI2 * (s.link ?? 14) * h;
      this.h = h;
      this.keep = Math.exp(-s.drag * h);
      this.slide = Math.pow(1 - s.friction, h * 60);
      this.linkSoftness = 1 / Math.max(w * w, 1e-6);
      for (let step = 0; step < steps; step++) {
        const blend = 1 / (steps - step);
        for (const capsule of this.capsules) { capsule.a = mix(capsule.a, capsule.goalA, blend); capsule.b = mix(capsule.b, capsule.goalB, blend); }
        this.points.forEach((point, i) => {
          if (point.parent < 0) { this.#moveRoot(point, blend, i); return; }
          this.#predict(point, i);
          if (!this.linked) this.#settle(point, i);
        });
        if (!this.linked) continue;
        for (let i = 0; i < this.links.length; i++) this.#solveLink(this.links[step & 1 ? this.links.length - 1 - i : i]);
        this.points.forEach((point, i) => { if (point.parent >= 0) this.#settle(point, i); });
      }
    }

    #placeRoot(point) {
      const anchor = this.bones[point.anchor];
      const lift = this.lead > 0 && point.outward ? this.#leadRotation(point, anchor) : NONE;
      return { x: sub(add(anchor.p, rotate(anchor.q, point.rest)), this.origin), frame: qmul(qmul(anchor.q, lift), point.base) };
    }

    #leadRotation(point, anchor) {
      let angle = 0;
      for (const capsule of this.capsules) {
        if (!capsule.thigh) continue;
        const toAnchor = qinv(anchor.q), thigh = unit(rotate(toAnchor, sub(capsule.b, capsule.a)));
        const offset = rotate(toAnchor, sub(add(capsule.a, this.origin), anchor.p)), side = unit([offset[0], 0, offset[2]]);
        const toward = Math.max(dot(thigh, point.outward), 0);
        angle = Math.max(angle, Math.atan2(toward, Math.max(-thigh[1], 1e-3)) * clamp(0.7 + 0.5 * dot(point.outward, side)));
      }
      return axisAngle(unit(cross(DOWN, point.outward), [1, 0, 0]), angle * this.lead);
    }

    #moveRoot(point, blend, index) {
      const { x, frame } = this.#placeRoot(point), s = this.settings;
      point.x = mix(point.x, x, blend);
      point.frame = nlerp(point.frame, frame, blend);
      const bakedDown = rotate(this.bones[point.anchor].q, DOWN);
      this.g = mul(sub(DOWN, mul(bakedDown, s.shapeHold)), GRAVITY * s.gravity);
      this.air = mul(this.wind, this.gust(add(point.x, this.origin), index));
    }

    #rest(index) {
      const point = this.points[index], parent = this.points[point.parent];
      return add(parent.x, rotate(parent.frame, point.rest));
    }

    #predict(point, index) {
      const s = this.settings, h = this.h, target = this.#rest(index), old = point.x;
      const frequency = s.frequency * lerp(1, s.tip, point.depth), [pull, calm] = strengthOf(frequency, s.damping, h);
      point.from = old;
      if (this.method === 'explicit') {
        // 昔ながらの「力を足すだけ」の式。硬くするか刻みを粗くすると、行き過ぎが大きくなって暴れる
        const w = PI2 * frequency, force = sub(mul(sub(target, old), w * w), mul(point.v, 2 * s.damping * w));
        point.x = add(old, mul(add(mix(this.air, point.v, this.keep), mul(add(force, this.g), h)), h));
      } else {
        const predicted = add(old, mul(mix(this.air, add(point.v, mul(this.g, h)), this.keep), h));
        const carried = add(old, sub(target, point.target));
        const force = add(mul(sub(target, predicted), pull), mul(sub(carried, predicted), calm));
        point.x = add(predicted, mul(force, 1 / (1 + pull + calm)));
      }
      point.target = target;
      if (this.linked) this.#turn(point);
    }

    #settle(point, index) {
      const s = this.settings, parent = this.points[point.parent], rest = sub(this.#rest(index), parent.x);
      const l = length(rest), axis = unit(rest, DOWN);
      let direction = unit(sub(point.x, parent.x), axis), limit = s.outer;
      if (point.outward) {
        const bend = unit(sub(direction, mul(axis, dot(direction, axis))));
        limit = lerp(s.inner, s.outer, clamp(dot(bend, rotate(parent.frame, point.outward)) * 0.5 + 0.5));
      }
      direction = limitAngle(direction, axis, limit * Math.PI / 180);
      let position = add(parent.x, mul(direction, l)), contact = null;
      for (let pass = 0; pass < 3; pass++) {
        const hit = this.#collide(position);
        if (!hit) break;
        contact = hit;
        direction = unit(sub(hit.position, parent.x), axis);
        position = add(parent.x, mul(direction, l));
      }
      let velocity = mul(sub(position, point.from), 1 / this.h);
      if (contact) {
        const relative = sub(velocity, contact.velocity);
        velocity = add(contact.velocity, mul(sub(relative, mul(contact.normal, dot(relative, contact.normal))), this.slide));
      }
      point.v = mul(velocity, Math.min(1, 25 / Math.max(length(velocity), 1e-6)));
      point.x = position;
      point.isTouching = !!contact;
      this.#turn(point);
    }

    #turn(point) {
      const parent = this.points[point.parent], axis = unit(rotate(parent.frame, point.rest), DOWN);
      point.frame = qmul(qmul(fromTo(axis, unit(sub(point.x, parent.x), axis)), parent.frame), point.base);
    }

    #collide(position) {
      let result = null;
      for (const capsule of this.capsules) {
        if (!capsule.solid) continue;
        const hit = pushOut(position, capsule.a, capsule.b, capsule.r + this.settings.radius);
        if (!hit) continue;
        position = hit.position;
        result = { position, normal: hit.normal, velocity: mix(capsule.va, capsule.vb, hit.along) };
      }
      return result;
    }

    #solveLink({ a, b, rest }) {
      const first = this.points[a], second = this.points[b], offset = sub(second.x, first.x), l = length(offset);
      const wanted = clamp(l, rest * 0.6, rest);
      const correction = l < 1e-6 || l === wanted ? [0, 0, 0] : mul(offset, (wanted - l) / l / (2 + this.linkSoftness));
      first.x = sub(first.x, correction); second.x = add(second.x, correction);
      const middle = mix(first.x, second.x, 0.5), hit = this.#collide(middle);
      if (!hit) return;
      const pushed = sub(hit.position, middle);
      first.x = add(first.x, pushed); second.x = add(second.x, pushed);
    }
  }

  // ---- アニメ調の描画 ----
  const parseColor = (text) => {
    const probe = parseColor.probe ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    probe.fillStyle = '#888'; probe.fillStyle = text; probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
  };
  const VERTEX = `
    attribute vec3 aPosition; attribute vec3 aNormal; attribute vec2 aUv;
    uniform mat4 uCamera; uniform mat4 uModel; uniform float uOutline; uniform float uAspect;
    varying vec3 vNormal; varying vec2 vUv; varying vec3 vWorld;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.0);
      vNormal = mat3(uModel) * aNormal; vUv = aUv; vWorld = world.xyz;
      vec4 clip = uCamera * world;
      if (uOutline > 0.0) {
        vec2 side = (uCamera * vec4(vNormal, 0.0)).xy * vec2(uAspect, 1.0);
        clip.xy += normalize(side + 1e-5) * uOutline * min(clip.w, 3.0) / vec2(uAspect, 1.0);
      }
      gl_Position = clip;
    }`;
  const FRAGMENT = `
    precision mediump float;
    uniform vec3 uColor; uniform vec3 uShade; uniform vec3 uLight; uniform vec3 uEye; uniform float uFlat; uniform float uFace; uniform float uStripe; uniform float uRing;
    uniform sampler2D uImage;
    varying vec3 vNormal; varying vec2 vUv; varying vec3 vWorld;
    void main() {
      if (uFlat > 0.5) { gl_FragColor = vec4(uColor, 1.0); return; }
      vec3 normal = normalize(vNormal);
      vec3 color = uColor;
      if (uStripe > 0.0 && vUv.y > uStripe && vUv.y < uStripe + 0.07) color = mix(color, vec3(1.0), 0.75);
      vec3 shade = color * uShade;
      float lit = smoothstep(0.46, 0.54, dot(normal, uLight) * 0.5 + 0.5);
      if (uFace > 0.5) lit = smoothstep(0.26, 0.32, dot(normal, uLight) * 0.5 + 0.5); // 顔は、目や頬に陰がかからない所で切り替える
      color = mix(shade, color, lit);
      if (uFace > 0.5 && vUv.x >= 0.0) { vec4 paint = texture2D(uImage, vUv); color = mix(color, paint.rgb, paint.a); }
      if (uRing > 0.5) { // 髪の輪。毛の束ごとに高さをずらす
        float wave = 0.045 * sin(atan(normal.x, normal.z) * 13.0);
        color += smoothstep(0.075, 0.045, abs(normal.y - 0.46 + wave)) * (0.1 + 0.16 * lit);
      }
      float rim = 1.0 - max(dot(normal, normalize(uEye - vWorld)), 0.0);
      color += smoothstep(0.72, 0.8, rim) * lit * 0.12;
      gl_FragColor = vec4(color, 1.0);
    }`;

  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const matrixOf = ({ p, q, size = 1 }) => {
    const x = rotate(q, [size, 0, 0]), y = rotate(q, [0, size, 0]), z = rotate(q, [0, 0, size]);
    return [...x, 0, ...y, 0, ...z, 0, ...p, 1];
  };
  const multiply = (a, b) => {
    const out = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return out;
  };

  class Toon {
    constructor() {
      this.canvas = document.createElement('canvas');
      const gl = this.gl = this.canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
      if (!gl) return;
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
      }
      ['aPosition', 'aNormal', 'aUv'].forEach((name, i) => gl.bindAttribLocation(program, i, name));
      gl.linkProgram(program); gl.useProgram(program);
      this.u = Object.fromEntries(['Camera', 'Model', 'Outline', 'Aspect', 'Color', 'Shade', 'Light', 'Eye', 'Flat', 'Face', 'Stripe', 'Ring', 'Image']
        .map((name) => [name, gl.getUniformLocation(program, `u${name}`)]));
      gl.enable(gl.DEPTH_TEST);
      gl.uniform3fv(this.u.Light, unit([-0.45, 0.6, 0.75]));
    }

    /** camera: { yaw, pitch, distance, target, fov } */
    begin(width, height, camera, shift = 0) {
      this.shift = shift;
      const ratio = Math.min(devicePixelRatio || 1, 2), w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      this.width = width; this.height = height;
      const { yaw = 0, pitch = 0, distance, target, fov = 24 } = camera;
      const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
      const eye = this.eye = add(target, mul(back, distance)), right = unit(cross([0, 1, 0], back)), up = cross(back, right);
      const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0,
        -dot(right, eye), -dot(up, eye), -dot(back, eye), 1];
      const f = 1 / Math.tan(fov * Math.PI / 360), near = 0.2, far = 40;
      const projection = [f * height / width, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
      this.camera = multiply(projection, view);
      if (this.gl) return this.#clear(eye);
      this.triangles = [];
      this.frame = (this.frame || 0) + 1;
      this.isHeld = this.frame % (this.stride || 1) !== 0;
      this.startedAt = performance.now();
    }

    #clear(eye) {
      const { gl, u } = this;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(u.Camera, false, this.camera);
      gl.uniform1f(u.Aspect, this.width / this.height); gl.uniform3fv(u.Eye, eye);
    }

    /** 立体の点が、画面のどこに見えるか（CSS の画素） */
    project([x, y, z]) {
      const m = this.camera, w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.width + this.shift,
        y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.height, scale: this.height / w };
    }

    image(canvas) {
      const { gl } = this;
      if (!gl) return null;
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    }

    upload(mesh) {
      const { gl } = this;
      if (!gl) return mesh;
      if (!mesh.vertexBuffer) { mesh.vertexBuffer = gl.createBuffer(); mesh.indexBuffer = gl.createBuffer(); }
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.DYNAMIC_DRAW);
      mesh.count = mesh.indices.length;
      return mesh;
    }

    /** WebGL が使えない端末のための代わり。三角形を2段の色で塗り、奥から順に重ねる */
    #collect(mesh, color, pose, shade) {
      const { vertices, indices } = mesh, light = unit([-0.45, 0.6, 0.75]), points = [];
      for (let i = 0; i < vertices.length; i += 8) {
        const p = vertices.slice(i, i + 3), n = vertices.slice(i + 3, i + 6);
        const world = pose ? add(pose.p, rotate(pose.q, mul(p, pose.size || 1))) : p;
        points.push({ ...this.project(world), n: pose ? rotate(pose.q, n) : n });
      }
      const css = (rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})`, bright = css(color), dark = css(color.map((v, i) => v * shade[i]));
      for (let i = 0; i < indices.length; i += 3) {
        const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
        if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= 0) continue;
        const lit = dot(add(add(a.n, b.n), c.n), light) > 0;
        this.triangles.push({ a, b, c, near: a.scale + b.scale + c.scale, fill: lit ? bright : dark });
      }
    }

    draw(mesh, color, pose, { outline = 0.0032, ink = [0.2, 0.13, 0.17], shade = [0.72, 0.66, 0.8], face = null, stripe = 0, ring = false } = {}) {
      const { gl, u } = this;
      if (!gl) { if (!this.isHeld) this.#collect(mesh, color, pose, shade); return; }
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertexBuffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([index, size, offset]) => {
        gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, size, gl.FLOAT, false, 32, offset);
      });
      gl.uniformMatrix4fv(u.Model, false, pose ? matrixOf(pose) : identity);
      gl.uniform3fv(u.Shade, shade); gl.uniform1f(u.Stripe, stripe); gl.uniform1f(u.Ring, ring ? 1 : 0);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK); gl.uniform1f(u.Outline, 0); gl.uniform1f(u.Flat, 0); gl.uniform3fv(u.Color, color);
      gl.uniform1f(u.Face, face ? 1 : 0);
      if (face) gl.bindTexture(gl.TEXTURE_2D, face);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      if (!outline) return;
      gl.cullFace(gl.FRONT); gl.uniform1f(u.Outline, outline); gl.uniform1f(u.Flat, 1); gl.uniform3fv(u.Color, ink);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    end(ctx) {
      if (this.gl) { ctx.drawImage(this.canvas, this.shift, 0, this.width, this.height); return; }
      if (!this.isHeld) {
        const paint = this.paper ||= this.canvas.getContext('2d'), ratio = this.canvas.width / this.width;
        paint.setTransform(ratio, 0, 0, ratio, 0, 0); paint.clearRect(0, 0, this.width, this.height); paint.translate(-this.shift, 0);
        paint.lineWidth = 0.8; paint.lineJoin = 'round';
        for (const { a, b, c, fill } of this.triangles.sort((m, n) => m.near - n.near)) {
          paint.fillStyle = paint.strokeStyle = fill;
          paint.beginPath(); paint.moveTo(a.x, a.y); paint.lineTo(b.x, b.y); paint.lineTo(c.x, c.y); paint.closePath(); paint.fill(); paint.stroke();
        }
        this.stride = Math.ceil((performance.now() - this.startedAt) / 20);
      }
      ctx.drawImage(this.canvas, this.shift, 0, this.width, this.height);
    }
  }

  // ---- 形を作る ----
  /** 段 × 周りの格子を、つながった面にする。at(段, 周り) が位置を返す。法線は隣との差から求める */
  const surface = (rows, columns, at, { uv = () => [-1, -1], keep = () => true, flip = false } = {}) => {
    const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => at(r, c)));
    const vertices = [], indices = [], sign = flip ? -1 : 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const across = sub(grid[r][(c + 1) % columns], grid[r][(c - 1 + columns) % columns]);
        let down = sub(grid[Math.min(r + 1, rows - 1)][c], grid[Math.max(r - 1, 0)][c]);
        let normal = cross(across, down);
        if (length(normal) < 1e-9) normal = r < rows / 2 ? sub(grid[0][0], grid[1][0]) : sub(grid[rows - 1][0], grid[rows - 2][0]);
        vertices.push(...grid[r][c], ...mul(unit(normal, [0, 1, 0]), length(cross(across, down)) < 1e-9 ? 1 : -sign), ...uv(grid[r][c], r, c));
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < columns; c++) {
        const a = r * columns + c, b = r * columns + (c + 1) % columns, d = a + columns, e = b + columns;
        if (!keep(mul(add(add(grid[r][c], grid[r + 1][c]), grid[r][(c + 1) % columns]), 1 / 3))) continue;
        if (flip) indices.push(a, b, d, b, e, d); else indices.push(a, d, b, b, d, e);
      }
    }
    return { vertices, indices };
  };
  const around = (c, columns) => { const a = c / columns * PI2; return [Math.sin(a), Math.cos(a)]; };
  const ellipsoid = (rx, ry, rz, options = {}) => {
    const rows = options.rows || 18, columns = options.columns || 28, shape = options.shape || ((p) => p);
    return surface(rows, columns, (r, c) => {
      const a = r / (rows - 1) * Math.PI, [s, k] = around(c, columns);
      return shape([Math.sin(a) * s * rx, Math.cos(a) * ry, Math.sin(a) * k * rz]);
    }, options);
  };
  /** 真下へ伸びる手足。profile: [[長さの割合, 太さ], …]。両端は丸く閉じる */
  const limb = (length, profile, columns = 14) => {
    const radiusAt = (t) => {
      for (let i = 1; i < profile.length; i++) {
        if (t <= profile[i][0]) { const [a, ra] = profile[i - 1], [b, rb] = profile[i]; const k = (t - a) / (b - a); return lerp(ra, rb, k * k * (3 - 2 * k)); }
      }
      return profile.at(-1)[1];
    };
    const caps = 5, body = 12, rows = caps * 2 + body;
    return surface(rows, columns, (r, c) => {
      const [s, k] = around(c, columns);
      let y, radius;
      if (r < caps) { const a = r / caps * Math.PI / 2, top = radiusAt(0); y = Math.cos(a) * top; radius = Math.sin(a) * top; }
      else if (r >= caps + body) { const a = (r - caps - body + 1) / caps * Math.PI / 2, low = radiusAt(1); y = -length - Math.sin(a) * low; radius = Math.cos(a) * low; }
      else { const t = (r - caps) / (body - 1); y = -length * t; radius = radiusAt(t); }
      return [s * radius, y, k * radius];
    });
  };
  /** 胴や首。profile: [[高さ, 横幅, 奥行き, 前へのずれ], …] を上から下へ */
  const lathe = (profile, columns = 24) => surface(profile.length + 2, columns, (r, c) => {
    const [y, rx, rz, z = 0] = profile[clamp(r - 1, 0, profile.length - 1)], open = r === 0 || r > profile.length ? 0.001 : 1, [s, k] = around(c, columns);
    return [s * rx * open, y, k * rz * open + z];
  });
  const spline = (points, t) => {
    const last = points.length - 1, i = Math.min(Math.floor(t * last), last - 1), k = t * last - i;
    const a = points[Math.max(i - 1, 0)], b = points[i], c = points[i + 1], d = points[Math.min(i + 2, last)];
    return [0, 1, 2].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k * k));
  };
  /** 髪の束。平たい断面で、先へ向かって細くなる。facing は束の面が向く方向 */
  const lock = (points, { width, thickness = width * 0.42, facing, belly = 0.35, sharp = 0.9, rows = 14, columns = 8 }) => surface(rows, columns, (r, c) => {
    const t = r / (rows - 1), center = spline(points, t), along = unit(sub(spline(points, Math.min(t + 0.04, 1)), spline(points, Math.max(t - 0.04, 0))), DOWN);
    const side = unit(cross(along, facing), [1, 0, 0]), front = cross(side, along);
    const size = r === 0 ? 0.02 : t < belly ? lerp(0.72, 1, t / belly) : Math.pow(Math.max(1 - Math.pow((t - belly) / (1 - belly), 1.6), 0.0004), sharp);
    const [s, k] = around(c, columns);
    return add(center, add(mul(side, s * width * size), mul(front, k * thickness * size)));
  }, { flip: true });
  /** スカート。鎖の位置をなめらかにつなぎ、ひだと厚みを付ける */
  const skirt = (chains, center, { pleats = 24, depth = 0.011, thickness = 0.006 } = {}) => {
    const columns = pleats * 4, rows = 12, count = chains.length;
    const ring = (row, u) => {
      const at = u * count, i = Math.floor(at), k = at - i;
      const pick = (n) => spline(chains[(i + n + count) % count], row);
      const a = pick(-1), b = pick(0), c = pick(1), d = pick(2);
      return [0, 1, 2].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k * k));
    };
    return surface(rows * 2, columns, (r, c) => {
      const isInner = r >= rows, t = (isInner ? rows * 2 - 1 - r : r) / (rows - 1), position = ring(t, c / columns);
      const outward = unit([position[0] - center[0], 0, position[2] - center[2]]);
      const fold = [0, 1, 0.45, -0.35][c % 4] * depth * lerp(0.15, 1, t);
      return add(position, mul(outward, fold - (isInner ? thickness : 0)));
    }, { uv: (_, r) => [0, r < rows ? r / (rows - 1) : 0] });
  };

  // ---- 人物 ----
  const paintFace = (eye, isClosed) => {
    const canvas = document.createElement('canvas'), size = canvas.width = canvas.height = 512, ctx = canvas.getContext('2d');
    ctx.translate(size / 2, size / 2);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(side * 100, 38); ctx.scale(side, 1);
      ctx.fillStyle = 'rgba(240,120,120,.32)'; ctx.beginPath(); ctx.ellipse(22, 72, 34, 15, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#3b2430';
      if (isClosed) {
        ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(-42, 6); ctx.quadraticCurveTo(0, 34, 46, 2); ctx.stroke();
      } else {
        ctx.save(); ctx.beginPath(); ctx.ellipse(0, 4, 42, 54, 0, 0, 7); ctx.clip();
        ctx.fillStyle = '#fff'; ctx.fillRect(-60, -60, 120, 130);
        const iris = ctx.createLinearGradient(0, -48, 0, 58);
        iris.addColorStop(0, eye[0]); iris.addColorStop(0.55, eye[1]); iris.addColorStop(1, eye[2]);
        ctx.fillStyle = iris; ctx.beginPath(); ctx.ellipse(-2, 6, 32, 48, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(25,15,35,.75)'; ctx.beginPath(); ctx.ellipse(-2, 2, 14, 24, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(40,20,45,.28)'; ctx.fillRect(-60, -60, 120, 34);
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.ellipse(side * -13, -16, 12, 15, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(side * 12, 30, 6, 7, 0, 0, 7); ctx.fill();
        ctx.restore();
        ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(-43, -20); ctx.quadraticCurveTo(-8, -66, 50, -22); ctx.stroke();
        ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(46, -26); ctx.lineTo(60, -34); ctx.stroke();
        ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-18, 58); ctx.quadraticCurveTo(8, 64, 30, 50); ctx.stroke();
      }
      ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-32, -84); ctx.quadraticCurveTo(4, -104, 50, -84); ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(150,70,70,.9)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-17, 142); ctx.quadraticCurveTo(0, 156, 17, 142); ctx.stroke();
    ctx.fillStyle = 'rgba(190,110,100,.75)'; ctx.beginPath(); ctx.ellipse(0, 104, 4, 5, 0, 0, 7); ctx.fill();
    return canvas;
  };

  const FACE = 0.115, HEAD = 1.14; // 頭の大きさ。アニメの頭身に合わせて、少し大きくする
  class Person {
    constructor(toon) {
      this.toon = toon;
      const up = (mesh) => toon.upload(mesh);
      const chin = ([x, y, z]) => {
        const t = clamp(-y / 0.125), s = 1 - 0.46 * Math.pow(t, 1.7);
        return [x * s, y * (1 + 0.06 * t), z * lerp(1, 0.86, t) + 0.012 * t];
      };
      this.meshes = {
        head: up(ellipsoid(0.102, 0.122, 0.105, { shape: chin, rows: 24, columns: 36, uv: ([x, y, z]) => (z > 0.02 ? [x / FACE / 2 + 0.5, (y + 0.005) / FACE / 2 + 0.5] : [-1, -1]) })),
        cap: up(ellipsoid(0.121, 0.136, 0.128, { rows: 26, columns: 40, keep: ([x, y, z]) => !(z > 0.05 && y < 0.062 - Math.abs(x) * 0.25) && y > -0.1 })),
        neck: up(lathe([[0.1, 0.034, 0.036], [0.03, 0.036, 0.037], [-0.03, 0.05, 0.042]])),
        chest: up(lathe([[0.165, 0.05, 0.042], [0.15, 0.115, 0.062], [0.12, 0.132, 0.078], [0.07, 0.122, 0.092, 0.012], [0.02, 0.115, 0.095, 0.014], [-0.05, 0.1, 0.08, 0.004], [-0.12, 0.092, 0.072], [-0.18, 0.1, 0.078]])),
        hips: up(lathe([[0.08, 0.098, 0.078], [0.02, 0.118, 0.092], [-0.05, 0.132, 0.1], [-0.1, 0.12, 0.09], [-0.13, 0.08, 0.06]])),
        upperArm: up(limb(0.23, [[0, 0.043], [0.3, 0.041], [1, 0.032]])),
        sleeve: up(limb(0.1, [[0, 0.05], [0.4, 0.06], [1, 0.062]])),
        lowerArm: up(limb(0.21, [[0, 0.033], [0.3, 0.033], [1, 0.022]])),
        hand: up(ellipsoid(0.024, 0.045, 0.03)),
        thigh: up(limb(0.38, [[0, 0.077], [0.35, 0.073], [1, 0.05]])),
        shin: up(limb(0.36, [[0, 0.055], [0.12, 0.054], [0.4, 0.053], [1, 0.033]])),
        foot: up(ellipsoid(0.043, 0.04, 0.095)),
        bow: up(ellipsoid(0.036, 0.027, 0.014)), knot: up(ellipsoid(0.014, 0.016, 0.014)),
      };
      this.dynamic = new Map();
      this.eyes = ['#4a2d6b', '#7a55b8', '#c7a7f0'];
      this.faces = [toon.image(paintFace(this.eyes, false)), toon.image(paintFace(this.eyes, true))];
    }

    /** angles: 骨ごとの [x, y, z] 回転（ラジアン）。省いた骨は 0 */
    static pose({ root = [0, 0.86, 0], turn = 0, hips = [0, 0, 0], chest = [0, 0, 0], head = [0, 0, 0], armL = [0, 0, 0.16], armR = [0, 0, -0.16],
      elbowL = 0, elbowR = 0, legL = [0, 0, 0], legR = [0, 0, 0], kneeL = 0, kneeR = 0 }) {
      const bones = { root: { p: root, q: euler(0, turn, 0) } };
      const put = (name, parent, position, angles) => { bones[name] = join(bones[parent], position, euler(...angles)); };
      put('hips', 'root', [0, 0, 0], hips);
      put('chest', 'hips', [0, 0.22, 0], chest);
      put('neck', 'chest', [0, 0.19, -0.004], head.map((v) => v * 0.35));
      put('head', 'neck', [0, 0.085, 0.004], head.map((v) => v * 0.65));
      for (const [side, x] of [['L', 1], ['R', -1]]) {
        const arm = side === 'L' ? armL : armR, elbow = side === 'L' ? elbowL : elbowR, leg = side === 'L' ? legL : legR, knee = side === 'L' ? kneeL : kneeR;
        put(`arm${side}`, 'chest', [x * 0.142, 0.115, 0], arm);
        put(`elbow${side}`, `arm${side}`, [0, -0.23, 0], [elbow, 0, 0]);
        put(`hand${side}`, `elbow${side}`, [0, -0.25, 0.004], [0, 0, 0]);
        put(`leg${side}`, 'hips', [x * 0.072, -0.045, 0], leg);
        put(`knee${side}`, `leg${side}`, [0, -0.38, 0], [knee, 0, 0]);
        put(`foot${side}`, `knee${side}`, [0, -0.38, 0.035], [0, 0, 0]);
      }
      return bones;
    }

    static capsules(bones, girth = 1) {
      const at = (name, position) => join(bones[name], position).p;
      return [
        { a: at('head', [0, 0.1, -0.01]), b: at('head', [0, 0.06, 0]), r: 0.128 * girth, layer: 'head' },
        { a: at('chest', [-0.07, 0.1, 0]), b: at('chest', [0.07, 0.1, 0]), r: 0.078 * girth, layer: 'torso' },
        { a: at('chest', [0, 0.06, 0.005]), b: at('hips', [0, 0, 0]), r: 0.1 * girth, layer: 'torso' },
        { a: at('legL', [0, 0, 0]), b: at('legL', [0, -0.37, 0]), r: 0.074 * girth, layer: 'legs', thigh: true },
        { a: at('legR', [0, 0, 0]), b: at('legR', [0, -0.37, 0]), r: 0.074 * girth, layer: 'legs', thigh: true },
      ];
    }

    colors(kit) {
      const c = (name) => parseColor(kit.colors[name]);
      return { skin: c('skin'), hair: c('hair'), cloth: c('cloth'), white: [0.97, 0.96, 0.95], sock: [0.25, 0.25, 0.34], shoe: [0.42, 0.26, 0.2], ribbon: [0.86, 0.3, 0.32] };
    }

    /** 毎フレーム形が変わる物。名前ごとに同じ入れ物を使い回す */
    moving(name, mesh) {
      const kept = this.dynamic.get(name) || {};
      Object.assign(kept, mesh);
      this.dynamic.set(name, kept);
      return this.toon.upload(kept);
    }

    drawBody(bones, colors, { time = 0, onlyBust = false } = {}) {
      const { toon, meshes: m } = this, skin = { shade: [0.9, 0.72, 0.74] };
      const isBlinking = time % 3.7 < 0.12;
      toon.draw(m.head, colors.skin, { ...join(bones.head, [0, 0.105, 0]), size: HEAD }, { ...skin, face: this.faces[isBlinking ? 1 : 0] });
      toon.draw(m.neck, colors.skin, bones.neck, skin);
      toon.draw(m.chest, colors.white, bones.chest);
      for (const side of ['L', 'R']) {
        toon.draw(m.upperArm, colors.skin, bones[`arm${side}`], skin);
        toon.draw(m.sleeve, colors.white, bones[`arm${side}`]);
        toon.draw(m.lowerArm, colors.skin, bones[`elbow${side}`], skin);
        toon.draw(m.hand, colors.skin, bones[`hand${side}`], skin);
        if (onlyBust) continue;
        toon.draw(m.thigh, colors.skin, bones[`leg${side}`], skin);
        toon.draw(m.shin, colors.sock, bones[`knee${side}`]);
        toon.draw(m.foot, colors.shoe, bones[`foot${side}`]);
      }
      if (!onlyBust) toon.draw(m.hips, colors.cloth, bones.hips);
      toon.draw(m.bow, colors.ribbon, join(bones.chest, [0.034, 0.108, 0.09], euler(0, 0.35, 0.3)));
      toon.draw(m.bow, colors.ribbon, join(bones.chest, [-0.034, 0.108, 0.09], euler(0, -0.35, -0.3)));
      toon.draw(m.knot, colors.ribbon, join(bones.chest, [0, 0.106, 0.1]));
    }

    /** 頭にかぶせる髪と、前髪。sway は前髪の先のずれ（手付けの揺れ） */
    drawHairCap(bones, colors, sway = [0, 0, 0], ahoge = [0, 0, 0]) {
      const center = { ...join(bones.head, [0, 0.113, -0.009]), size: HEAD }, hair = { shade: [0.66, 0.6, 0.78] };
      this.toon.draw(this.meshes.cap, colors.hair, center, { ...hair, ring: true });
      const at = (p) => join(center, mul(p, HEAD)).p;
      const bangs = [[-0.094, 0.028, 0.02], [-0.064, 0.034, -0.012], [-0.03, 0.036, 0.004], [0.006, 0.036, -0.016], [0.04, 0.036, 0.002], [0.07, 0.032, -0.01], [0.098, 0.027, 0.024]];
      bangs.forEach(([x, width, drop], i) => {
        const k = Math.sqrt(Math.max(1 - (x / 0.125) ** 2, 0.05)), tip = add([x * 1.03 + 0.008, 0.004 - drop * 1.4, 0.128 * k + 0.012], sway);
        const points = [[x * 0.35, 0.128, 0.045], [x * 0.75, 0.105, 0.128 * k * 0.78], [x, 0.058, 0.128 * k + 0.008], tip].map(at);
        this.toon.draw(this.moving(`bang${i}`, lock(points, { width: width * HEAD, thickness: 0.013, facing: rotate(center.q, unit([x, 0.02, 0.1])), rows: 12, belly: 0.5, sharp: 0.8 })), colors.hair, null, hair);
      });
      const curl = [[0, 0.125, 0.0], [0.004, 0.172, 0.012], add([0.03, 0.19, 0.035], mul(ahoge, 0.5)), add([0.066, 0.172, 0.05], ahoge)].map(at);
      this.toon.draw(this.moving('ahoge', lock(curl, { width: 0.012, thickness: 0.007, facing: rotate(center.q, [0, 0, 1]), rows: 12 })), colors.hair, null, hair);
    }

    drawLocks(piece, bones, colors, { width = 0.05, name = 'lock', color = colors.hair, widthOf, thickness } = {}) {
      piece.starts.forEach((_, i) => {
        const points = piece.chain(i), outward = unit(sub(points[0], join(bones[piece.carrier], [0, 0.08, 0]).p));
        const facing = unit([outward[0], 0, outward[2]], [0, 0, -1]), size = widthOf ? widthOf(i) : width;
        this.toon.draw(this.moving(`${name}${i}`, lock(points, { width: size, thickness, facing })), color, null, { shade: [0.66, 0.6, 0.78] });
      });
    }

    drawSkirt(piece, bones, colors, options) {
      const chains = piece.starts.map((_, i) => piece.chain(i));
      this.toon.draw(this.moving('skirt', skirt(chains, bones.hips.p, options)), colors.cloth, null, { stripe: 0.84, shade: [0.62, 0.6, 0.78] });
    }
  }

  // ---- 図で使う部品の決まった形 ----
  const HAIR = { frequency: 2.2, tip: 0.7, damping: 0.35, drag: 1.2, gravity: 1, shapeHold: 1, inertia: 0.8, maxSpeed: 6, outer: 60, inner: 60, radius: 0.015, friction: 0.2 };
  const SKIRT = { frequency: 2.8, tip: 0.8, damping: 0.45, drag: 2, gravity: 1, shapeHold: 1, inertia: 0.7, maxSpeed: 5, outer: 70, inner: 15, radius: 0.02, friction: 0.1, link: 14 };
  const backHair = (settings = HAIR, { count = 9, bones = 6, spacing = 0.075 } = {}) => new Piece({
    settings: { ...settings }, carrier: 'head', layers: ['head', 'torso'],
    chains: Array.from({ length: count }, (_, i) => {
      const a = lerp(-1.75, 1.75, i / (count - 1)), x = Math.sin(a) * 0.127, z = -Math.cos(a) * 0.128;
      return { anchor: 'head', position: [x, 0.125 - Math.abs(a) * 0.012, z], rotation: axisAngle(unit(cross(DOWN, [x, 0, z])), 0.16), bones, spacing };
    }),
  });
  const sideHair = (settings = HAIR) => new Piece({
    settings: { ...settings, inner: 8 }, carrier: 'head', layers: ['head', 'torso'],
    // 横髪は内側へ曲がりにくくする。振り向いたときに、顔の前を横切らない
    chains: [-1, 1].map((side) => ({ anchor: 'head', position: [side * 0.122, 0.13, 0.058], rotation: axisAngle([0, 0, 1], side * 0.08), outward: [side, 0, 0], bones: 4, spacing: 0.075 })),
  });
  const skirtOf = (settings = SKIRT, { count = 12, bones = 4, spacing = 0.09, linked = true, lead = 0, layers = ['legs'] } = {}) => new Piece({
    settings: { ...settings }, carrier: 'hips', linked, loop: true, lead, layers,
    chains: Array.from({ length: count }, (_, i) => {
      const a = i / count * PI2, outward = [Math.sin(a), 0, Math.cos(a)];
      return { anchor: 'hips', position: [outward[0] * 0.118, 0.035, outward[2] * 0.098], outward, bones, spacing, rotation: axisAngle(unit(cross(DOWN, outward)), 0.42) };
    }),
  });

  const surfaceDepth = (piece, capsules) => {
    const count = piece.starts.length, rows = piece.starts[1] - piece.starts[0], thighs = capsules.filter((c) => c.thigh);
    let deepest = 0, at = null;
    for (let c = 0; c < count; c++) {
      const a = piece.starts[c], b = piece.starts[(c + 1) % count];
      for (let r = 1; r < rows - 1; r++) for (let i = 0; i < 9; i++) {
        const u = (i % 3) / 3, v = Math.floor(i / 3) / 3;
        const p = mix(mix(piece.world(a + r), piece.world(b + r), u), mix(piece.world(a + r + 1), piece.world(b + r + 1), u), v);
        for (const thigh of thighs) {
          const hit = pushOut(p, thigh.a, thigh.b, thigh.r);
          const depth = hit ? length(sub(hit.position, p)) : 0;
          if (depth > deepest) { deepest = depth; at = p; }
        }
      }
    }
    return { depth: deepest, at };
  };

  return { limb, surface, Piece, Toon, Person, HAIR, SKIRT, backHair, sideHair, skirtOf, surfaceDepth, join, euler, rotate, add, sub, mul, mix, unit, length, lock, parseColor };
})();
