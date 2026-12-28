// HR2 の番号と変形名。すべての姿勢は原寸のローカル座標から求める。
export const expressions = ['neutral','smile','joy','angry','sad','surprise','focus'];
export const heightDelta = value => (value - 20) / 100;
export const encode = values => 'HR2-' + values.map(n => n.toString(16).padStart(2,'0')).join('').toUpperCase();
export function decode(code, fields) {
  code = (code ?? '').trim().toUpperCase();
  if (!/^(HR1-[\dA-F]{54}|HR2-[\dA-F]{62})$/.test(code)) return null;
  const values = code.slice(4).match(/../g).map(hex => parseInt(hex,16));
  if (code.startsWith('HR1-')) values.push(20,0,70,30);
  return values.length === fields.length && values.every((n,i) => n <= fields[i].max) ? values : null;
}
const trunk = new Map(Object.entries({ Hips:.55, Spine:.12, Chest:.15, UpperChest:.15, Neck:.03 }));
export function jointPosition(name, rest, delta) {
  if (/^(Left|Right)(Hand|LowerArm)$/.test(name)) return rest.map(v => v * (1 + .7 * delta / 1.7));
  const ratio = /^(Left|Right)(LowerLeg|Foot)$/.test(name) ? -.275 : (trunk.get(name) ?? 0);
  return [rest[0], rest[1] + ratio * delta, rest[2]];
}

// Two independent, damped modes per part. The geometry carries root constraints
// and maximum tip displacement. Bound the time step after a tab switch.
class Spring {
  constructor(frequency, damping) {
    this.omega = frequency * Math.PI * 2;
    this.drag = 2 * this.omega * damping;
    this.x = this.v = 0;
  }
  step(seconds, force) {
    const count = Math.ceil(seconds * 120);
    const dt = seconds / count;
    for (let i=0; i<count; i++) {
      this.v += (this.omega ** 2 * (force - this.x) - this.drag * this.v) * dt;
      this.x += this.v * dt;
      if (Math.abs(this.x) >= 1) {
        this.x = Math.sign(this.x);
        this.v *= -.15;
      }
    }
    return this.x;
  }
}

export class Breeze {
  constructor() {
    this.hair = [new Spring(1.62,.38),new Spring(1.95,.43)];
    this.cloth = [new Spring(3.3,.54),new Spring(4.1,.63)];
    this.t = 0;
    this.pulse = 0;
    this.turn = 0;
  }
  gust() { this.pulse = 1 }
  rotate(angle) { this.turn = Math.max(-1, Math.min(1,this.turn + angle * 2.4)) }
  step(seconds, wind) {
    const dt = Math.min(.1, Math.max(.0001,seconds));
    const t = this.t += dt;
    const x = wind*(.52*Math.sin(2.1*t)+.23*Math.sin(4.8*t+.9)+.15*Math.sin(8*t)) + this.pulse;
    const z = wind*(-.26+.22*Math.cos(3.1*t)+.19*Math.sin(5.7*t)) - .39*this.pulse;
    this.force = [x+this.turn,z];
    const result = [
      this.hair[0].step(dt,x+this.turn), this.hair[1].step(dt,z),
      this.cloth[0].step(dt,.68*x+.35*this.turn+.20*wind*Math.sin(t*15)),
      this.cloth[1].step(dt,.68*z+.23*wind*Math.sin(12*t+.45))
    ];
    this.pulse *= Math.exp(-dt*5.7);
    this.turn *= Math.exp(-dt*9);
    return result;
  }
}
