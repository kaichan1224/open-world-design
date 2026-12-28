import * as T from 'three';
import {accelerator} from './strand-gpu.js';

// One instanced, camera-facing ribbon per simulated hair. Fetch the adjacent
// samples by vertex ID so the CPU sends one float4 per particle, not two full
// vertices per segment. Subpixel strands retain coverage as the lens pulls out.
const vertex = `
uniform sampler2D positions;
uniform int nodes;
uniform float pixelScale,headOffset;
varying vec3 axis,eye,radial;
varying vec4 strand;
vec4 node(int i) {
  return texelFetch(positions,ivec2(i & 2047,i >> 11),0);
}
void main() {
  int j = gl_VertexID >> 1;
  int i = gl_InstanceID * nodes + j;
  float t = float(j) / float(nodes-1);
  float side = (gl_VertexID & 1)==0 ? -1.0 : 1.0;
  vec4 samplePoint = node(i);
  vec3 a = node(i-(j>0?1:0)).xyz, b = node(i+(j<nodes-1?1:0)).xyz;
  vec3 v = (modelViewMatrix*vec4(samplePoint.xyz,1.)).xyz;
  vec3 along = mat3(modelViewMatrix)*(b-a);
  vec3 crossView = cross(v,along);
  vec3 across = crossView*inversesqrt(max(dot(crossView,crossView),1.e-18));
  float tint = fract(float(gl_InstanceID)*.61803399);
  float taper = (1.-smoothstep(.75,1.,t))*(.12+.88*smoothstep(0.,.15,t));
  float wanted = (.000046 + .000043*tint)*taper;
  float minimum = max(.000001,-v.z*pixelScale);
  v += side*across*max(wanted,minimum);
  uint packedPoint = uint(samplePoint.w);
  vec2 xy = vec2(uvec2(packedPoint,packedPoint>>8u)&255u)*(2./255.)-1.;
  vec3 comb = vec3(xy,1.-abs(xy.x)-abs(xy.y));
  comb.xy -= clamp(-comb.z,0.,1.)*mix(vec2(-1.),vec2(1.),step(vec2(0.),comb.xy));
  strand = vec4(t,tint,side,min(1.,wanted/minimum)*float(packedPoint>>16u)/255.);
  axis = normalize(along+vec3(1.e-9));
  eye = -v;
  vec3 n = samplePoint.xyz-vec3(0.,1.623+headOffset,.039+.034*headOffset);
  n.y = max(0.,n.y);
  float tail=1.-smoothstep(1.49,1.56,samplePoint.y-headOffset);
  vec3 localN=normalize(comb)+mix(.56,.09,tail)*normalize(n+vec3(.0001));
  radial = mat3(modelViewMatrix)*normalize(localN);
  gl_Position = projectionMatrix*vec4(v,1.);
}
`;

const fragment = `
uniform vec3 tint;
uniform vec3 keyLight,fillLight,rimLight;
uniform float density;
varying vec3 axis,eye,radial;
varying vec4 strand;
vec3 lobe(vec3 l,vec3 energy,vec3 v,vec3 t,vec3 n,vec3 base) {
  vec3 h = normalize(v+l);
  float th = dot(t,h);
  float shift = -.047+.047*strand.y;
  float r = th-shift;
  float tt = th+.124;
  float wide = exp(-29.*tt*tt);
  float narrow = exp(-132.*r*r);
  float facing = clamp(.32+.68*dot(n,l),.055,1.);
  float tl = dot(t,l);
  float wrap = sqrt(max(0.,1.-tl*tl));
  vec3 sheen = vec3(.036)*narrow + (.14*sqrt(base)+.006)*wide;
  return energy*(base*wrap+sheen)*facing;
}
void main() {
  vec3 t=normalize(axis), v=normalize(eye);
  vec3 n=normalize(radial-t*(.73*dot(radial,t)));
  float face=smoothstep(-.37,.62,dot(n,v));
  float shade=mix(.28,1.53,strand.y*strand.y);
  vec3 base = tint*shade*(.52+.48*smoothstep(.0,.45,strand.x));
  vec3 light = base*.305;
  light+=lobe(normalize(mat3(viewMatrix)*vec3(-1.86,1.64,2.48)),keyLight,v,t,n,base);
  light+=lobe(normalize(mat3(viewMatrix)*vec3(1.5,-1.1,1.2)),fillLight,v,t,n,base);
  light+=lobe(normalize(mat3(viewMatrix)*vec3(1.35,.1,-1.75)),rimLight,v,t,n,base);
  float coverage=(1.-smoothstep(.52,1.,abs(strand.z)))*strand.w*(.29+.71*face);
  light*=.46+.62*face;
  float opacity=clamp(coverage*density,0.,.96);
  if (opacity<.012) discard;
  gl_FragColor=vec4(light,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function filaments(sim,source,lights,renderer) {
  const gpu=accelerator(renderer,sim);
  const map = gpu?.map??new T.DataTexture(sim.view.output,sim.width,sim.height,T.RGBAFormat,T.FloatType);
  map.needsUpdate = true;
  const geometry = new T.InstancedBufferGeometry();
  geometry.instanceCount = sim.count;
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(sim.nodes*6),3));
  const index = [];
  for (let i=0; i<2*sim.nodes-2; i+=2) index.push(i,i+1,i+2,i+1,i+3,i+2);
  geometry.setIndex(index);
  const uniforms = {
    headOffset:{value:sim.headOffset},positions:{value:map},nodes:{value:sim.nodes},tint:{value:source.material.color},
    keyLight:{value:new T.Color()},fillLight:{value:new T.Color()},rimLight:{value:new T.Color()},
    pixelScale:{value:0},density:{value:Math.min(1.42,Math.pow(8192/sim.count,.46))}
  };
  const material = new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  const ribbon = new T.Mesh(geometry,material);
  ribbon.name = 'Filaments';
  ribbon.renderOrder = 2;
  ribbon.frustumCulled = false;
  const pivot = source.skeleton.boneInverses[6];
  ribbon.position.setFromMatrixPosition(pivot);
  source.skeleton.bones[6].add(ribbon);
  const size = new T.Vector2();
  ribbon.onBeforeRender = (renderer,scene,camera) => {
    const h = renderer.getDrawingBufferSize(size).y;
    uniforms.pixelScale.value = 1.16/(h*camera.projectionMatrix.elements[5]);
    [uniforms.keyLight,uniforms.fillLight,uniforms.rimLight].forEach((u,i) =>
      u.value.copy(lights[i].color).multiplyScalar(lights[i].intensity/Math.PI));
  };
  return {
    source,sim,map,ribbon,gpu,
    step:gpu?.step??sim.step.bind(sim),
    dispose() {
      source.layers.enable(0);
      ribbon.removeFromParent();
      geometry.dispose(); material.dispose(); map.dispose(); gpu?.dispose();
    }
  };
}
