import * as THREE from 'three';
import { createRig } from '../lib/rig.mjs';
import { createBench } from '../lib/bench.mjs';
import { demoRun } from '../lib/cases.mjs';
import { report } from '../lib/session.mjs';
import { icon,reduce } from './common.mjs';

const routes=['switch','path','check'];
const steps=['按开关','看接线','单测夹具'];
const limit=(lo,value,hi)=>Math.max(lo,Math.min(hi,value));
const curve=t=>t*t*(3-2*t);
const anim=(t,a,b)=>curve(limit(0,(t-a)/(b-a),1));
const pos=(x,y)=>`translate(${x} ${y})`;
const color='#ec4a15';
const neutral='#73736e';

export function mountStory(root,route,design,openCase){
  let stage=routes.indexOf(route), teardown=()=>{};
  if(stage<0)stage=0;
  root.innerHTML=`
    <div class="show scene-${stage}">
      <div class="lead"></div>
      <div class="object"></div>
      <div class="controls"></div>
    </div>
    <div class="storyfoot">
      <span class="modeltype"><i></i>模型演示</span>
      <nav aria-label="演示步骤">
        ${steps.map((title,i)=>`<a class="${stage>=i?'past':''}" href="#${routes[i]}" ${stage===i?'aria-current="step"':''}>${title}</a>`).join('')}
      </nav>
      <button class="link" id="goverify">核对工程 ${icon('up',19)}</button>
    </div>`;
  const $=s=>root.querySelector(s);
  const lead=$('.lead'), object=$('.object'), tools=$('.controls');
  $('#goverify').onclick=()=>openCase('hidden');
  function title(lines,blurb) {
    lead.innerHTML=`<h1 tabindex="-1">${lines}</h1><p>${blurb}</p>`;
  }
  function animate(step) {
    let frame=0;
    function start(duration){
      cancelAnimationFrame(frame);
      const startTime=performance.now();
      const advance=now=>{
        const t=reduce()?1:limit(0,(now-startTime)/duration,1);
        step(t);
        if(t<1) frame=requestAnimationFrame(advance);
      };
      advance(startTime);
    }
    return [start,()=>cancelAnimationFrame(frame)];
  }
  function scene(make,draw,tip,press){
    object.innerHTML=`<canvas aria-hidden="true"></canvas><div class="pins" aria-hidden="true"></div>`;
    const canvas=$('canvas'),tags=$('.pins');
    let view=null,yaw=0,pitch=0,start,active=true,state;
    function fallback(){
      view=null;canvas.hidden=true;tags.hidden=true;
      let flat=$('.flat');
      if(!flat){flat=document.createElement('div');flat.className='flat';object.append(flat)}
      if(state)flat.innerHTML=tip(state);
    }
    function render(next=state){
      if(!active || !next)return;
      state=next;
      if (!view){fallback();return}
      view.render({...state,yaw:state.yaw+yaw,pitch:state.pitch+pitch});
      for(const tag of tags.children){
        const at=view.project(Number(tag.dataset.id),tag.dataset.kind);
        tag.style.left=at.x+'px';tag.style.top=at.y+'px';
      }
    }
    try {
      if(canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})) view=make(THREE,canvas);
      if(!view)fallback();
    } catch {fallback()}
    canvas.onwebglcontextlost=()=>fallback();
    canvas.onpointerdown=e=>{
      if(e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);
      start={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId,drag:false};
    };
    canvas.onpointermove=e=>{
      if(!start||e.pointerId!==start.id)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(Math.hypot(dx,dy)>6)start.drag=true;
      if(!start.drag)return;
      yaw=limit(-.38,start.yaw+dx*.004,.38);
      pitch=limit(-.2,start.pitch+dy*.003,.23);
      render();
    };
    canvas.onpointercancel=()=>{start=null};
    canvas.onpointerup=e=>{
      if(!start||e.pointerId!==start.id)return;
      if(!start.drag && view?.pick && press){
        const r=canvas.getBoundingClientRect(),hit=view.pick(e.clientX-r.x,e.clientY-r.y);
        if(hit)press(hit);
      }
      start=null;
    };
    const observer=new ResizeObserver(()=>render());
    observer.observe(object);
    const [play,stop]=animate(t=>render(draw(t)));
    teardown=()=>{active=false;stop();observer.disconnect();view?.destroy();canvas.onwebglcontextlost=null};
    return {play,tags,reset:()=>{yaw=pitch=0;render()}};
  }
  if(stage===0) {
    let side=1,from=0;
    const words=()=>{
      title(`按${side===1?'左':'右'}开关，<br><em>${side===1?'右':'左'}灯亮了。</em>`,side===1?'本该亮左灯，测试却通过了。':'本该亮右灯，测试却通过了。');
      tools.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.side===side));
    };
    tools.innerHTML=`<div class="selector" aria-label="按动开关"><button data-side="1">左开关</button><button data-side="2">右开关</button></div>
      <a class="primary" href="#path">为什么能通过 ${icon('next')}</a>`;
    const act=hit=>{
      from=side;side=hit>2?5-hit:hit;
      words();play(1050);
    };
    const {play}=scene(createRig,t=>{
      const k=anim(t,.04,.24),off=1-anim(t,0,.16),on=anim(t,.62,.86);
      const key=n=>side===n?k:from===n?off:0;
      return {left:key(1),right:key(2),bulbL:side===2?on:from===2?off:0,
        bulbR:side===1?on:from===1?off:0,wires:[side===1,side===2],
        yaw:-.046+.046*anim(t,0,1),pitch:-.035,zoom:1,cross:1,
        source:side,progress:anim(t,.2,.78)};
    },()=>switchFlat(side),act);
    for(const b of tools.querySelectorAll('[data-side]'))b.onclick=()=>act(+b.dataset.side);
    words();play(1190);
  }
  if(stage===1) {
    let board=true,fixture=true,cancel=()=>{};
    function draw(){
      const same=board===fixture;
      const verdict=same?'仪表显示通过':'仪表发现异常';
      const explanation=board&&fixture?'电路板把左边接到了右边。夹具里的测试线，又把它换回左边。':
        same?'电路板和夹具都接对了。仪表的读数，跟两处都接反时一模一样。':
        board?'这次夹具接对了。电路板上的错误，仪表终于能看到了。':'板子是好的。夹具接反，也会让一块好板被判错。';
      title(same?board?'错了两次，<br><em>刚好抵消。</em>':'两处都对，<br><em>读数没变。</em>':board?'只错一处，<br><em>就露馅了。</em>':'板子没错，<br><em>也会误报。</em>',explanation);
      object.innerHTML=paths(board,fixture,verdict);
      for(const btn of tools.querySelectorAll('button')) {
        const state=btn.id==='swapBoard'?board:fixture;
        btn.setAttribute('aria-pressed',String(state));
        btn.querySelector('b').textContent=state?'接反':'接对';
      }
      cancel();
      if(!reduce()){
        const line=object.querySelector('.trace');
        const motion=line.animate([{strokeDashoffset:1},{strokeDashoffset:0}],{duration:1190,easing:'cubic-bezier(.4,0,.27,1)',fill:'both'});
        cancel=()=>motion.cancel();
      }
    }
    tools.innerHTML=`<div class="selectors"><button id="swapBoard">电路板 <b></b></button><button id="swapRig">夹具 <b></b></button></div>
      <a href="#check" class="primary">怎么查出来 ${icon('next')}</a>`;
    $('#swapBoard').onclick=()=>{board=!board;draw()};
    $('#swapRig').onclick=()=>{fixture=!fixture;draw()};
    draw();teardown=()=>cancel();
  }
  if(stage===2) {
    const base=report(design,demoRun(design,'hidden'));
    const next=base.diagnosis.nextJumper.pins;
    let selection='bridge';
    const jumper=()=>selection==='symmetric'?[3,4]:next;
    const update=()=>{
      const out=report(design,demoRun(design,selection));
      const seen=out.audits[1].pairs[0];
      const flat=selection==='symmetric';
      title(flat?'这根线，<br><em>测不出来。</em>':'取下电路板，<br><em>只接左边。</em>',flat?
        `下排两端就算对调，仪表仍读到 ${seen.join(' 和 ')}。还剩 ${out.diagnosis.remaining} 种解释。`:
        `连的是 ${jumper().join(' 和 ')}，仪表却读到 ${seen.join(' 和 ')}。上排已经核准，接反的就是下排两根测试线。`);
      tools.querySelectorAll('[data-test]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.test===selection));
      $('#seeResult').textContent=flat?'查看两种解释':'查看核对结果';
      $('#seeResult').insertAdjacentHTML('beforeend',icon('next'));
    };
    tools.innerHTML=`<div class="selector"><button data-test="bridge">只接左边</button><button data-test="symmetric">只接下排</button></div>
      <button class="primary" id="seeResult"></button>`;
    let replay=false;
    const {play,tags}=scene(createBench,t=>{
      tags.classList.toggle('ready',t>.37);
      tags.classList.toggle('read',t>.73);
      return {lift:replay?1:anim(t,0,.33),jumper:anim(t,.35,.6),cross:1,pins:jumper(),
        yaw:0,pitch:0,zoom:1,progress:anim(t,.62,1)};
    },()=>benchFlat(jumper()));
    const labels=()=>{
      tags.innerHTML=['pin','meter'].map(kind=>[1,2,3,4].map(n=>{
        const lit=kind==='pin'?jumper().includes(n):(selection==='bridge'?[1,4]:[3,4]).includes(n);
        return `<span data-id="${n}" data-kind="${kind}" class="${lit?'lit':''}">${lit?(kind==='pin'?'针 ':'表 '):''}${n}</span>`;
      }).join('')).join('');
    };
    tools.querySelectorAll('[data-test]').forEach(b=>b.onclick=()=>{
      selection=b.dataset.test;
      replay=true;labels();update();play(1550);
    });
    $('#seeResult').onclick=()=>openCase(selection);
    labels();update();play(2690);
  }
  return ()=>{teardown();root.replaceChildren()};
}

// The left signal is named and followed all the way down. Both crossed
// paths have an underpass to distinguish a crossing from a splice.
function paths(board,fixture,verdict) {
  const L=168,R=416,a=board?R:L,b=board===fixture?L:R;
  const opp=x=>x===L?R:L;
  const leg=(x,y,z)=>`C ${x} ${y+78}, ${z} ${y+72}, ${z} ${y+150}`;
  const trace=`M${L} 82 ${leg(L,82,a)} L${a} 293 ${leg(a,293,b)}`;
  const other=`M${R} 82 ${leg(R,82,opp(a))} L${opp(a)} 293 ${leg(opp(a),293,opp(b))}`;
  const tick=(text,y)=>`<text x="10" y="${y}" font-size="22" font-weight="600" fill="#585853">${text}</text>`;
  const post=(x,y,on)=>`<g transform="${pos(x,y)}"><circle r="20" fill="#f5f4f0" stroke="#aca99d" stroke-width="2"/><circle r="13" fill="${on?color:'#343431'}"/><circle r="6" fill="#f5f4f0"/></g>`;
  return `<svg class="diagram" viewBox="0 0 580 560" role="img" aria-label="从左边开始，经过电路板到${a===R?'右':'左'}边，再经过夹具到${b===R?'右':'左'}边，${verdict}">
    <g font-size="24" text-anchor="middle" font-weight="650">
      <text x="${L}" y="40" fill="#b72e09">左开关</text>
      <text x="${R}" y="40" fill="#5b5a54">右开关</text>
    </g>
    <path d="M24 261H520" stroke="#c6c5bd" stroke-dasharray="4 6" stroke-width="1.7"/>
    ${tick('电路板',160)}${tick('测试夹具',376)}
    <g fill="none" stroke-width="13" stroke-linecap="round">
      <path d="${other}" stroke="${neutral}"/>
      <path d="${trace}" stroke="#f5f4f0" stroke-width="27"/>
      <path d="${trace}" stroke="#d1cfc4"/>
      <path class="trace" d="${trace}" pathLength="1" stroke-dasharray="1" stroke="${color}"/>
    </g>
    ${[L,R].map(x=>post(x,82,x===L)+post(x,232,x===a)+post(x,293,x===a)+post(x,443,x===b)).join('')}
    <g text-anchor="middle" font-size="22" font-weight="600">
      <text x="${L}" y="495" fill="${b===L?'#b72e09':'#5b5a54'}">仪表左侧</text>
      <text x="${R}" y="495" fill="${b===R?'#b72e09':'#5b5a54'}">仪表右侧</text>
      <text x="292" y="547" font-size="30" fill="${b===L?'#245e46':'#b72e09'}">${verdict}</text>
    </g></svg>`;
}

function switchFlat(side) {
  const from=side===1?124:388,to=512-from;
  return `<svg viewBox="0 0 512 472" role="img" aria-label="开关与对侧灯泡相连">
    <path d="M ${from} 120 C ${from} 262 ${to} 210 ${to} 352" stroke="${color}" stroke-width="13" fill="none"/>
    ${[124,388].map(x=>`<g transform="translate(${x} 0)">
      <rect x="-64" y="32" width="128" height="106" rx="19" fill="#313230"/>
      <rect x="-26" y="56" width="52" height="10" rx="5" fill="${x===from?'#ffa450':'#848480'}"/>
      <circle cy="363" r="65" stroke="#acaa9d" stroke-width="7" fill="#edece6"/>
      <circle cy="363" r="50" fill="${x===to?'#ffa536':'#423e38'}"/>
    </g>`).join('')}
  </svg>`;
}
function benchFlat(pins){
  const lower=pins[0]===3, coords=[[145,134],[375,134],[145,347],[375,347]];
  return `<svg viewBox="0 0 520 540" role="img" aria-label="下排通道交叉，${lower?'跳线横接下排':'跳线竖接左边'}">
    <path d="M145 134V45 M375 134V45 M375 347C375 413 145 425 145 501" fill="none" stroke="${neutral}" stroke-width="13"/>
    <path d="M145 347C145 413 375 425 375 501" fill="none" stroke="#f5f4f0" stroke-width="28"/>
    <path d="M145 347C145 413 375 425 375 501 M${lower?'375 347':'145 134'} L145 347" fill="none" stroke="${color}" stroke-width="13"/>
    <g font-size="26" text-anchor="middle" font-weight="650">
    ${coords.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="30" fill="#fffef8" stroke="#c8944b" stroke-width="6"/><text x="${x}" y="${y+9}">${i+1}</text><circle cx="${x}" cy="${i<2?45:501}" r="30" fill="#22221f"/><text x="${x}" y="${i<2?54:510}" fill="white">${i+1}</text>`).join('')}
    </g></svg>`;
}
