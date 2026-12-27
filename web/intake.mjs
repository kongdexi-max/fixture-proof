import {loadDesign,startRun,unpackRecord,validateRun} from '../lib/session.mjs';
import {listBoards} from '../lib/eda.mjs';
import {esc,icon,nums} from './common.mjs';

const kinds={top:'顶层',bottom:'底层',both:'通孔',unknown:'板面未知'};
export const coord=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)?p.x.toFixed(3)+'，'+p.y.toFixed(3)+' mm':'无坐标';
export const ref=p=>esc(p.ref+'.'+p.pin);
export const side=p=>kinds[p.side]??kinds.unknown;
const checked=ok=>ok?' checked':'';
export function facts(design){
  const {binding,board}=design;
  return `<details class="facts"><summary>查看原文件与核对范围</summary>
    <dl><dt>PCB</dt><dd>${esc(binding.name)}.epcb2</dd><dt>版本</dt><dd>${esc(binding.version)}</dd>
    <dt>文档 UUID</dt><dd>${esc(binding.uuid)}</dd><dt>工程 SHA-256</dt><dd>${binding.projectHash}</dd>
    <dt>板文件 SHA-256</dt><dd>${binding.pcbHash}</dd></dl>
    <p>按焊盘声明的网名比较选中端点的通断，无法核实实际布线、焊接质量或整板功能。核对范围仅限无源直接连通、仪表通道一一对应、按表接线或一对互换。</p>
    ${board.warnings.map(w=>`<p>${esc(w)}</p>`).join('')}</details>`;
}
async function bytes(file,limit) {
  if(!file?.size || file.size>limit*1048576)throw Error(`请选非空文件，最大 ${limit} MiB。`);
  return new Uint8Array(await file.arrayBuffer());
}
const decode=raw=>new TextDecoder('utf8',{fatal:true}).decode(raw);
export const localText=async(file,limit=8)=>decode(await bytes(file,limit));

function fileField(id,action,extension,label='未选择'){
  return `<div class="file-row"><label class="outline" for="${id}">${icon('browse',21)}${action}
    <input class="vh" id="${id}" type="file" accept="${extension}"></label>
    <span id="${id}Name">${esc(label)}</span></div>`;
}
export function mountIntake(root,sample,memory,commit){
  const $=s=>root.querySelector(s);
  let version=0,live=true;
  const showError=err=>{
    const p=$('.notice');
    if(p&&live){p.textContent=err?.message||String(err);p.hidden=false;p.focus()}
  };
  const clear=()=>{$('.notice').hidden=true};
  const focuses=()=>{root.querySelector('h1')?.focus({preventScroll:true});scrollTo(0,0)};
  const alert='<p role="alert" class="notice" tabindex="-1" hidden></p>';
  function intake(){
    version++;
    let manifest=null;
    root.innerHTML=`<div class="input-page">
      <h1 tabindex="-1">读入嘉立创 EDA 工程</h1>
      <p class="subhead">从同一个专业版文件夹工程里选两个文件。只在本机读取，原文件保持不变。</p>
      <div class="intake-parts">
        <div>
          <h2>工程索引</h2>${fileField('projectFile','选择 .eprj3','.eprj3')}
          <div id="boardNames"></div>
          <h2>板文件</h2>${fileField('pcbFile','选择 .epcb2','.epcb2','位于 pcb 文件夹内')}
          ${alert}
          <div class="actionrow"><button id="loadProject" class="primary" disabled>核对并选点 ${icon('next')}</button></div>
        </div>
        <div><h2>没有现成的工程？</h2>
        <p>用四个测试点建一张空表，按自己的记录填写。也可以先看一份能复算的例子。</p>
        <div class="actionrow"><button class="outline" id="blankSample">用四点板建空表</button><a class="link" href="#case-hidden">打开演示 ${icon('next',18)}</a></div>
        ${memory.saved?'<a class="link" href="#resume">回到上次核对</a>':''}
        <details><summary>文件支持范围</summary>
          <p>支持 UTF-8 的 .eprj3 工程索引和包含网络、焊盘记录的 .epcb2 单板文件。每份最大 48 MiB。压缩包、Gerber、截图和旧版文件无法代替这两个文件。</p>
          <p>读回旧报告时，请选择与报告指纹相同的两个原文件，然后选“读回记录”。</p>
        </details></div>
      </div></div>`;
    const pcb=$('#pcbFile'),file=$('#projectFile'),go=$('#loadProject');
    const ready=()=>{go.disabled=!manifest||!pcb.files.length};
    $('#blankSample').onclick=()=>select(sample,sample.board.pads);
    file.onchange=async()=>{
      const id=++version;
      manifest=null;clear();
      pcb.value='';$('#pcbFileName').textContent='位于 pcb 文件夹内';
      $('#boardNames').textContent='';
      const chosen=file.files[0];
      $('#projectFileName').textContent=chosen?.name??'未选择';ready();
      if(!chosen)return;
      try{
        if(!/\.eprj3$/i.test(chosen.name))throw Error('请选择原始 .eprj3 工程索引。');
        const buf=await bytes(chosen,48);
        if(!live||id!==version)return;
        const names=listBoards(decode(buf));
        manifest=buf;
        $('#boardNames').textContent='对应板文件　'+names.map(n=>n.file).join(' 、 ');
        ready();
      }catch(e){if(id===version)showError(e)}
    };
    pcb.onchange=()=>{
      $('#pcbFileName').textContent=pcb.files[0]?.name??'未选择';
      if(manifest)clear();ready();
    };
    go.onclick=async()=>{
      const chosen=pcb.files[0],id=++version;
      clear();go.disabled=true;file.disabled=pcb.disabled=true;
      try{
        const design=await loadDesign(manifest,await bytes(chosen,48),chosen.name);
        if(live&&version===id)select(design,[]);
      }catch(e){if(id===version){showError(e);pcb.value='';$('#pcbFileName').textContent='请重新选择板文件'}}
      finally{file.disabled=pcb.disabled=false;ready()}
    };
    focuses();
  }
  function select(design,initial,setup){
    version++;
    let chosen=initial.map((p,i)=>({pad:p,meter:setup?setup.nominal[i]:i+1,
      possible:setup?setup.uncertain.includes(i+1):true,access:setup?setup.accessible.includes(i+1):true}));
    const pads=design.board.pads, byLine=new Map(pads.map(p=>[p.line,p]));
    root.innerHTML=`<div class="input-page pick-page">
      <div class="bookbar"><h1 tabindex="-1">${esc(design.binding.name)}</h1>
      <div class="actionrow"><button class="link" id="newProject">换工程</button>
      <label class="outline">${icon('file',20)}读回记录<input id="loadRun" type="file" class="vh" accept=".json"></label></div></div>
      <p class="subhead">按物理位置顺序选 2 到 64 个测试点。仅用于断电、隔离且可安全检查通断的无源通路。</p>
      ${alert}
      <div class="pick-columns">
        <section><h2>${pads.length} 个焊盘</h2>
          <input type="search" id="filter" placeholder="查位号、网络、脚号或行号" aria-label="搜索焊盘" autocomplete="off">
          <div class="pad-list" id="results"></div>
          <div class="actionrow" id="pages"></div>
        </section>
        <section>
          <div class="between"><h2 id="count"></h2><button id="resetPick" class="link">清空</button></div>
          <p>填入每个位置按图应接的仪表号。只允许在“可能接错”的位置内交换一对。独立定位的点才可用于跳线和查尾线。</p>
          <div id="choices"></div>
          <div class="actionrow"><button id="startRecord" class="primary">新建空表 ${icon('next')}</button></div>
        </section>
      </div>${facts(design)}</div>`;
    $('#newProject').onclick=intake;
    const read=$('#loadRun');
    read.onchange=async()=>{
      const id=++version;
      if(!read.files[0])return;
      try{
        const run=unpackRecord(await localText(read.files[0]));
        if(!live||id!==version)return;
        validateRun(design,run);commit(design,run,'review');
      }catch(e){if(id===version)showError(e)}
      finally{read.value=''}
    };
    let list=pads,page=0;
    const size=36;
    const results=$('#results'),choices=$('#choices');
    function filter(){
      const v=$('#filter').value.trim().toLowerCase();
      list=pads.filter(p=>[p.ref+'.'+p.pin,p.net,'@'+p.line].some(f=>f.toLowerCase().includes(v)));
      page=0;results.scrollTop=0;renderList();
    }
    function renderList(){
      const lines=new Set(chosen.map(c=>c.pad.line)),total=Math.ceil(list.length/size);
      results.innerHTML=list.slice(page*size,page*size+size).map(p=>{
        const selected=lines.has(p.line), usable=!!p.net.trim();
        return `<button data-line="${p.line}" aria-pressed="${selected}" ${!usable||(!selected&&chosen.length>=64)?'disabled':''}>
          <span><strong>${ref(p)}</strong>　${esc(p.net||'无网络')}</span>
          <span>第 ${p.line} 行 · ${side(p)} · ${coord(p)}</span>${icon(selected?'ok':'plus',20)}</button>`
      }).join('')||'<p>没有找到对应的焊盘。</p>';
      $('#pages').innerHTML=total>1?`<button data-by="-1" class="link" ${page===0?'disabled':''}>上一页</button><span>${page+1} / ${total}</span><button data-by="1" class="link" ${page===total-1?'disabled':''}>下一页</button>`:'';
    }
    $('#filter').oninput=filter;
    $('#pages').onclick=e=>{
      const b=e.target.closest('button');
      if(!b||b.disabled)return;
      page+=+b.dataset.by;renderList();results.scrollTop=0;
    };
    const update=()=>{
      clear();renderList();
      $('#count').textContent=`已选 ${chosen.length} 个位置`;
      $('#startRecord').disabled=chosen.length<2;
      $('#resetPick').disabled=!chosen.length;
      choices.innerHTML=chosen.map(({pad,meter,possible,access},i)=>`<div class="pickrow">
        <div class="between">
          <b>${i+1}　${ref(pad)} · ${esc(pad.net)}</b>
          <button data-remove="${i}" aria-label="移除位置 ${i+1}">${icon('x',20)}</button>
        </div>
        <div>第 ${pad.line} 行 · ${side(pad)} · ${coord(pad)}</div>
        <div class="options"><label>仪表号 <input data-meter="${i}" value="${meter}" type="number" inputmode="numeric" min="1" max="64"></label>
        <label><input data-possible="${i}" type="checkbox"${checked(possible)}>可能接错</label>
        <label><input data-access="${i}" type="checkbox"${checked(access)}>独立定位</label></div>
      </div>`).join('')||'<p>选中的位置将按顺序编号。</p>';
    };
    choices.oninput=e=>{
      const d=e.target.dataset;
      if('meter'in d)chosen[+d.meter].meter=Number(e.target.value)||0;
      if('possible'in d)chosen[+d.possible].possible=e.target.checked;
      if('access'in d)chosen[+d.access].access=e.target.checked;
    };
    const drop=i=>{
      const wasNatural=chosen.every((p,j)=>p.meter===j+1);
      chosen.splice(i,1);
      if(wasNatural)chosen.forEach((p,j)=>p.meter=j+1);
      update();
    };
    choices.onclick=e=>{
      const b=e.target.closest('button[data-remove]');
      if(b)drop(+b.dataset.remove);
    };
    results.onclick=e=>{
      const b=e.target.closest('button[data-line]');
      if(!b||b.disabled)return;
      const line=+b.dataset.line;
      const i=chosen.findIndex(c=>c.pad.line===line);
      if(i!==-1){drop(i);return}
      const meter=nums(chosen.length+1).find(n=>!chosen.some(c=>c.meter===n));
      chosen.push({pad:byLine.get(line),meter,possible:true,access:true});
      update();choices.scrollTop=choices.scrollHeight;
    };
    $('#resetPick').onclick=()=>{chosen=[];update()};
    $('#startRecord').onclick=()=>{
      try{
        const pins=nums(chosen.length);
        const run=startRun(design,{
          points:chosen.map(c=>c.pad),nominal:chosen.map(c=>c.meter),
          uncertain:pins.filter(n=>chosen[n-1].possible),accessible:pins.filter(n=>chosen[n-1].access)});
        commit(design,run,'raw');
      }catch(e){showError(e)}
    };
    update();focuses();
  }
  const reuse=memory.edit;
  memory.edit=null;
  if(reuse){
    const {design,run}=reuse;
    const old=run.origin==='model'?undefined:run.setup;
    select(design,validateRun(design,run).model.pads,old);
  }else intake();
  return ()=>{live=false;version++;root.replaceChildren()};
}
