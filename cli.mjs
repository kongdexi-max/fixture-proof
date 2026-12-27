#!/usr/bin/env node
import { readFile, writeFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDesign, startRun, withScan, report, unpackRecord } from './lib/session.mjs';
import { cases, demoRun } from './lib/cases.mjs';
import { parseScanCsv, auditScan } from './lib/scan.mjs';

const usage = [
  '先验夹具 · 只读工程，离线核对',
  'node cli.mjs demo <案例名> [--out 文件.json]',
  'node cli.mjs inspect 工程.eprj3 板.epcb2 [--out 文件.json]',
  'node cli.mjs template 工程.eprj3 板.epcb2 端点1 端点2 ... [--out 空表.json]',
  'node cli.mjs audit 工程.eprj3 板.epcb2 记录.json [--csv 替换带板读数.csv] [--out 报告.json]',
  'node cli.mjs scan 读数.csv [--out 结果.json]',
  '案例', ...Object.entries(cases).map(([name,desc])=>'  '+name+'  '+desc)
].join('\n');

async function bytes(path,maxMB=48) {
  const entry=await stat(path);
  if(!entry.isFile() || entry.size>maxMB*1024*1024) throw Error('请选不超过 '+maxMB+' MiB 的普通文件');
  return readFile(path);
}
const text=async path=>new TextDecoder('utf-8',{fatal:true}).decode(await bytes(path,8));
async function load(project,pcb) {
  return loadDesign(await bytes(project),await bytes(pcb),basename(pcb));
}
async function emit(json,out) {
  const content=JSON.stringify(json,null,2)+'\n';
  if (out) {
    await writeFile(out,content,{flag:'wx'});
    console.log('已写入 '+out);
  } else process.stdout.write(content);
}
function argsOf(input) {
  const args=[],options={};
  for (let i=0;i<input.length;i++) {
    const word=input[i];
    if (!word.startsWith('--')) {args.push(word);continue}
    if (!['--out','--csv'].includes(word) || options[word] || !input[i+1] || input[i+1].startsWith('--'))
      throw Error('无效参数 '+word);
    options[word]=input[++i];
  }
  if (options['--csv'] && args[0]!=='audit') throw Error('--csv 只用于 audit');
  return {args,out:options['--out'],csv:options['--csv']};
}
async function main() {
  const input=process.argv.slice(2);
  if (!input.length || input[0]==='--help') {console.log(usage);return}
  const {args,out,csv}=argsOf(input);
  const [cmd,a,b,c]=args;
  if(cmd==='scan' && args.length===2) {
    const scan=parseScanCsv(await text(a));
    const audit=auditScan(scan);
    await emit({...audit,scan},out);
    if(!audit.valid)process.exitCode=2;
    return;
  }
  if(cmd==='demo' && args.length===2) {
    const sample=file=>fileURLToPath(new URL('./examples/four-point/'+file,import.meta.url));
    const design=await load(sample('FourPoint.eprj3'),sample('pcb/FourPoint.epcb2'));
    const output=report(design,demoRun(design,a));
    if(out) await emit(output,out);
    else {
      console.log(cases[a]+'\n'+output.source+' · '+output.status+' · '+output.reason);
      const d=output.diagnosis;
      if(d) {
        console.log('剩余针表 '+d.remaining+' 种，与设计相符 '+d.matching+' 种。');
        const jump=d.nextJumper;
        if(jump) console.log('移除板后独立测量，只接 '+jump.pins.join('–')+'。可能读到 '+
          jump.predictions.map(p=>p.reading.join('–')).join(' 或 ')+'。');
      }
    }
    return;
  }
  if(cmd==='inspect' && args.length===3) {
    const {binding,board}=await load(a,b);
    await emit({binding,warnings:board.warnings,pads:board.pads},out);
    return;
  }
  if(cmd==='template' && args.length>=5) {
    const design=await load(a,b);
    const points=args.slice(3).map(token=>{
      const match=/^@([1-9][0-9]*)$/.exec(token);
      if(!match) return token;
      const pad=design.board.pads.find(p=>p.line===Number(match[1]));
      if(!pad) throw Error('找不到焊盘行 '+token);
      return pad;
    });
    await emit(startRun(design,{points}),out);
    return;
  }
  if(cmd==='audit' && args.length===4) {
    const design=await load(a,b);
    let run=unpackRecord(await text(c));
    if(csv) run=withScan(run,parseScanCsv(await text(csv)));
    const result=report(design,run);
    await emit(result,out);
    if(result.status!=='consistent')process.exitCode=2;
    return;
  }
  throw Error(usage);
}
main().catch(e=>{
  console.error('未完成核对。'+(e.code==='EEXIST'?'输出文件已存在，请另选文件名。':e.message));
  process.exitCode=1;
});
