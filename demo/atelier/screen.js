import { symbol } from './symbols.js?v=3';
import { srt } from './performance.js';
import { avatarGLB } from './export.js?v=3';

const $ = id => document.getElementById(id);
const press = (item,value) => item.setAttribute('aria-pressed',String(!!value));
const pick = (id,value) => Array.from($(id).children).forEach((b,i)=>press(b,i===value));
const buttons = (id,action) => Array.from($(id).children).forEach((b,i)=>b.onclick=()=>action(i));
const number = n => n.toLocaleString('ja-JP');
const pad = n => String(n).padStart(2,'0');
const modes = ['takes','strands','fabric'];
const density = [2048,8192,32768,100000];
const rates = [.25,.5,1];
const reduced = matchMedia('(prefers-reduced-motion:reduce)');

function download(name,blob) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function screen({stage,fields,library,setShot,display,fieldControl,refresh,values,notify}) {
  const {player,physics}=stage;
  let captions=true, selected=0, active=-1, timer=0;
  const clock = seconds => pad(Math.floor(seconds/60))+':'+pad(Math.floor(seconds)%60)
    +'.'+pad(Math.floor(seconds*100)%100);
  function updatePlayback() {
    const {take,time,playing}=player;
    const text=take && captions ? take.caption(time) : '';
    if ($('subtitle').textContent!==text) $('subtitle').textContent=text;
    $('subtitle').hidden=!text;
    if (!take) return;
    const frame=Math.round(time*take.fps);
    $('scrub').value=frame;
    $('scrub').style.setProperty('--value',time/take.duration*100+'%');
    $('scrub').setAttribute('aria-valuetext',frame+' コマ');
    $('clock').value=clock(time)+' / '+clock(take.duration);
    const label=playing?'一時停止':time>=take.duration?'もう一度':'再生';
    if (stage.cinema) {
      $('filmTime').max=take.frames-1;
      $('filmTime').value=frame;
      $('filmTime').style.setProperty('--value',time/take.duration*100+'%');
      $('filmTime').setAttribute('aria-valuetext',frame+' コマ');
      if ($('playFilm').dataset.label!==label) {
        $('playFilm').dataset.label=label;
        $('playFilm').replaceChildren(symbol(playing?'pause':'play'));
        $('playFilm').title=label;
        $('playFilm').setAttribute('aria-label',label);
      }
    }
    if ($('play').dataset.label!==label) {
      $('play').dataset.label=label;
      $('play').replaceChildren(symbol(playing?'pause':'play'),label);
    }
    $('stepBack').disabled=time===0;
    $('stepForward').disabled=time>=take.duration;
  }
  player.onchange=updatePlayback;
  function seek(frame) {
    player.play(false);
    player.seek(frame/player.take.fps);
  }
  $('scrub').oninput=()=>seek($('scrub').valueAsNumber);
  $('stepBack').onclick=()=>seek(Math.round(player.time*player.take.fps)-1);
  $('stepForward').onclick=()=>seek(Math.round(player.time*player.take.fps)+1);
  $('rewind').onclick=()=>seek(0);
  $('play').onclick=()=>player.play(!player.playing);
  $('loop').onclick=()=>press($('loop'),player.loop=!player.loop);
  $('captions').onclick=()=>{
    press($('captions'),captions=!captions);
    press($('filmCaptions'),captions);
    updatePlayback();
  };
  buttons('speed',i=>{ player.rate=rates[i]; pick('speed',i) });
  function scene(index,autoplay) {
    selected=index;
    pick('scenes',index);
    player.select(index);
    const {take}=player;
    $('theatre').querySelector('.filmTitle').textContent=pad(index+1)+'　'+take.name;
    $('synopsis').textContent=take.description;
    $('scrub').max=take.frames-1;
    $('takes').querySelector('label').textContent='Take '+pad(index+1);
    $('cues').replaceChildren();
    for(const cue of take.cues) {
      const marker=document.createElement('button');
      marker.style.left=cue.start/take.duration*100+'%';
      marker.style.width=(cue.end-cue.start)/take.duration*100+'%';
      marker.title=cue.text;
      marker.setAttribute('aria-label',cue.text+' の先頭へ');
      marker.onclick=()=>seek(Math.ceil(cue.start*take.fps));
      $('cues').append(marker);
    }
    player.play(autoplay);
  }
  for(const [i,take] of library.takes.entries()) {
    const choice=document.createElement('button');
    choice.dataset.take=take.key;
    const tag=document.createElement('span');
    tag.textContent=pad(i+1);
    choice.append(tag,take.name);
    choice.onclick=()=>scene(i,true);
    $('scenes').append(choice);
  }
  $('animation').onclick=()=>{
    const {take}=player;
    try {
      const blob=avatarGLB(stage.packed,fields,values(),take);
      download('Harbor-'+take.key+'.glb',blob);
    } catch { notify('書き出せませんでした。共有コードを控えてください。') }
  };
  $('srt').onclick=()=>download('Harbor-'+player.take.key+'.srt',new Blob([srt(player.take)],{type:'application/x-subrip;charset=utf-8'}));

  let priorLoop=false;
  function film(value,autoplay=false) {
    if (value===stage.cinema || !player.take) return;
    document.querySelector('main').classList.toggle('movie',value);
    $('theatre').hidden=!value;
    $('portrait').inert=value;
    stage.cinema=value;
    if (value) {
      priorLoop=player.loop;
      player.loop=false;
      $('leaveFilm').focus({preventScroll:true});
      if (autoplay) player.seek(0);
      player.play(autoplay);
    } else {
      player.loop=priorLoop;
      player.play(false);
      $('watch').focus({preventScroll:true});
    }
  }
  const cycle=delta=>scene((selected+delta+library.takes.length)%library.takes.length,true);
  player.onended=()=>{
    if (stage.cinema && (selected+1<library.takes.length || priorLoop)) cycle(1);
  };
  $('watch').onclick=()=>{ film(true,true); history.replaceState(null,'','#film') };
  $('leaveFilm').onclick=()=>{ film(false); history.replaceState(null,'','#takes') };
  $('previousFilm').onclick=()=>cycle(-1);
  $('nextFilm').onclick=()=>cycle(1);
  $('playFilm').onclick=()=>player.play(!player.playing);
  $('filmTime').oninput=()=>seek($('filmTime').valueAsNumber);
  $('filmCaptions').onclick=()=>$('captions').click();
  $('still').onclick=()=>$('capture').click();
  document.addEventListener('keydown',e=>{
    if (!stage.cinema || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key==='Escape') $('leaveFilm').click();
    else if (e.code==='Space' && e.target.tagName!=='BUTTON') $('playFilm').click();
    else return;
    e.preventDefault();
  });

  function readout() {
    if (active<1) return;
    const sim=active===1?physics.hair:physics.fabric;
    if (physics.disabled) {
      $('reading').textContent='物理データを読み込めませんでした。再読み込みしてください。';
      for(const el of $('simulation').querySelectorAll('#filaments,#density button,#collision,#heat,#freeze')) el.disabled=true;
      return;
    }
    if (active===1) {
      $('filaments').disabled=!sim;
      $('reading').textContent=sim?number(sim.count)+' 本　×　'+sim.nodes+' 点':'髪型を選んでください';
    } else if (sim) {
      $('reading').textContent=number(sim.record.count)+' 頂点　／　接触 '+number(physics.hits)+' 件';
    }
  }
  function showMotion() {
    $('freeze').replaceChildren(symbol(stage.moving?'pause':'play'),stage.moving?'一時停止':'再生');
    $('pulse').disabled=physics.disabled;
  }
  function solo(value) { press($('filaments'),physics.only=value) }
  function contacts(value) { press($('heat'),physics.heat=value) }
  function collision(value) {
    press($('collision'),physics.self=value);
    $('heat').disabled=!value;
    if (!value) contacts(false);
    readout();
  }
  $('pulse').onclick=()=>{ stage.moving=true; stage.gust(); showMotion() };
  $('freeze').onclick=()=>{ stage.moving=!stage.moving; showMotion() };
  $('filaments').onclick=()=>solo(!physics.only);
  $('heat').onclick=()=>contacts(!physics.heat);
  $('collision').onclick=()=>collision(!physics.self);
  buttons('density',i=>{
    physics.count=density[i];
    pick('density',i);
    readout();
  });
  function close() {
    clearInterval(timer);
    if (stage.cinema) film(false);
    active=-1;
    if (player.take) player.select(-1);
    if (physics.only) solo(false);
    if (physics.heat) contacts(false);
    $('screen').hidden=true;
    $('stage').classList.remove('acting');
    $('fitting').replaceChildren();
    display.clear();
  }
  function open(i=0) {
    close();
    active=i;
    $('screen').hidden=false;
    pick('modes',i);
    $('takes').hidden=i!==0;
    $('simulation').hidden=i===0;
    $('strands').hidden=i!==1;
    $('fabric').hidden=i!==2;
    $('stage').classList.toggle('acting',i===0);
    $('scroll').scrollTop=0;
    stage.front();
    if (i===0) {
      setShot(0,'演技');
      scene(selected,!reduced.matches);
    } else {
      $('metric').textContent=i===1?'Individual strands':'Cloth contacts';
      showMotion();
      pick('density',density.indexOf(physics.count));
      const options=i===1?['style','wind']:['outfit','wind'];
      for(const name of options) {
        const j=fields.findIndex(f=>f.id===name);
        $('fitting').append(fieldControl(fields[j],j,true));
      }
      refresh();
      setShot(1,i===1?'毛髪':'衣服');
      if (i===1) stage.behind();
      readout();
      if (i===2 && !physics.disabled) timer=setInterval(readout,180);
    }
  }
  buttons('modes',i=>{
    open(i);
    history.replaceState(null,'','#'+modes[i]);
  });
  return {open,close,film,readout,mode:()=>active,
    route:()=>location.hash==='#film'?0:modes.indexOf(location.hash.slice(1))};
}
