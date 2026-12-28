// 破壊の図4つで共有する部品。
//   Rubble.Shape     … 凸多角形を切る、割れ方の型、接する長さ
//   Rubble.Structure … 部品とつながり、損傷、島、荷重。C# の DamageSpread / IslandFinder / LoadSolver / SectionCheck と同じ式
//   Rubble.Scene     … 落ちる破片の物理、粉、小片、描画
// 場面は x と y の平面で動き、奥行き z は面積と重さの計算、重なりの順にだけ使う。
const Rubble = (() => {
  const { clamp, lerp, random } = DemoKit;
  const GRAVITY = 9.8;

  // ---- 素材の表（C# の DefaultMaterials と同じ値） ----
  const TABLE = {
    wood: { name: '木', bond: 420, crush: 1500, spread: 1, impact: 7, density: 600, press: 3e6, pull: 6e5, shear: 4e5, dust: 40 },
    stone: { name: '石', bond: 1500, crush: 4200, spread: 1, impact: 6, density: 2400, press: 4e6, pull: 3e5, shear: 4e5, dust: 140 },
    metal: { name: '金属', bond: 6000, crush: 30e3, spread: 0.8, impact: 14, density: 7800, press: 12e7, pull: 9e7, shear: 6e7, dust: 0 },
    glass: { name: 'ガラス', bond: 50, crush: 400, spread: 3, impact: 2, density: 2500, press: 4e6, pull: 6e5, shear: 6e5, dust: 30 },
  };

  // ---- 形 ----
  const Shape = (() => {
    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    /** n・p <= d の側だけを残す */
    const clip = (poly, nx, ny, d) => {
      const result = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const sa = nx * a[0] + ny * a[1] - d, sb = nx * b[0] + ny * b[1] - d;
        if (sa <= 0) result.push(a);
        if (sa > 0 !== sb > 0) { const t = sa / (sa - sb); result.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
      }
      return result;
    };
    const measure = (poly) => {
      let area = 0, x = 0, y = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], cross = a[0] * b[1] - b[0] * a[1];
        area += cross; x += (a[0] + b[0]) * cross; y += (a[1] + b[1]) * cross;
      }
      if (Math.abs(area) < 1e-9) return { area: 0, x: poly[0]?.[0] ?? 0, y: poly[0]?.[1] ?? 0 };
      return { area: area / 2, x: x / (3 * area), y: y / (3 * area) };
    };
    const bounds = (poly) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      return { x0, y0, x1, y1 };
    };
    const intersect = (a, b) => {
      let poly = a;
      for (let i = 0; i < b.length && poly.length > 2; i++) {
        const p = b[i], q = b[(i + 1) % b.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny);
        if (l > 1e-9) poly = clip(poly, nx / l, ny / l, (nx * p[0] + ny * p[1]) / l);
      }
      return poly;
    };
    /** 種ごとに、ほかの種との真ん中で切っていく。C# の VoronoiFractureJob と同じ手順 */
    const voronoi = (region, seeds, scale = [1, 1]) => seeds.map((self, i) => {
      const sx = self[0] * scale[0], sy = self[1] * scale[1];
      const near = seeds.map((p, j) => ({ j, x: p[0] * scale[0], y: p[1] * scale[1], distance: Math.hypot(p[0] * scale[0] - sx, p[1] * scale[1] - sy) }))
        .filter((p) => p.j !== i).sort((a, b) => a.distance - b.distance);
      let poly = region;
      for (const other of near) {
        const reach = Math.max(...poly.map((p) => Math.hypot(p[0] * scale[0] - sx, p[1] * scale[1] - sy)));
        if (other.distance > reach * 2) break; // もう届かない
        const nx = (other.x - sx) * scale[0], ny = (other.y - sy) * scale[1], l = Math.hypot(nx, ny);
        if (l < 1e-6) continue;
        poly = clip(poly, nx / l, ny / l, ((other.x - sx) * (sx + other.x) + (other.y - sy) * (sy + other.y)) / 2 / l);
        if (poly.length < 3) break;
      }
      return poly;
    }).filter((poly) => poly.length > 2 && measure(poly).area > 1e-4);

    const grid = (region, rows, columns, stagger) => {
      const b = bounds(region), h = (b.y1 - b.y0) / rows, w = (b.x1 - b.x0) / columns, result = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c <= columns; c++) {
        const shift = r % 2 && stagger ? 0.5 : 0;
        const left = Math.max(0, c - shift), right = Math.min(columns, c + 1 - shift);
        if (right - left < 0.01) continue;
        const poly = intersect(region, rect(b.x0 + left * w, b.y0 + r * h, b.x0 + right * w, b.y0 + (r + 1) * h));
        if (poly.length > 2 && measure(poly).area > 2e-3) result.push(poly);
      }
      return result;
    };
    const turned = (cells) => cells.map((poly) => poly.map(([x, y]) => [y, x]).reverse());
    const inside = (region, p) => region.every((a, i) => {
      const b = region[(i + 1) % region.length];
      return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
    });

    /** 割れ方の型。違うのは種の置き方だけで、切る処理は同じ */
    const fracture = (region, style, size, rng, impact) => {
      const b = bounds(region), w = b.x1 - b.x0, h = b.y1 - b.y0;
      const count = Math.max(2, Math.round(measure(region).area / (size * size)));
      const anywhere = () => {
        for (let i = 0; i < 200; i++) { const p = [lerp(b.x0, b.x1, rng()), lerp(b.y0, b.y1, rng())]; if (inside(region, p)) return p; }
        return [b.x0 + w / 2, b.y0 + h / 2];
      };
      const at = impact || [b.x0 + w / 2, b.y0 + h / 2];
      if (style === 'brick') return grid(region, Math.max(1, Math.round(h / (size * 0.5))), Math.max(1, Math.round(w / size)), true);
      if (style === 'panel') return grid(region, Math.max(1, Math.round(h / size)), Math.max(1, Math.round(w / size)), false);
      if (style === 'plank') return grid(region, Math.max(1, Math.round(h / (size * 0.4))), Math.max(1, Math.round(w / (size * 3))), true);
      if (style === 'upright') return turned(fracture(turned([region])[0], 'plank', size, rng));
      if (style === 'grain') return voronoi(region, Array.from({ length: count }, anywhere), w >= h ? [0.2, 1] : [1, 0.2]);
      if (style === 'impact') {
        const reach = Math.max(w, h) * 0.45;
        return voronoi(region, Array.from({ length: count }, (_, i) => {
          if (i % 2 === 0) return anywhere();
          const angle = rng() * Math.PI * 2, distance = reach * rng() ** 2;
          return [clamp(at[0] + Math.cos(angle) * distance, b.x0, b.x1), clamp(at[1] + Math.sin(angle) * distance, b.y0, b.y1)];
        }));
      }
      if (style === 'radial') {
        const seeds = [];
        for (let radius = size * 0.35; radius < Math.hypot(w, h); radius *= 1.8) {
          const twist = rng() * 0.5;
          for (let i = 0; i < 9; i++) {
            const angle = (i + twist + (rng() - 0.5) * 0.24) * Math.PI * 2 / 9;
            const p = [at[0] + Math.cos(angle) * radius, at[1] + Math.sin(angle) * radius];
            if (inside(region, p)) seeds.push(p);
          }
        }
        while (seeds.length < 2) seeds.push(anywhere());
        return voronoi(region, seeds);
      }
      return voronoi(region, Array.from({ length: count }, anywhere));
    };
    return { rect, clip, measure, bounds, intersect, voronoi, inside, fracture };
  })();

  // ---- 建物 ----
  class Structure {
    /** @param parts [{ poly, z, depth, material, style, size, slices, isAnchor, toughness, tint }] z は手前の面の位置 */
    constructor(parts, { seed = 1, isAnchor = () => false } = {}) {
      const rng = random(seed);
      this.chunks = [];
      this.bonds = [];
      for (const part of parts) {
        const slices = part.slices || 1, depth = part.depth / slices;
        for (let s = 0; s < slices; s++) {
          const cells = part.style === 'whole' ? [part.poly] : Shape.fracture(part.poly, part.style, part.size, rng, part.impact);
          for (const poly of cells) this.addChunk(poly, part, part.z + s * depth, depth, isAnchor);
        }
      }
      this.findBonds();
      this.links = this.chunks.map(() => []);
      this.bonds.forEach((bond, i) => { this.links[bond.a].push(i); this.links[bond.b].push(i); });
      this.fill();
      this.reinforce();
    }

    addChunk(poly, part, z0, depth, isAnchor) {
      const m = Shape.measure(poly);
      const chunk = {
        poly, box: Shape.bounds(poly), x: m.x, y: m.y, z: z0 + depth / 2, z0, depth, area: m.area, volume: m.area * depth,
        material: part.material, tint: part.tint, toughness: part.toughness || 1, owner: null,
        radius: Math.max(...poly.map((p) => Math.hypot(p[0] - m.x, p[1] - m.y))), edges: poly.map(() => []),
      };
      chunk.isStraight = chunk.area > 0.8 * (chunk.box.x1 - chunk.box.x0) * (chunk.box.y1 - chunk.box.y0);
      chunk.mass = chunk.volume * TABLE[chunk.material].density;
      chunk.isAnchor = !!part.isAnchor || isAnchor(chunk);
      this.chunks.push(chunk);
    }

    /** 接している面を探す。同じ奥行きどうしは辺の重なり、前後に並ぶ物は面の重なり */
    findBonds() {
      const Gap = 0.03;
      const order = this.chunks.map((_, i) => i).sort((a, b) => this.chunks[a].box.x0 - this.chunks[b].box.x0);
      for (let i = 0; i < order.length; i++) for (let k = i + 1; k < order.length; k++) {
        if (this.chunks[order[k]].box.x0 > this.chunks[order[i]].box.x1 + Gap) break;
        const ia = Math.min(order[i], order[k]), ib = Math.max(order[i], order[k]);
        const a = this.chunks[ia], b = this.chunks[ib];
        if (a.box.y0 > b.box.y1 + Gap || b.box.y0 > a.box.y1 + Gap) continue;
        const near = Math.max(a.z0, b.z0), far = Math.min(a.z0 + a.depth, b.z0 + b.depth), thick = far - near;
        if (thick > 0.01) this.joinEdges(ia, ib, thick, (near + far) / 2, Gap);
        else if (thick > -0.02) {
          const m = Shape.measure(Shape.intersect(a.poly, b.poly));
          if (m.area > 0.004) this.join(ia, ib, [m.x, m.y, (near + far) / 2], [0, 0, a.z < b.z ? 1 : -1], m.area, -1, -1);
        }
      }
    }

    joinEdges(ia, ib, thick, z, gap) {
      const a = this.chunks[ia].poly, b = this.chunks[ib].poly;
      let best = null;
      for (let i = 0; i < a.length; i++) {
        const p = a[i], q = a[(i + 1) % a.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (length < 1e-4) continue;
        const tx = (q[0] - p[0]) / length, ty = (q[1] - p[1]) / length;
        for (let k = 0; k < b.length; k++) {
          const r = b[k], s = b[(k + 1) % b.length], other = Math.hypot(s[0] - r[0], s[1] - r[1]);
          if (other < 1e-4 || (tx * (s[0] - r[0]) + ty * (s[1] - r[1])) / other > -0.999) continue;
          if (Math.abs(ty * (r[0] - p[0]) - tx * (r[1] - p[1])) > gap) continue;
          const from = Math.max(0, (s[0] - p[0]) * tx + (s[1] - p[1]) * ty), to = Math.min(length, (r[0] - p[0]) * tx + (r[1] - p[1]) * ty);
          if (to - from > 0.02 && (!best || to - from > best.length))
            best = { length: to - from, x: p[0] + tx * (from + to) / 2, y: p[1] + ty * (from + to) / 2, nx: ty, ny: -tx, i, k };
        }
      }
      if (best) this.join(ia, ib, [best.x, best.y, z], [best.nx, best.ny, 0], best.length * thick, best.i, best.k);
    }

    join(a, b, [x, y, z], [nx, ny, nz], area, edgeA, edgeB) {
      const index = this.bonds.length, first = this.chunks[a], second = this.chunks[b];
      if (edgeA >= 0) { first.edges[edgeA].push(index); second.edges[edgeB].push(index); }
      const ta = TABLE[first.material], tb = TABLE[second.material];
      const distance = Math.max(0.01, Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z));
      this.bonds.push({
        a, b, x, y, z, nx, ny, nz, area, reserve: 1, stress: 0, table: ta.bond <= tb.bond ? ta : tb,
        toughness: Math.min(first.toughness, second.toughness), flow: area * Math.min(ta.press, tb.press) * 1e-6 / distance,
      });
    }

    fill() {
      for (const chunk of this.chunks) { chunk.max = chunk.health = TABLE[chunk.material].crush * chunk.volume * chunk.toughness; chunk.owner = null; }
      for (const bond of this.bonds) { bond.max = bond.health = bond.table.bond * bond.area * bond.toughness; bond.stress = 0; }
      this.isDirty = false;
      this.label();
    }

    /** 建っている物は、もともと建っていられる。無傷のときの無理の1.5倍まで耐えるようにする */
    reinforce() {
      this.solve();
      for (const bond of this.bonds) { bond.reserve = Math.max(1, bond.stress * 1.5); bond.stress = 0; }
    }

    /** 1回の攻撃を配る。owner が null なら建物、そうでなければその破片だけに効かせる */
    damage(owner, x, y, z, radius, amount, onCrush) {
      const falloff = (d, r) => { const t = clamp(d / r); return 1 - t * t; };
      const gap = (v, low, high) => Math.max(low - v, 0, v - high);
      const hitVolume = 4.19 * radius ** 3;
      let broke = false;
      const crushed = [];
      for (const chunk of this.chunks) {
        if (chunk.health <= 0 || chunk.owner !== owner) continue;
        const d = Math.hypot(gap(x, chunk.box.x0, chunk.box.x1), gap(y, chunk.box.y0, chunk.box.y1), gap(z, chunk.z0, chunk.z0 + chunk.depth));
        if (d >= radius) continue;
        chunk.health -= amount * falloff(d, radius) * Math.min(1, chunk.volume / hitVolume);
        if (chunk.health <= 0) crushed.push(chunk);
      }
      for (const bond of this.bonds) {
        if (bond.health <= 0) continue;
        const a = this.chunks[bond.a], b = this.chunks[bond.b];
        if (a.owner !== owner) continue;
        const reach = radius * bond.table.spread, d = Math.hypot(bond.x - x, bond.y - y, bond.z - z);
        if (d < reach) bond.health -= amount * falloff(d, reach) * Math.min(1, bond.area / (radius * radius));
        if (a.health <= 0 || b.health <= 0) bond.health = 0;
        if (bond.health <= 0) broke = true;
      }
      if (onCrush) crushed.forEach(onCrush);
      broke ||= crushed.length > 0;
      this.isDirty ||= broke;
      return broke;
    }

    /** 部品を取り除き、そこへ延びるつながりも切る */
    remove(index) {
      this.chunks[index].health = 0;
      for (const link of this.links[index]) this.bonds[link].health = 0;
    }

    /** つながりをたどって島に分ける。根元に届く島は建ったまま、届かない島が落ちる */
    label() {
      const seen = new Uint8Array(this.chunks.length), islands = [];
      this.grounded = new Uint8Array(this.chunks.length);
      for (let start = 0; start < this.chunks.length; start++) {
        if (seen[start] || this.chunks[start].health <= 0) continue;
        const queue = [start];
        seen[start] = 1;
        let isGrounded = false, low = Infinity;
        for (let head = 0; head < queue.length; head++) {
          const index = queue[head], chunk = this.chunks[index];
          isGrounded ||= chunk.isAnchor && chunk.owner === null;
          low = Math.min(low, chunk.y);
          for (const link of this.links[index]) {
            const bond = this.bonds[link];
            if (bond.health <= 0) continue;
            const next = bond.a === index ? bond.b : bond.a;
            if (!seen[next] && this.chunks[next].health > 0) { seen[next] = 1; queue.push(next); }
          }
        }
        if (isGrounded) for (const i of queue) this.grounded[i] = 1;
        islands.push({ chunks: queue, owner: this.chunks[start].owner, isGrounded, low });
      }
      return islands;
    }

    /** 根元に近い順に「たどりにくさ」を求め、遠い部品から順に重さを渡す */
    solve() {
      const count = this.chunks.length, resistance = new Float64Array(count).fill(Infinity), order = [], heap = [];
      const push = (value, index) => {
        const item = [value, index];
        let i = heap.push(item) - 1;
        while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= value) break; heap[i] = heap[p]; i = p; }
        heap[i] = item;
      };
      const pop = () => {
        const top = heap[0], last = heap.pop();
        if (!heap.length) return top;
        let i = 0;
        for (;;) {
          let child = i * 2 + 1;
          if (child >= heap.length) break;
          if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
          if (last[0] <= heap[child][0]) break;
          heap[i] = heap[child]; i = child;
        }
        heap[i] = last;
        return top;
      };
      this.chunks.forEach((chunk, i) => { if (chunk.isAnchor && chunk.health > 0 && chunk.owner === null) { resistance[i] = 0; push(0, i); } });
      while (heap.length) {
        const [value, index] = pop();
        if (value > resistance[index]) continue;
        order.push(index);
        for (const link of this.links[index]) {
          const bond = this.bonds[link];
          if (bond.health <= 0) continue;
          const other = bond.a === index ? bond.b : bond.a, next = value + 1 / bond.flow;
          if (next < resistance[other]) { resistance[other] = next; push(next, other); }
        }
      }

      for (const bond of this.bonds) bond.stress = 0;
      const load = Array.from({ length: count }, () => [0, 0, 0, 0]);
      for (let o = order.length - 1; o >= 0; o--) {
        const index = order[o], chunk = this.chunks[index], own = chunk.mass * GRAVITY, l = load[index];
        l[0] += own; l[1] += chunk.x * own; l[2] += chunk.y * own; l[3] += chunk.z * own;
        if (resistance[index] > 0) this.passDown(index, l, load, resistance);
      }
      this.checkSections();
    }

    passDown(index, l, load, resistance) {
      const supports = [];
      let flow = 0, gx = 0, gy = 0, gz = 0, vertical = 0;
      for (const link of this.links[index]) {
        const bond = this.bonds[link], other = bond.a === index ? bond.b : bond.a;
        if (bond.health <= 0 || resistance[other] >= resistance[index]) continue;
        const f = bond.flow * (resistance[index] - resistance[other]);
        supports.push([bond, other, f]);
        flow += f; gx += bond.x * f; gy += bond.y * f; gz += bond.z * f; vertical += Math.abs(bond.ny) * f;
      }
      gx /= flow; gy /= flow; gz /= flow;
      let own = 0, beside = 0;
      for (const link of this.links[index]) {
        const bond = this.bonds[link];
        if (bond.health <= 0) continue;
        const inertia = bond.area * ((bond.x - gx) ** 2 + (bond.y - gy) ** 2 + (bond.z - gz) ** 2 + bond.area / 12);
        const above = (resistance[bond.a === index ? bond.b : bond.a] - resistance[index]) * bond.flow;
        if (above < 0) own += inertia; else beside += inertia * clamp(1 - above);
      }
      const total = own + beside * (vertical / flow), carry = own / total;
      const cx = l[1] / l[0], cy = l[2] / l[0], cz = l[3] / l[0], bending = Math.hypot(cx - gx, cz - gz) * l[0];
      for (const [bond, other, f] of supports) {
        const share = f / flow, pressure = l[0] * share / bond.area, sign = bond.a === index ? 1 : -1, t = bond.table;
        const push = -pressure * bond.ny * sign, slide = Math.sqrt(Math.max(pressure * pressure - push * push, 0));
        const reach = Math.hypot(bond.x - gx, bond.y - gy, bond.z - gz) + Math.sqrt(bond.area) / 2, bend = bending * reach / total;
        bond.stress = Math.max((Math.max(push, 0) + bend) / t.press, Math.max(bend - push, 0) / t.pull, slide / t.shear) / bond.reserve;
        const w = l[0] * share, n = load[other];
        n[0] += w; n[1] += (bond.x + (cx - gx) * carry) * w; n[2] += (bond.y + (cy - gy) * carry) * w; n[3] += (bond.z + (cz - gz) * carry) * w;
      }
    }

    /** 高さごとの切り口で、傾きと転倒を調べる */
    checkSections() {
      let low = Infinity, high = -Infinity;
      for (const chunk of this.chunks) { low = Math.min(low, chunk.y); high = Math.max(high, chunk.y); }
      const count = clamp(Math.ceil((high - low) / 0.5), 1, 64), size = (high - low + 0.02) / count;
      const levelOf = (y) => clamp(Math.floor((y - low + 0.01) / size), 0, count - 1);
      const levels = Array.from({ length: count + 1 }, () => ({ area: 0, x: 0, z: 0, xx: 0, xz: 0, zz: 0, weight: 0, wx: 0, wz: 0 }));
      this.chunks.forEach((chunk, i) => {
        if (!this.grounded[i] || chunk.isAnchor) return;
        const s = levels[levelOf(chunk.y)], w = chunk.mass * GRAVITY;
        s.weight += w; s.wx += chunk.x * w; s.wz += chunk.z * w;
      });
      for (let i = count - 2; i >= 0; i--) { levels[i].weight += levels[i + 1].weight; levels[i].wx += levels[i + 1].wx; levels[i].wz += levels[i + 1].wz; }
      const crossed = (bond) => {
        const a = levelOf(this.chunks[bond.a].y), b = levelOf(this.chunks[bond.b].y);
        return [Math.min(a, b) + 1, Math.max(a, b)];
      };
      const alive = this.bonds.filter((bond) => bond.health > 0 && this.grounded[bond.a]);
      for (const bond of alive) {
        const [from, to] = crossed(bond), a = bond.area;
        for (let i = from; i <= to; i++) {
          const s = levels[i];
          s.area += a; s.x += bond.x * a; s.z += bond.z * a;
          s.xx += bond.x * bond.x * a + a * a / 12; s.xz += bond.x * bond.z * a; s.zz += bond.z * bond.z * a + a * a / 12;
        }
      }
      for (const bond of alive) {
        const [from, to] = crossed(bond);
        for (let i = from; i <= to; i++) {
          const s = levels[i];
          if (s.weight <= 0) continue;
          const cx = s.x / s.area, cz = s.z / s.area, xx = s.xx / s.area - cx * cx, xz = s.xz / s.area - cx * cz, zz = s.zz / s.area - cz * cz;
          const lx = s.wx / s.weight - cx, lz = s.wz / s.weight - cz, det = Math.max(xx * zz - xz * xz, 1e-6);
          const kx = (zz * lx - xz * lz) / det, kz = (xx * lz - xz * lx) / det;
          const average = s.weight / s.area, middle = 1 + kx * (bond.x - cx) + kz * (bond.z - cz), edge = Math.hypot(kx, kz) * Math.sqrt(bond.area) / 2;
          bond.stress = Math.max(bond.stress, average * (middle + edge) / bond.table.press / bond.reserve, average * (edge - middle) / bond.table.pull / bond.reserve);
        }
      }
    }

    /** 限界を超えたつながりを、0.1秒ごとに少しずつ傷める */
    yieldBonds() {
      let overloaded = 0;
      for (const bond of this.bonds) {
        if (bond.stress <= 1 || bond.health <= 0) continue;
        bond.health -= bond.max * clamp((bond.stress - 1) * 0.5, 0.1, 0.4);
        overloaded++;
      }
      return overloaded;
    }

    get standing() { let n = 0; for (const c of this.chunks) if (c.health > 0 && !c.owner) n++; return n; }
    get cutBonds() { let n = 0; for (const b of this.bonds) if (b.health <= 0) n++; return n; }
  }

  // ---- 落ちる破片、粉、描画 ----
  const DEPTH_X = 0.42, DEPTH_Y = 0.24; // 奥へ1mで、右へ0.42m、上へ0.24mずらして描く
  const STEP = 1 / 60;
  const SKIN = 0.02; // 部品どうしは2cmまで重なってよい。隣とすれ違うときに角が引っかからない

  class Scene {
    constructor(structure, options = {}) {
      this.options = { maxBodies: 60, islandsPerStep: 3, maxChain: 2, restSeconds: 7, hitStop: 0.05, shake: 5, hasLoad: true, popSize: 0, ...options };
      this.structure = structure;
      this.rng = random(99);
      this.camera = { x: 0, y: 0, k: 40 };
      const depths = [...new Set(structure.chunks.map((c) => Math.round(c.z0 * 50)))].sort((a, b) => b - a);
      this.layers = depths.map((z) => structure.chunks.map((_, i) => i).filter((i) => Math.round(structure.chunks[i].z0 * 50) === z));
      this.stamp = 0;
      this.clear();
    }

    clear() {
      Object.assign(this, { bodies: [], shards: [], dust: [], flashes: [], impacts: [], solveTimer: 0, stop: 0, shakeTime: 0, shakeSize: 0, isStrained: false, rest: 0, lastHit: null });
    }

    get isBusy() { return this.structure.isDirty || this.bodies.some((b) => b.phase === 'move' || b.phase === 'fade') || this.shards.length > 0 || this.dust.length > 0 || this.flashes.length > 0; }

    /** 外からの一撃。動いている破片にも、建物にも効く */
    hit(x, y, z, radius, amount, push = [0, 0]) {
      const s = this.structure;
      for (const body of this.bodies) {
        const p = this.toBuild(body, x, y);
        if (!body.chunks.some((i) => Math.hypot(p[0] - s.chunks[i].x, p[1] - s.chunks[i].y) < s.chunks[i].radius + 0.1)) continue;
        const kick = Math.min(1500 / body.mass, 5);
        body.vx += push[0] * kick; body.vy += push[1] * kick; body.spin += (this.rng() - 0.5) * kick;
        s.damage(body, p[0], p[1], z, radius, amount, (chunk) => this.crush(chunk, push));
        break;
      }
      s.damage(null, x, y, z, radius, amount, (chunk) => this.crush(chunk, push));
      this.lastHit = { x, y, push };
      this.solveTimer = 0;
      this.stop = this.options.hitStop;
      this.shake(this.options.shake * clamp(amount / 400, 0.5, 1.4));
      this.flashes.push({ x, y, radius, age: 0 });
      this.wakeAll();
    }

    shake(size) { if (this.shakeTime <= 0 || size > this.shakeSize * this.shakeTime / 0.18) { this.shakeSize = size; this.shakeTime = 0.18; } }

    crush(chunk, push = [0, 0]) {
      const body = chunk.owner, [x, y] = body ? this.toWorld(body, chunk.x, chunk.y) : [chunk.x, chunk.y], size = Math.sqrt(chunk.area);
      this.scatter(chunk.material, x, y, chunk.z0, Math.min(9, 3 + chunk.area * 26), size, push);
      this.puff(x, y, chunk.z0, size * 0.8, chunk.material, 2, push);
      if (body) this.loseChunks(body);
    }

    /** 動く破片の枠が無いときは、物理にせず粉と小片だけで済ませる */
    crushLight(chunk) {
      const [x, y] = chunk.owner ? this.toWorld(chunk.owner, chunk.x, chunk.y) : [chunk.x, chunk.y];
      this.scatter(chunk.material, x, y, chunk.z0, 3, 0.2, [0, 0]);
      this.puff(x, y, chunk.z0, 0.3, chunk.material, 1);
    }

    scatter(material, x, y, z, count, spread, push) {
      for (let i = 0; i < count && this.shards.length < 260; i++) {
        const angle = this.rng() * Math.PI * 2, speed = 1 + this.rng() * 4;
        this.shards.push({
          material, x: x + (this.rng() - 0.5) * spread, y: y + (this.rng() - 0.5) * spread, z,
          vx: Math.cos(angle) * speed - push[0] * (0.6 + this.rng() * 2.4), vy: Math.sin(angle) * speed + 1.5 + push[1],
          angle, spin: (this.rng() - 0.5) * 20, size: 0.05 + this.rng() * 0.11, age: 0, life: 0.7 + this.rng() * 1.1,
        });
      }
    }

    puff(x, y, z, size, material, count, push = [0, 0]) {
      if (!TABLE[material].dust) { this.sparks(x, y, z, push); return; }
      const amount = Math.floor(count * (0.3 + TABLE[material].dust / 110) + this.rng());
      if (TABLE[material].dust < 35) size *= 0.5; // 粉の少ない素材は、小片で壊れたことを見せる
      for (let i = 0; i < amount && this.dust.length < 110; i++) {
        this.dust.push({
          material, x: x + (this.rng() - 0.5) * size, y: y + (this.rng() - 0.5) * size, z, vx: (this.rng() - 0.5) * 2.4 - push[0] * 0.8,
          vy: 0.3 + this.rng() * 1.1, size: Math.min(size, 0.55) * (0.7 + this.rng() * 0.9), age: 0, life: 0.6 + this.rng() * 0.9,
        });
      }
    }

    sparks(x, y, z, push) {
      for (let i = 0; i < 6 && this.shards.length < 260; i++) this.shards.push({
        material: 'spark', x, y, z, vx: (this.rng() - 0.5) * 9 - push[0] * 4, vy: this.rng() * 5, angle: 0, spin: 0, size: 0.05, age: 0, life: 0.18 + this.rng() * 0.2,
      });
    }

    // ---- 島を剛体にする ----
    centerOf(chunks) {
      let mass = 0, x = 0, y = 0;
      for (const i of chunks) { const c = this.structure.chunks[i]; mass += c.mass; x += c.x * c.mass; y += c.y * c.mass; }
      return { mass, cx: x / mass, cy: y / mass };
    }

    release(island) {
      const s = this.structure, old = island.owner, center = this.centerOf(island.chunks);
      const body = { chunks: island.chunks, ...center, x: center.cx, y: center.cy, angle: 0, vx: 0, vy: 0, spin: 0, phase: 'move', time: 0, scale: 1, chain: (old?.chain || 0) + 1, cool: 0 };
      if (old) {
        [body.x, body.y] = this.toWorld(old, body.cx, body.cy);
        body.angle = old.angle; body.spin = old.spin;
        body.vx = old.vx - old.spin * (body.y - old.y); body.vy = old.vy + old.spin * (body.x - old.x);
      } else if (this.lastHit) {
        const h = this.lastHit, kick = clamp(1 - Math.hypot(h.x - body.x, h.y - body.y) / 3) * Math.min(3, 1200 / body.mass);
        body.vx = h.push[0] * kick; body.vy = h.push[1] * kick;
      }
      this.measure(body);
      // 小さい破片は壁の手前へ飛び出す。壁と同じ面に残ると、穴がふさがって見える
      body.front = old ? old.front : island.chunks.length <= this.options.popSize ? -0.35 - this.rng() * 0.5 - s.chunks[island.chunks[0]].z0 : 0;
      body.shift = old ? old.shift : 0;
      for (const i of island.chunks) s.chunks[i].owner = body;
      this.bodies.push(body);
    }

    measure(body) {
      body.inertia = 0; body.radius = 0;
      for (const i of body.chunks) {
        const c = this.structure.chunks[i], d = (c.x - body.cx) ** 2 + (c.y - body.cy) ** 2;
        body.inertia += c.mass * (d + c.area / 6);
        body.radius = Math.max(body.radius, Math.sqrt(d) + c.radius);
      }
    }

    /** 部品が減った破片の重心を取り直す。重心が動いた分だけ位置も動かし、見た目は跳ばさない */
    loseChunks(body) {
      const left = body.chunks.filter((i) => this.structure.chunks[i].health > 0 && this.structure.chunks[i].owner === body);
      if (!left.length) { body.phase = 'gone'; body.chunks = []; return; }
      const center = this.centerOf(left);
      [body.x, body.y] = this.toWorld(body, center.cx, center.cy);
      Object.assign(body, center, { chunks: left });
      this.measure(body);
    }

    toWorld(body, x, y) {
      const c = Math.cos(body.angle), s = Math.sin(body.angle), dx = (x - body.cx) * body.scale, dy = (y - body.cy) * body.scale;
      return [body.x + dx * c - dy * s, body.y + dx * s + dy * c];
    }
    toBuild(body, x, y) {
      const c = Math.cos(body.angle), s = Math.sin(body.angle), dx = x - body.x, dy = y - body.y;
      return [body.cx + dx * c + dy * s, body.cy - dx * s + dy * c];
    }
    wakeAll() { for (const body of this.bodies) if (body.phase === 'rest') { body.phase = 'move'; body.time = 0; } }

    /** 0.1秒ごと: 島を探し、上限の数だけ落とし、荷重を計算する */
    solveStep() {
      const s = this.structure, floating = s.label().filter((island) => !island.isGrounded), split = new Set();
      for (const island of floating) {
        if (!island.owner || island.chunks.length === island.owner.chunks.length) continue;
        split.add(island.owner);
        if (this.bodies.length < this.options.maxBodies) this.release(island);
        else for (const i of island.chunks) { const c = s.chunks[i]; s.remove(i); this.crushLight(c); }
      }
      for (const body of split) this.loseChunks(body);
      this.bodies = this.bodies.filter((body) => body.phase !== 'gone');

      const waiting = floating.filter((island) => !island.owner).sort((a, b) => a.low - b.low);
      for (const island of waiting.slice(0, this.options.islandsPerStep)) {
        const chunks = island.chunks.map((i) => s.chunks[i]);
        for (const chunk of chunks.slice(0, 5)) this.puff(chunk.x, chunk.box.y0, chunk.z0, 0.3, chunk.material, 1);
        if (this.bodies.length < this.options.maxBodies) this.release(island);
        else for (const i of island.chunks) { s.remove(i); this.crushLight(s.chunks[i]); }
      }
      if (waiting.length) this.wakeAll();
      s.solve();
      const overloaded = this.options.hasLoad ? s.yieldBonds() : 0;
      this.isStrained = overloaded > 0;
      if (overloaded) for (const bond of s.bonds) if (bond.stress > 1 && bond.health > 0 && this.rng() < 0.1) this.puff(bond.x, bond.y, bond.z, 0.16, s.chunks[bond.a].material, 1);
      s.isDirty = overloaded > 0 || waiting.length > this.options.islandsPerStep;
    }

    step(dt) {
      this.stepEffects(dt);
      if (this.stop > 0) { this.stop -= dt; return; }
      this.solveTimer -= dt;
      if (this.structure.isDirty && this.solveTimer <= 0) { this.solveTimer = 0.1; this.solveStep(); }
      this.rest = Math.min(this.rest + dt, 0.05);
      while (this.rest >= STEP) { this.rest -= STEP; this.stepBodies(STEP); }
      this.applyImpacts();
      this.stepLives(dt);
    }

    stepLives(dt) {
      for (const body of this.bodies) {
        body.time += dt; body.cool -= dt;
        body.shift = body.front < 0 ? Math.max(body.front, body.shift - dt * 4) : 0;
        const isSlow = Math.hypot(body.vx, body.vy) + Math.abs(body.spin) * body.radius < 0.3;
        if (body.phase === 'move') {
          if (!isSlow) body.time = 0;
          else if (body.time > 0.5) Object.assign(body, { phase: 'rest', time: 0, vx: 0, vy: 0, spin: 0 });
        } else if (body.phase === 'rest') {
          if (body.time > this.options.restSeconds) Object.assign(body, { phase: 'fade', time: 0 });
        } else if (body.phase === 'fade') {
          body.scale = Math.max(1 - clamp(Math.floor(body.time * 12) / 6) ** 2, 0.01); // 1秒12コマの刻みで縮む
          if (body.time >= 0.5) { for (const i of body.chunks) this.structure.remove(i); body.phase = 'gone'; }
        }
      }
      this.bodies = this.bodies.filter((body) => body.phase !== 'gone');
    }

    stepEffects(dt) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      for (const f of this.flashes) f.age += dt;
      this.flashes = this.flashes.filter((f) => f.age < 0.14);
      for (const p of this.shards) {
        p.age += dt; p.vy -= GRAVITY * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.angle += p.spin * dt;
        if (p.y < 0.03 && p.vy < 0) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.spin *= 0.4; }
      }
      this.shards = this.shards.filter((p) => p.age < p.life);
      for (const p of this.dust) {
        p.age += dt; p.x += p.vx * dt; p.y = Math.max(p.y + p.vy * dt, p.size * 0.3);
        p.vx *= 1 - 2.5 * dt; p.vy *= 1 - 1.5 * dt;
      }
      this.dust = this.dust.filter((p) => p.age < p.life);
    }

    // ---- 剛体の物理。頂点が相手の多角形に入ったら、一番浅い面から押し出す ----
    worldPoly(index) {
      const c = this.structure.chunks[index];
      if (!c.owner) return c.poly;
      if (c.stamp !== this.stamp) { c.stamp = this.stamp; c.world = c.poly.map((p) => this.toWorld(c.owner, p[0], p[1])); }
      return c.world;
    }

    stepBodies(dt) {
      const s = this.structure, active = this.bodies.filter((body) => body.phase === 'move');
      if (!active.length) return;
      this.stamp++;
      this.bodies.forEach((body, i) => { body.order = i; });
      for (const body of active) { body.vy -= GRAVITY * dt; body.vx *= 0.999; body.spin *= 0.997; }

      const map = new Map();
      const eachCell = (box, fn) => {
        for (let x = Math.floor(box.x0); x <= Math.floor(box.x1); x++) for (let y = Math.floor(box.y0); y <= Math.floor(box.y1); y++) fn(x * 4096 + y);
      };
      const boxes = s.chunks.map((c, i) => {
        if (c.health <= 0) return null;
        const box = c.owner ? Shape.bounds(this.worldPoly(i)) : c.box;
        eachCell(box, (key) => { const list = map.get(key); if (list) list.push(i); else map.set(key, [i]); });
        return box;
      });

      const contacts = [];
      for (const body of active) for (const i of body.chunks) {
        const c = s.chunks[i], box = boxes[i];
        if (!box) continue;
        if (box.y0 < 0) for (const p of this.worldPoly(i)) if (p[1] < 0) contacts.push({ a: body, b: null, x: p[0], y: p[1], nx: 0, ny: 1, depth: SKIN - p[1], other: -1 });
        const tested = new Set();
        eachCell(box, (key) => {
          for (const k of map.get(key)) {
            const o = s.chunks[k], other = boxes[k];
            if (o.owner === body || tested.has(k)) continue;
            tested.add(k);
            if (o.owner && o.owner.phase === 'move' && o.owner.order < body.order) continue; // 組は1回だけ調べる
            if (box.x0 > other.x1 || other.x0 > box.x1 || box.y0 > other.y1 || other.y0 > box.y1) continue;
            const near = c.z0 + body.front, far = o.z0 + (o.owner ? o.owner.front : 0);
            if (Math.min(near + c.depth, far + o.depth) - Math.max(near, far) < 0.02) continue;
            this.collide(contacts, body, i, o.owner, k);
          }
        });
      }

      for (const contact of contacts) this.prepare(contact);
      for (let pass = 0; pass < 6; pass++) for (const contact of contacts) this.push(contact);
      for (const contact of contacts) this.separate(contact);
      for (const body of active) {
        const speed = Math.hypot(body.vx, body.vy);
        if (speed > 25) { body.vx *= 25 / speed; body.vy *= 25 / speed; }
        body.spin = clamp(body.spin, -9, 9);
        body.x += body.vx * dt; body.y += body.vy * dt; body.angle += body.spin * dt;
        if (Math.abs(body.x) > 60) { for (const i of body.chunks) s.remove(i); body.phase = 'gone'; }
      }
    }

    /**
     * 凸な部品どうしの当たり。両方の辺を調べ、めり込みがいちばん浅い辺から押し出す。
     * まだつながっている辺は壁の中なので選びにくくし、進んでいく先の面も選びにくくして、薄い板の突き抜けを防ぐ。
     */
    collide(contacts, a, i, b, k) {
      const mine = this.worldPoly(i), theirs = this.worldPoly(k), bonds = this.structure.bonds;
      const free = b && b.phase === 'move' ? b : null, x = (this.boxMid(mine, 0) + this.boxMid(theirs, 0)) / 2, y = (this.boxMid(mine, 1) + this.boxMid(theirs, 1)) / 2;
      let vx = a.vx - a.spin * (y - a.y), vy = a.vy + a.spin * (x - a.x);
      if (free) { vx -= free.vx - free.spin * (y - free.y); vy -= free.vy + free.spin * (x - free.x); }
      let best = null;
      for (const isMine of [false, true]) {
        const face = isMine ? mine : theirs, other = isMine ? theirs : mine, edges = this.structure.chunks[isMine ? i : k].edges, sign = isMine ? -1 : 1;
        for (let e = 0; e < face.length; e++) {
          const p = face[e], q = face[(e + 1) % face.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (l < 1e-4) continue;
          const nx = (q[1] - p[1]) / l, ny = (p[0] - q[0]) / l;
          let gap = Infinity;
          for (const o of other) gap = Math.min(gap, (o[0] - p[0]) * nx + (o[1] - p[1]) * ny);
          if (gap > -SKIN) return; // 離れている
          const isBuried = edges[e].some((bond) => bonds[bond].health > 0);
          const score = -gap + clamp((vx * nx + vy * ny) * sign, 0, 5) * 0.06 + (isBuried ? 1 : 0);
          if (!best || score < best.score) best = { score, face, other, p, q, l, nx, ny, sign };
        }
      }
      if (!best) return;
      const { p, q, l, nx, ny, sign } = best, tx = (q[0] - p[0]) / l, ty = (q[1] - p[1]) / l;
      let facing = 0, low = Infinity;
      best.other.forEach((o, e) => {
        const r = best.other[(e + 1) % best.other.length], length = Math.hypot(r[0] - o[0], r[1] - o[1]) || 1, dot = ((r[1] - o[1]) * nx - (r[0] - o[0]) * ny) / length;
        if (dot < low) { low = dot; facing = e; }
      });
      const c = best.other[facing], d = best.other[(facing + 1) % best.other.length], along = (o) => (o[0] - p[0]) * tx + (o[1] - p[1]) * ty, sc = along(c), sd = along(d);
      for (const [from, to, sf, st] of [[c, d, sc, sd], [d, c, sd, sc]]) {
        const t = Math.abs(st - sf) < 1e-6 ? 0 : clamp((clamp(sf, 0, l) - sf) / (st - sf)), px = lerp(from[0], to[0], t), py = lerp(from[1], to[1], t);
        const depth = -((px - p[0]) * nx + (py - p[1]) * ny);
        if (depth > 0) contacts.push({ a, b, x: px, y: py, nx: nx * sign, ny: ny * sign, depth: Math.min(depth, 0.3), other: k });
      }
    }

    boxMid(poly, axis) { let low = Infinity, high = -Infinity; for (const p of poly) { low = Math.min(low, p[axis]); high = Math.max(high, p[axis]); } return (low + high) / 2; }

    prepare(c) {
      const { a, b } = c, isFree = !!b && b.phase === 'move';
      if (b && b.phase === 'rest' && Math.hypot(a.vx, a.vy) > 1.2) { b.phase = 'move'; b.time = 0; }
      Object.assign(c, { isFree, ax: c.x - a.x, ay: c.y - a.y, bx: isFree ? c.x - b.x : 0, by: isFree ? c.y - b.y : 0, pn: 0, pt: 0 });
      const ra = c.ax * c.ny - c.ay * c.nx, ta = c.ax * c.nx + c.ay * c.ny, rb = c.bx * c.ny - c.by * c.nx, tb = c.bx * c.nx + c.by * c.ny;
      const mb = isFree ? 1 / b.mass : 0, ib = isFree ? 1 / b.inertia : 0;
      c.normalMass = 1 / (1 / a.mass + ra * ra / a.inertia + mb + rb * rb * ib);
      c.slideMass = 1 / (1 / a.mass + ta * ta / a.inertia + mb + tb * tb * ib);
      const speed = -this.approach(c);
      c.bounce = speed > 1.5 ? speed * 0.12 : 0;
      if (speed > 1.6) this.impacts.push({ c, speed, mass: c.normalMass });
    }

    approach(c) {
      const { a, b } = c;
      let vx = a.vx - a.spin * c.ay, vy = a.vy + a.spin * c.ax;
      if (c.isFree) { vx -= b.vx - b.spin * c.by; vy -= b.vy + b.spin * c.bx; }
      c.slide = -vx * c.ny + vy * c.nx;
      return vx * c.nx + vy * c.ny;
    }

    push(c) {
      const before = c.pn;
      c.pn = Math.max(0, c.pn + (c.bounce - this.approach(c)) * c.normalMass);
      this.impulse(c, c.nx * (c.pn - before), c.ny * (c.pn - before));
      this.approach(c);
      const old = c.pt, limit = c.pn * 0.6;
      c.pt = clamp(c.pt - c.slide * c.slideMass, -limit, limit);
      this.impulse(c, -c.ny * (c.pt - old), c.nx * (c.pt - old));
    }

    impulse(c, x, y) {
      const { a, b } = c;
      a.vx += x / a.mass; a.vy += y / a.mass; a.spin += (c.ax * y - c.ay * x) / a.inertia;
      if (c.isFree) { b.vx -= x / b.mass; b.vy -= y / b.mass; b.spin -= (c.bx * y - c.by * x) / b.inertia; }
    }

    separate(c) {
      const amount = Math.min(0.05, Math.max(c.depth - SKIN, 0) * 0.18), share = c.isFree ? c.b.mass / (c.a.mass + c.b.mass) : 1;
      c.a.x += c.nx * amount * share; c.a.y += c.ny * amount * share;
      if (c.isFree) { c.b.x -= c.nx * amount * (1 - share); c.b.y -= c.ny * amount * (1 - share); }
    }

    /** 落ちた物が、相手と自分を傷める。C# の ImpactMath と同じ式 */
    applyImpacts() {
      const strongest = new Map(), s = this.structure;
      for (const impact of this.impacts) {
        const old = strongest.get(impact.c.a);
        if (!old || impact.speed * impact.mass > old.speed * old.mass) strongest.set(impact.c.a, impact);
      }
      this.impacts = [];
      for (const [body, { c, speed, mass }] of strongest) {
        if (body.phase === 'gone' || body.cool > 0) continue;
        body.cool = 0.12;
        const radius = clamp(0.12 * Math.cbrt(body.mass), 0.3, 2.5), first = s.chunks[body.chunks[0]];
        const amount = (limit) => {
          const floor = Math.max(limit * Math.max(mass / 50, 1) ** -0.25, 1.5);
          return Math.min(0.5 * mass * speed * Math.max(speed - floor, 0) * 0.12, 4000);
        };
        this.puff(c.x, c.y, first.z0, clamp(radius * 0.7, 0.2, 0.8), first.material, body.mass > 800 ? 4 : 1);
        if (body.mass * speed > 4000) this.shake(clamp(body.mass * speed / 6000, 1.5, 7));
        if (body.chain > this.options.maxChain || c.b) continue; // 連鎖の上限。破片どうしは傷めない
        if (c.other >= 0) s.damage(null, c.x, c.y, first.z, radius, amount(TABLE[s.chunks[c.other].material].impact), (chunk) => this.crush(chunk));
        const p = this.toBuild(body, c.x, c.y);
        s.damage(body, p[0], p[1], first.z, radius, amount(TABLE[first.material].impact), (chunk) => this.crush(chunk));
      }
      this.bodies = this.bodies.filter((body) => body.phase !== 'gone');
    }

    // ---- 描画 ----
    view(x, y, k) { this.camera = { x, y, k }; }
    screen(x, y, z = 0) { const c = this.camera; return [c.x + (x + z * DEPTH_X) * c.k, c.y - (y + z * DEPTH_Y) * c.k]; }
    /** 画面の点にある、いちばん手前の部品。場面の座標と一緒に返す */
    pick(px, py) {
      const c = this.camera;
      for (let l = this.layers.length - 1; l >= 0; l--) for (const i of this.layers[l]) {
        const chunk = this.structure.chunks[i];
        if (chunk.health <= 0) continue;
        const z = chunk.z0 + (chunk.owner?.shift || 0), x = (px - c.x) / c.k - z * DEPTH_X, y = (c.y - py) / c.k - z * DEPTH_Y;
        if (Shape.inside(this.worldPoly(i), [x, y])) return { index: i, x, y, z: chunk.z };
      }
      return null;
    }
    shakeOffset() {
      if (this.shakeTime <= 0) return [0, 0];
      const size = this.shakeSize * this.shakeTime / 0.18, t = this.shakeTime * 90;
      return [Math.sin(t) * size, Math.cos(t * 1.3) * size * 0.7];
    }

    draw(ctx, colors, options = {}) {
      const paint = this.palette(colors);
      this.stamp++;
      this.drawShadows(ctx, options);
      const isOut = (i) => this.structure.chunks[i].owner?.front < 0;
      for (const layer of this.layers) this.drawLayer(ctx, layer.filter((i) => !isOut(i)), paint, options);
      for (const body of this.bodies) if (body.front < 0) this.drawLayer(ctx, body.chunks, paint, options);
      this.drawShards(ctx, paint);
      this.drawDust(ctx, paint);
      this.drawFlashes(ctx, colors);
    }

    palette(colors) {
      if (this.paintSource === colors) return this.paint;
      this.paintSource = colors;
      const tone = (base, inner) => ({
        front: [0, 1, 2, 3].map((i) => mix(base, i % 2 ? '#ffffff' : '#000000', 0.03 + 0.03 * i)), far: mix(base, '#1d2440', 0.42),
        top: mix(base, '#ffffff', 0.28), side: mix(base, '#1d2440', 0.32), innerTop: mix(inner, '#ffffff', 0.12), innerSide: mix(inner, '#1d2440', 0.22), dust: mix(base, '#ffffff', 0.45),
      });
      this.tone = (material, tint) => {
        const key = material + tint;
        return this.paint[key] ||= tone(mix(colors[material], tint, 0.72), this.inners[material]);
      };
      this.inners = { wood: mix(colors.wood, '#ffe2a8', 0.55), stone: mix(colors.stone, '#6b5a48', 0.3), metal: colors.metal, glass: colors.glass };
      this.paint = {
        wood: tone(colors.wood, mix(colors.wood, '#ffe2a8', 0.55)), stone: tone(colors.stone, mix(colors.stone, '#6b5a48', 0.3)),
        metal: tone(colors.metal, mix(colors.metal, '#ffffff', 0.35)), glass: tone(colors.glass, mix(colors.glass, '#ffffff', 0.5)),
        line: '#2a2430', crack: '#241c22', joint: 'rgba(30,24,34,.22)', colors,
      };
      return this.paint;
    }

    /** 地面に落ちる影。部品の真下に1本の帯で描く */
    drawShadows(ctx, { shadow = 'rgba(20,24,40,.20)' } = {}) {
      const s = this.structure, k = this.camera.k;
      ctx.fillStyle = shadow;
      for (const body of [null, ...this.bodies]) {
        let x0 = Infinity, x1 = -Infinity, low = Infinity, z1 = 0;
        for (const i of body ? body.chunks : s.chunks.keys()) {
          const c = s.chunks[i];
          if (c.health <= 0 || (!body && (c.owner || c.box.y0 > 0.4))) continue;
          const box = Shape.bounds(this.worldPoly(i));
          x0 = Math.min(x0, box.x0); x1 = Math.max(x1, box.x1); low = Math.min(low, box.y0); z1 = Math.max(z1, c.z0 + c.depth);
        }
        if (x0 > x1) continue;
        const grow = clamp(1 - low / 8, 0.3, 1), mid = (x0 + x1) / 2, half = (x1 - x0) / 2 * grow + 0.12;
        const a = this.screen(mid - half, 0), b = this.screen(mid + half, 0), dx = z1 * DEPTH_X * k + 5, dy = z1 * DEPTH_Y * k;
        ctx.beginPath(); ctx.moveTo(a[0], a[1] + 3); ctx.lineTo(b[0], b[1] + 3); ctx.lineTo(b[0] + dx, b[1] - dy); ctx.lineTo(a[0] + dx, a[1] - dy); ctx.fill();
      }
    }

    drawLayer(ctx, layer, paint, { stressView = false } = {}) {
      const s = this.structure, k = this.camera.k, visible = [];
      for (const i of layer) {
        const c = s.chunks[i];
        if (c.health > 0) visible.push([i, c, this.worldPoly(i).map((p) => this.screen(p[0], p[1], c.z0 + (c.owner?.shift || 0)))]);
      }
      const dx = DEPTH_X * k, dy = -DEPTH_Y * k;
      ctx.lineJoin = 'round';
      for (const [, c, points] of visible) {
        const tone = c.tint ? this.tone(c.material, c.tint) : paint[c.material];
        for (let e = 0; e < points.length; e++) {
          const a = points[e], b = points[(e + 1) % points.length], nx = -(b[1] - a[1]), ny = b[0] - a[0]; // 画面での外向き（y は下が正）
          if (nx * dx + ny * dy <= 0) continue;
          const bonds = c.edges[e], isInside = bonds.length > 0;
          if (isInside && bonds.every((bond) => s.bonds[bond].health > 0)) continue;
          const isTop = Math.abs(ny) > Math.abs(nx);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
          ctx.lineTo(b[0] + dx * c.depth, b[1] + dy * c.depth); ctx.lineTo(a[0] + dx * c.depth, a[1] + dy * c.depth);
          ctx.closePath();
          ctx.globalAlpha = c.material === 'glass' ? 0.55 : 1;
          ctx.fillStyle = isTop ? (isInside ? tone.innerTop : tone.top) : (isInside ? tone.innerSide : tone.side);
          ctx.fill();
          ctx.strokeStyle = paint.line; ctx.lineWidth = 0.8; ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      for (const [i, c, points] of visible) this.drawFront(ctx, i, c, points, paint, stressView);
      for (const [, c, points] of visible) this.drawEdges(ctx, c, points, paint);
    }

    drawFront(ctx, index, c, points, paint, stressView) {
      const tone = c.tint ? this.tone(c.material, c.tint) : paint[c.material], isFar = c.z0 + (c.owner?.shift || 0) > 1.6, front = tone.front[(index * 7) % 4];
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.globalAlpha = c.material === 'glass' ? 0.5 : 1;
      ctx.fillStyle = isFar && c.material !== 'glass' ? tone.far : front;
      ctx.fill();
      if (stressView && !c.owner) {
        let worst = 0;
        for (const link of this.structure.links[index]) { const bond = this.structure.bonds[link]; if (bond.health > 0) worst = Math.max(worst, bond.stress); }
        ctx.globalAlpha = clamp(worst) * 0.8; ctx.fillStyle = paint.colors.hot; ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (isFar) return;
      const box = Shape.bounds(points), w = box.x1 - box.x0, h = box.y1 - box.y0;
      if (c.material === 'wood' && w * h > 60 && c.isStraight) this.drawGrain(ctx, c);
      else if (c.material === 'glass') {
        ctx.save(); ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = Math.max(1.5, w * 0.08);
        ctx.beginPath(); ctx.moveTo(box.x0 + w * 0.15, box.y1); ctx.lineTo(box.x0 + w * 0.6, box.y0); ctx.stroke(); ctx.restore();
      } else if (c.material === 'metal' && w > 9 && h > 9) {
        ctx.fillStyle = 'rgba(20,26,40,.45)';
        const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2;
        for (const p of points) { ctx.beginPath(); ctx.arc(lerp(p[0], mx, 0.2), lerp(p[1], my, 0.2), 1.3, 0, 7); ctx.fill(); }
      }
    }

    drawGrain(ctx, c) {
      const { x0, x1, y0, y1 } = c.box, isWide = x1 - x0 > y1 - y0;
      ctx.strokeStyle = 'rgba(60,34,18,.28)'; ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (const t of [0.36, 0.7]) for (const end of [0.08, 0.8]) {
        const x = lerp(x0, x1, isWide ? end : t), y = lerp(y0, y1, isWide ? t : end), p = c.owner ? this.toWorld(c.owner, x, y) : [x, y];
        const q = this.screen(p[0], p[1], c.z0);
        if (end < 0.5) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke();
    }

    /** つながっている辺は目地、傷んだ辺はひび、切れた辺は輪郭線になる */
    drawEdges(ctx, c, points, paint) {
      const bonds = this.structure.bonds;
      for (let e = 0; e < points.length; e++) {
        const a = points[e], b = points[(e + 1) % points.length];
        let isOpen = true, hurt = 0;
        for (const link of c.edges[e]) if (bonds[link].health > 0) { isOpen = false; hurt = Math.max(hurt, 1 - bonds[link].health / bonds[link].max); }
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        if (isOpen) { ctx.strokeStyle = paint.line; ctx.lineWidth = 1.6; }
        else if (hurt > 0.15) { ctx.strokeStyle = paint.crack; ctx.globalAlpha = clamp(hurt * 1.2); ctx.lineWidth = 0.8 + hurt * 1.8; }
        else { ctx.strokeStyle = paint.joint; ctx.lineWidth = 0.9; }
        ctx.stroke(); ctx.globalAlpha = 1;
      }
    }

    drawShards(ctx, paint) {
      for (const p of this.shards) {
        const [x, y] = this.screen(p.x, p.y, p.z), size = p.size * this.camera.k * clamp((p.life - p.age) / 0.25);
        if (p.material === 'spark') {
          ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * 2.2, y + p.vy * 2.2); ctx.stroke();
          continue;
        }
        const long = size * (p.material === 'wood' ? 2.6 : 1.1), c = Math.cos(p.angle), s = Math.sin(p.angle);
        ctx.beginPath();
        ctx.moveTo(x + c * long, y + s * long); ctx.lineTo(x - s * size * 0.8, y + c * size * 0.8);
        ctx.lineTo(x - c * long * 0.8, y - s * long * 0.8); ctx.lineTo(x + s * size * 0.6, y - c * size * 0.6);
        ctx.closePath();
        ctx.fillStyle = p.material === 'wood' ? paint.wood.innerTop : paint[p.material].top; ctx.fill();
        ctx.strokeStyle = paint.line; ctx.lineWidth = 0.8; ctx.stroke();
      }
    }

    /** 粉はぼかさず、2色の丸を1秒12コマの刻みで縮める */
    drawDust(ctx, paint) {
      for (const pass of [0, 1]) for (const p of this.dust) {
        const t = Math.floor(p.age * 12) / 12 / p.life, grow = 0.6 + 0.7 * Math.sqrt(clamp(t * 2.5));
        const size = p.size * this.camera.k * grow * (1 - clamp((t - 0.45) / 0.55) ** 2) * 0.72;
        if (size < 0.8) continue;
        const [x, y] = this.screen(p.x, p.y, p.z), dust = paint[p.material].dust;
        ctx.beginPath(); ctx.arc(x - pass * size * 0.18, y - pass * size * 0.2, size * (pass ? 0.74 : 1), 0, 7);
        ctx.fillStyle = pass ? mix(dust, '#ffffff', 0.4) : dust; ctx.fill();
      }
    }

    drawFlashes(ctx, colors) {
      for (const f of this.flashes) {
        const [x, y] = this.screen(f.x, f.y), r = f.radius * this.camera.k * (0.7 + f.age * 5);
        ctx.beginPath();
        for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9 + f.x, d = i % 2 ? r * 0.35 : r * (0.9 + 0.3 * Math.sin(i * 5)); ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
        ctx.closePath(); ctx.globalAlpha = 1 - f.age / 0.14; ctx.fillStyle = '#fff6cf'; ctx.fill();
        ctx.strokeStyle = colors.hot; ctx.lineWidth = 2.5; ctx.stroke(); ctx.globalAlpha = 1;
      }
    }
  }

  // ---- 色と背景 ----
  const parsed = new Map(), mixed = new Map();
  let pen = null;
  const parse = (color) => {
    if (!parsed.has(color)) {
      pen ||= document.createElement('canvas').getContext('2d');
      pen.fillStyle = '#000'; pen.fillStyle = color;
      const text = pen.fillStyle;
      parsed.set(color, text[0] === '#' ? [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16)) : text.match(/[\d.]+/g).slice(0, 3).map(Number));
    }
    return parsed.get(color);
  };
  const mix = (a, b, t) => {
    const key = `${a}|${b}|${t}`;
    if (!mixed.has(key)) { const q = parse(b); mixed.set(key, `rgb(${parse(a).map((v, i) => Math.round(lerp(v, q[i], t))).join(',')})`); }
    return mixed.get(key);
  };

  /** 空、遠くの丘、地面。horizon は地面の始まる画面の高さ */
  const backdrop = (ctx, w, h, horizon, colors) => {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, colors.skyTop); sky.addColorStop(1, colors.skyLow);
    ctx.fillStyle = sky; ctx.fillRect(-10, -10, w + 20, horizon + 12);
    const hill = (color, base, height, wave, shift) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-10, horizon + 2);
      for (let x = -10; x <= w + 18; x += 8) ctx.lineTo(x, horizon - base - height * (0.5 + 0.5 * Math.sin(x / wave + shift)));
      ctx.lineTo(w + 18, horizon + 2); ctx.fill();
    };
    hill(colors.hillFar, h * 0.05, h * 0.13, w * 0.16, 1); hill(colors.hillMid, h * 0.01, h * 0.08, w * 0.11, 3.4);
    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, colors.groundFar); ground.addColorStop(1, colors.groundNear);
    ctx.fillStyle = ground; ctx.fillRect(-10, horizon, w + 20, h - horizon + 10);
  };

  /** 横持ちのスマホでも、図とつまみの頭が1画面に入る高さ */
  const stageHeight = (w) => Math.max(240, Math.min(w * 0.54, 460, innerHeight * 0.82));

  return { TABLE, Shape, Structure, Scene, mix, backdrop, stageHeight };
})();
