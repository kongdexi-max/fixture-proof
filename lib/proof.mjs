// A physical contact p is wired to meter channel map[p]. Both are numbered 1..n.
// A permutation describes the fixture, never a change to the EDA document.
const fail = message => { throw new Error(message); };
const choose2 = n => n * (n - 1) / 2;
const seq = n => Array.from({ length: n }, (_, i) => i + 1);
const keyOf = a => a.join(',');
const pairKey = (x, y, size) => Math.min(x,y) * size + Math.max(x,y);

function indices(items, n, where) {
  if (!Array.isArray(items) || items.some(i => !Number.isInteger(i) || i < 1 || i > n))
    fail(where + '须使用 1 到 ' + n + ' 的整数');
  if (new Set(items).size !== items.length) fail(where + '不能重号');
  return [...items].sort((a,b) => a-b);
}
function pair(items,n,where) {
  if (!Array.isArray(items) || items.length !== 2) fail(where + '需要两个不同的端点');
  return indices(items,n,where);
}

// A net partition is represented by the first pin in each equivalence class.
// Example: the two vertical traces on FourPoint are [1,2,1,2].
function canonical(values) {
  const first = new Map();
  return values.map((value,i) => {
    if (!first.has(value)) first.set(value,i+1);
    return first.get(value);
  });
}
export function groupsOf(labels) {
  const groups = new Map();
  labels.forEach((label,i) => {
    if (!groups.has(label)) groups.set(label,[]);
    groups.get(label).push(i+1);
  });
  return [...groups.values()];
}
export function pairsOf(labels) {
  const pairs = [];
  for (let i=0; i<labels.length; i++)
    for (let j=i+1; j<labels.length; j++)
      if (labels[i] === labels[j]) pairs.push([i+1,j+1]);
  return pairs;
}
function partition(n,pairs,where) {
  if (!Array.isArray(pairs) || pairs.length > choose2(n)) fail(where + '应列出全部且仅列出导通的无序对');
  const ids = seq(n), used = new Set();
  for (const p of pairs) {
    const [a,b] = pair(p,n,where);
    const key = pairKey(a,b,n+1);
    if (used.has(key)) fail(where + '重复记录同一对');
    used.add(key);
    const x=ids[a-1], y=ids[b-1];
    if (x!==y) for (let i=0;i<n;i++) if (ids[i]===y) ids[i]=x;
  }
  if (pairsOf(ids).length!==used.size) fail(where + '不满足传递性，请复查原始读数');
  return canonical(ids);
}
function pointFrom(board,selection) {
  const hits = board.pads.filter(p => typeof selection === 'string'
    ? p.ref+'.'+p.pin === selection
    : selection && selection.ref === p.ref && selection.pin === p.pin &&
      (selection.line == null || selection.line === p.line));
  if (hits.length!==1) fail(hits.length ? '同名焊盘不止一个，须指定原始行号' : '在所选 PCB 上找不到指定端点');
  const pad = hits[0];
  if (!pad.net?.trim()) fail(pad.ref+'.'+pad.pin+' 未分配网络，请换一个有明确网名的焊盘');
  return {ref:pad.ref,pin:pad.pin,line:pad.line,net:pad.net,x:pad.x,y:pad.y,side:pad.side};
}

export function fixture(board,{points, nominal, uncertain, accessible}={}) {
  if (!board?.bound || !Array.isArray(board.pads)) fail('请先匹配工程索引和 PCB 文档');
  if (!Array.isArray(points) || points.length<2 || points.length>64) fail('请选择 2 至 64 个物理端点');
  const pads=points.map(p => pointFrom(board,p)), n=pads.length;
  if (new Set(pads.map(p=>p.line)).size!==n) fail('不能重复选同一个焊盘');
  const wiring=nominal===undefined ? seq(n) : nominal;
  if (indices(wiring,n,'针表').length!==n) fail('每个物理端点都需要一个仪表号');
  const scope=indices(uncertain===undefined ? seq(n) : uncertain,n,'可能接错的端点');
  const usable=indices(accessible===undefined ? seq(n) : accessible,n,'可独立定位的端点');
  return {n,pads,nominal:[...wiring],uncertain:scope,accessible:usable,
    target:canonical(pads.map(p=>p.net))};
}

function mapping(model,swap) {
  const m=[...model.nominal];
  if (swap) {
    const [a,b]=pair(swap,model.n,'调换端点');
    [m[a-1],m[b-1]]=[m[b-1],m[a-1]];
  }
  return m;
}

// Used by the demonstration, or to predict an independently verified reference.
export function atMeter(model,physicalLabels,swap=null) {
  if (!Array.isArray(physicalLabels) || physicalLabels.length!==model.n ||
      Array.from(physicalLabels).some(x=>!Number.isInteger(x)||x<1||x>model.n))
    fail('必须明确每个物理端点所属的通路');
  const labels = [];
  mapping(model,swap).forEach((meter,i)=>{labels[meter-1]=physicalLabels[i]});
  return canonical(labels);
}

// A missing condition is not equivalent to a valid condition with an
// uncertain scan. Check the physical setup even on the rescan path.
export function checkCondition({n,accessible},e) {
  const requireAccess = pins => {
    if (pins.some(i=>!accessible.includes(i))) fail('补测位置无法独立定位，请复核范围');
  };
  if (e?.kind==='direct') {
    requireAccess(indices([e.pin],n,'实物针号'));
    indices([e.meter],n,'实际仪表号');
    return;
  }
  if (e?.kind==='jumper') {
    const pins=pair(e.pins,n,'独立跳线');
    requireAccess(pins);
    return pins;
  }
  if (e?.kind==='reference' || e?.kind==='empty')
    return partition(n,e.kind==='empty'?[]:e.pairs,'参考件实物接法');
  fail('不支持的补测记录');
}

function testEvidence(e,model) {
  const condition=checkCondition(model,e),n=model.n;
  if (e.kind==='direct') return m=>m[e.pin-1]===e.meter;
  if (e.kind==='jumper') {
    const [a,b]=condition;
    const [x,y]=pair(e.seen,n,'唯一导通的仪表对');
    return m=>pairKey(m[a-1],m[b-1],n+1)===pairKey(x,y,n+1);
  }
  const to=partition(n,e.seen,'仪表读数');
  const expected=keyOf(condition);
  return m=>keyOf(canonical(m.map(id=>to[id-1])))===expected;
}

function candidateList(model) {
  const list = [null];
  const pins = model.uncertain;
  for (let i=0;i<pins.length;i++)
    for (let j=i+1;j<pins.length;j++) list.push([pins[i],pins[j]]);
  return list;
}

// Evidence records are complete facts about the empty fixture or a separate
// reference. The measured board never gets to certify its own fixture.
export function diagnose(model,observedPairs,evidence=[]) {
  const observed = partition(model.n,observedPairs,'带板读数');
  if (!Array.isArray(evidence) || evidence.length>256) fail('补测记录须为数组，最多 256 项');
  const tests=evidence.map(e=>testEvidence(e,model));
  const target=keyOf(model.target);
  const candidates=candidateList(model);
  const classes=new Map(), rows=[];
  for (const swap of candidates) {
    const map=mapping(model,swap);
    if (!tests.every(fn=>fn(map))) continue;
    const physical=canonical(map.map(id=>observed[id-1]));
    const signature=keyOf(physical);
    if (!classes.has(signature)) classes.set(signature,{physical,agrees:signature===target,count:0});
    const group=classes.get(signature);
    group.count++;
    rows.push({swap,map,physical:group.physical,agrees:group.agrees});
  }
  const matching=rows.filter(r=>r.agrees).length;
  const status=rows.length===0?'conflict':matching===0?'different':
    matching===rows.length?'consistent':'ambiguous';
  return {model,observed,total:candidates.length,rows,matching,status,classes:[...classes.values()]};
}

function physicalDistance(a,b,model) {
  const p=model.pads[a-1],q=model.pads[b-1];
  if (![p.x,p.y,q.x,q.y].every(Number.isFinite)) return null;
  return Math.hypot(p.x-q.x,p.y-q.y);
}

// Count cross-verdict pairs left in the same bucket. A measurement is useful
// when it separates possible design matches from possible mismatches.
// The secondary score covers different wire maps with the same board verdict.
function evaluate(result,pins,counts,yes) {
  const {rows,model,matching}=result, size=model.n+1;
  const [a,b]=pins;
  let unresolved=0, tied=0, worst=0;
  const touched=[];
  for (const r of rows) {
    const x=r.map[a-1];
    const code=b ? pairKey(x,r.map[b-1],size) : x;
    const k=counts[code];
    if (k===0) touched.push(code);
    unresolved += r.agrees ? k-yes[code] : yes[code];
    tied+=k;
    counts[code]=k+1;
    if (r.agrees) yes[code]++;
    worst=Math.max(worst,k+1);
  }
  for (const key of touched) {counts[key]=0; yes[key]=0}
  return {kind:b?'jumper':'direct',pins,
    separated:matching*(rows.length-matching)-unresolved,
    split:choose2(rows.length)-tied, outcomes:touched.length, worst,
    spanMm:b?physicalDistance(a,b,model):null};
}

export function rankTests(result,kind='jumper') {
  if (!['direct','jumper'].includes(kind)) fail('请选择独立跳线或直接查尾线');
  if (!result.rows.length) return [];
  const {n,accessible}=result.model;
  const counts=new Uint16Array((n+1)**2),yes=new Uint16Array(counts.length);
  const ranked=[];
  accessible.forEach((a,i)=>{
    if (kind==='direct') ranked.push(evaluate(result,[a],counts,yes));
    else for (let j=i+1;j<accessible.length;j++)
      ranked.push(evaluate(result,[a,accessible[j]],counts,yes));
  });
  return ranked.sort((a,b)=>b.separated-a.separated || b.split-a.split ||
    a.worst-b.worst || (a.spanMm??Infinity)-(b.spanMm??Infinity) ||
    a.pins[0]-b.pins[0] || (a.pins[1]??0)-(b.pins[1]??0));
}

export function predict(result,pins) {
  const n=result.model.n;
  if (!Array.isArray(pins) || ![1,2].includes(pins.length)) fail('只支持查一根尾线或接一根跳线');
  const ids=indices(pins,n,'检查位置');
  if(ids.some(i=>!result.model.accessible.includes(i))) fail('所选位置无法独立定位');
  const outcomes=new Map();
  for(const row of result.rows) {
    const reading=ids.map(i=>row.map[i-1]).sort((x,y)=>x-y);
    const key=keyOf(reading);
    if(!outcomes.has(key)) outcomes.set(key,{reading,count:0,matching:0});
    const out=outcomes.get(key);
    out.count++;
    if(row.agrees) out.matching++;
  }
  return [...outcomes.values()].sort((a,b)=>a.reading[0]-b.reading[0]||
    (a.reading[1]??0)-(b.reading[1]??0));
}
