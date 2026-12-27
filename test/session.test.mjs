import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadDesign, startRun, report, unpackRecord, idealRows, withScan } from '../lib/session.mjs';
import { cases, demoRun, wireDemo, retestDemo } from '../lib/cases.mjs';

const ex=path=>fileURLToPath(new URL('../examples/four-point/'+path,import.meta.url));
const paths=[ex('FourPoint.eprj3'),ex('pcb/FourPoint.epcb2')];
const idx=readFileSync(paths[0]), pcb=readFileSync(paths[1]);
const design=await loadDesign(idx,pcb,'FourPoint.epcb2');
const expected={hidden:'ambiguous',bridge:'different',good:'consistent',symmetric:'ambiguous',
  slow:'rescan',unknown:'rescan',conflict:'conflict',open:'ambiguous',retest:'different'};

test('全部演示都从原生输入求解，不能从标题猜结果',()=>{
  for(const name of Object.keys(cases)) {
    const run=demoRun(design,name),out=report(design,run);
    assert.equal(out.status,expected[name]);
    assert.equal(out.source,'模型推演');
    if(out.status==='rescan'||out.status==='conflict')assert.equal(out.diagnosis,null);
  }
  const run=demoRun(design,'bridge');
  run.checks[0].scan=idealRows([1,2,1,4]);
  assert.equal(report(design,run).status,'consistent');
});

test('导出后只读输入再推演，不能信任上次的结论',()=>{
  const out=report(design,demoRun(design,'hidden'));
  out.status='consistent';
  out.diagnosis.matching=99;
  const check=report(design,unpackRecord(JSON.stringify(out)));
  assert.equal(check.status,'ambiguous');
  assert.equal(check.diagnosis.matching,1);
  assert.equal(check.diagnosis.nextJumper.separated,1);
});

test('只差一个换行的旧文件也不能无提示沿用上批数据',async()=>{
  const changed=await loadDesign(idx,Buffer.concat([pcb,Buffer.from('\n')]),'FourPoint.epcb2');
  assert.throws(()=>report(changed,demoRun(design,'good')),/指纹/);
  await assert.rejects(loadDesign(idx,pcb,'Other.epcb2'),/文件名/);
  await assert.rejects(loadDesign(idx,new Uint8Array(),'FourPoint.epcb2'),/非空/);
});

test('改 PCB 网络名后，同一份外部读数得到不同判断',async()=>{
  const rows=pcb.toString('utf8').split('\n');
  for (const i of [2,3]) {
    const line=design.board.pads[i].line-1;
    rows[line]=rows[line].replace(/LOOP_[AB]/,i===2?'LOOP_B':'LOOP_A');
  }
  const next=await loadDesign(idx,Buffer.from(rows.join('\n')),'FourPoint.epcb2');
  const run=demoRun(next,'bridge');
  assert.equal(report(design,demoRun(design,'bridge')).status,'different');
  assert.equal(report(next,run).status,'consistent');
  assert.throws(()=>report(design,run),/指纹/);
});

test('空表、缺项和补测不稳定都不发布判断',()=>{
  const run=startRun(design,{points:design.board.pads});
  assert.equal(report(design,run).status,'rescan');
  const partial=demoRun(design,'bridge');
  partial.checks[0].scan.reverse[0]='-?10';
  assert.equal(report(design,partial).status,'rescan');
  partial.checks[0].scan=idealRows([1,2,1,2]);
  assert.equal(report(design,partial).status,'conflict');
  partial.checks[0].scan=idealRows([1,2,3]);
  assert.throws(()=>report(design,partial),/端点数/);
  delete partial.setup.nominal;
  assert.throws(()=>report(design,partial),/缺少/);
});

test('已确认两根实际尾线可复核，针表恢复成立仍不等于硬件合格',()=>{
  const run=demoRun(design,'hidden');
  run.checks=[{kind:'direct',pin:3,meter:4},{kind:'direct',pin:4,meter:3}];
  const out=report(design,run);
  assert.equal(out.diagnosis.remaining,1);
  assert.deepEqual(out.diagnosis.possibleMaps[0].swap,[3,4]);
  assert.deepEqual(out.diagnosis.possibleMaps[0].physical,[1,2,2,1]);
  assert.match(out.scope,/无源/);
});

test('命令行用绝对路径读取样例，拒绝错别字与重复参数',()=>{
  const main=fileURLToPath(new URL('../cli.mjs',import.meta.url));
  const call=(...args)=>spawnSync(process.execPath,[main,...args],{encoding:'utf8'});
  const template=call('template',...paths,'@42','TP2.1','TP3.1','TP4.1');
  assert.equal(template.status,0,template.stderr);
  assert.equal(unpackRecord(template.stdout).scan.forward[0],'-???');
  assert.match(call('demo','hidden').stdout,/ambiguous/);
  assert.equal(call('demo','unknowwn').status,1);
  assert.equal(call('demo','hidden','--out','a','--out','b').status,1);
  assert.equal(call('inspect',...paths,'--csv','todo').status,1);
});

test('不可独立定位的位置不能用来查尾线或接跳线',()=>{
  for (const step of [{kind:'direct',pin:3,meter:3},{kind:'jumper',pins:[1,3],scan:idealRows([1,2,1,4])}]) {
    const run=demoRun(design,'hidden');
    run.setup.accessible=[1,2];
    assert.equal(report(design,run).status,'ambiguous');
    run.checks.push(step);
    assert.throws(()=>report(design,run),/无法独立定位/);
  }
});

test('有 NET 清单时拦截未声明的网络，无清单时提示无法交叉核实',async()=>{
  const source=pcb.toString('utf8');
  const bad=source.replace('"padNet":"LOOP_A"','"padNet":"GHOST"');
  await assert.rejects(loadDesign(idx,Buffer.from(bad),'FourPoint.epcb2'),/第 42 行.*未声明/);
  const absent=source.split('\n').filter(s=>!s.startsWith('{"type":"NET"')).join('\n');
  const next=await loadDesign(idx,Buffer.from(absent),'FourPoint.epcb2');
  assert.ok(next.board.warnings.some(w=>w.includes('NET 清单')));
  assert.match(report(design,demoRun(design,'good')).scope,/网名/);
});

test('外部 CSV 不得悄悄沿用模型的局部针表假设或上次补测',()=>{
  const scan=idealRows([1,1,3,3]);
  const hidden=demoRun(design,'hidden');
  assert.throws(()=>withScan(hidden,scan),/模型/);
  const own=startRun(design,{points:design.board.pads});
  const result=report(design,withScan(own,scan));
  assert.equal(result.status,'ambiguous');
  assert.equal(result.diagnosis.matching,2);
  assert.equal(own.scan.forward[0],'-???');
  own.checks.push({kind:'direct',pin:3,meter:4});
  assert.throws(()=>withScan(own,scan),/旧补测/);
});

test('扫描尚未通过时，补测条件仍需完整可用',()=>{
  for(const [extra,problem] of [
    [{kind:'reference',scan:demoRun(design,'unknown').scan},/参考件实物接法/],
    [{kind:'direct',pin:0,meter:4},/实物针号/],
    [{kind:'jumper',pins:[1,1],scan:demoRun(design,'unknown').scan},/不能重号/]
  ]){
    const run=demoRun(design,'unknown');
    run.checks.push(extra);
    assert.throws(()=>report(design,run),problem);
  }
  const known=demoRun(design,'hidden');
  known.checks.push({kind:'reference',pairs:[],scan:idealRows([1,2,3,4])});
  assert.equal(report(design,known).status,'ambiguous');
});

test('只改测试机接线，原样保留错误的电路板并生成全新读数',()=>{
  const first=report(design,demoRun(design,'bridge'));
  const next=report(design,demoRun(design,'retest'));
  const prior=first.diagnosis.possibleMaps[0],recheck=next.diagnosis.possibleMaps[0];
  assert.deepEqual(prior.swap,[3,4]);
  assert.equal(recheck.swap,null);
  assert.deepEqual(recheck.physical,prior.physical);
  assert.deepEqual(first.audits[0].pairs,[[1,3],[2,4]]);
  assert.deepEqual(next.audits[0].pairs,[[1,4],[2,3]]);
  assert.equal(next.status,'different');
  assert.equal(next.audits.length,1);
  assert.deepEqual(next.run.setup.uncertain,[]);
  assert.deepEqual(next.run.checks,[]);
  assert.deepEqual(next.run.binding,first.run.binding);
  assert.equal(next.run.origin,'model');
});

// The first two connections are known. A jumper across the top or across
// the bottom is unchanged by the swap. All four other pairs distinguish it.
test('手接跳线的六种选点都走完整扫描，十二个拖动方向与复测互相核对',()=>{
  const expectedReads={'12':[1,2],'13':[1,4],'14':[1,3],'23':[2,4],'24':[2,3],'34':[3,4]};
  for(const [id,meters] of Object.entries(expectedReads)){
    const ends=id.split('').map(Number);
    for(const pins of [ends,[...ends].reverse()]){
      const saved=[...pins], run=wireDemo(design,pins), out=report(design,run);
      assert.deepEqual(pins,saved);
      assert.deepEqual(run.checks[0].pins,ends);
      assert.deepEqual(out.audits[1].pairs,[meters]);
      assert.equal(out.source,'模型推演');
      assert.deepEqual(out.audits[0].pairs,[[1,3],[2,4]]);
      assert.equal(out.diagnosis.remaining,id==='12'||id==='34'?2:1);
      if(out.diagnosis.remaining===2){
        assert.equal(out.status,'ambiguous');
        assert.throws(()=>retestDemo(design,pins),/未确定/);
      }else{
        assert.equal(out.status,'different');
        const after=report(design,retestDemo(design,pins));
        assert.deepEqual(after.audits[0].pairs,[[1,4],[2,3]]);
        assert.equal(after.run.checks.length,0);
        assert.equal(after.status,'different');
        assert.deepEqual(after.diagnosis.possibleMaps[0].physical,out.diagnosis.possibleMaps[0].physical);
      }
    }
  }
});
test('手接演示拒绝悬空、同针、接到不存在的端点',()=>{
  for(const pins of [undefined,[],[1],[1,1],[2,5],[0,3],[1,2,3],['1',2]])
    assert.throws(()=>wireDemo(design,pins));
  assert.deepEqual(wireDemo(design,[3,1]),demoRun(design,'bridge'));
  assert.deepEqual(wireDemo(design,[4,3]),demoRun(design,'symmetric'));
});
