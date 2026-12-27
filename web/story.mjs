import * as THREE from 'three';
import { createStation } from '../lib/station.mjs';
import { createBench } from '../lib/bench.mjs';
import { demoRun } from '../lib/cases.mjs';
import { report } from '../lib/session.mjs';
import { icon,reduce } from './common.mjs';

const routes=['switch','pass','path','check','retest'];
const steps=['试板','上机','原因','查线','复测'];
const limit=(lo,value,hi)=>Math.max(lo,Math.min(hi,value));
const curve=t=>t*t*(3-2*t);
const anim=(t,a,b)=>curve(limit(0,(t-a)/(b-a),1));
const pos=(x,y)=>`translate(${x} ${y})`;
const color='#ec4a15';
const neutral='#73736e';

export function mountStory(root,route,design,openCase){
  const index=routes.indexOf(route), stage=['switch','path','check'].indexOf(route);
  let teardown=()=>{};
  root.innerHTML=`
    <div class="show scene-${stage<0?'station':stage}">
      <div class="lead" aria-live="polite"></div>
      <div class="object"></div>
      <div class="controls"></div>
    </div>
    <div class="storyfoot">
      <span class="modeltype"><i></i>原理演示</span>
      <nav aria-label="演示步骤">
        ${steps.map((title,i)=>`<a class="${index>=i?'past':''}" href="#${routes[i]}" ${index===i?'aria-current="step"':''}>${title}</a>`).join('')}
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
  if (stage<0) {
    const home=route==='start',again=route==='retest';
    // Reproduce a tester which only compares the observed pairs with
    // the drawing. Our independent verdict is available under the report.
    const record=report(design,demoRun(design,again?'retest':'hidden'));
    const pairs=record.audits[0].pairs, expected=record.nominalMeterPairs;
    const pass=JSON.stringify(pairs)===JSON.stringify(expected);
    let shown=false;
    const words=ready=>{
      if(home) return title('检查测试机<br><em>有没有接错线</em>',
        '测试机接错线，坏电路板也可能过关。这款软件根据图纸和测试记录，告诉你该连哪两个点来查错。');
      if(!ready) return title(again?'只改测试机，<br><em>再测同一块。</em>':'把这块坏板<br><em>放上测试机。</em>',
        again?'换回接反的两根测试线，电路板保持原样。':'按左边却亮右灯，测试机能发现这个错误吗？');
      const status=pass?'合格':'不合格';
      title(again?`同一块坏板，<br><em>这次${status}。</em>`:`明明是坏板，<br><em>却显示${status}。</em>`,
        again?'拆掉跳线，调换测试机的 3、4 号线。电路板没动，这次机器拦住了它。':
        '测试机读到的接线和图纸一样。为什么开关明明接反了，它却查不出来？');
      root.querySelector('.show').dataset.verdict=status;
    };
    words(false);
    if(home){
      tools.innerHTML=`<a class="primary" href="#switch">试测一块坏板 ${icon('next')}</a>
        <a class="link" id="shortcut" href="#check">直接看怎么查 ${icon('up',19)}</a>`;
    }else{
      tools.innerHTML=again?`<button class="primary" id="compareRun">核对复测记录 ${icon('next')}</button>
        <a class="link" href="#start">再试一次 ${icon('restart',18)}</a>`:
        `<a class="primary" href="#path">为什么会合格 ${icon('next')}</a>
        <button class="link" id="repeat">重测 ${icon('restart',20)}</button>`;
    }
    const {play}=scene(createStation,t=>{
      if(home) return {lift:.15+.85*anim(t,0,1),clamp:0,test:0,yaw:.09-.121*anim(t,0,1),pitch:.197*anim(t,0,1)};
      const verdict=t>=.82;
      if(shown!==verdict){shown=verdict;words(shown);if(!shown)delete $('.show').dataset.verdict}
      return {lift:1-anim(t,0,.3),clamp:anim(t,.31,.57),
        test:verdict?(pass?1:-1):.98*anim(t,.57,.817),
        yaw:-.031+.182*anim(t,.03,.88),pitch:.197*(1-anim(t,0,.32))};
    },stationFlat);
    if(again)$('#compareRun').onclick=()=>openCase('retest');
    if($('#repeat'))$('#repeat').onclick=()=>play(2120);
    play(home?1290:2120);
  }
  if(stage===0) {
    let side=1,from=0;
    const words=()=>{
      title(`按${side===1?'左':'右'}开关，<br><em>${side===1?'右':'左'}灯亮了。</em>`,side===1?'左开关应该点亮左灯。这块电路板接反了，测试机能发现吗？':'右开关应该点亮右灯。这块电路板接反了，测试机能发现吗？');
      tools.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.side===side));
    };
    tools.innerHTML=`<div class="selector" aria-label="按动开关"><button data-side="1">左开关</button><button data-side="2">右开关</button></div>
      <a class="primary" href="#pass">放上测试机 ${icon('next')}</a>`;
    const act=hit=>{
      from=side;side=hit>2?5-hit:hit;
      words();play(1050);
    };
    const {play}=scene(createStation,t=>{
      const k=anim(t,.04,.24),off=1-anim(t,0,.16),on=anim(t,.62,.86);
      const key=n=>side===n?k:from===n?off:0;
      return {boardOnly:true,left:key(1),right:key(2),bulbL:side===2?on:from===2?off:0,
        bulbR:side===1?on:from===1?off:0,yaw:-.046+.046*anim(t,0,1),pitch:-.035};
    },()=>switchFlat(side),act);
    for(const b of tools.querySelectorAll('[data-side]'))b.onclick=()=>act(+b.dataset.side);
    words();play(1190);
  }
  if(stage===1) {
    let board=true,fixture=true,cancel=()=>{};
    function draw(){
      const same=board===fixture;
      const verdict=same?'仪表显示通过':'仪表发现异常';
      const explanation=board&&fixture?'电路板把左边接到右边。测试机上的夹具又把右边接回左边，机器就以为一切正常。':
        same?'电路板和夹具都接对了。仪表的读数，跟两处都接反时一模一样。':
        board?'这次夹具接对了。电路板上的错误，仪表终于能看到了。':'板子是好的。夹具接反，也会让一块好板被判错。';
      title(same?board?'错了两次，<br><em>刚好抵消。</em>':'两处都对，<br><em>读数没变。</em>':board?'只错一处，<br><em>就露馅了。</em>':'板子没错，<br><em>也会误报。</em>',explanation);
      object.innerHTML=paths(board,fixture,verdict);
      for(const btn of tools.querySelectorAll('button')) {
        const state=btn.id==='swapBoard'?board:fixture;
        btn.setAttribute('aria-pressed',String(state));
        btn.querySelector('b').textContent=state?'接反':'接对';
      }
      $('#swapRig').setAttribute('aria-label','切换测试机接线，目前'+(fixture?'接反':'接对'));
      $('#swapBoard').setAttribute('aria-label','切换电路板接线，目前'+(board?'接反':'接对'));
      tools.querySelector('a').innerHTML=(same&&board?'让软件选两点':'回到原例查线')+' '+icon('next');
      cancel();
      if(!reduce()){
        const line=object.querySelector('.trace');
        const motion=line.animate([{strokeDashoffset:1},{strokeDashoffset:0}],{duration:1190,easing:'cubic-bezier(.4,0,.27,1)',fill:'both'});
        cancel=()=>motion.cancel();
      }
    }
    tools.innerHTML=`<div class="selectors"><button id="swapBoard">电路板 <b></b> ${icon('restart',17)}</button><button id="swapRig">测试机 <b></b> ${icon('restart',17)}</button></div>
      <a href="#check" class="primary">让软件选两点 ${icon('next')}</a>`;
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
      title(flat?'这根线，<br><em>测不出来。</em>':'按软件建议，<br><em>只连左边。</em>',flat?
        `用橙线连针 3 和 4。两端对调，仪表仍显示 ${seen.join(' 和 ')}。还剩 ${out.diagnosis.remaining} 种可能，试试只接左边。`:
        `取下板，用橙线连针 ${jumper().join(' 和 ')}，仪表却显示 ${seen.join(' 和 ')}。上排已核对，接反的是下排两根线。`);
      tools.querySelectorAll('[data-test]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.test===selection));
      $('#retest').hidden=flat;
      $('#seeResult').className=flat?'primary':'link';
      $('#seeResult').textContent=flat?'查看两种解释':'查看补测记录';
      $('#seeResult').insertAdjacentHTML('beforeend',icon('next'));
    };
    tools.innerHTML=`<div class="selector"><button data-test="bridge">只接左边</button><button data-test="symmetric">只接下排</button></div>
      <a id="retest" class="primary" href="#retest">换线后复测 ${icon('next')}</a>
      <button class="link" id="seeResult"></button>`;
    const {play,tags}=scene(createBench,t=>{
      tags.classList.toggle('ready',t>.045);
      tags.classList.toggle('read',t>.73);
      return {lift:1,jumper:anim(t,.04,.49),cross:1,pins:jumper(),
        yaw:.097,pitch:-.064,zoom:.935,progress:anim(t,.50,1)};
    },()=>benchFlat(jumper()));
    const labels=()=>{
      tags.innerHTML=['pin','meter'].map(kind=>[1,2,3,4].map(n=>{
        const lit=kind==='pin'?jumper().includes(n):(selection==='bridge'?[1,4]:[3,4]).includes(n);
        return `<span data-id="${n}" data-kind="${kind}" class="${lit?'lit':''}">${kind==='pin'?'针 ':'表 '}${n}</span>`;
      }).join('')).join('');
    };
    tools.querySelectorAll('[data-test]').forEach(b=>b.onclick=()=>{
      selection=b.dataset.test;
      labels();update();play(1760);
    });
    $('#seeResult').onclick=()=>openCase(selection);
    labels();update();play(2100);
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
    <g text-anchor="middle" font-size="23" font-weight="600">
      <text x="${L-62}" y="239" fill="${a===L?'#b72e09':'#585853'}">左灯</text>
      <text x="${R+62}" y="239" fill="${a===R?'#b72e09':'#585853'}">右灯</text>
      <text x="${L}" y="495" fill="${b===L?'#b72e09':'#5b5a54'}">仪表左侧</text>
      <text x="${R}" y="495" fill="${b===R?'#b72e09':'#5b5a54'}">仪表右侧</text>
      <text x="292" y="547" font-size="30" fill="${b===L?'#245e46':'#b72e09'}">${verdict}</text>
    </g></svg>`;
}

function switchFlat(side) {
  const from=side===1?124:388,to=512-from;
  return `<svg viewBox="0 0 512 472" role="img" aria-label="开关与对侧灯泡相连">
    <rect x="8" y="5" width="496" height="462" rx="23" fill="#206650"/>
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
    ${coords.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="30" fill="#fffef8" stroke="#c8944b" stroke-width="6"/><text x="${x}" y="${y+9}">针${i+1}</text><circle cx="${x}" cy="${i<2?45:501}" r="30" fill="#22221f"/><text x="${x}" y="${i<2?54:510}" fill="white">表${i+1}</text>`).join('')}
    </g></svg>`;
}

function stationFlat({lift,clamp,test}){
  const words=test===1?'合格':test<0?'不合格':test?'检测中':'待测';
  const col=test===1?'#8afbc3':test<0?'#ffc5a4':'#fcfbf6';
  return `<svg viewBox="0 0 520 500" role="img" aria-label="电路板和测试机，${words}">
    <rect x="29" y="129" width="462" height="351" rx="31" fill="#c0bfb8"/>
    <rect x="29" y="113" width="462" height="349" rx="31" fill="#e5e3dc" stroke="#a6a49b" stroke-width="3"/>
    ${[128,392].map(x=>`<path d="M${x} 280v38" stroke="#be8932" stroke-width="18" stroke-linecap="round"/>`).join('')}
    <g transform="translate(0 ${-93*lift})">
      <rect x="86" y="111" width="348" height="213" rx="13" fill="#13493a"/>
      <rect x="86" y="103" width="348" height="213" rx="13" fill="#1f7059"/>
      <rect x="223" y="169" width="74" height="83" rx="3" fill="#2d3433"/>
      ${[151,369].map(x=>`<g transform="translate(${x} 0)"><rect x="-37" y="135" width="74" height="57" rx="8" fill="#232728" stroke="#a4a7a1" stroke-width="3"/>
        <path d="M-15 149h30 M0 198v23" stroke="#eee9d9" stroke-width="4"/>
        <circle cy="256" r="32" fill="#966534" stroke="#efc675" stroke-width="5"/>
        <circle cx="-8" cy="246" r="8" fill="#ffefcf"/></g>`).join('')}
    </g>
    ${[1,-1].map(d=>`<path d="M${260-d*204} 227h${d*(20+clamp*34)}" stroke="#96958c" stroke-width="24" stroke-linecap="round"/>`).join('')}
    <rect x="76" y="342" width="368" height="100" rx="15" fill="#182925"/>
    <text x="260" y="411" font-size="54" fill="${col}" font-weight="bold" text-anchor="middle">${words}</text>
  </svg>`;
}
