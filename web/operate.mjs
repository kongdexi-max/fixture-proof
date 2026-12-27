import {createStation} from '../lib/station.mjs';
import {demoRun,retestDemo,wireDemo} from '../lib/cases.mjs';
import {report} from '../lib/session.mjs';
import {surface,ease,unit} from './hands.mjs';
import {icon} from './common.mjs';

// Position is the operation, not time. 0 is in the hand, 1 has both clamps
// seated. The fixture only reads after seating. Dragging backwards unlocks
// the arms before lifting the board off the spring contacts.
function mechanics(position){
  return {
    lift:1-ease(position,0,.61),
    clamp:ease(position,.61,1),
    yaw:-.031+.182*ease(position,.02,.94),
    pitch:.197*(1-ease(position,0,.62)),
    test:0
  };
}
function lamps(side,level){
  return {left:side===1?level:0,right:side===2?level:0,
    bulbL:side===2?level:0,bulbR:side===1?level:0};
}
export function operate({practice,object,tools,title,show,design,inspect,route,previous}){
  const home=route==='start',keys=route==='switch',again=route==='retest';
  const testing=route==='pass'||again;
  if(keys||route==='pass'){practice.pair=null;practice.selection=null}
  if(home){practice.side=1;practice.selection=null;practice.pair=null;practice.seated=0}
  let side=practice.side||1,locked=false,ready=false;
  const trial=again?retestDemo(design,practice.pair):demoRun(design,'hidden');
  const record=report(design,trial);
  const pass=JSON.stringify(record.audits[0].pairs)===JSON.stringify(record.nominalMeterPairs);
  const key=n=>object.querySelector(`[data-touch="device${n}"]`);
  const handle=kind=>object.querySelector(`[data-touch="${kind}0"]`);
  const choose=(n)=>{
    practice.side=n;
    if(home){location.hash='switch';return}
    practice.sound.hit('switch');
    const last=side;side=n;
    label();
    const before=stage.state;
    stage.animate(375,t=>{
      const next=raised(side);
      const push=ease(t,0,.35), light=ease(t,.22,.72);
      for(const k of ['left','right','bulbL','bulbR']){
        const active=next[k]>0;
        const old=before?.[k]||0;
        const f=k.startsWith('bulb')?light:push;
        next[k]=old+(Number(active)-old)*f;
        if(last===side&&active)next[k]*=1-.84*Math.sin(Math.PI*ease(t,0,.74))**2;
      }
      return next;
    });
  };
  function raised(choice){
    return {...mechanics(0),...lamps(choice,1)};
  }
  function label(){
    const left=side===1?'左':'右',right=side===1?'右':'左';
    if(home){
      title('检查测试机<br><em>有没有接错线</em>',
        '测试机接错线，坏电路板也可能过关。这款软件根据图纸和测试记录，告诉你该连哪两个点来查错。');
      return;
    }
    if(keys){
      title(`按${left}开关，<br><em>${right}灯亮了。</em>`,
        `${left}边的灯本该亮。把这块坏板往下拖，看机器能不能发现。`);
      for(const b of tools.querySelectorAll('[data-side]'))b.setAttribute('aria-pressed',String(+b.dataset.side===side));
      for(let i=1;i<=2;i++)key(i).setAttribute('aria-pressed',String(side===i));
      return;
    }
    if(!ready){
      title(again?'只改测试机，<br><em>再测同一块。</em>':'把这块坏板<br><em>放上测试机。</em>',
        again?'调换了测试机上的两根线，电路板保持原样。':`按${left}边却亮${right}灯，测试机能发现这个错误吗？`);
      delete show.dataset.verdict;
      return;
    }
    const verdict=pass?'合格':'不合格';
    title(again?`同一块坏板，<br><em>这次${verdict}。</em>`:`明明是坏板，<br><em>却显示${verdict}。</em>`,
      again?'电路板没动。只把测试机的 3、4 号线接回去，机器就拦住了它。':
      '机器读到的接线跟图纸一样。往上提起板子，单独查一下测试机。');
    show.dataset.verdict=verdict;
  }
  function scan(start=0){
    locked=true;ready=false;label();setTargets();
    let felt=false;
    const duration=700*(1-start)+635;
    stage.animate(duration,t=>{
      const seat=(1-start)*700/duration;
      const k=seat>0?start+(1-start)*ease(t,0,seat):1;
      const read=unit((t-seat)/(1-seat));
      if(k>.84&&!felt){felt=true;practice.sound.hit('clamp')}
      return {...mechanics(k),...lamps(side,again?0:1-ease(k,0,.64)),
        test:read===1?(pass?1:-1):read*.98};
    },()=>{
      locked=false;ready=true;label();setTargets();
    });
  }
  function returnTo(origin){
    locked=true;const from=stage.state;
    stage.animate(240,t=>Object.fromEntries(Object.keys(origin).map(k=>[k,(from[k]??0)+(origin[k]-(from[k]??0))*ease(t)])),
      ()=>{locked=false});
  }
  function pullOut(position=1){
    if(locked)return;
    practice.sound.hit('open');
    locked=true;show.dataset.releasing='true';tools.inert=true;
    const transition=Math.max(110,540*position),ms=transition+340;
    stage.animate(ms,t=>{
      const lift=transition/ms;
      return {...mechanics(position*(1-ease(t,0,lift))),withdraw:ease(t,lift,1)};
    },()=>{practice.bare=true;location.hash='check'});
  }
  function tap(k){
    if(locked)return;
    if(k.startsWith('lamp')){
      if(!testing){
        const target=key(+k.slice(-1)-2);
        target.classList.remove('nudge');
        void target.offsetWidth;
        target.classList.add('nudge');
      }
      return;
    }
    if(home||keys){
      if(k==='device1'||k==='device2')choose(+k.slice(-1));
      else if(home)choose(1);
      else location.hash='pass';
    }else if(ready){
      if(again)location.hash='start';
      else if(k==='screen0')scan(1);
      else pullOut();
    }
  }
  const stage=surface(object,practice,createStation,stationFlat,{
    tap,busy:()=>locked,
    hit:({x,y},view)=>{
      const d=view?.pick(x,y);
      const near=(n)=>{
        const p=stage.at(n,'device');
        return p?Math.hypot(p.x-x,p.y-y):Infinity;
      };
      const radius=Math.max(19,parseFloat(key(1).style.width)*.44);
      if(d===3||d===4||near(3)<radius||near(4)<radius)return near(3)<near(4)?'lamp3':'lamp4';
      return d?(d<=2&&!testing?'device'+d:'board0'):'';
    },
    contact(g){
      if(keys)g.origin=raised(side);
      else if(home)g.origin=mechanics(0);
      if(!g.key.startsWith('device'))return;
      stage.stop();
      const n=+g.key.slice(-1);
      g.pushed=true;
      stage.redraw({...g.origin,left:n===1?1:0,right:n===2?1:0});
    },
    relax(g){
      if(g.pushed)stage.redraw(g.origin);
    },
    release(g,abort){
      if(g.pushed&&abort&&!g.mode)stage.redraw(g.origin);
    },
    mode:(k,x,y)=>k&&!home&&!again&&Math.abs(y)>Math.abs(x)*.75?'slide':'orbit',
    move(g,p,x,dy){
      stage.stop();
      const span=Math.max(68,Math.min(153,object.clientHeight*.29));
      g.f=unit((keys?0:1)+dy/span);
      stage.redraw({...mechanics(g.f),...lamps(side,1-ease(g.f,0,.64))});
    },
    end(g,p,abort){
      if(abort||(keys?g.f<.42:g.f>.6)){returnTo(g.origin);return}
      if(keys){practice.seated=g.f;location.hash='pass'}
      else pullOut(g.f);
    },
    align(at){
      const l=at(1,'device'),r=at(2,'device'),lamp=at(3,'device');
      if(!l||!r||!lamp)return;
      const w=Math.hypot(l.x-r.x,l.y-r.y);
      const h=Math.hypot(l.x-lamp.x,l.y-lamp.y);
      const board=handle('board');
      if(!board)return;
      board.style.width=1.93*w+'px';board.style.height=1.74*h+'px';
      board.style.rotate=Math.atan2(r.y-l.y,r.x-l.x)+'rad';
      handle('screen').style.width=w*1.62+'px';
      handle('screen').style.height=Math.max(42,w*.39)+'px';
      for(const i of [1,2])key(i).style.width=Math.max(44,w*.58)+'px';
    }
  });
  function setTargets(){
    for(const b of stage.handles.values())b.disabled=testing&&!ready;
    if(testing){
      show.setAttribute('aria-busy',String(!ready));
      for(const b of tools.querySelectorAll('button'))b.disabled=!ready;
      show.parentElement.querySelector('#goverify').disabled=!ready;
    }
    for(const i of [1,2])key(i).hidden=testing;
    handle('board').hidden=home;
    handle('board').classList.toggle('guide',keys||(ready&&!again));
  }
  stage.handle('board',0,home?'试按左开关':keys?'放下电路板':again?'重新试测':'拿开板子，查测试机接线');
  stage.handle('screen',0,home?'试测一块坏板':keys?'启动测试':again?'再试一次':'留在机上重测');
  stage.handle('device',1,'按左开关');
  stage.handle('device',2,'按右开关');
  setTargets();
  if(home){
    key(1).classList.add('guide');
    tools.innerHTML=`<a class="primary" href="#switch">试按左开关 ${icon('next')}</a>
      <a class="link" id="shortcut" href="#check">直接查线 ${icon('up',19)}</a>`;
    tools.querySelector('.primary').onclick=()=>{practice.side=1};
    label();
    stage.animate(850,t=>({...mechanics(0),lift:.42+.58*ease(t),yaw:.062-.093*ease(t),pitch:.197*ease(t)}));
  }else if(keys){
    tools.innerHTML=`<div class="selector" aria-label="按动开关"><button data-side="1">左开关</button><button data-side="2">右开关</button></div>
      <a class="primary" href="#pass">放上测试机 ${icon('next')}</a>`;
    for(const b of tools.querySelectorAll('[data-side]'))b.onclick=()=>choose(+b.dataset.side);
    label();
    practice.sound.hit('switch');
    stage.animate(420,t=>({...mechanics(0),
      left:side===1?ease(t,0,.31):0,right:side===2?ease(t,0,.31):0,
      bulbL:side===2?ease(t,.18,.72):0,bulbR:side===1?ease(t,.18,.72):0
    }));
  }else{
    if(again){
      tools.innerHTML=`<button class="primary" id="compareRun">核对复测记录 ${icon('next')}</button>
        <a class="link" href="#start">再试一次 ${icon('restart',18)}</a>`;
      tools.querySelector('#compareRun').onclick=()=>inspect(trial,'review',wireDemo(design,practice.pair));
    }else{
      tools.innerHTML=`<button class="primary" id="liftOff">拿开板子查线 ${icon('next')}</button>
        <a class="link" href="#path">为什么会合格 ${icon('up',18)}</a>
        <button class="link" id="repeat">重测 ${icon('restart',18)}</button>`;
      tools.querySelector('#liftOff').onclick=()=>pullOut();
      tools.querySelector('#repeat').onclick=()=>{if(!locked)scan(1)};
    }
    scan(previous==='switch'?practice.seated||0:0);practice.seated=0;
  }
  return stage.destroy;
}

function stationFlat({lift,clamp,test,withdraw=0,left=0,right=0,bulbL=0,bulbR=0}){
  const words=test===1?'合格':test<0?'不合格':test?'检测中':'待测';
  const col=test===1?'#8afbc3':test<0?'#ffc5a4':'#fcfbf6';
  return `<svg viewBox="0 0 520 500" role="img" aria-label="电路板和测试机，${words}">
    <rect x="29" y="129" width="462" height="351" rx="31" fill="#c0bfb8"/>
    <rect x="29" y="113" width="462" height="349" rx="31" fill="#e5e3dc" stroke="#a6a49b" stroke-width="3"/>
    ${[128,392].map(x=>`<path d="M${x} 280v38" stroke="#be8932" stroke-width="18" stroke-linecap="round"/>`).join('')}
    <g transform="translate(0 ${-93*lift-390*withdraw})">
      <rect x="86" y="111" width="348" height="213" rx="13" fill="#13493a"/>
      <rect x="86" y="103" width="348" height="213" rx="13" fill="#1f7059"/>
      <rect data-at="board0" x="223" y="169" width="74" height="83" rx="3" fill="#2d3433"/>
      ${[151,369].map((x,i)=>`<g transform="translate(${x} 0)"><rect data-at="device${i+1}" x="-37" y="135" width="74" height="57" rx="8" fill="#232728" stroke="#a4a7a1" stroke-width="3"/>
        <path d="M-15 149h30 M0 198v23" stroke="${(i?right:left)>.3?'#ffc66a':'#eee9d9'}" stroke-width="5"/>
        <circle data-at="device${i+3}" cy="256" r="32" fill="${(i?bulbR:bulbL)>.3?'#ffae25':'#704c2c'}" stroke="#efc675" stroke-width="5"/>
        <circle cx="-8" cy="246" r="8" fill="#ffefcf"/></g>`).join('')}
    </g>
    ${[1,-1].map(d=>`<path d="M${260-d*204} 227h${d*(20+clamp*34)}" stroke="#96958c" stroke-width="24" stroke-linecap="round"/>`).join('')}
    <rect data-at="screen0" x="76" y="342" width="368" height="100" rx="15" fill="#182925"/>
    <text x="260" y="411" font-size="54" fill="${col}" font-weight="bold" text-anchor="middle">${words}</text>
  </svg>`;
}
