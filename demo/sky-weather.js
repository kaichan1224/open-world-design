// 図: 時刻と天気から、空・光・霧・濡れた地面を決める。式は code/WorldSim/Sky と WorldSky.hlsl をそのまま写した物
{
  const { clamp, lerp } = DemoKit;
  const TAU = Math.PI * 2;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const NAMES = ['快晴', '晴れ', '曇り', 'どんより', '雨', '嵐'];
  // 雲、降水、風、霧、むら、底の暗さ、雷（1分あたり）
  const LOOKS = [[0.08, 0, 1.6, 0.02, 0.25, 0, 0], [0.32, 0, 2.4, 0.03, 0.35, 0.05, 0], [0.62, 0, 3.2, 0.07, 0.45, 0.2, 0], [0.94, 0, 3.8, 0.16, 0.4, 0.45, 0], [0.98, 0.62, 5.5, 0.34, 0.55, 0.65, 0.2], [1, 1, 12, 0.5, 0.95, 0.95, 7]];
  const SHARES = [26, 28, 18, 11, 15, 2]; // 海辺の街の春
  // 太陽の高さ、天頂、地平、太陽の側、光、影、照り返し
  const key = (...v) => ({ at: v[0], c: [1, 4, 7, 10, 13, 16].map((i) => v.slice(i, i + 3)) });
  const MORNING = [
    key(-18, .010, .018, .050, .022, .034, .075, .024, .036, .078, 0, 0, 0, .055, .072, .125, .018, .020, .030),
    key(-9, .030, .055, .150, .140, .150, .270, .330, .200, .260, 0, 0, 0, .110, .130, .220, .040, .038, .048),
    key(-2, .105, .180, .400, .560, .470, .560, 1.15, .620, .480, .10, .05, .05, .260, .270, .390, .110, .090, .090),
    key(4, .170, .310, .600, .760, .690, .720, 1.45, .930, .660, 1.25, .78, .56, .350, .385, .520, .200, .160, .140),
    key(14, .160, .360, .730, .640, .780, .920, 1.10, .950, .800, 1.75, 1.42, 1.12, .380, .470, .640, .240, .215, .180),
    key(35, .120, .330, .760, .540, .760, .960, .720, .840, .940, 2.10, 1.94, 1.72, .390, .500, .690, .270, .255, .215),
    key(75, .095, .290, .730, .500, .735, .950, .600, .790, .950, 2.25, 2.14, 1.98, .400, .515, .705, .290, .275, .235)];
  const EVENING = [MORNING[0],
    key(-9, .032, .045, .140, .170, .120, .230, .480, .190, .170, 0, 0, 0, .115, .110, .200, .045, .034, .042),
    key(-2, .120, .140, .340, .620, .350, .400, 1.65, .600, .240, .14, .05, .03, .270, .220, .340, .130, .080, .075),
    key(4, .180, .245, .500, .840, .560, .480, 1.95, .980, .420, 1.55, .72, .32, .360, .330, .460, .230, .150, .115),
    key(14, .160, .320, .660, .720, .720, .760, 1.40, 1.02, .640, 2.00, 1.34, .82, .390, .430, .590, .260, .205, .155),
    key(35, .120, .330, .750, .560, .755, .930, .800, .840, .880, 2.18, 1.92, 1.60, .390, .490, .675, .275, .250, .205), MORNING[6]];
  const mix3 = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
  const read = (keys, up) => {
    if (up <= keys[0].at) return keys[0].c;
    for (let i = 1; i < keys.length; i++) if (up <= keys[i].at) return keys[i].c.map((c, j) => mix3(keys[i - 1].c[j], c, (up - keys[i - 1].at) / (keys[i].at - keys[i - 1].at)));
    return keys[keys.length - 1].c;
  };
  const grey = (c, amount, gain) => { const g = (c[0] * .2126 + c[1] * .7152 + c[2] * .0722) * gain; return [lerp(c[0], g * .95, amount), lerp(c[1], g, amount), lerp(c[2], g * 1.07, amount)]; };
  const direction = (angle, tilt, place = 0.61) => [-Math.cos(tilt) * Math.sin(angle), Math.sin(place) * Math.sin(tilt) + Math.cos(place) * Math.cos(tilt) * Math.cos(angle), Math.cos(place) * Math.sin(tilt) - Math.sin(place) * Math.cos(tilt) * Math.cos(angle)];
  const hash = (a, b) => { let x = (a * 374761393 + b * 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const wave = (seed, t) => { const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f); return lerp(hash(seed, i), hash(seed, i + 1), s); };
  /** 3つの波を足し、0〜1 にかたよりなく散らばる値へ直す */
  const severity = (hours) => {
    const x = (wave(11, hours / 37) * .55 + wave(23, hours / 13) * .30 + wave(37, hours / 5) * .15 - .5) / .16;
    const t = 1 / (1 + .2316419 * Math.abs(x)), tail = .3989423 * Math.exp(-x * x / 2) * t * (.3193815 + t * (-.3565638 + t * (1.7814779 + t * (-1.821256 + t * 1.3302744))));
    return x > 0 ? 1 - tail : tail;
  };
  const TOTAL = SHARES.reduce((a, b) => a + b);
  const forecast = (hours) => {
    const s = severity(hours);
    let from = 0, before = 0;
    for (let k = 0; k < 6; k++) {
      const share = SHARES[k] / TOTAL, middle = from + share / 2;
      if (s < from + share || k === 5) {
        const up = s >= middle && k < 5, other = up ? LOOKS[k + 1] : LOOKS[Math.max(k - 1, 0)];
        const t = up ? clamp((s - middle) / (from + share + SHARES[k + 1] / TOTAL / 2 - middle)) : clamp((middle - s) / Math.max(middle - before, 1e-4));
        return { kind: k, look: LOOKS[k].map((v, i) => lerp(v, other[i], k === 0 && !up ? 0 : t)) };
      }
      before = middle; from += share;
    }
  };

  const VERTEX = '#version 300 es\nin vec2 p; out vec2 uv; void main(){ uv = p; gl_Position = vec4(p, 0, 1); }';
  const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 outColor;
uniform sampler2D noiseMap; uniform vec4 sun, moon, light, fog, cloud, sky, bolt, ground; uniform vec3 zenith, horizon, glow, sunColor, shade, bounce;
uniform mat3 stars; uniform vec4 view; uniform float time; uniform vec2 rainTilt;
#define S(p) textureLod(noiseMap, p, 0.0)
float sat(float x) { return clamp(x, 0.0, 1.0); }
float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 clearSky(vec3 d) {
  float up = sat(d.y); vec3 c = mix(zenith, horizon, pow(1.0 - up, 3.5));
  float side = pow(sat(dot(normalize(d.xz + 1e-4), normalize(sun.xz + 1e-4)) * 0.5 + 0.5), 3.0) * pow(1.0 - up, 5.0);
  c = mix(c, glow, side * 0.85); float a = sat(dot(d, sun.xyz));
  c += sunColor * (pow(a, 12.0) * 0.06 + pow(a, 90.0) * 0.12) * sat(sun.w);
  return mix(c, fog.rgb, sat(-d.y * 6.0));
}
float density(vec2 p, float soft) { float e = 1.0 - cloud.x; return smoothstep(e, e + soft, S(p).r + (S(p * 4.0 + cloud.zw).g - 0.5) * 0.16); }
float height(vec2 p) { return S(p).r + S(p * 3.0 + 0.31).g * 0.30 + S(p * 7.0 + 0.77).g * 0.16; }
vec4 ceiling(vec3 d) {
  vec2 p = d.xz / (max(d.y, 0.0) + 0.10) * 0.16 + cloud.zw; float n = density(p, 0.22);
  vec2 toLight = light.xz / (abs(light.y) + 0.35) * 0.018; float toward = density(p + toLight, 0.4), lit = smoothstep(0.75, 0.05, toward) * (1.0 - 0.5 * cloud.y), thick = smoothstep(0.35, 1.0, n);
  float relief = sat(0.5 + (height(p) - height(p + toLight * 0.7)) * 1.6); lit = sat(lit * (0.45 + relief) + (relief - 0.5) * 0.7);
  vec3 bright = sunColor * 0.42 + shade * 0.95, dark = mix(shade * 1.05, horizon, 0.35) * (1.0 - 0.55 * cloud.y), c = mix(dark, bright, sat(lit * 0.9 + (1.0 - thick) * 0.35));
  c += sunColor * pow(sat(dot(d, sun.xyz)), 20.0) * (1.0 - thick) * 0.6 * sat(sun.w);
  return vec4(c, n * smoothstep(0.03, 0.22, d.y));
}
vec4 towers(vec3 d) {
  vec2 p = vec2(atan(d.x, d.z) * 0.1591549 * 3.0 + cloud.z * 0.2, d.y * 1.1);
  float f = S(p).r * 0.8 + S(p * 5.0).g * 0.28 - d.y * 3.6 + (cloud.x - 0.5) * 0.35, n = smoothstep(0.42, 0.50, f);
  float above = S(p + vec2(light.x * -0.012, 0.03)).r * 0.8 + S(p * 5.0 + vec2(0.0, 0.06)).g * 0.28 - d.y * 3.6 - 0.10, lit = smoothstep(0.02, 0.22, f - above - 0.08);
  vec3 c = mix(shade * 1.1, sunColor * 0.36 + shade, lit); c = mix(c, horizon, 0.35 + 0.4 * sat(1.0 - d.y * 9.0));
  return vec4(c, n * smoothstep(0.0, 0.03, d.y) * (1.0 - light.w));
}
vec3 starField(vec3 dir) {
  vec3 d = stars * dir, a = abs(d); bool x = a.x > a.y && a.x > a.z, y = a.y > a.z;
  vec2 q = x ? d.yz / a.x : y ? d.xz / a.y : d.xy / a.z, p = q * 60.0 + (x ? 7.0 : y ? 131.0 : 257.0), cell = floor(p); float pick = hash(cell);
  float size = 0.03 + 0.10 * pow(sat(pick * 1.25 - 0.25), 8.0), w = 0.07, l = sat((size + w - length(fract(p) - 0.25 - 0.5 * vec2(hash(cell + 17.0), hash(cell + 41.0)))) / w) * sat(size / w);
  float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.5, 0.8))) * 4.0, 2.0)), dust = S(q * 1.3).g;
  return mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.86, 0.68), hash(cell + 71.0)) * l * (0.75 + 0.25 * sin(time * (2.0 + 5.0 * pick) + pick * 90.0)) * smoothstep(0.55, 1.0, pick) * 2.2 + vec3(0.10, 0.12, 0.20) * band * dust * dust;
}
vec3 moonDisk(vec3 d, inout float cover) {
  vec3 r = normalize(cross(vec3(0, 1, 0), moon.xyz) + 1e-5), t = cross(moon.xyz, r); vec2 p = vec2(dot(d, r), dot(d, t)) / 0.026; float inside = 1.0 - dot(p, p);
  if (dot(d, moon.xyz) < 0.9 || inside < -0.4) return vec3(0); float a = moon.w * 6.2831853, mask = smoothstep(0.0, 0.10, inside);
  cover = max(cover, mask); return vec3(1.0, 0.97, 0.88) * mask * (0.82 + 0.18 * S(p * 0.12 + 0.3).b) * (smoothstep(-0.06, 0.10, dot(vec3(p, sqrt(sat(inside))), vec3(sin(a), 0, -cos(a)))) * 1.15 + 0.03);
}
float boltLine(vec3 d) {
  float o = atan(d.x, d.z) - bolt.x; o = atan(sin(o), cos(o)); float y = d.y * 14.0 + bolt.y;
  float b = (mix(hash(vec2(floor(y), 3)), hash(vec2(floor(y) + 1.0, 3)), fract(y)) - 0.5) * 0.09 + (mix(hash(vec2(floor(y * 4.0), 9)), hash(vec2(floor(y * 4.0) + 1.0, 9)), fract(y * 4.0)) - 0.5) * 0.025, x = abs(o - b);
  return (sat(1.0 - x / 0.0035) + 0.25 * sat(1.0 - x / 0.03)) * step(0.0, d.y) * smoothstep(0.55, 0.35, d.y) * bolt.z;
}
vec3 fullSky(vec3 d) {
  vec3 c = clearSky(d); float hidden = 0.0; vec3 st = sky.x > 0.01 ? starField(d) * sky.x * sat(d.y * 5.0) : vec3(0), m = moonDisk(d, hidden) * sat(moon.y * 12.0 + 0.3) * mix(0.35, 1.0, sky.x);
  c += st * (1.0 - hidden) + m; c += (sunColor + 0.4) * smoothstep(0.99985, 0.99992, dot(d, sun.xyz)) * sun.w * 4.0;
  if (sky.z > 0.01) { float r = (acos(clamp(dot(d, -sun.xyz), -1.0, 1.0)) - 0.733) / 0.035; vec3 b = clamp(vec3(1.2 - abs(r - 0.9) * 1.7, 1.15 - abs(r) * 1.7, 1.2 - abs(r + 0.9) * 1.7), 0.0, 1.0); c += b * b * sky.z * 0.22 * sat(d.y * 8.0); }
  vec4 t = towers(d); c = mix(c, t.rgb, t.a); vec4 h = ceiling(d); c = mix(c, h.rgb, h.a);
  c = mix(c, shade * 0.75, sat(d.z) * sat(1.0 - d.y * 3.0) * sat(sky.w - cloud.x) * 0.8);
  return c + vec3(0.75, 0.82, 1.0) * sky.y * (0.25 + 0.5 * h.a) + vec3(0.9, 0.95, 1.0) * boltLine(d) * 3.0;
}
vec3 mirror(vec3 d) { d.y = abs(d.y); return mix(clearSky(d), shade * (1.1 - 0.5 * cloud.y) + sunColor * 0.2, density(d.xz / (d.y + 0.10) * 0.16 + cloud.zw, 0.3) * smoothstep(0.03, 0.22, d.y) * 0.85) + sky.y * 0.4; }
// 町の一角。箱を並べ、光線を直接当てる。軒の下は、雨の向きへ伸ばした光線がふさがるので濡れない
const int N = 14;
void box(int i, out vec3 c, out vec3 h, out vec3 k) {
  float s = i % 2 == 0 ? -1.0 : 1.0, z = float((i / 2) % 4) * 13.0 + 3.0, tall = 5.0 + mod(float(i * 5), 4.0) * 1.7;
  if (i < 8) { c = vec3(s * 13.0, tall * 0.5, z); h = vec3(5.0, tall * 0.5, 5.4); k = i % 3 == 1 ? vec3(0.56, 0.30, 0.23) : i % 3 == 0 ? vec3(0.76, 0.69, 0.56) : vec3(0.60, 0.63, 0.60); }
  else if (i < 12) { c = vec3(s * 7.0, 2.7, z); h = vec3(1.7, 0.09, 4.2); k = vec3(0.36, 0.23, 0.15); }
  else { c = vec3(s * 6.6, 0.45, i == 12 ? 6.0 : 14.0); h = vec3(0.55, 0.45, 1.3); k = vec3(0.40, 0.27, 0.17); }
}
float hit(vec3 o, vec3 d, out vec3 n, out vec3 k, bool any, float far) {
  float best = far; n = vec3(0, 1, 0); k = vec3(0);
  for (int i = 0; i < N; i++) { vec3 c, h, tint; box(i, c, h, tint); vec3 m = 1.0 / d, a = (c - o) * m, b = abs(m) * h, lo = a - b, hi = a + b; float s = max(max(lo.x, lo.y), lo.z), e = min(min(hi.x, hi.y), hi.z);
    if (s > e || e < 0.0 || s > best || s < 0.001) continue; if (any) return 0.0; best = s; n = -sign(d) * step(lo.yzx, lo) * step(lo.zxy, lo); k = tint; }
  return best;
}
vec2 ripple(vec2 p, float seed) {
  vec2 c = floor(p); float b = time * 1.6 + hash(c + seed) * 7.0, age = fract(b); vec2 o = fract(p) - 0.3 - 0.4 * vec2(hash(c + floor(b) * 1.7 + seed), hash(c - floor(b) * 2.3 + seed + 5.0)); float l = length(o), r = l - age * 0.42;
  return o / max(l, 1e-3) * sin(r * 70.0) * smoothstep(0.09, 0.0, abs(r)) * (1.0 - age) * smoothstep(0.5, 0.35, l);
}
vec3 lit(vec3 at, vec3 n, vec3 albedo, float porous, vec3 d, float dist) {
  vec3 q, t; float open = hit(at + n * 0.05, normalize(vec3(rainTilt.x, 1.0, rainTilt.y)), q, t, true, 40.0) > 0.0 ? 1.0 : 0.0, up = sat(n.y), wet = ground.x * open * mix(0.35, 1.0, up), shiny = wet * 0.55;
  albedo *= mix(1.0, mix(0.88, 0.50, porous), wet);
  float low = texture(noiseMap, at.xz / 23.0).b * 0.75 + texture(noiseMap, at.xz / 6.1).b * 0.25, level = ground.y * 0.52, pool = smoothstep(1.0 - level, 1.05 - level, low) * smoothstep(0.93, 0.985, up) * open * step(0.01, ground.y);
  if (pool > 0.01) { vec2 w = ground.w > 0.01 ? (ripple(at.xz * 2.2, 1.0) + ripple(at.xz * 3.1 + 0.37, 9.0)) * ground.w * 0.35 * smoothstep(40.0, 8.0, dist) : vec2(0); n = normalize(mix(n, vec3(w.x, 1.0, w.y), pool)); albedo *= mix(1.0, 0.45, pool); shiny = mix(shiny, 1.0, pool); }
  float snow = sat(ground.z * 14.0) * open * smoothstep(0.45, 0.75, n.y + (texture(noiseMap, at.xz / 11.0).g - 0.5) * 0.35 + sat(ground.z * 2.0) * 0.2); albedo = mix(albedo, vec3(0.86, 0.90, 0.97), snow); shiny *= 1.0 - snow * 0.9;
  float shadow = light.y > 0.02 && hit(at + n * 0.03, light.xyz, q, t, true, 60.0) > 0.0 ? 1.0 : 0.0; shadow *= 1.0 - 0.7 * density(at.xz / 7500.0 + cloud.zw, 0.3) * (1.0 - light.w);
  vec3 c = albedo * (sunColor * sat(dot(n, light.xyz)) * shadow + mix(bounce, shade, n.y * 0.5 + 0.5));
  vec3 r = reflect(d, n), rn, rk; float f = 0.03 + 0.97 * pow(1.0 - sat(dot(n, -d)), 5.0); vec3 seen = mirror(r);
  if (shiny > 0.3) { float rd = hit(at + n * 0.03, r, rn, rk, false, 80.0); if (rd < 80.0) seen = rk * (sunColor * sat(dot(rn, light.xyz)) + mix(bounce, shade, 0.5)); }
  c += (seen * f * mix(0.35, 1.0, shiny) + sunColor * shadow * pow(sat(dot(n, normalize(light.xyz - d))), mix(16.0, 600.0, shiny * shiny)) * mix(0.15, 4.0, shiny * shiny)) * sat(shiny * 1.4);
  return c + albedo * sky.y * 0.5 * up;
}
void main() {
  vec2 p = uv * vec2(view.z, 1.0) * 0.52; float ch = cos(view.x), sh = sin(view.x), cp = cos(view.y), sp = sin(view.y); vec3 r = normalize(vec3(p.x, p.y, 1.0)); r = vec3(r.x, r.y * cp + r.z * sp, r.z * cp - r.y * sp); vec3 d = vec3(r.x * ch + r.z * sh, r.y, r.z * ch - r.x * sh);
  vec3 o = vec3(-0.6, 1.9, -6.0), n, k, c; float t = hit(o, d, n, k, false, 1e5), g = d.y < 0.0 ? -o.y / d.y : 1e5;
  if (t > 9e4 && g > 9e4) c = fullSky(d);
  else { vec3 at = o + d * min(t, g); if (g < t) { n = vec3(0, 1, 0); float walk = smoothstep(5.0, 5.1, abs(at.x)); k = mix(vec3(0.17, 0.17, 0.185), vec3(0.36, 0.34, 0.31), walk) * (0.88 + 0.24 * texture(noiseMap, at.xz * 0.21).a * smoothstep(30.0, 5.0, g)); if (abs(at.x) > 18.0 || at.z > 60.0 || at.z < -14.0) k = vec3(0.16, 0.21, 0.10); }
    else if (abs(n.y) < 0.5 && k.x > 0.45) { float along = abs(n.x) > 0.5 ? at.z : at.x; vec2 w = abs(fract(vec2(along / 2.7 + 0.5, at.y / 2.6 - 0.08)) - 0.5); float win = step(w.x, 0.22) * step(w.y, 0.27) * step(1.6, at.y); k = mix(k, vec3(0.06, 0.08, 0.10), win); float lamp = win * step(0.55, hash(floor(vec2(along / 2.7 + 0.5, at.y / 2.6 - 0.08)) + floor(at.x / 8.0 + 0.5))); c = vec3(1.4, 0.85, 0.42) * lamp * sky.x; }
    c += lit(at, n, k, 0.7, d, min(t, g)); float dist = min(t, g), side = pow(sat(dot(normalize(d.xz + 1e-4), normalize(sun.xz + 1e-4)) * 0.5 + 0.5), 3.0) * sat(sun.w);
    c = mix(c, mix(fog.rgb, glow, side * 0.6) + vec3(0.75, 0.82, 1.0) * sky.y * 0.2, sat(1.0 - exp(-dist * fog.a))); }
  c = max(c, 0.0); c = c * (1.0 + c * 0.12) / (1.0 + c * 0.55) * 1.18; outColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

  /** 起動時に1回だけ作る模様。r は値が 0〜1 にかたよりなく散らばる */
  const paintNoise = (size) => {
    const random = (x, y, n, layer) => hash(((x % n) + n) % n + layer * 977, ((y % n) + n) % n + layer * 131);
    const soft = (u, v, n, layer) => {
      const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, fade = (k) => k * k * k * (k * (k * 6 - 15) + 10);
      const slope = (a, b) => { const angle = random(i + a, j + b, n, layer) * TAU; return Math.cos(angle) * (s - a) + Math.sin(angle) * (t - b); };
      return .5 + .75 * lerp(lerp(slope(0, 0), slope(1, 0), fade(s)), lerp(slope(0, 1), slope(1, 1), fade(s)), fade(t));
    };
    const puff = (u, v, n, layer) => {
      const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let near = 2;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near = Math.min(near, (x - i - a - .15 - .7 * random(i + a, j + b, n, layer)) ** 2 + (y - j - b - .15 - .7 * random(i + a, j + b, n, layer + 40)) ** 2);
      return clamp(1 - near);
    };
    const count = size * size, cloud = new Float32Array(count), pixels = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const u = (i % size) / size, v = Math.floor(i / size) / size;
      cloud[i] = .62 * soft(u, v, 4, 1) + .24 * soft(u, v, 8, 2) + .14 * soft(u, v, 16, 3) + .42 * (.55 * puff(u, v, 10, 4) + .3 * puff(u, v, 20, 5) + .15 * puff(u, v, 40, 6));
      pixels[i * 4 + 1] = 255 * clamp(.6 * puff(u, v, 12, 7) + .4 * puff(u, v, 26, 8));
      pixels[i * 4 + 2] = 255 * clamp((.6 * soft(u, v, 3, 9) + .3 * soft(u, v, 7, 10) + .1 * soft(u, v, 15, 11) - .5) * 1.5 + .5);
      pixels[i * 4 + 3] = 255 * hash(i, 12);
    }
    const order = Array.from(cloud.keys()).sort((a, b) => cloud[a] - cloud[b]);
    order.forEach((i, rank) => { pixels[i * 4] = Math.floor(rank * 256 / count); });
    return pixels;
  };

  class Painter {
    constructor() {
      this.canvas = document.createElement('canvas');
      const gl = this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
      if (!gl) throw new Error('webgl2');
      const program = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, code); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program); gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
      const size = 256;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, paintNoise(size));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.places = {};
      this.program = program;
    }
    set(name, values) {
      const { gl } = this, place = this.places[name] ??= gl.getUniformLocation(this.program, name);
      if (typeof values === 'number') gl.uniform1f(place, values);
      else if (values.length === 9) gl.uniformMatrix3fv(place, false, values);
      else gl[`uniform${values.length}fv`](place, values);
    }
    draw(width, height) {
      if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
      this.gl.viewport(0, 0, width, height);
      this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    }
  }

  DemoKit.mount('sky-weather', {
    label: '町の一角。時刻と天気を変えると、空の色、雲、影、濡れた道、水たまりの映り込み、雪がそろって変わる',
    height: (w) => Math.round(w < 560 ? w * 0.95 : Math.min(w * 0.6, 560)),
    controls: [
      { id: 'hour', type: 'range', label: '時刻', min: 0, max: 24, step: 0.05, value: 16.6, format: (v) => `${Math.floor(v) % 24}:${String(Math.floor((v % 1) * 60)).padStart(2, '0')}` },
      { id: 'kind', type: 'choice', label: '天気', value: 'auto', options: [['auto', '予報どおり'], ['0', '快晴'], ['2', '曇り'], ['4', '雨'], ['5', '嵐'], ['snow', '雪']] },
      { id: 'runs', type: 'toggle', label: '時間を進める（1日を70秒で）', value: true },
      { id: 'rain', type: 'button', label: 'にわか雨を降らせて、上がらせる' },
    ],
    create(kit) {
      let painter = null, problem = '';
      try { painter = new Painter(); } catch (error) { problem = 'この端末では、空の図を描けません（WebGL 2 が必要です）。'; }
      let first = 1;
      while (first < 60 && !(forecast(first * 24 + 16.6).kind <= 2 && forecast(first * 24 + 30).kind >= 4)) first++; // 夕焼けの後に雨が来る日
      const state = { day: first, look: [...LOOKS[1]], kind: 1, wet: 0.1, pool: 0, snow: 0, scroll: [0.31, 0.12], flash: 0, bolt: [0, 0, 0], shower: 0, heading: 0.12, pitch: 0.13, temperature: 14 };
      let drag = null, last = kit.values.hour;
      kit.on('rain', () => { state.shower = 9; kit.set('kind', 'auto'); });

      const soak = (hours, sun) => { // GroundWaterRules.Step と同じ
        if (hours <= 0) return;
        const rain = state.isSnow ? 0 : state.look[1], fall = state.isSnow ? state.look[1] : 0, light = clamp(sun[1] * 1.6) * (1 - state.look[0] * .85);
        const dry = .22 * Math.max(.2, 1 + (state.temperature - 10) * .04) * (1 + 3 * light) * (1 + state.look[2] * .12) * (1 - .7 * state.look[3]);
        let melt = 0;
        if (fall > .02) state.snow = Math.min(state.snow + fall * .05 * hours * 4, .4); // 図では4倍の速さで積もらせる
        if (state.temperature > 0 && state.snow > 0) { melt = Math.min(state.snow, (state.temperature * .012 + rain * .04) * (1 + light) * hours); state.snow -= melt; }
        const wet = rain * 5 * hours + melt * 20;
        state.wet = clamp(state.wet + (wet > 0 ? wet : -dry * hours));
        const fill = clamp(state.wet * 2.5 - 1.5) * (rain * 1.6 * hours + melt * 6);
        state.pool = clamp(state.pool + (fill > 0 ? fill : -(.18 + dry * .4) * hours));
      };

      const step = (dt) => {
        const { values } = kit;
        if (values.runs && !drag) kit.set('hour', values.hour + dt * 24 / 70);
        if (values.hour >= 24) { kit.set('hour', values.hour - 24); state.day++; last -= 24; }
        const passed = values.hour - last;
        last = values.hour;
        const hours = state.day * 24 + values.hour, natural = forecast(hours);
        let target = natural.look, kind = natural.kind;
        state.isSnow = values.kind === 'snow';
        state.shower = Math.max(0, state.shower - dt);
        if (values.kind !== 'auto') { kind = values.kind === 'snow' ? 4 : Number(values.kind); target = LOOKS[kind]; }
        if (state.shower > 0) { kind = state.shower > 4 ? 4 : 1; target = LOOKS[kind]; }
        const ease = 1 - Math.exp(-dt * (values.kind === 'auto' && state.shower <= 0 ? 6 : 1.6));
        state.look = state.look.map((v, i) => lerp(v, target[i], ease));
        state.kind = kind;
        state.temperature = state.isSnow ? -3 : 14 - Math.cos((values.hour - 3) / 24 * TAU) * 4.5 * (1 - .6 * state.look[0]);
        const sun = direction((values.hour - 12) / 24 * TAU, .06);
        // つまみや天気の切り替えのときは、時計が止まっていても、少し濡れて見せる
        soak(clamp(passed, 0, 2) + (values.kind !== 'auto' || state.shower > 0 ? dt * .22 : 0), sun);
        state.scroll[0] = (state.scroll[0] + (state.look[2] * 2.5 + 3) * dt / 7500 * 14) % 1;
        state.flash = Math.max(0, state.flash - dt);
        if (Math.random() < state.look[6] / 60 * dt * 2.4) { state.flash = .45; state.bolt = [state.heading + (Math.random() - .5) * 1.2, Math.random() * 90, 1]; }
      };

      // 夕日が通りの奥へ沈むように、町のほうを回して置く
      const TURN = 1.36, face = ([x, y, z]) => [x * Math.cos(TURN) + z * Math.sin(TURN), y, z * Math.cos(TURN) - x * Math.sin(TURN)];
      const send = (w, h) => {
        const { hour } = kit.values, look = state.look, sun = face(direction((hour - 12) / 24 * TAU, .06)), phase = ((state.day + hour / 24) / 12 + .1) % 1;
        const moon = face(direction((hour - 12 - phase * 24) / 24 * TAU, .2)), up = Math.asin(clamp(sun[1], -1, 1)) * 180 / Math.PI;
        const evening = smooth(11, 12.5, hour) * (1 - smooth(23.2, 24, hour)), a = read(MORNING, up), b = read(EVENING, up), c = a.map((x, i) => mix3(x, b[i], evening));
        const cover = smooth(.45, 1, look[0]), dark = 1 - .55 * look[5] * cover;
        const scale = (x, k) => x.map((v) => v * k);
        const zenith = scale(grey(c[0], cover * .85, 1.5), dark), horizon = scale(grey(c[1], cover * .8, .85), dark), glow = mix3(c[2], horizon, cover * .9);
        const night = 1 - smooth(-6, -3, up), full = .5 - .5 * Math.cos(phase * TAU), moonlight = scale([.16, .22, .36], smooth(-.02, .12, moon[1]) * (.25 + .75 * full) * (1 - .9 * cover));
        let light = up > -4.5 ? sun : [moon[0], moon[1] + .15, moon[2]];
        light = [light[0], Math.max(light[1], .03), light[2]]; const size = Math.hypot(...light); light = scale(light, 1 / size);
        const rain = state.isSnow ? 0 : look[1], t = .45 - state.flash, flash = state.flash <= 0 ? 0 : (Math.exp(-t * 18) + .8 * Math.exp(-Math.abs(t - .16) * 30)) * .8;
        const fog = mix3(mix3(horizon, glow, .15), zenith, .1), low = smooth(2, 10, up) * (1 - smooth(38, 46, up));
        const turn = -(hour / 24) * TAU, axis = [0, .573, .82], s = Math.sin(turn), k = Math.cos(turn), q = 1 - k, [x, y, z] = axis;
        painter.set('sun', [...sun, smooth(-.10, .02, sun[1]) * (1 - cover)]); painter.set('moon', [...moon, phase]); painter.set('light', [...light, cover]);
        painter.set('zenith', zenith); painter.set('horizon', horizon); painter.set('glow', glow); painter.set('sunColor', mix3(scale(c[3], 1 - .96 * cover), moonlight, night));
        painter.set('shade', scale(grey(c[4], cover * .7, 1.12), lerp(1, dark, .7))); painter.set('bounce', scale(grey(c[5], cover * .7, 1), dark));
        painter.set('fog', [...fog, .00012 + .0045 * look[3] ** 2 + .0012 * look[1] * .25]); painter.set('cloud', [look[0], look[5], -state.scroll[0], state.scroll[1]]);
        painter.set('sky', [(1 - smooth(-14, -5, up)) * (1 - cover), flash, low * clamp(state.wet * 1.5 - .5) * clamp(1 - cover * 1.2) * (state.isSnow ? 0 : 1), look[0]]);
        painter.set('bolt', [...state.bolt.slice(0, 2), flash * state.bolt[2], 0]); painter.set('ground', [state.wet, state.pool, state.snow, rain]);
        painter.set('stars', [q * x * x + k, q * x * y - z * s, q * x * z + y * s, q * x * y + z * s, q * y * y + k, q * y * z - x * s, q * x * z - y * s, q * y * z + x * s, q * z * z + k]);
        painter.set('view', [state.heading, state.pitch, w / h, 0]); painter.set('time', kit.time); painter.set('rainTilt', [-look[2] * .04, 0]);
        const ratio = Math.min(1, 900 / w) * (w < 560 ? 1.5 : 1);
        painter.draw(Math.round(w * ratio), Math.round(h * ratio));
        return night;
      };

      const drawFall = (ctx, w, h, night) => {
        const amount = state.look[1], count = Math.round((w < 560 ? 260 : 620) * Math.sqrt(clamp(amount)));
        if (amount < .02) return;
        const slant = state.look[2] * .035 * Math.cos(state.heading), tone = lerp(1, .5, night);
        ctx.strokeStyle = ctx.fillStyle = `rgba(${220 * tone | 0},${230 * tone | 0},${242 * tone | 0},${state.isSnow ? .85 : .34})`;
        ctx.lineWidth = 1; ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const near = .35 + hash(i, 5) * .65, speed = (state.isSnow ? .16 : 2.6) * near, fall = (hash(i, 2) + kit.time * speed) % 1.15 - .1;
          const sway = state.isSnow ? Math.sin(kit.time * 1.4 + i) * 8 * near : 0, x = ((hash(i, 1) + fall * slant * (state.isSnow ? 2 : 1)) * 1.3 - .15) * w + sway, y = fall * h;
          if (state.isSnow) { ctx.moveTo(x + 2.2 * near, y); ctx.arc(x, y, 2.2 * near, 0, TAU); } else { ctx.moveTo(x, y); ctx.lineTo(x + slant * 34 * near, y + 34 * near); }
        }
        if (state.isSnow) ctx.fill(); else ctx.stroke();
      };

      const TINT = ['#5b9ee9', '#8cbdec', '#adbcc9', '#7f8a96', '#4568a0', '#54407f'];
      const drawForecast = (ctx, w, h) => {
        const x = 12, width = w - 24, y = h - 30, now = state.day * 24 + kit.values.hour, first = Math.floor(now / 24) * 24;
        ctx.fillStyle = 'rgba(10,14,20,.55)'; ctx.fillRect(0, y - 24, w, 54);
        for (let i = 0; i < 144; i++) { ctx.fillStyle = TINT[forecast(first + i / 2).kind]; ctx.fillRect(x + width * i / 144, y, width / 144 + 1, 14); }
        ctx.fillStyle = '#fff'; ctx.fillRect(x + width * (now - first) / 72 - 1, y - 4, 2, 22);
        ctx.fillStyle = 'rgba(255,255,255,.5)'; for (const d of [1, 2]) ctx.fillRect(x + width * d / 3, y, 1, 14);
        kit.text(ctx, w < 560 ? '3日間の予報' : '3日間の予報（上のつまみで時刻を動かすと、線が動きます）', x, y - 12, { size: 12, color: '#fff' });
        if (w < 560) return;
        let right = w - 12;
        for (let k = 5; k >= 0; k--) { ctx.font = '12px "Noto Sans JP", sans-serif'; const size = ctx.measureText(NAMES[k]).width; kit.text(ctx, NAMES[k], right, y - 12, { size: 12, color: '#fff', align: 'right' }); ctx.fillStyle = TINT[k]; ctx.fillRect(right - size - 14, y - 17, 10, 10); right -= size + 24; }
      };

      return {
        step(dt) {
          step(dt);
          const words = [NAMES[state.kind] === '雨' && state.isSnow ? '雪' : NAMES[state.kind], `${Math.round(state.temperature)}℃`, `風 ${state.look[2].toFixed(1)}m/秒`, `地面の濡れ ${Math.round(state.wet * 100)}%`, `水たまり ${Math.round(state.pool * 100)}%`];
          if (state.snow > .005) words.push(`積雪 ${Math.round(state.snow * 100)}cm`);
          kit.status(words.join('　'));
        },
        draw(ctx, w, h) {
          if (!painter) { ctx.fillStyle = kit.colors.strong; ctx.fillRect(0, 0, w, h); kit.text(ctx, problem, w / 2, h / 2, { align: 'center' }); return; }
          const night = send(w, h);
          ctx.drawImage(painter.canvas, 0, 0, w, h);
          drawFall(ctx, w, h, night);
          drawForecast(ctx, w, h);
        },
        down(p) { drag = { x: p.x, y: p.y, heading: state.heading, pitch: state.pitch }; },
        move(p) { if (!drag) return; state.heading = drag.heading - (p.x - drag.x) * .005; state.pitch = clamp(drag.pitch + (p.y - drag.y) * .004, -.25, 1.2); kit.redraw(); },
        up() { drag = null; },
      };
    },
  });
}
