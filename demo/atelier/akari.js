import {symbol} from './symbols.js';
import {startKeeper,coats,hairColors} from './keeper-stage.js';
import {captions,snapshot,keeperGLB,download} from './keeper-save.js';

const by=id=>document.getElementById(id);
const listen=(id,f)=>by(id).addEventListener('click',f);
const press=(node,v)=>node.setAttribute('aria-pressed',String(v));
const ms=(t)=>Number(t).toFixed(2);
const canvas=by('scene'),panel=by('settings'),slider=by('film');
const compact=matchMedia('(pointer:coarse)');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

for(const b of document.querySelectorAll('[data-icon]'))b.prepend(symbol(b.dataset.icon));

function range(e){
  e.style.setProperty('--progress',(100*(+e.value-e.min)/(+e.max-e.min))+'%');
}
function failed(error){
  console.error(error);
  by('viewer').setAttribute('aria-busy','false');
  by('load').hidden=false;
  by('message').textContent='3Dを読み込めませんでした。WebGL 2 と通信状態をご確認ください。';
  by('progress').hidden=true;by('retry').hidden=false;
}
by('retry').querySelector('button').onclick=()=>location.reload();
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();failed('WebGL context lost')});
canvas.addEventListener('webglcontextrestored',()=>location.reload());

async function play(){
  const st=await startKeeper(canvas,x=>{by('progress').value=x});
  const {options:o,duration,chapters,fps,dynamics:sim}=st;
  let t=reduced.matches?6.55:0;
  let last=0,speed=1,running=!reduced.matches,repeat=true,subs=true;
  let cue=-1,request=0,former=null,phase='';
  const visit=st.visit;
  const total=Math.round(duration*fps);
  slider.max=total;
  // Photos and color changes use the current frame even when paused.
  function paint(dt=0,reset=false){
    const line=st.draw(t,dt,reset);
    if(visit.active && phase!==visit.state){
      phase=visit.state;
      by('greet').dataset.phase=phase;
      by('wave').disabled=phase!=='look';
      by('sight').textContent=phase==='approach'?'灯が駆け寄ってきます':phase==='wave'?'手を振ってくれました':
        compact.matches?'画面に触れると指を目で追います':'マウスを動かすと目で追います';
    }
    const frame=Math.round(t*fps);
    slider.value=frame;range(slider);
    slider.setAttribute('aria-valuetext',ms(t)+'秒');
    by('playhead').textContent=ms(t);
    if(by('line').textContent!==line)by('line').textContent=line;
    by('line').hidden=!subs||!line;
    const next=chapters.findLastIndex(c=>t>=c.start);
    if(next!==cue){
      cue=next;
      [...by('chapters').children].forEach((b,i)=>b.setAttribute('aria-current',String(i===cue)));
    }
    if(!panel.hidden&&!sim.disabled){
      const nodes=sim.hair?.nodes||0;
      const results=[(sim.count*nodes).toLocaleString('ja-JP')+' 点の毛髪',sim.self?'布の接触 '+sim.hits.toLocaleString('ja-JP')+' 件':'自己衝突オフ'];
      by('stats').textContent=results.join('　');
    }
  }
  function run(){
    if(!request&&running&&!document.hidden)request=requestAnimationFrame(loop);
  }
  function loop(now){
    request=0;
    if(!running||document.hidden)return;
    const dt=last?clamp((now-last)*.001,0,.1):0;
    last=now;
    if(visit.active){
      t=visit.tick(dt);
      paint(dt);
      run();
      return;
    }
    t+=dt*speed;
    if(t>=duration){
      if(repeat)t%=duration;
      else{t=duration;pause(true)}
    }
    paint(dt*speed);
    run();
  }
  function pause(v){
    running=!v;
    const label=running?'一時停止':'再生';
    by('toggle').replaceChildren(symbol(running?'pause':'play'));
    by('toggle').setAttribute('aria-label',label);
    by('toggle').title=label;
    by('hold').replaceChildren(symbol(running?'pause':'play'));
    by('hold').setAttribute('aria-label',label);
    by('hold').title=label;
    last=0;
    run();
  }
  function seek(target,stop=false){
    if(stop)pause(true);
    t=clamp(target,0,duration);
    last=0;paint(0,true);
  }
  function toggle(){
    if(!running&&t>=duration)seek(0);
    pause(running);
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<2||h<2)return;
    const scale=Math.min(window.devicePixelRatio||1,compact.matches?1.8:2,Math.sqrt(2800000/(w*h)));
    st.resize(w,h,scale);
    paint();
  }
  function inspector(open){
    panel.hidden=!open;
    by('inspector').setAttribute('aria-expanded',String(open));
    if(open){panel.scrollTop=0;paint()}else by('inspector').focus({preventScroll:true});
  }
  function select(angle){
    Object.assign(o,{angle,yaw:0,pitch:0,zoom:1});
    for(const b of document.querySelectorAll('[data-angle]'))press(b,b.dataset.angle===angle);
    paint();
  }
  function greet(enable,initial=false){
    if(enable===visit.active)return;
    if(enable){
      const {angle,yaw,pitch,zoom}=o;
      former={angle,yaw,pitch,zoom,time:t,running};
      Object.assign(o,{angle:'film',yaw:0,pitch:0,zoom:1});
      visit.start();
      phase='';t=0;
      pause(initial&&reduced.matches);
    }else{
      visit.stop();
      t=former.time;
      const {angle,yaw,pitch,zoom}=former;
      Object.assign(o,{angle,yaw,pitch,zoom});
      pause(!former.running);
    }
    for(const b of document.querySelectorAll('[data-angle]'))press(b,b.dataset.angle===o.angle);
    press(by('call'),enable);
    by('call').querySelector('span').textContent=enable?'上映へ':'灯を呼ぶ';
    by('controls').hidden=enable;
    by('greet').hidden=!enable;
    canvas.setAttribute('aria-label',enable?'画面に触れると灯が目で追います。タップでうなずき、Wで手を振り、Escで上映に戻ります。':
      '灯の3Dモデル。ドラッグで回転、ピンチかホイールで拡大。左右キーでコマ送り、スペースで再生と停止。');
    if(!initial){
      const url=new URL(location.href);
      url.hash=enable?'greet':'';
      history.replaceState(null,'',url);
      canvas.focus({preventScroll:true});
    }
    paint(0,true);
  }
  listen('call',()=>greet(!visit.active));
  listen('wave',()=>{if(visit.wave())pause(false)});
  listen('hold',toggle);
  listen('leave',()=>greet(false));
  window.addEventListener('hashchange',()=>greet(location.hash==='#greet'));
  function palette(id,key,names,colours){
    names.forEach((name,i)=>{
      const b=document.createElement('button');
      b.style.backgroundColor=colours[i];b.title=name;
      b.setAttribute('aria-label',name);press(b,i===o[key]);
      b.onclick=()=>{
        o[key]=i;
        st.paletteIndex(o.coat,o.hair);
        [...by(id).children].forEach((node,k)=>press(node,k===i));
        paint();
      };
      by(id).append(b);
    });
  }
  palette('coats','coat',['山吹','朱色','波色','青磁','真珠'],coats);
  palette('hair','hair',['栗色','焦茶','黒檀','赤銅','胡桃'],hairColors);
  for(const b of document.querySelectorAll('[data-angle]'))b.onclick=()=>select(b.dataset.angle);
  listen('reset',()=>select(o.angle));
  listen('inspector',()=>inspector(panel.hidden));
  listen('dismiss',()=>inspector(false));
  listen('toggle',toggle);
  listen('first',()=>seek(0));
  listen('repeat',()=>press(by('repeat'),repeat=!repeat));
  listen('captions',()=>{press(by('captions'),subs=!subs);paint()});
  listen('speed',()=>{
    speed=speed===1?.5:speed===.5?.25:1;
    by('speed').textContent=speed+'×';
  });
  listen('captionsFile',()=>download(captions(st.cues),'Akari.ja.srt'));
  async function save(button,task){
    const b=by(button),label=b.getAttribute('aria-label');
    b.disabled=true;
    try{await task()}
    catch(e){
      console.error(e);
      by('stats').textContent='保存できませんでした。もう一度お試しください。';
    }finally{b.disabled=false;if(label)b.setAttribute('aria-label',label)}
  }
  listen('export',()=>save('export',async()=>download(await keeperGLB(st),'Akari-Beacon.glb')));
  listen('capture',()=>save('capture',async()=>{
    o.overlay=false;
    st.draw(t);
    const file=snapshot(canvas);
    o.overlay=true;
    paint();
    download(await file,'Akari-'+ms(t)+'.png');
  }));
  slider.addEventListener('input',()=>seek(+slider.value/fps,true));
  chapters.forEach(({start,title},i)=>{
    const b=document.createElement('button');
    const n=document.createElement('span');n.textContent='0'+(i+1);
    b.append(n,title);
    b.onclick=()=>{select('film');seek(start);if(!reduced.matches)pause(false)};
    by('chapters').append(b);
    if(i){
      const tick=document.createElement('i');tick.style.left=(100*start/duration)+'%';
      document.querySelector('.markers').append(tick);
    }
  });
  for(const id of ['wind','dusk']){
    const e=by(id);range(e);
    e.oninput=()=>{
      range(e);
      o[id]=e.value/100;
      const label=id==='wind'?e.value+'%':o.dusk>.68?'夜':o.dusk<.16?'夕日':'夕暮れ';
      e.nextElementSibling.textContent=label;
      e.setAttribute('aria-valuetext',label);
      paint();
    };
  }
  if(sim.disabled){
    by('solver').disabled=true;
    by('stats').textContent='軽量表示です。再読み込みで毛髪と布の物理を再試行します。';
  }else{
    by('density').value=sim.count;
    by('density').onchange=()=>{
      sim.count=+by('density').value;
      if(!sim.count)by('only').checked=sim.only=false;
      by('only').disabled=!sim.count;
      paint();
    };
    for(const key of ['only','self','heat']){
      const input=by(key);
      input.onchange=()=>{
        sim[key]=input.checked;
        if(!sim.self)by('heat').checked=sim.heat=false;
        by('heat').disabled=!sim.self;
        paint();
      };
    }
  }
  let fingers=new Map();
  const dist=()=>{const [a,b]=[...fingers.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
  function zoom(scale){o.zoom=clamp(o.zoom*scale,.53,1.82);paint()}
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.00125))},{passive:false});
  canvas.addEventListener('pointerdown',e=>{
    if(!panel.hidden&&innerWidth<880){inspector(false);return}
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,multi:fingers.size>0});
    if(fingers.size>1)for(const p of fingers.values())p.multi=true;
    if(visit.active)pointAt(e);
  });
  function pointAt(e,nod=false){
    const r=canvas.getBoundingClientRect();
    visit.point((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2,nod);
  }
  canvas.addEventListener('pointermove',e=>{
    if(visit.active&&fingers.size<2)pointAt(e);
    const p=fingers.get(e.pointerId);if(!p)return;
    const prev=fingers.size===2?dist():0;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    p.x=e.clientX;p.y=e.clientY;
    if(fingers.size===2){if(prev>2)zoom(prev/Math.max(2,dist()));return}
    if(visit.active&&e.pointerType==='touch')return;
    o.yaw-=dx*.007;
    o.pitch=clamp(o.pitch+dy*.005,-.59,.66);
    paint();
  });
  canvas.addEventListener('pointerup',e=>{
    const p=fingers.get(e.pointerId);
    if(visit.active&&p&&!p.multi&&Math.hypot(e.clientX-p.startX,e.clientY-p.startY)<9){
      pointAt(e,true);
      if(!running)pause(false);
    }
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>fingers.delete(e.pointerId));
  canvas.ondblclick=()=>select(o.angle);
  document.onkeydown=e=>{
    if(e.key==='Escape'&&!panel.hidden){inspector(false);return}
    if(e.key==='Escape'&&visit.active){greet(false);return}
    if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,button,a'))return;
    if(visit.active){
      if(e.key==='w'||e.key==='W'){if(visit.wave())pause(false);e.preventDefault();return}
      if(e.key.startsWith('Arrow')){
        visit.point(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0,e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0,true);
        if(!running)pause(false);
        e.preventDefault();return;
      }
      if(e.key==='Home'||e.key==='End')return;
    }
    switch(e.key){
      case ' ':toggle();break;
      case 'ArrowLeft':case 'ArrowRight':seek((Math.round(t*fps)+(e.key==='ArrowRight'?1:-1))/fps,true);break;
      case '+':case '=':zoom(.89);break;
      case '-':zoom(1.13);break;
      case 'Home':seek(0,true);break;
      case 'End':seek(duration,true);break;
      default:return;
    }
    e.preventDefault();
  };
  document.addEventListener('visibilitychange',()=>{last=0;run()});
  reduced.addEventListener('change',e=>{if(e.matches)pause(true)});
  by('progress').value=1;
  resize();
  new ResizeObserver(resize).observe(canvas);
  by('viewer').setAttribute('aria-busy','false');
  by('load').hidden=true;
  if(location.hash==='#greet')greet(true,true);
  else pause(!running);
}
play().catch(failed);
