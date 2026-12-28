import * as T from 'three';

// Lenses are evaluated from the take clock, so frame stepping, replay and
// slow motion produce exactly the same shot. The face can still be edited
// and is always driven by the live rig, including its actual height.
const shots = [
  // start/end yaw, pitch, vertical window in metres, composition, key/fill/rim
  [-.21,.038,.053,.016,.467,.323,.12,.052, [0xffd7b2,2.39],[0x9abdf5,.61],[0xffc184,5.2],0xe7d1d6,0xd99675,.27],
  [ .18,-.12,.022,.008,.381,.324,-.11,-.058,[0xb4d6ff,1.75],[0xf7b893,.76],[0x66e4ff,5.6],0x8ca2f7,0x956e6e,.18],
  [ .39,.138,-.038,-.08,.417,.321,-.1,-.064,[0xffeddf,2.36],[0x8ecdf8,.39],[0xff9767,5.1],0xb4cede,0x967977,.23],
  [-.25,-.088,.073,.031,.339,.414,.074,.089,[0xffd3ad,2.5],[0xcad3ff,.70],[0xffa86f,4.1],0xe7cdd7,0xbd7c69,.32]
];
export const lighting = i => shots[i].slice(8);

export function lens(take,time,aspect,still) {
  const i=take.index, s=shots[i];
  const t=still ? .6 : T.MathUtils.smoothstep(time/take.duration,0,1);
  const focus=still ? .5 : T.MathUtils.smoothstep(time,1.8,3.96);
  const turn=i===1?focus:t;
  const mix=(a,k=t)=>T.MathUtils.lerp(s[a],s[a+1],k);
  const shift=mix(6)+(i===1 ? .109*(1-focus) : 0);
  return {
    yaw:mix(0,turn),pitch:mix(2),span:Math.max(mix(4),.279/aspect),
    y:1.572+(i===2?-.014*(1-focus):0)+.008*t,
    shift:shift*T.MathUtils.smoothstep(aspect,.64,1.63),
    pan:(mix(0,turn)-(s[0]+s[1])*.5)*.85,
    tilt:(mix(2)-.028)*.82
  };
}

const palettes = [
  ['#172943','#825767','#f1a567','#5a5566','#182335','#272736','#131623','#ffd6a4','#94c7ff'],
  ['#071328','#14315b','#46758b','#174563','#031329','#0b2034','#091721','#ffc285','#85e8f7'],
  ['#17212c','#465b6c','#988279','#415667','#102231','#152633','#0b1723','#ffba78','#71c4de'],
  ['#233855','#7b7a91','#ffd0a0','#837a87','#2e4555','#444155','#282a3d','#ffe7ab','#abe4ff']
];

// Paint the distant shoreline in angular coordinates. A narrow lens sees
// only part of it. The rig, its shadows and each moving strand remain 3D.
function waterfront(index) {
  const W=2048,H=768;
  const colors=palettes[index];
  const make=()=>{
    const canvas=document.createElement('canvas');
    canvas.width=W; canvas.height=H;
    return canvas.getContext('2d');
  };
  const g=make(), out=make(), horizon=450;
  let seed=2029+31*index;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const sky=g.createLinearGradient(0,0,0,H);
  [0,.316,.55,.598,1].forEach((x,j)=>sky.addColorStop(x,colors[j]));
  g.fillStyle=sky;g.fillRect(0,0,W,H);
  const lamps=[];
  function lamp(x,y,color,radius,alpha) { lamps.push({x,y,color,radius,alpha}) }
  function glow(ctx,x,y,r,c,a) {
    const grad=ctx.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,c);grad.addColorStop(.42,c+'63');grad.addColorStop(1,c+'00');
    ctx.fillStyle=grad;ctx.globalAlpha=a;
    ctx.fillRect(x-r,y-r,r*2,r*2);
    ctx.globalAlpha=1;
  }
  function beam(x,y,X,Y,w) {
    g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
  }
  g.save();
  for(let i=0;i<29;i++) {
    g.fillStyle=colors[0];g.globalAlpha=.035+rand()*.12;
    g.beginPath();g.ellipse(rand()*W,210+rand()*103,100+rand()*282,rand()*8+2,-.045,0,2*Math.PI);g.fill();
  }
  g.restore();
  if(index!==1)glow(g,index===2?1380:690,361,330,colors[7],index===2 ? .42 : .88);
  g.fillStyle=colors[5];g.strokeStyle=colors[5];
  for(let i=0; i<2; i++) {
    g.beginPath();g.moveTo(0,horizon);
    for(let x=0;x<W+20;x+=20)
      g.lineTo(x,346+49*i+22*Math.sin(x*.016+i)+28*Math.cos(x*.0064+i)+14*rand());
    g.lineTo(W,horizon);g.closePath();
    g.globalAlpha=.34+i*.25;g.fill();
  }
  g.globalAlpha=1;
  for(let x=-20; x<W;) {
    const wide=19+rand()*95, top=horizon-18-rand()**2*68;
    g.fillRect(x,top,wide,horizon-top);
    if(rand()<.31)g.fillRect(x+5,top-12,13,16);
    for(let k=0;k<wide;k+=9) {
      if(rand()<.36)lamp(x+k,top+6+Math.floor(rand()*3)*11,colors[rand()<.62?7:8],4+rand()*4,.19+rand()*.56);
    }
    x+=wide+rand()*7;
  }
  const masts=[[545,247],[652,284],[1387,203],[1512,252]];
  for(const [x,y] of masts) {
    const s=x>1000?-1:1;
    beam(x-14,y+64,x-32,horizon,17); beam(x+15,y+64,x+33,horizon,16);
    beam(x-51,y+63,x+56,y+63,15);
    beam(x,y-8,x,y+68,11);
    beam(x-35*s,y+57,x+135*s,y+12,8);
    beam(x,y,x+121*s,y+16,3);
    beam(x+102*s,y+22,x+102*s,y+94,3);
    lamp(x,y-5,'#ff6952',4,.81);lamp(x+33*s,y+61,colors[7],8,.74);
  }
  g.fillStyle=g.strokeStyle=colors[6];
  for(let x=0;x<W;x+=130) {
    beam(x,428,x,384,4);beam(x,384,x+14,376,3);
    const col=colors[rand()<.77?7:8];
    lamp(x+15,376,col,9+rand()*4,.84);
    for(let j=0;j<33;j++) {
      g.fillStyle=col;g.globalAlpha=.15+rand()*.61;
      g.fillRect(x+15+(rand()-.5)*(11+j),horizon+rand()*178,2+rand()*(5+j),2+rand()*6);
    }
    g.globalAlpha=1;
  }
  g.fillStyle=colors[6];g.fillRect(0,420,W,29);
  for(let i=0;i<470;i++) {
    g.globalAlpha=rand()*.24;
    g.fillStyle=i%2?colors[7]:colors[0];
    g.fillRect(rand()*W,horizon+rand()*317,5+rand()*91,2+rand()*3);
  }
  g.globalAlpha=1;
  for(const x of [390,710,1280,1618]) {
    const y=315+rand()*64;
    g.fillStyle=colors[6];g.fillRect(x-3,y,6,horizon-y);
    const col=colors[x===710||x===1618?8:7];
    lamp(x,y,col,14+rand()*5,.85);
    if(rand()<.62)lamp(x+28,y+2,col,16,.71);
  }
  out.filter='blur(9px)';
  out.drawImage(g.canvas,0,0);out.filter='none';
  out.globalCompositeOperation='screen';
  for(const {x,y,color,radius:r,alpha:a} of lamps) {
    glow(out,x,y,r*3.7,color,a*.45);
    out.globalAlpha=a;
    const grad=out.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color+'bc');grad.addColorStop(.76,color+'d9');
    grad.addColorStop(.91,color+'f3');grad.addColorStop(1,color+'00');
    out.fillStyle=grad;out.fillRect(x-r,y-r,r*2,r*2);
    out.globalAlpha=1;
  }
  out.globalCompositeOperation='source-over';
  out.filter='blur(1.9px)';out.drawImage(out.canvas,0,0);
  const texture=new T.CanvasTexture(out.canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.minFilter=T.LinearFilter; texture.generateMipmaps=false;
  return texture;
}

export function backdrop() {
  const map={value:null},windowRect={value:new T.Vector4()};
  const shader=new T.ShaderMaterial({
    uniforms:{harbour:map,windowRect},depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 frame;
      void main(){frame=uv-.5;gl_Position=vec4(position.xy,1.,1.);}
    `,
    fragmentShader:`
      uniform sampler2D harbour;
      uniform vec4 windowRect;
      varying vec2 frame;
      void main(){
        vec2 uv=windowRect.xy+frame*windowRect.zw;
        vec3 rgb=texture2D(harbour,uv).rgb;
        float vig=1.-smoothstep(.045,.57,dot(frame,frame))*.68;
        gl_FragColor=vec4(rgb*vig,1.);
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),shader);
  mesh.frustumCulled=false;
  mesh.renderOrder=-100;
  mesh.visible=false;
  let current=-1;
  return {mesh,frame(i,aspect,pan,tilt) {
    if(i!==current) {
      map.value?.dispose();
      map.value=waterfront(i);
      current=i;
    }
    const width=Math.min(.838,aspect*.246);
    windowRect.value.set(.5+pan*.39,.508-tilt,width,width*(2048/768)/aspect);
    mesh.visible=true;
  }};
}
