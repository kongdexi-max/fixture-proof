import {report,validateRun,unpackRecord} from '../lib/session.mjs';
import {cases} from '../lib/cases.mjs';
import {facts,localText} from './intake.mjs';
import {readings,review,history,contacts} from './records.mjs';
import {esc,icon,download} from './common.mjs';

const tabs={review:['判断与补测',review],pins:['端点与针表',contacts],raw:['原始读数',readings],checks:['补测记录',history]};
function summary(analysis) {
  const {status,model,result,audits}=analysis;
  const empty=audits[0].issues.length&&Object.values(analysis.audits[0].issueCounts).reduce((a,b)=>a+b,0)>0;
  const headline={
    ambiguous:'同一份读数，结论却不同。',consistent:'板端通路与设计相符。',different:'板端通路与设计不符。',
    conflict:'没有接法能解释全部记录。',rescan:empty?'先核对两轮读数。':'补测读数需要复查。'
  };
  const detail=result?.rows.length?
    `剩下 ${result.rows.length} 种可能接法，其中 ${result.matching} 种与设计相符。`:esc(analysis.reason);
  const count=model.uncertain.length;
  const scope=count===model.n?'所有位置中最多一对互换。':count<2?'只考虑按表接线。':
    count===2?'仅允许位置 '+model.uncertain.join(' 和 ')+' 互换。':count>7?`在选定的 ${count} 个位置中最多一对互换。`:`只允许位置 ${model.uncertain.join('、')} 中的一对互换。`;
  return `<div class="outcome" data-status="${status}" role="status"><h1 tabindex="-1">${headline[status]}</h1>
  <p>${detail}${scope}</p></div>`;
}

export function mountDesk(root,memory,{openCase,go}){
  const session=memory.active;
  let revision=0,live=true;
  function unload(event){
    if(!root.querySelector('[data-pending]'))return;
    event.preventDefault();event.returnValue=true;
  }
  window.addEventListener('beforeunload',unload);
  function render(page='review',scroll=true){
    const id=++revision;
    const {design,run}=session;
    const analysis=validateRun(design,run);
    const model=run.origin==='model';
    const $=s=>root.querySelector(s);
    const names=Object.keys(cases).map(c=>`<option value="${c}">${cases[c]}</option>`).join('');
    const current=page;
    root.innerHTML=`<div class="desk">
      <div class="bookbar">
        <div class="source">
          <strong>${esc(design.binding.name)}</strong>
          <span>${model?'模型推演':'外部输入，来源未核实'}</span>
        </div>
        <div class="actionrow">
          <select id="demos" aria-label="切换案例">
            <option value="">选案例</option>${names}
          </select>
          ${memory.saved&&model?'<a class="link" href="#resume">回到我的记录</a>':''}
          <label class="link">读回报告<input id="record" type="file" class="vh" accept=".json"></label>
          <button class="outline" id="export">导出报告 ${icon('down',20)}</button>
        </div>
      </div>
      <button id="discard" class="link" hidden>放弃未提交的修改</button>
      <p class="notice" id="err" role="alert" tabindex="-1" hidden></p>
      ${summary(analysis)}
      <nav class="tabs" aria-label="工程记录">${Object.entries(tabs).map(([name,[tab]])=>`
        <button data-tab="${name}" ${name===current?'aria-current="page"':''}>${tab}${name==='checks'&&run.checks.length?' '+run.checks.length:''}</button>`).join('')}
      </nav>
      <div id="pane"></div>
      ${facts(design)}
    </div>`;
    const error=e=>{
      if(!live||revision!==id)return;
      const message=$('#err');message.textContent=e.message;message.hidden=false;message.focus();
    };
    const shell=$('.desk');
    const discard=shell.querySelector('#discard');
    const pane=$('#pane');
    const neverMix='读数已改，请先核对。';
    const cancelPending=()=>{render(current,false);$('.outcome h1')?.focus()};
    function dirty(e){
      if(!e.target.matches('textarea, input[type=file], #reference, #actual, #isolated') || shell.dataset.pending)return;
      if(e.target.type==='file'&&!e.target.files.length)return;
      shell.dataset.pending='true';
      for(const el of shell.querySelectorAll('#export,#record,#demos,#kind,#positions select,[data-tab],[data-plan],#undo'))el.disabled=true;
      $('.outcome').dataset.status='pending';
      $('.outcome h1').textContent=neverMix;
      $('.outcome p').textContent='这次输入还没写进报告。核对或放弃修改后，可以继续导出。';
      discard.hidden=false;
      const audit=pane.querySelector('.audit');
      if(audit)audit.hidden=true;
    }
    function blocked(message){
      shell.dataset.blocked='true';
      for(const el of shell.querySelectorAll('.outcome,.tabs,#pane,.facts'))el.hidden=true;
      $('#export').disabled=true;
      discard.hidden=false;
      discard.textContent='回到原记录';
      error(message);
    }
    pane.addEventListener('input',dirty,true);
    pane.addEventListener('change',dirty,true);
    pane.addEventListener('click',e=>{
      if(e.target.closest('[data-discard]'))cancelPending();
    });
    discard.onclick=cancelPending;
    const selectTab=tab=>{
      render(tab,false);
      const b=$(`[data-tab="${tab}"]`);
      b?.focus({preventScroll:true});
      if(b?.getBoundingClientRect().top<0)b.scrollIntoView({block:'start'});
    };
    const change=(next,page='review')=>{
      if(!live||revision!==id)return;
      try{
        validateRun(design,next);
        session.run=next;
        if(next.origin==='entry')memory.saved=session;
        render(page);
      }catch(e){error(e)}
    };
    const blank=()=>{memory.edit=session;go('import')};
    $('#demos').onchange=e=>{if(e.target.value)openCase(e.target.value)};
    $('#record').onchange=async e=>{
      const file=e.target.files[0];
      if(!file)return;
      $('#export').disabled=true;
      $('#record').disabled=true;
      $('#pane').inert=true;
      try{
        const next=unpackRecord(await localText(file));
        if(!live||revision!==id)return;
        validateRun(design,next);
        if(run.origin==='entry'&&next.origin==='model')memory.active={design,run:next};
        else {
          session.run=next;
          if(next.origin==='entry')memory.saved=session;
        }
        if(memory.active!==session){go('desk',true);return}
        render();
      }catch(e){blocked(e)}
      finally{e.target.value='';e.target.disabled=false}
    };
    for(const b of root.querySelectorAll('[data-tab]'))b.onclick=()=>selectTab(b.dataset.tab);
    $('#export').onclick=()=>{
      try{
        const payload=JSON.stringify(report(design,run),null,2)+'\n';
        const stem=model?'model-':'entry-';
        download(stem+design.binding.pcbHash.slice(0,8)+'-'+analysis.status+'.json',payload,'application/json;charset=utf-8');
      }catch(e){error(e)}
    };
    tabs[current][1]($('#pane'),{analysis,run,change,selectTab,blank});
    // Keep the previous model reading available for comparison only. It
    // never becomes evidence for, or part of, this new scan's export.
    if(current==='checks'&&session.comparison?.after===run){
      const prior=session.comparison.before;
      const {audits}=validateRun(design,prior);
      const p=$('.history p');
      p.textContent='调换测试机的接线后，重新测了同一块板。本轮没有补测。';
      const comparison=document.createElement('article');
      comparison.innerHTML='<h3>换线前的记录</h3><p></p>';
      comparison.querySelector('p').textContent=`针 ${prior.checks[0].pins.join(' 和 ')} 相连，仪表读到 ${audits[1].pairs[0].join(' 和 ')}。这次读数属于换线前的测试，未计入复测报告。`;
      $('.history').append(comparison);
    }
    if(scroll){$('h1').focus({preventScroll:true});scrollTo(0,0)}
  }
  render(session.tab);
  session.tab='review';
  return ()=>{live=false;window.removeEventListener('beforeunload',unload);root.replaceChildren()};
}
