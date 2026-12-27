import { readBoard } from './eda.mjs';
import { auditScan } from './scan.mjs';
import { fixture, checkCondition, groupsOf, pairsOf, atMeter, diagnose, rankTests, predict } from './proof.mjs';

const MAX_BYTES = 48 * 1024 * 1024;
const decoder = new TextDecoder('utf-8',{fatal:true});
const stop = message => { throw new Error(message); };
const format = 'fixture-proof/run-1';

async function sha(bytes) {
  if (!globalThis.crypto?.subtle) stop('请用 HTTPS 或本机 localhost 打开，才能核对文件指纹');
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function loadDesign(projectBytes,pcbBytes,pcbName) {
  for (const bytes of [projectBytes,pcbBytes]) {
    if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength>MAX_BYTES)
      stop('工程与 PCB 应为非空的原生文件，每份不超过 48 MiB');
  }
  const board=readBoard(decoder.decode(pcbBytes),{
    projectText:decoder.decode(projectBytes),pcbName
  });
  if (!board.bound) stop('工程、版本或文件名无法核对');
  const [projectHash,pcbHash]=await Promise.all([sha(projectBytes),sha(pcbBytes)]);
  return {board,binding:{name:board.name,uuid:board.uuid,version:board.version,projectHash,pcbHash}};
}

export const states = Object.freeze({
  rescan:'暂停判断，先复查扫描',
  conflict:'记录矛盾，现有接法都解释不了',
  ambiguous:'单看读数，无法判定板子接得对不对',
  consistent:'剩余解释中的板端通路均与设计相符',
  different:'剩余解释中的板端通路均与设计不符'
});

export function startRun(design,setup,origin='entry') {
  const m=fixture(design.board,setup);
  return {format,origin,binding:{...design.binding}, setup:{
    points:m.pads.map(({ref,pin,line})=>({ref,pin,line})),
    nominal:m.nominal,uncertain:m.uncertain,accessible:m.accessible
  },scan:blankRows(m.n),checks:[]};
}

export function blankRows(n) {
  if (!Number.isInteger(n)||n<2||n>64) stop('端点数应在 2 至 64 之间');
  const rows=Array.from({length:n},(_,i)=>'?'.repeat(i)+'-'+'?'.repeat(n-1-i));
  return {forward:rows,reverse:[...rows]};
}

// Produces a simulation only. The two actual scan rounds are never inferred
// from each other in the CSV reader or when importing a measurement file.
export function idealRows(labels) {
  const row=labels.map((g,i)=>labels.map((h,j)=>i===j?'-':g===h?'0':'1').join(''));
  return {forward:row,reverse:[...row]};
}

export function withScan(run,scan) {
  if (run.origin!=='entry') stop('不可用模型记录替换外部读数，请另建空表并确认针表范围');
  if (run.checks?.length) stop('替换带板记录前须先移除旧补测，避免串批');
  return {...run,scan:structuredClone(scan)};
}

export function validateRun(design,run) {
  if (run?.format!==format || !['model','entry'].includes(run.origin)) stop('记录格式或读数来源无效');
  if (!Object.entries(design.binding).every(([key,v])=>v && run.binding?.[key]===v))
    stop('记录与当前工程的版本或文件指纹不同，请核对两个原文件');
  if (!Array.isArray(run.checks) || run.checks.length>256) stop('补测记录不完整或超过 256 项');
  if (!['points','nominal','uncertain','accessible'].every(field=>Array.isArray(run.setup?.[field])))
    stop('记录缺少端点或针表范围');
  const model=fixture(design.board,run.setup);
  const audits=[], evidence=[];
  function audited(scan,source) {
    const audit=auditScan(scan);
    if (scan.forward.length!==model.n) stop(source+'与端点数不符');
    audits.push({source,...audit});
    return audit;
  }
  const primary=audited(run.scan,'带板扫描');
  let conflict=null;
  for (const [idx,step] of run.checks.entries()) {
    const label='补测 '+(idx+1);
    try {checkCondition(model,step)} catch (error) {stop(label+'。'+error.message)}
    if (step?.kind==='direct') {
      if (step.scan!==undefined) stop(label+'不能把查尾线与扫描结果混用');
      evidence.push({kind:'direct',pin:step.pin,meter:step.meter});
    } else if (['jumper','empty','reference'].includes(step?.kind)) {
      const audit=audited(step.scan,label);
      if (!audit.valid) continue;
      if (step.kind==='jumper') {
        if (audit.pairs.length!==1) {conflict=label+'应恰好读到一对导通，请确认测试板已移除、跳线可靠。';continue}
        evidence.push({kind:'jumper',pins:step.pins,seen:audit.pairs[0]});
      } else {
        evidence.push({kind:step.kind,pairs:step.pairs,seen:audit.pairs});
      }
    } else stop(label+'的类型未知');
  }
  const bad=audits.find(a=>!a.valid);
  if (bad) return {model,audits,status:'rescan',reason:bad.source+'。'+bad.issues[0].message};
  if (conflict) return {model,audits,status:'conflict',reason:conflict};
  const result=diagnose(model,primary.pairs,evidence);
  const status=result.status;
  const reason=status==='conflict'?'没有一种允许的针表符合所有记录。复查空床、物理位置、参照物或扩大故障范围。':states[status];
  return {model,audits,result,status,reason};
}

export function nextCheck(result,kind) {
  if (!result || result.rows.length<2) return null;
  const step=rankTests(result,kind)[0];
  if (!step?.split) return null;
  return {...step,predictions:predict(result,step.pins)};
}

export function report(design,run) {
  const analysis=validateRun(design,run);
  const {model,result,audits,status,reason}=analysis;
  const nominal=pairsOf(atMeter(model,model.target));
  return {format:'fixture-proof/report-1',status,reason,source:run.origin==='model'?'模型推演':'外部输入，未核实来源',
    scope:'仅限无源直接连通。依据焊盘声明的网名比较，不核实铜箔实际连通或实物功能。针表按原表或指定范围内交换一对。自洽不代表实物验收合格。',
    expectedPhysical:groupsOf(model.target),nominalMeterPairs:nominal,
    contacts:model.pads.map((pad,i)=>({position:i+1,meter:model.nominal[i],...pad})),
    audits,warnings:[...design.board.warnings],
    diagnosis:result&&result.rows.length?{
      total:result.total,remaining:result.rows.length,matching:result.matching,
      possibleMaps:result.rows.map(({swap,agrees,physical})=>({swap,agrees,physical})),
      nextJumper:nextCheck(result,'jumper'),nextDirect:nextCheck(result,'direct')
    }:null,
    run:structuredClone(run)};
}

// Only the input is reusable. Verdicts, suggestions and counts are recomputed.
export function unpackRecord(text) {
  let json;
  try {json=JSON.parse(text.replace(/^\uFEFF/,''))} catch {stop('记录不是有效 JSON')}
  const source=json?.format==='fixture-proof/report-1'?json.run:json;
  if (source?.format!==format) stop('文件不是本工具生成的原始记录或报告');
  return source;
}
