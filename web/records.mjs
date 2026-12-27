import {parseScanCsv,scanCsv} from '../lib/scan.mjs';
import {idealRows,blankRows,withScan} from '../lib/session.mjs';
import {rankTests,predict,pairsOf} from '../lib/proof.mjs';
import {localText,ref,coord,side} from './intake.mjs';
import {esc,nums,icon,download} from './common.mjs';

export const toPairs=pairs=>pairs.length?pairs.map(p=>p.join('–')).join('、'):'无导通对';
const seen=a=>a.valid?toPairs(a.pairs):'读数待复查';
const stop=msg=>{throw Error(msg)};
const formatHint=`<details><summary>CSV 怎么填</summary><p>每行按驱动号排列，两轮都从 1 号到末号。反扫只改变测量次序。每串字符按仪表号排列，低电平写 0，高电平写 1，未知写 ?，自身写 -。两轮需分别取得。</p>
  <p>保留表头和所有前导零，使用半角逗号。空白模板可直接下载。</p></details>`;
const csvDownload=(name,scan)=>download(name+'.csv',scanCsv(scan),'text/csv;charset=utf-8');
const errorBox='<p class="notice" tabindex="-1" role="alert" hidden></p>';
function notify(node,e){
  if(!node.isConnected)return;
  const msg=node.querySelector('.notice');
  if(!msg)throw e;
  msg.textContent=e.message;msg.hidden=false;msg.focus();
}
function csvEntry(node,n,scan,action,accept) {
  node.innerHTML=`<div class="actionrow">
    <label class="outline">${icon('browse',20)}读 CSV<input class="vh" type="file" accept=".csv,text/csv"></label>
    <button class="link" data-blank>下载空表</button>
  </div>
  <textarea aria-label="正扫和反扫 CSV" spellcheck="false" autocapitalize="off" rows="${Math.min(n+2,10)}"></textarea>
  ${formatHint}${errorBox}
  <button data-apply class="primary">${action} ${icon('next')}</button> <button class="link" data-discard>放弃修改</button>`;
  const $=s=>node.querySelector(s);
  const field=$('textarea'),apply=$('[data-apply]'),file=$('input[type=file]');
  field.value=scanCsv(scan||blankRows(n));
  $('[data-blank]').onclick=()=>csvDownload('empty-scan',blankRows(n));
  field.oninput=()=>{$('.notice').hidden=true;apply.disabled=false};
  file.onchange=async()=>{
    if(!file.files[0])return;
    const target=file.files[0];
    file.disabled=apply.disabled=field.disabled=true;field.value='';
    try{
      const contents=await localText(target,1);
      if(!node.isConnected||!node.contains(field))return;
      field.value=contents;
      const next=parseScanCsv(contents);
      if(next.forward.length!==n)stop('文件的驱动行数与所选位置数不符。');
      field.oninput();
    }catch(e){if(node.contains(field))notify(node,e)}
    finally{file.value='';file.disabled=field.disabled=false}
  };
  apply.onclick=()=>{
    try{
      const record=parseScanCsv(field.value);
      if(record.forward.length!==n)stop('记录与所选端点数量不符，请核对位置表。');
      accept(record);
    }catch(e){notify(node,e)}
  };
}

export function readings(node,{run,analysis,change,blank}){
  const {model,audits}=analysis;
  const editable=run.origin==='entry'&&!run.checks.length;
  node.innerHTML=`<div class="split">
    <section><h2>带板扫描</h2><p>按仪表号记录每个位置的正扫和反扫。</p>
    <div data-csv></div></section>
    <section class="audit"><h2>读数核对</h2>
    ${audits.map((a,i)=>`<article><h3>${esc(a.source)} · ${a.valid?'两轮自洽':'需重新检查'}</h3>
    ${a.valid?`<p class="pairs">${seen(a)}</p>`:a.issues.map(e=>`<p>${esc(e.message)}</p>`).join('')}
    ${!a.valid&&a.merged.length?`<p>只合并低电平会得到 ${toPairs(a.merged)}。这组结果不用于判断。</p>`:''}
    </article>`).join('')}
    <a class="link" href="#timing">查看时序仿真 ${icon('up')}</a>
    </section></div>`;
  const box=node.querySelector('[data-csv]');
  if(editable){
    csvEntry(box,model.n,run.scan,'核对这份记录',data=>change(withScan(run,data)));
  }else{
    box.innerHTML=`<pre>${esc(scanCsv(run.scan))}</pre>
      <p>${run.origin==='model'?'这是模型生成的记录。使用自己的读数前，请重新确认针表。':'这份记录已有补测，请撤回全部补测或新建空表。'}</p>
      <div class="actionrow"><button class="outline" data-save>导出本轮 CSV</button><button class="link" data-new>另建空表</button></div>${formatHint}`;
    box.querySelector('[data-save]').onclick=()=>csvDownload(run.origin==='model'?'model-primary':'primary',run.scan);
    box.querySelector('[data-new]').onclick=blank;
  }
}

export function history(node,{run,analysis,change}){
  let at=0;
  const title={direct:'查尾线',jumper:'独立跳线',empty:'空夹具',reference:'参照件'};
  node.innerHTML=`<div class="history">
    <div class="between"><h2>补测记录</h2>${run.checks.length?'<button class="outline" data-pop>撤回最后一次</button>':''}</div>
    ${run.checks.length?'':'<p>暂时只有带板读数。可以先比较不同位置的补测效果。</p>'}
    ${run.checks.map((s,i)=>{
      const direct=s.kind==='direct',a=direct?null:analysis.audits[++at];
      const detail=direct?`位置 ${s.pin} 接到通道 ${s.meter}`:
        (s.kind==='jumper'?'只接 '+esc(s.pins?.join?.('–')??'位置待核对'):s.kind==='reference'?'参考接法 '+esc(toPairs(s.pairs)):'已取下板和跳线')+'，仪表读数为 '+seen(a);
      return `<article><h3>${i+1}　${title[s.kind]}</h3><p>${detail}</p>
      ${a?`<details><summary>查看两轮原始读数</summary><pre>${esc(scanCsv(s.scan))}</pre>
      <button class="link" data-save="${i}">导出 CSV ${icon('down')}</button></details>`:''}</article>`
    }).join('')}
  </div>`;
  for(const b of node.querySelectorAll('[data-save]'))b.onclick=()=>{
    const i=+b.dataset.save;csvDownload((run.origin==='model'?'model-':'')+'check-'+(i+1),run.checks[i].scan);
  };
  const undo=node.querySelector('[data-pop]');
  if(undo)undo.onclick=()=>change({...run,checks:run.checks.slice(0,-1)});
}

function boardMap(model,current,on){
  const {pads}=model;
  const points=pads.map((p,i)=>({...p,id:i+1})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
  if(!points.length)return '<p>这组位置没有可用坐标，请按原文件行号核对。</p>';
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),width=Math.max(...xs)-left;
  const top=Math.max(...ys),height=top-Math.min(...ys);
  const scale=Math.min(450/(width||1),260/(height||1));
  for(const p of points){
    p.cx=280+scale*(p.x-left-width/2);p.cy=195+scale*(top-p.y-height/2);
  }
  const focus=points.find(p=>p.id===current);
  points.sort((a,b)=>Number(a.id===current)-Number(b.id===current));
  const radius=points.length>16?8:16;
  const axes=focus?`<path d="M0 ${focus.cy}H560M${focus.cx} 0V390" fill="none" stroke="#b72e09" stroke-dasharray="3 6" stroke-width="1.2"/>`:'';
  const all=points.map(p=>{
    const picked=p.id===current, same=p.net===on.net;
    return `<g transform="translate(${p.cx} ${p.cy})" data-choose="${p.id}">
      <title>${p.id} · ${ref(p)} · ${esc(p.net)} · 第 ${p.line} 行</title>
      <circle r="${picked?21:radius}" fill="${picked?'#c23710':same?'#363631':'#dbd7ce'}"/>
      ${picked||points.length<=16?`<text font-family="Bahnschrift,Arial,sans-serif" text-anchor="middle" y="7" font-weight="650" font-size="21" fill="${picked||same?'#fff':'#232320'}">${p.id}</text>`:''}
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 560 390" role="img" aria-label="已选端点在板面上的坐标。橙色为当前点，黑色为同网端点。">${axes}${all}</svg>`;
}

export function contacts(node,{analysis,blank}){
  const {model}=analysis;
  node.innerHTML=`<div class="split contacts"><section><div class="between"><h2>端点坐标</h2><button class="link" data-edit>重选并建空表 ${icon('up',19)}</button></div>
    <div id="boardMap"></div><div id="readPoint" aria-live="polite"></div></section>
    <section><h2>物理位置与仪表号</h2><p>按图纸列出。橙色是当前点，黑色为同网点。所有坐标都来自所选板文件。</p>
    <div class="pad-list">${model.pads.map((p,i)=>`
      <button data-choose="${i+1}">
        <span><b>${i+1}　${ref(p)}</b>　${esc(p.net)}</span>
        <span>仪表 ${model.nominal[i]} · 第 ${p.line} 行 · ${model.uncertain.includes(i+1)?'可能接错':'接线已核'} · ${model.accessible.includes(i+1)?'独立定位':'不可定位'}</span>
        ${icon('next',19)}
      </button>`).join('')}</div></section></div>`;
  const render=i=>{
    const p=model.pads[i-1];
    const map=node.querySelector('#boardMap');
    map.innerHTML=boardMap(model,i,p);
    node.querySelector('#readPoint').innerHTML=`<h3>${ref(p)}　${esc(p.net)}</h3><p>${coord(p)} · ${side(p)} · PCB 第 ${p.line} 行</p>`;
    node.querySelectorAll('button[data-choose]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.choose===i));
    for(const item of map.querySelectorAll('[data-choose]'))item.onclick=()=>{
      const id=+item.dataset.choose;
      const b=node.querySelector(`button[data-choose="${id}"]`);
      b.scrollIntoView({block:'nearest'});render(id);
    };
  };
  node.querySelector('[data-edit]').onclick=blank;
  for(const item of node.querySelectorAll('button[data-choose]'))item.onclick=()=>render(+item.dataset.choose);
  render(1);
}

function interpretation(node,result){
  const {model,rows}=result;
  node.innerHTML=`<div class="between"><h2>可能的接法</h2>
    <div class="pager"><button data-back aria-label="上一个解释">${icon('prev',20)}</button>
    <span aria-live="polite"></span>
    <button data-forward aria-label="下一个解释">${icon('next',20)}</button></div></div>
    <div class="meaning"></div>`;
  const $=s=>node.querySelector(s);
  let index=0;
  function show(i){
    index=i;
    const {swap,physical,agrees,map}=rows[i];
    const positions=pairsOf(physical);
    $('.pager span').textContent=(i+1)+' / '+rows.length;
    $('[data-back]').disabled=i===0;
    $('[data-forward]').disabled=i===rows.length-1;
    const desc=swap?'位置 '+swap.join(' 和 ')+' 的测试线互换':'测试线完全按表接好';
    const layout=rows.length===1?'与读数相容的接法':'假设';
    $('.meaning').innerHTML=`<p>${layout}　<strong>${desc}</strong></p>
      ${model.n===4?schematic(physical,map):''}
      <dl class="pairlist"><dt>仪表读数</dt><dd>${toPairs(pairsOf(result.observed))}</dd>
      <dt>推回板端</dt><dd>${toPairs(positions)}</dd>
      <dt>设计要求</dt><dd>${toPairs(pairsOf(model.target))}</dd></dl>
      <h3 class="${agrees?'agree':'disagree'}">这时板端通路${agrees?'符合':'不符合'}设计</h3>
      <details><summary>展开这份针表</summary><p>${map.map((m,i)=>'位置 '+(i+1)+' 接仪表 '+m).join('，')}</p></details>`;
  }
  $('[data-back]').onclick=()=>show(index-1);
  $('[data-forward]').onclick=()=>show(index+1);
  show(0);
}

function schematic(labels,map){
  const x=n=>n%2===1?121:335,y=n=>n<=2?46:175;
  const paths=pairsOf(labels).map(([a,b])=>`<path d="M${x(a)} ${y(a)} L${x(b)} ${y(b)}" stroke="#f5f4f0" stroke-width="20"/>
    <path d="M${x(a)} ${y(a)} L${x(b)} ${y(b)}" stroke="#e74414" stroke-width="8"/>`).join('');
  return `<svg class="scheme" viewBox="0 0 456 224" role="img" aria-label="此假设下的板端连通关系，编号为物理位置">
    ${paths}
    ${map.map((m,i)=>{
      const n=i+1,dx=x(n)<228?-1:1;
      return `<g transform="translate(${x(n)} ${y(n)})" font-size="23" font-weight="650" text-anchor="middle">
        <circle r="25" fill="#252420"/><text y="8" fill="#fffefa">${n}</text>
        <text y="8" x="${dx*73}" font-size="21" fill="#5b5a54">表 ${m}</text></g>`
    }).join('')}</svg>`;
}


function plan(node,{run,analysis,change,selectTab}){
  const modelOnly=run.origin==='model';
  const {model,result}=analysis;
  let mode='jumper',plans=[],outcomes=[],choice=[];
  const allowed=model.accessible;
  const opts=(values,v)=>values.map(n=>`<option value="${n}" ${n===v?'selected':''}>${n}</option>`).join('');
  const actions=[['jumper','独立跳线'],['direct','查尾线'],['empty','空夹具'],['reference','参照件']];
  node.innerHTML=`<div class="between"><h2>${result.rows.length>1?'下一步测哪里':'继续复核'}</h2>
    <label>方式　<select aria-label="补测方式" id="kind">${actions.filter(([k])=>!modelOnly||['jumper','direct'].includes(k)).map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}</select></label></div>
    <div id="instructions"></div>
    <div class="actionrow" id="positions"></div>
    <div id="outcomes"></div>
    <div id="entry"></div>
    ${run.checks.length?'<div class="actionrow"><button class="link" id="undo">撤回最后一次补测</button></div>':''}`;
  const $=s=>node.querySelector(s);
  const where=$('#positions'),pred=$('#outcomes'),entry=$('#entry');
  function apply(record){change({...run,checks:[...run.checks,record]})}
  const undo=$('#undo');
  if(undo)undo.onclick=()=>change({...run,checks:run.checks.slice(0,-1)});
  function record(scan){
    if(mode==='jumper')apply({kind:mode,pins:choice,scan});
    if(mode==='empty')apply({kind:mode,scan});
    if(mode==='reference'){
      if($('#isolated').checked){apply({kind:mode,pairs:[],scan});return}
      const input=$('#reference').value.trim();
      if(!/^(\d+-\d+)(,\d+-\d+)*$/.test(input))stop('请用 1-3,2-4 这样的格式列出全部导通对。');
      const pairs=input.split(',').map(t=>t.split('-').map(Number));
      apply({kind:mode,pairs,scan});
    }
  }
  function input(){
    if(modelOnly){
      entry.innerHTML=`<p>选择一种读数，看看结论怎么变。</p><div class="actionrow">${outcomes.map((o,i)=>
        `<button class="${i?'outline':'primary'}" data-try="${i}">模拟读到 ${o.reading.join('–')}</button>`).join('')}</div>${errorBox}`;
      entry.querySelectorAll('[data-try]').forEach(b=>b.onclick=()=>{
        try{
          const [a,b2]=outcomes[+b.dataset.try].reading;
          if(mode==='direct'){apply({kind:mode,pin:choice[0],meter:a});return}
          const labels=nums(model.n);labels[b2-1]=a;
          apply({kind:mode,pins:choice,scan:idealRows(labels)});
        }catch(e){notify(entry,e)}
      });
    }else if(mode==='direct'){
      entry.innerHTML=`<div class="actionrow"><label>实查通道 <select id="actual"><option value="">请选择</option>${opts(nums(model.n),0)}</select></label>
      <button class="primary" id="applyDirect">记录尾线</button><button class="link" data-discard>放弃修改</button></div>${errorBox}`;
      $('#applyDirect').onclick=()=>{
        try{
          const actual=+$('#actual').value;
          if(!actual)stop('请先选择独立查到的仪表通道。');
          apply({kind:mode,pin:choice[0],meter:actual});
        }catch(e){notify(entry,e)}
      };
    }else{
      entry.innerHTML=`${mode==='reference'?'<label>已独立核实的全部导通对 <input id="reference" placeholder="1-3,2-4" autocomplete="off"></label> <label class="isolated"><input id="isolated" type="checkbox">已确认各点全部断开</label>':''}<div data-check-csv></div>`;
      if(mode==='reference')$('#isolated').onchange=()=>$('#reference').disabled=$('#isolated').checked;
      csvEntry($('[data-check-csv]'),model.n,null,'记录本次补测',record);
    }
  }
  function show(){
    choice=[...where.querySelectorAll('select')].map(s=>Number(s.value)).sort((x,y)=>x-y);
    if(choice.length===2&&choice[0]===choice[1]){
      pred.textContent='跳线两端不能是同一个位置。';entry.replaceChildren();return;
    }
    if(!choice.length){pred.replaceChildren();input();return}
    const selected=plans.find(p=>p.pins.join()===choice.join());
    outcomes=predict(result,choice);
    const title=mode==='jumper'?'只接 '+choice.join(' 和 '):'检查位置 '+choice[0];
    const hint=choice.map(n=>ref(model.pads[n-1])).join('、');
    const differentiates=result.matching*(result.rows.length-result.matching);
    const score=!selected.split&&result.rows.length>1?'这种检查区分不了现有接法。':
      differentiates?`能分开 ${selected.separated} / ${differentiates} 对结论相反的接法。`:
      result.rows.length>1?`一次检查后最多还剩 ${selected.worst} 种接法。`:'可用这一步交叉核对。';
    pred.innerHTML=`<h3>${title}　${hint}</h3>
      <p>${score}</p>
      <div class="predictions"><table><thead><tr><th>预期读数</th><th>剩余接法</th><th>板端符合设计</th></tr></thead>
      <tbody>${outcomes.map(o=>`<tr><td>${o.reading.join('–')}</td><td>${o.count} 种</td><td>${o.matching} 种</td></tr>`).join('')}</tbody></table></div>
      ${plans.length>1?`<details><summary>比较其他位置</summary>
        <p>先看能分开多少对结论相反的接法，再看能排除几种针表。下列为排序靠前的选项。</p>
        <div class="candidate-list">${plans.slice(0,8).map((p,i)=>`<button data-plan="${i}"><b>${p.pins.join('–')}</b><span>分开 ${p.separated} 对　最多剩 ${p.worst} 种</span>${icon('next',18)}</button>`).join('')}</div></details>`:''}`;
    for (const b of pred.querySelectorAll('[data-plan]'))b.onclick=()=>{
      const pins=plans[+b.dataset.plan].pins;
      where.querySelectorAll('select').forEach((s,i)=>s.value=pins[i]);
      show();where.querySelector('select').focus();
    };
    input();
  }
  function switchMode(){
    mode=$('#kind').value;
    where.replaceChildren();pred.replaceChildren();entry.replaceChildren();
    const copy={direct:'按独立位置标记，从触点查到仪表端。',jumper:'先取下电路板。在空夹具上只连两个已独立定位的点。',
      empty:'取下电路板和全部跳线，记录两轮空夹具读数。',reference:'使用已经独立核实的参照件，填入物理接法和两轮仪表读数。'};
    $('#instructions').textContent=copy[mode];
    if(['direct','jumper'].includes(mode)){
      plans=rankTests(result,mode);
      if(!plans.length){
        pred.innerHTML='<p>可独立定位的位置不足，请改用其他方式，或重新核对位置表。</p><button class="link">查看位置表</button>';
        pred.querySelector('button').onclick=()=>selectTab('pins');return;
      }
      where.innerHTML=plans[0].pins.map((n,i)=>`<label>${i===0?'位置':'连接到'} <select id="pos${i+1}">${opts(allowed,n)}</select></label>`).join('');
      for(const el of where.querySelectorAll('select'))el.onchange=show;
    }
    show();
  }
  $('#kind').onchange=switchMode;
  if(model.n>1&&allowed.length<2&&allowed.length)$('#kind').value='direct';
  switchMode();
}

export function review(node,ctx){
  const {analysis,selectTab,change,run}=ctx;
  if(!analysis.result?.rows.length) {
    const unstable=analysis.status==='rescan';
    node.innerHTML=`<div class="caution">
      <h2>${unstable?'先解决读数矛盾':'重新核实补测条件'}</h2><p>${esc(analysis.reason)}</p>
      <div class="actionrow"><button class="primary" data-open>查看原始读数</button>
      ${run.checks.length?'<button class="outline" data-undo>撤回最后一次补测</button>':''}
      ${unstable?'<a class="link" href="#timing">查看时序仿真</a>':''}</div></div>`;
    node.querySelector('[data-open]').onclick=()=>selectTab('raw');
    if(run.checks.length) node.querySelector('[data-undo]').onclick=()=>change({...run,checks:run.checks.slice(0,-1)});
    return;
  }
  node.innerHTML='<div class="split"><section id="meaning"></section><section id="plan"></section></div>';
  interpretation(node.querySelector('#meaning'),analysis.result);
  plan(node.querySelector('#plan'),ctx);
}
