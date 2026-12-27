import {createBench} from '../lib/bench.mjs';
import {demoRun,wireDemo} from '../lib/cases.mjs';
import {report} from '../lib/session.mjs';
import {surface,ease,unit} from './hands.mjs';
import {icon} from './common.mjs';

const ids=[1,2,3,4];
const matches=(a,b)=>a.length===2&&a.every(n=>b.includes(n));
const digits=p=>p.join(' 和 ');
const num=k=>Number(k.slice(-1));

export function connect({practice,object,tools,design,show,title,inspect}){
  const original=demoRun(design,'hidden');
  const advice=report(design,original).diagnosis.nextJumper.pins;
  let first=0,selection=[],reading=null,busy=false,plug=0,scanning=false;
  const saved=practice.selection;
  practice.pair=null;
  const retestStep=show.parentElement.querySelector('nav a[href="#retest"]');
  const decisive=()=>reading?.diagnosis.remaining===1;
  const stage=surface(object,practice,createBench,s=>{
    const rect=object.getBoundingClientRect();
    return flatWires(s,rect.width,rect.height);
  },{
    busy:()=>busy||scanning,
    mode:(key,dx,dy)=>{
      if(key.startsWith('pin'))return 'wire';
      if(key.startsWith('meter')&&decisive()&&Math.abs(dx)>Math.abs(dy))return 'repair';
    },
    hit(p,view){
      const pin=view?.pick(p.x,p.y);
      return pin?'pin'+pin:'';
    },
    tap(key){
      if(key.startsWith('meter')){if(decisive())selectPlug(num(key));return}
      if(!key.startsWith('pin'))return;
      const n=num(key);
      if(first&&n!==first)closePair(first,n,false);
      else if(first===n)reset();
      else start(n);
    },
    move(g,p,dx){
      if(g.mode==='repair'){
        const l=stage.at(3,'meter'),r=stage.at(4,'meter');
        const toward=num(g.key)===3?1:-1;
        const travel=Math.max(44,Math.abs(l.x-r.x));
        if(g.swap===undefined){stage.stop();highlight(0,0)}
        const start=plug ? .32 : 0;
        g.swap=start+(1-start)*unit(dx*toward/travel);
        stage.redraw({...pose(),jumper:1-ease(g.swap,0,.23),cross:1-ease(g.swap,.23,1)});
        return;
      }
      if(!g.anchor){
        g.anchor=num(g.key);stage.stop();show.dataset.lid='closed';
        show.dataset.cabling='true';
      }
      const target=findPin(p);
      g.snap=target===g.anchor?0:target;
      highlight(g.anchor,g.snap);
      stage.redraw({...pose(),cover:1,pins:[g.anchor],freeEnd:{...p,snap:g.snap}});
    },
    end(g,p,abort){
      delete show.dataset.cabling;
      if(g.mode==='repair'){
        const to=7-num(g.key);
        const target=stage.at(to,'meter');
        const near=p&&Math.hypot(p.x-target.x,p.y-target.y)<Math.min(56,Math.max(30,object.clientWidth*.085));
        const label=p&&button('meter'+to).querySelector('span').getBoundingClientRect();
        const r=object.getBoundingClientRect();
        const onLabel=p&&p.x+r.left>=label.left&&p.x+r.left<=label.right&&p.y+r.top>=label.top&&p.y+r.top<=label.bottom;
        if(!abort&&g.swap>.64&&(near||onLabel))repair(g.swap);
        else restore();
      }else if(!abort&&g.snap)closePair(g.anchor,g.snap,true);
      else restore();
    },
    escape:()=>{if(busy||scanning)return;if(plug)selectPlug(plug);else if(first)reset()}
  });
  const button=key=>stage.handles.get(key);
  const $=s=>tools.querySelector(s);
  const pose=()=>({lift:1,jumper:0,cross:1,cover:decisive()?0:1,yaw:.097,pitch:-.064,zoom:.915,progress:0,pins:selection.length?selection:advice});
  function findPin(p){
    if(p.x<0||p.x>object.clientWidth||p.y<0||p.y>object.clientHeight)return 0;
    const hovered=document.elementFromPoint(p.x+object.getBoundingClientRect().left,p.y+object.getBoundingClientRect().top)?.closest('[data-touch]')?.dataset.touch;
    if(hovered?.startsWith('pin'))return num(hovered);
    const picked=stage.view?.pick(p.x,p.y);
    if(picked)return picked;
    const span=Math.hypot(stage.at(1,'pin').x-stage.at(2,'pin').x,stage.at(1,'pin').y-stage.at(2,'pin').y);
    let best=0,distance=Math.min(46,Math.max(24,.29*span));
    for(const n of ids){
      const point=stage.at(n,'pin'),d=Math.hypot(point.x-p.x,point.y-p.y);
      if(d<distance){best=n;distance=d}
    }
    return best;
  }
  function highlight(a=0,b=0,seen=[]){
    const solving=decisive()&&seen.length===2&&!busy&&!scanning;
    for(const n of ids){
      const pin=button('pin'+n),socket=button('meter'+n);
      pin.classList.toggle('chosen',!plug&&(a===n||b===n));
      pin.classList.toggle('hint',!b&&advice.includes(n)&&n!==a);
      pin.classList.toggle('guide',!b&&n===(a?advice.find(i=>i!==a):advice[0]));
      pin.setAttribute('aria-pressed',String(!plug&&(a===n||b===n)));
      socket.classList.toggle('measured',seen.includes(n));
      socket.classList.toggle('movable',solving&&n>=3);
      socket.disabled=!(solving&&n>=3);
      socket.classList.toggle('armed',solving&&plug===n);
      socket.classList.toggle('destination',solving&&plug===7-n&&n>=3);
      socket.classList.toggle('guide',solving&&n===(plug?7-plug:3));
      socket.setAttribute('aria-pressed',String(plug===n));
      socket.hidden=!seen.length||!!plug&&n<3;
    }
  }
  function controls(){
    const solution=decisive();
    show.dataset.result=scanning?'reading':reading?.status||'idle';
    if(!reading)show.dataset.lid='closed';
    practice.pair=solution&&!scanning?[...selection]:null;
    practice.selection=reading&&!scanning?[...selection]:null;
    retestStep.setAttribute('aria-disabled',String(!solution||scanning));
    for(const b of tools.querySelectorAll('[data-test]')){
      const pair=b.dataset.test==='bridge'?advice:[3,4];
      b.setAttribute('aria-pressed',String(matches(selection,pair)));
    }
    $('#retest').hidden=!solution;
    $('#clearWire').hidden=!reading&&!first;
    $('#seeResult').hidden=!reading;
    $('#seeResult').textContent=solution?'查看补测记录':'查看两种解释';
    $('#seeResult').insertAdjacentHTML('beforeend',icon('up',18));
    $('.selector').hidden=solution;
  }
  function reset(){
    if(busy||scanning)return;
    first=0;selection=[];reading=null;plug=0;
    title(`软件建议，<br><em>连 ${digits(advice)}。</em>`,
      `已取下电路板。从针 ${advice[0]} 拖一根线到针 ${advice[1]}，也可以依次点两根针。`);
    controls();highlight();stage.stop();stage.redraw(pose());
  }
  function hang(){
    const p=stage.at(first,'pin'),sign=first<=2?1:-1;
    const offset=Math.min(54,object.clientHeight*.1);
    return {...pose(),pins:[first],freeEnd:{x:p.x+(first%2?1:-1)*offset*.95,y:p.y+sign*offset}};
  }
  function start(n){
    practice.sound.hit('plug');
    stage.stop();first=n;selection=[];reading=null;plug=0;
    title(`一端接在针 ${n}。<br><em>另一端呢？</em>`,'再点一根针接上线。也可以点回原来的针，重新选择。');
    controls();highlight(n);stage.redraw(hang());
  }
  function restore(){
    if(plug){selectPlug(plug,true);return}
    if(first)start(first);
    else if(reading){
      highlight(...selection,reading.audits[1].pairs[0]);
      show.dataset.lid=decisive()?'open':'closed';
      stage.redraw({...pose(),jumper:1,progress:1});
    }else reset();
  }
  function waitForScan(active){
    scanning=active;
    show.setAttribute('aria-busy',String(active));
    for(const b of [...tools.querySelectorAll('button'),show.parentElement.querySelector('#goverify')])b.disabled=active;
    controls();
  }
  function closePair(a,b,snapped,restoreOnly=false){
    if(busy||scanning||a===b)return;
    const run=wireDemo(design,[a,b]);
    if(!restoreOnly)practice.sound.hit('plug');
    selection=[a,b];first=0;plug=0;reading=report(design,run);
    const observed=reading.audits[1].pairs[0];
    const reveal=decisive();
    const fall=snapped?0:270,scan=335,uncover=reveal?840:0,hold=reveal?150:0;
    const duration=fall+scan+hold+uncover+(reveal?290:0);
    let completed=false;
    waitForScan(true);highlight(a,b);
    title('两点已选，<br><em>读取通断。</em>','现在只测这一根线，看机器读到了哪两个口。');
    show.dataset.lid='closed';
    stage.animate(restoreOnly?0:duration,t=>{
      const time=t*duration;
      const cover=reveal?1-unit((time-fall-scan-hold)/uncover):1;
      if(!completed&&time>=fall+scan){
        completed=true;summaryText();highlight(a,b,observed);
        if(reveal&&!restoreOnly)practice.sound.hit('slide');
      }
      if(reveal&&!cover)show.dataset.lid='open';
      const progress=reveal ? .608*ease(time,fall,fall+scan)+.392*ease(time,duration-290,duration):ease(time,fall,fall+scan);
      return {...pose(),cover,jumper:snapped?1:ease(time,0,fall),progress};
    },()=>{
      waitForScan(false);highlight(a,b,observed);
    });
  }
  function summaryText(){
    const observed=reading.audits[1].pairs[0];
    const connected=digits(reading.run.checks[0].pins);
    const unique=decisive();
    const swapped=reading.diagnosis.possibleMaps[0].swap;
    const bothBottom=matches(selection,[3,4]);
    const explanation=bothBottom?'下排两端对调，仍然是这两个点。':'上排已经核对过，碰不到下排两根线。';
    title(unique?`接的是 ${connected}，<br><em>读到 ${digits(observed)}。</em>`:'这次接线<br><em>分不出来。</em>',
      unique?`上排已核对，接反的是 ${digits(swapped)} 号线。依次点下方两个黑插头，或拖动插头对调。`:
      `${explanation}仪表还是读到 ${digits(observed)}。还剩 ${reading.diagnosis.remaining} 种可能，试试连 ${digits(advice)}。`);
  }
  function selectPlug(n,resume=false){
    if(plug&&n!==plug){repair(.32);return}
    plug=(resume||!plug)?n:0;
    practice.sound.hit('plug');
    if(plug){
      title(`选中插口 ${n}，<br><em>再点插口 ${7-n}。</em>`,
        '橙线已经拔下。点另一个黑插头就能对调。再点一次原来的插头可以取消。');
    }else summaryText();
    highlight(...selection,reading.audits[1].pairs[0]);
    stage.animate(resume?0:270,t=>{
      const k=plug?ease(t):1-ease(t);
      return {...pose(),jumper:1-ease(k,0,.74),cross:1-.026*ease(k,.74,1),progress:plug?0:1};
    });
  }
  function repair(from){
    if(!decisive()||busy||scanning)return;
    from=plug?Math.max(.32,from):from;
    busy=true;show.dataset.swapping='true';
    tools.inert=true;
    show.parentElement.querySelector('#goverify').disabled=true;
    highlight();title('拿掉橙线，<br><em>调换黑线。</em>','只改测试机上的接线，再测刚才那块坏板。');
    stage.animate(1100*(1-from)+205,t=>{
      const k=from+(1-from)*ease(t);
      return {...pose(),jumper:1-ease(k,0,.26),cross:1-ease(k,.26,.95),zoom:.915+.12*ease(k,.6,1)};
    },()=>{practice.sound.hit('plug');location.hash='retest'});
  }
  tools.innerHTML=`<div class="selector"><button data-test="bridge">按建议接</button><button data-test="symmetric">只接下排</button></div>
    <button id="retest" class="primary">换线后复测 ${icon('next')}</button>
    <button class="link" id="clearWire">拔线 ${icon('restart',18)}</button>
    <button class="link" id="seeResult"></button>`;
  for(const n of ids){
    const pin=stage.handle('pin',n,'针 '+n);
    const socket=stage.handle('meter',n,n<3?'仪表 '+n:'选择下方的仪表插头 '+n);
    pin.innerHTML=`<span>针 ${n}</span>`;
    socket.innerHTML=`<span>插口 ${n}</span>`;
  }
  $('[data-test=bridge]').onclick=()=>closePair(...advice,false);
  $('[data-test=symmetric]').onclick=()=>closePair(3,4,false);
  $('#clearWire').onclick=reset;
  $('#retest').onclick=()=>repair(0);
  $('#seeResult').onclick=()=>{if(reading&&!busy&&!scanning)inspect(reading.run,decisive()?'checks':'review')};
  retestStep.onclick=e=>{e.preventDefault();if(scanning||busy)return;if(decisive())repair(0);else if(!busy)button('pin'+advice[0]).focus()};
  reset();
  if(saved&&!practice.bare)closePair(...saved,true,true);
  if(practice.bare){
    practice.bare=false;
    stage.animate(395,t=>({...pose(),zoom:.84+.075*ease(t),pitch:.13-.194*ease(t)}));
  }
  return stage.destroy;
}


// Match the board, pins and two meter rows even without WebGL. The active
// wire uses the SVG viewBox, with the same CSS-space pointer coordinates.
function flatWires(s,width,height){
  const scale=Math.min((width-36)/520,(height-36)/548)||1;
  const pins=[[156,164],[364,164],[156,366],[364,366]];
  const sockets=pins.map(([x],i)=>[x,i<2?56:490]);
  const lead=(i)=>{
    const [x,y]=pins[i],[a,b]=sockets[i];
    const end=i<2||s.cover>.92?a:a+(520-2*a)*s.cross;
    const curve=`M${x} ${y} C${x} ${(b+y)*.5} ${end} ${(b+y)*.5} ${end} ${b}`;
    const color=s.progress>.65&&s.pins.includes(i+1)?'#24674f':'#36342f';
    return `<path d="${curve}" stroke="#f5f4f0" stroke-width="23"/><path d="${curve}" stroke="${color}" stroke-width="14"/>`;
  };
  const a=pins[s.pins[0]-1];
  const free=s.freeEnd;
  const b=free?(free.snap?pins[free.snap-1]:[(free.x-width/2)/scale+260,(free.y-height/2)/scale+274]):pins[s.pins[1]-1];
  return `<svg viewBox="0 0 520 548" role="img" aria-label="四根探针与仪表插口">
    <rect x="8" y="5" width="504" height="538" rx="38" fill="#e9e8e2" stroke="#a09e96" stroke-width="2"/>
    <rect x="66" y="106" width="388" height="302" rx="20" fill="#fffdf8" stroke="#c7c5bd" stroke-width="3"/>
    <g fill="none">${pins.map((_,i)=>lead(i)).join('')}</g>
    ${s.cover>0?`<g transform="translate(${585*(1-s.cover)} 0)">
      <rect x="78" y="406" width="364" height="55" rx="14" fill="#c9c8c2"/>
      <rect x="78" y="400" width="364" height="55" rx="14" fill="#faf9f6" stroke="#b3b3ac" stroke-width="2"/>
      <circle cx="106" cy="428" r="6" fill="#83837e"/>
      <circle cx="414" cy="428" r="6" fill="#83837e"/></g>`:''}
    ${sockets.map(([x,y],i)=>`<circle data-at="meter${i+1}" cx="${x}" cy="${y}" r="22" fill="#292821" stroke="#96958b" stroke-width="7"/>`).join('')}
    ${pins.map(([x,y],i)=>`<circle data-at="pin${i+1}" cx="${x}" cy="${y}" r="25" fill="#e6b35b" stroke="#805820" stroke-width="6"/>`).join('')}
    ${free||s.jumper>.3?`<path d="M${a.join(' ')} Q${(a[0]+b[0])/2+20} ${(a[1]+b[1])/2-20} ${b.join(' ')}" stroke="#e24a13" fill="none" stroke-width="14" stroke-linecap="round"/>`:''}
  </svg>`;
}
