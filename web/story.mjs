import {wireDemo,retestDemo} from '../lib/cases.mjs';
import {operate} from './operate.mjs';
import {connect} from './connect.mjs';
import {release} from './hands.mjs';
import {icon,reduce} from './common.mjs';

const routes=['switch','pass','path','check','retest'];
const steps=['试板','上机','原因','查线','复测'];
const pos=(x,y)=>`translate(${x} ${y})`;
const color='#ec4a15';
const neutral='#73736e';

export function mountStory(root,route,design,openCase,practice,inspect){
  const index=routes.indexOf(route), stage=route==='check'?2:route==='path'?1:-1;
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
  $('#goverify').onclick=()=>{
    if(route==='check'&&practice.selection)inspect(wireDemo(design,practice.selection));
    else if(route==='retest'){
      const pair=practice.pair;
      inspect(retestDemo(design,pair),'review',wireDemo(design,pair));
    }else openCase('hidden');
  };
  function title(lines,blurb) {
    lead.innerHTML=`<h1 tabindex="-1">${lines}</h1><p>${blurb}</p>`;
  }
  const previous=practice.route;
  practice.route=route;
  const show=$('.show');
  show.dataset.scene=route;
  const args={practice,object,tools,title,show,design,inspect,route,previous};
  if(stage!==1)teardown=stage===2?connect(args):operate(args);
  if(stage!==1){
    const sound=document.createElement('button');
    sound.className='listen';sound.type='button';
    object.after(sound);
    practice.sound.bind(sound);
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
      // Touching the corresponding wiring on the diagram also toggles it.
      object.querySelector('#boardPath').onclick=()=>$('#swapBoard').click();
      object.querySelector('#fixturePath').onclick=()=>$('#swapRig').click();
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
    tools.querySelector('a').onclick=()=>{practice.selection=null;practice.pair=null};
    $('#swapRig').onclick=()=>{fixture=!fixture;draw()};
    draw();teardown=()=>cancel();
  }
  return next=>{
    teardown();
    root.replaceChildren();
    if(!['start','',...routes].includes(next)){
      release(practice);
      practice.route=null;
    }
  };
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
    </g>
    <g fill="transparent" cursor="pointer"><rect id="boardPath" x="85" y="60" width="422" height="196"/><rect id="fixturePath" x="85" y="264" width="422" height="235"/></g>
  </svg>`;
}
