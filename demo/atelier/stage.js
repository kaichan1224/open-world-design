import * as T from 'three';
import { GLTFLoader } from './vendor/examples/jsm/loaders/GLTFLoader.js';

const clamp = T.MathUtils.clamp;
const lightProfiles = [
  // key, fill, rim, overhead bounce, under bounce, reflected light
  [[0xfff4eb, 2.48], [0xc8e4ff, .72], [0xbcf8ff, 3.15], 0xe2f3ff, 0xeecbc4, .38],
  [[0xffc08c, 2.3], [0xc4caff, .68], [0xff9145, 5.5], 0xe6d8ff, 0xffa786, .33],
  [[0xadcfff, 1.25], [0xffb59b, .65], [0x58dbff, 4.3], 0x829ff9, 0xa092d1, .17]
];

// Linear HDR soft boxes. Small bright cards leave catchlights in the eye material.
function softBoxes() {
  const w = 256, h = 128, pixels = new Float32Array(w * h * 4);
  for (let y = 0; y < h; ++y) {
    const lat = Math.PI * (y / h - .5);
    for (let x = 0; x < w; ++x) {
      const lon = 2 * Math.PI * (x / w - .5);
      let light = .10 + .36 * Math.max(0, Math.sin(lat));
      if (Math.abs(lon - 2.09) < .18 && Math.abs(lat - .52) < .26) light += 17;
      if (Math.abs(lon - 1.04) < .07 && Math.abs(lat - .12) < .32) light += 7;
      if (Math.abs(lon + 1.1) < .19 && Math.abs(lat - .35) < .55) light += 5;
      pixels.set([light,light,light,1],(y * w + x) * 4);
    }
  }
  const texture = new T.DataTexture(pixels,w,h,T.RGBAFormat,T.FloatType);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}

function contactShadow() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 128;
  const brush = surface.getContext('2d');
  const shadow = brush.createRadialGradient(64,64,0,64,64,64);
  shadow.addColorStop(0,'#061014b0');
  shadow.addColorStop(.48,'#06101460');
  shadow.addColorStop(1,'#06101400');
  brush.fillStyle = shadow;
  brush.fillRect(0,0,128,128);
  const floor = new T.Mesh(new T.PlaneGeometry(1.2,.78),
    new T.MeshBasicMaterial({ map:new T.CanvasTexture(surface), depthWrite:false, transparent:true }));
  floor.rotation.x = -Math.PI / 2;
  return floor;
}

// A repeating, mipmapped height field for the facial close-up. The low mips
// average to flat so it also works on the hands in a full-body frame.
function detail() {
  const size = 128, noise = new Uint8Array(size * size);
  let seed = 3;
  for (let i = 0; i < noise.length; ++i) {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    noise[i] = seed >>> 24;
  }
  const texture = new T.DataTexture(noise,size,size,T.RedFormat);
  texture.repeat.set(13,13);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function bindLook(actor, fields) {
  const pores = detail();
  const targets = fields.map(() => []);
  const expressions = { blink:[], smile:[] };
  actor.traverse(mesh => {
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material.name === 'skin') {
        material.bumpMap = pores;
        material.bumpScale = .000115;
        material.roughness = .55;
      }
      if (material.name.startsWith('eye_')) {
        // A small softbox reflected by the tear film, in camera space.
        material.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', [
            'vec2 glintDelta = normal.xy - vec2(-0.135,0.145);',
            'outgoingLight += vec3(0.94,0.95,0.98)*exp(-dot(glintDelta,glintDelta)*490.0);',
            '#include <opaque_fragment>'
          ].join('\n'));
        };
      }
      if (material.name.startsWith('cloth_')) material.side = T.DoubleSide;
      if (material.name.startsWith('browInk_') || material.name === 'lashes') {
        material.transparent = true;
        material.depthWrite = false;
        material.alphaTest = .035;
        material.opacity = .9;
        material.forceSinglePass = true;
      }
      if (material.name.startsWith('hair_')) {
        material.roughness = .68;
        material.alphaTest = .17;
        material.alphaToCoverage = true;
      }
      if (material.map) material.map.anisotropy = 4;
    }
    mesh.castShadow = !(mesh.name === 'lashes' || mesh.name.startsWith('brows_'));
    mesh.receiveShadow = true;
    const morph = name => {
      const i = mesh.morphTargetDictionary?.[name];
      if (i !== undefined) return t => { mesh.morphTargetInfluences[i] = t };
    };
    for (const [name, group] of Object.entries(expressions)) {
      const set = morph(name);
      if (set) group.push(set);
    }
    fields.forEach((field, i) => {
      const list = targets[i];
      if (field.type === 'morph') {
        const set = morph(field.id);
        if (set) list.push(value => set(value / 100));
      }
      if (field.type === 'part') {
        const part = mesh.name.split('_');
        if (mesh.name.startsWith(field.id + '_')) {
          const index = Number(part[field.id.split('_').length]);
          if (Number.isInteger(index)) list.push(value => { mesh.visible = value === index });
        }
      }
      if (field.type === 'color') for (const mat of materials) {
        if (mat.name === field.id || mat.name.startsWith(field.id + '_')) {
          list.push(value => mat.color.set(field.colors[value]));
        }
      }
    });
  });
  fields.forEach((field,i) => {
    if (!targets[i].length) throw new Error('Model has no binding for ' + field.id);
  });
  return {
    expressions,
    apply: values => targets.forEach((list, i) => list.forEach(set => set(values[i])))
  };
}

function attachOrbit(canvas, orbit, scale) {
  const points = new Map();
  function gap() {
    const [a,b] = points.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  canvas.onpointerdown = event => {
    if (event.button || points.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId,event);
  };
  canvas.onpointermove = event => {
    const previous = points.get(event.pointerId);
    if (!previous) return;
    const before = points.size === 2 ? gap() : 0;
    points.set(event.pointerId,event);
    if (before && gap()) scale(before / gap());
    else {
      const sensitivity = 4.5 / Math.min(canvas.clientWidth,canvas.clientHeight);
      orbit((previous.clientX-event.clientX)*sensitivity, (event.clientY-previous.clientY)*sensitivity);
    }
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture =
    event => points.delete(event.pointerId);
  canvas.onwheel = event => {
    event.preventDefault();
    scale(Math.exp(clamp(event.deltaY * (event.deltaMode ? .045 : .00125),-.35,.35)));
  };
  canvas.onkeydown = event => {
    const actions = { ArrowLeft:()=>orbit(.15,0), ArrowRight:()=>orbit(-.15,0),
      ArrowUp:()=>orbit(0,.08), ArrowDown:()=>orbit(0,-.08),
      '+':()=>scale(.9), '=':()=>scale(.9), '-':()=>scale(1.1) };
    if (actions[event.key] && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      actions[event.key]();
    }
  };
}

export async function startStage(canvas, fields, progress) {
  const renderer = new T.WebGLRenderer({ canvas, alpha:true, antialias:true });
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(26,1,.05,16);
  const key = new T.DirectionalLight(), fill = new T.DirectionalLight(), rim = new T.DirectionalLight();
  const bounce = new T.HemisphereLight(0xffffff,0xffffff,.55);
  key.position.set(-1.86,3.15,2.48);
  key.target.position.set(0,.93,0);
  key.castShadow = true;
  const size = matchMedia('(pointer:coarse)').matches ? 1024 : 2048;
  key.shadow.mapSize.set(size,size);
  key.shadow.normalBias = .0011;
  key.shadow.bias = -.00018;
  Object.assign(key.shadow.camera, {left:-1.05,right:1.05,top:1.05,bottom:-1.05,near:1,far:6});
  key.shadow.camera.updateProjectionMatrix();
  fill.position.set(1.5,.45,1.2);
  rim.position.set(1.35,1.4,-1.75);
  scene.add(key,key.target,fill,rim,bounce,contactShadow());
  scene.environment = softBoxes();

  const packed = await new T.FileLoader().setResponseType('arraybuffer').loadAsync('./model.glb',progress);
  const asset = await new GLTFLoader().parseAsync(packed,'./');
  const actor = asset.scene;
  for (const [side, rotation] of [['Left',.5],['Right',-.5]]) {
    actor.getObjectByName(side+'UpperArm').rotation.z += rotation;
    actor.getObjectByName(side+'LowerArm').rotation.x += .42;
  }
  const look = bindLook(actor,fields);
  scene.add(actor);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const frame = { yaw:.22, pitch:.055, y:1.56, span:.46 };
  const target = {...frame};
  let scheduled = false, last = 0, shot = 0, focus = '';
  let screenWidth = 1, screenHeight = 1, offset = 0, scale = 1;

  function update(shadows = false) {
    if (shadows) renderer.shadowMap.needsUpdate = true;
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(render);
    }
  }
  function render(time) {
    scheduled = false;
    const speed = reduced.matches ? 1 : 1 - Math.exp(-clamp(time-last, 1, 28) / 66);
    last = time;
    for (const key of Object.keys(target)) {
      const diff = target[key] - frame[key];
      if (Math.abs(diff) < .00025) frame[key] = target[key];
      else {
        frame[key] += speed * diff;
        if (speed < 1) update();
      }
    }
    paint(frame);
  }
  function paint({yaw,pitch,y,span}, thumbnail = false) {
    const distance = span / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    const horizontal = Math.cos(pitch) * distance;
    const z = span < 1 ? .042 : 0;
    camera.position.set(Math.sin(yaw)*horizontal,y+Math.sin(pitch)*distance,z+Math.cos(yaw)*horizontal);
    camera.lookAt(0,y,z);
    if (thumbnail) {
      camera.clearViewOffset();
      camera.aspect = .8;
      camera.updateProjectionMatrix();
    } else camera.setViewOffset(screenWidth,screenHeight,-offset,0,screenWidth,screenHeight);
    renderer.render(scene,camera);
  }
  function frameShot(index, group = '') {
    shot = index;
    focus = group;
    const small = screenHeight < 520;
    const frames = [
      [1.565, small ? .55 : .465],
      [1.32, small ? 1.21 : 1.09],
      [small ? .78 : .82, small ? 2.63 : 2.40]
    ];
    if (group === '目元') frames[0] = [1.605,.28];
    if (group === '鼻と口') frames[0] = [1.565,.305];
    if (group === '髪と服') frames[0] = [1.536,.61];
    [target.y,target.span] = frames[index];
    target.pitch = index === 2 ? .085 : .055;
    scale = 1;
    update();
  }
  function resize() {
    screenWidth = Math.max(1,canvas.clientWidth);
    screenHeight = Math.max(1,canvas.clientHeight);
    const rail = document.querySelector('#categories');
    offset = rail.clientWidth < screenWidth / 2 ? rail.offsetLeft * .5 + rail.clientWidth * .5 : 0;
    const density = Math.min(devicePixelRatio,2,Math.sqrt(2200000 / (screenWidth*screenHeight)));
    renderer.setDrawingBufferSize(screenWidth,screenHeight,density);
    if (scale === 1) frameShot(shot,focus);
    update();
  }
  function mood(index) {
    const [a,b,c,sky,ground,reflection] = lightProfiles[index];
    [key,fill,rim].forEach((light,i) => {
      const [color,power] = [a,b,c][i];
      light.color.setHex(color);
      light.intensity = power;
    });
    bounce.color.setHex(sky);
    bounce.groundColor.setHex(ground);
    scene.environmentIntensity = reflection;
    update(true);
  }
  attachOrbit(canvas,(yaw,pitch) => {
    target.yaw += yaw;
    target.pitch = clamp(target.pitch+pitch,-.48,.62);
    update();
  }, factor => {
    target.span = clamp(target.span*factor,.24,3.6);
    scale *= factor;
    update();
  });
  mood(0);
  resize();
  new ResizeObserver(resize).observe(canvas);
  Object.assign(frame,target);

  // Small portraits are rendered from the same scene, before interaction starts.
  function thumbnails(presets) {
    const images = [];
    renderer.setDrawingBufferSize(256,320,1);
    try {
      for (const preset of presets) {
        look.apply(preset.values);
        renderer.shadowMap.needsUpdate = true;
        paint({yaw:.26,pitch:.045,y:1.566,span:.475},true);
        images.push(canvas.toDataURL('image/png'));
      }
    } finally {
      resize();
      update(true);
    }
    return images;
  }

  // Render on demand. During idle time only a short blink requests frames.
  if (look.expressions.blink.length) {
    const blink = () => {
      if (!document.hidden && !reduced.matches) {
        const start = performance.now();
        const move = time => {
          const t = clamp((time-start)/195,0,1);
          look.expressions.blink.forEach(set => set(t === 1 ? 0 : Math.sin(t*Math.PI)**2));
          update(true);
          if (t < 1) requestAnimationFrame(move);
        };
        requestAnimationFrame(move);
      }
      setTimeout(blink,3900+Math.random()*3200);
    };
    setTimeout(blink,4600);
  }

  function capture() {
    paint(frame);
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const brush = out.getContext('2d');
    const style = getComputedStyle(document.querySelector('.studio'));
    const gradient = brush.createRadialGradient(out.width*.55,out.height*.41,0,out.width*.55,out.height*.41,
      Math.max(out.width*.7,out.height*.85));
    ['--sky','--haze','--shade','--falloff'].forEach((name,i) =>
      gradient.addColorStop([0,.46,.8,1][i],style.getPropertyValue(name).trim()));
    brush.fillStyle = gradient;
    brush.fillRect(0,0,out.width,out.height);
    brush.drawImage(canvas,0,0);
    return out.toDataURL('image/png');
  }
  return {
    packed, thumbnails, mood, frameShot, capture,
    front() { target.yaw = Math.round(target.yaw/(2*Math.PI))*2*Math.PI; frameShot(shot,focus) },
    apply(values) { look.apply(values); update(true) },
    canSmile: !!look.expressions.smile.length,
    smile(value) { look.expressions.smile.forEach(set => set(value)); update(true) }
  };
}
