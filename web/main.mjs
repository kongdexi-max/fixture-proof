import indexBytes from '../examples/four-point/FourPoint.eprj3';
import pcbBytes from '../examples/four-point/pcb/FourPoint.epcb2';
import {loadDesign} from '../lib/session.mjs';
import {demoRun,cases} from '../lib/cases.mjs';
import {contactSound} from './contact.mjs';
import {mountStory} from './story.mjs';
import {mountIntake} from './intake.mjs';
import {mountDesk} from './desk.mjs';
import {mountTiming} from './timing.mjs';
import {esc} from './common.mjs';

async function start(){
  const sample=await loadDesign(indexBytes,pcbBytes,'FourPoint.epcb2');
  const memory={active:null,edit:null,saved:null},practice={sound:contactSound()};
  const $=s=>document.querySelector(s);
  let leave=()=>{},beforeRoute='';
  function go(route,replace=false){
    if(location.hash==='#'+route)mount();
    else if(replace){history.replaceState(null,'','#'+route);mount()}
    else location.hash=route;
  }
  function openCase(name){
    inspect(demoRun(sample,name));
  }
  function inspect(run,tab='review',before=null){
    memory.active={design:sample,run,tab};
    if(before)memory.active.comparison={before,after:run};
    go('desk');
  }
  function commit(design,run,tab){
    memory.active={design,run,tab};
    if(run.origin==='entry')memory.saved=memory.active;
    go('desk');
  }
  function mount(){
    const hash=location.hash.slice(1);
    if(hash==='main'){$('#main').focus();return}
    if(document.querySelector('.desk[data-pending]')&&hash!==beforeRoute){
      if(!confirm('有读数还没有核对。要放弃这次修改并离开吗？')){
        history.replaceState(null,'','#'+beforeRoute);return;
      }
    }
    leave(hash);leave=()=>{};beforeRoute=hash;
    if(hash.startsWith('case-')&&Object.hasOwn(cases,hash.slice(5))){
      memory.active={design:sample,run:demoRun(sample,hash.slice(5))};go('desk',true);return;
    }
    if(hash==='retest'&&!practice.pair){go('check',true);return}
    if(hash==='resume'){memory.active=memory.saved;go('desk',true);return}
    const route=['switch','pass','path','check','retest','desk','import','timing'].includes(hash)?hash:'start';
    const area=route==='timing'?'timing':['desk','import'].includes(route)?'desk':'story';
    for(const section of document.querySelectorAll('main>section'))section.hidden=section.id!==area;
    for(const a of document.querySelectorAll('.mast a:not(.wordmark)')){
      if(a.hash==='#'+(area==='story'?'start':route))a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    const node=$('#'+area);
    if(route==='import')leave=mountIntake(node,sample,memory,commit);
    else if(route==='desk'){
      memory.active??={design:sample,run:demoRun(sample,'hidden')};
      leave=mountDesk(node,memory,{openCase,go});
    }else if(area==='timing')leave=mountTiming(node);
    else leave=mountStory(node,route,sample,openCase,practice,inspect);
    document.title=({story:'检查测试机接线',timing:'扫描时序',desk:route==='import'?'读入工程':'工程核对'})[area]+' · 先验夹具';
    scrollTo(0,0);
    $('#main').focus({preventScroll:true});
  }
  window.addEventListener('hashchange',mount);
  $('.skip').addEventListener('click',event=>{event.preventDefault();$('#main').focus()});
  mount();
}
start().catch(e=>{
  document.querySelector('#main').innerHTML=`<p role="alert" class="failure">启动未完成。${esc(e.message)}</p>`;
});
