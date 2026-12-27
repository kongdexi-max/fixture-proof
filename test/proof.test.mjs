import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readBoard } from '../lib/eda.mjs';
import { fixture, atMeter, pairsOf, groupsOf, diagnose, rankTests, predict } from '../lib/proof.mjs';

const load=path=>readFileSync(new URL('../examples/four-point/'+path,import.meta.url),'utf8');
const board=readBoard(load('pcb/FourPoint.epcb2'),{projectText:load('FourPoint.eprj3'),pcbName:'FourPoint.epcb2'});
const points=['TP1.1','TP2.1','TP3.1','TP4.1'];
const base=fixture(board,{points,uncertain:[3,4]});
const straight=[[1,3],[2,4]],cross=[[1,4],[2,3]];
const observed=diagnose(base,straight);

test('原生四点板给出同列两对，交换仪器和板子的下排后读数完全相同',()=>{
  assert.deepEqual(base.target,[1,2,1,2]);
  assert.deepEqual(pairsOf(atMeter(base,[1,2,2,1],[3,4])),straight);
  assert.deepEqual(pairsOf(atMeter(base,[1,2,2,1])),cross);
  assert.equal(observed.status,'ambiguous');
  assert.equal(observed.rows.length,2);
  assert.deepEqual(observed.rows.map(r=>pairsOf(r.physical)),[straight,cross]);
});

test('重复查空床、对称参考卡、跨错线两头的跳线都不能破局',()=>{
  const remaining=diagnose(base,straight,[
    {kind:'empty',seen:[]},{kind:'reference',pairs:[[3,4]],seen:[[4,3]]},
    {kind:'jumper',pins:[4,3],seen:[3,4]}]);
  assert.equal(remaining.status,'ambiguous');
  assert.deepEqual(predict(remaining,[3,4]),[{reading:[3,4],count:2,matching:1}]);
  const steps=rankTests(remaining);
  assert.deepEqual(steps[0].pins,[1,3]);
  assert.equal(steps[0].separated,1);
  assert.equal(steps.at(-1).split,0);
  assert.ok(Math.abs(steps[0].spanMm-8.89)<1e-5);
});

test('换独立好板或先直查可达的尾线，能给出同一个结论',()=>{
  const checks=[{kind:'jumper',pins:[1,3],seen:[4,1]},
    {kind:'reference',pairs:straight,seen:cross},{kind:'direct',pin:3,meter:4}];
  for(const check of checks) {
    const r=diagnose(base,straight,[check]);
    assert.equal(r.status,'different');
    assert.deepEqual(r.rows[0].swap,[3,4]);
    assert.deepEqual(pairsOf(r.rows[0].physical),cross);
  }
  const normal=diagnose(base,straight,[{kind:'direct',pin:3,meter:3}]);
  assert.equal(normal.status,'consistent');
  assert.deepEqual(rankTests(observed,'direct')[0].pins,[3]);
});

test('空床异常、超出范围和相互矛盾时不指向坏板',()=>{
  for(const steps of [[{kind:'empty',seen:[[1,2]]}],
    [{kind:'direct',pin:2,meter:4}],
    [{kind:'direct',pin:4,meter:3},{kind:'direct',pin:3,meter:3}]]) {
    const result=diagnose(base,straight,steps);
    assert.equal(result.status,'conflict');
    assert.equal(result.rows.length,0);
    assert.deepEqual(rankTests(result),[]);
  }
  assert.throws(()=>diagnose(base,[[1,2],[2,3]]),/传递/);
  assert.throws(()=>diagnose(base,[[1,2],[2,1]]),/重复/);
  assert.throws(()=>diagnose(base,[[1,1]]),/重号/);
});

test('两针无法靠短接自身识别换位，直查仍可区分',()=>{
  const m=fixture(board,{points:points.slice(0,2)});
  const r=diagnose(m,[]);
  assert.equal(r.classes.length,1);
  assert.equal(r.rows.length,2);
  assert.equal(rankTests(r)[0].split,0);
  assert.equal(rankTests(r,'direct')[0].split,1);
});

test('完整针表可错排，端点顺序与仪表号分开',()=>{
  const m=fixture(board,{points,nominal:[4,1,2,3],uncertain:[3,4]});
  const transformed=atMeter(m,m.target);
  assert.deepEqual(pairsOf(transformed),[[1,3],[2,4]]);
  const r=diagnose(m,pairsOf(transformed),[{kind:'jumper',pins:[1,3],seen:[2,4]}]);
  assert.equal(r.status,'consistent');
  assert.deepEqual(r.rows[0].map,[4,1,2,3]);
});

test('不能借不可独立定位的点补测，已记录的历史证据仍保留',()=>{
  const m=fixture(board,{points,accessible:[3,4],uncertain:[3,4]});
  const r=diagnose(m,straight);
  assert.equal(rankTests(r).length,1);
  assert.equal(rankTests(r)[0].split,0);
  assert.throws(()=>predict(r,[1,3]),/无法独立/);
});

test('未绑定、空网络、行号错误或反复选择同一焊盘时拒绝验收',()=>{
  assert.throws(()=>fixture({...board,bound:false},{points}),/匹配/);
  assert.throws(()=>fixture(board,{points,nominal:[1,2,2,4]}),/重号/);
  assert.throws(()=>fixture(board,{points,uncertain:[-1,2]}),/整数/);
  assert.throws(()=>fixture(board,{points:[points[0],points[0]]}),/重复/);
  const p=board.pads[0];
  const two={...board,pads:[...board.pads,{...p,line:1000}]};
  assert.throws(()=>fixture(two,{points}),/原始行号/);
  assert.equal(fixture(two,{points:[p,points[1]]}).n,2);
  assert.throws(()=>fixture(two,{points:[{...p,line:1001},points[1]]}),/找不到/);
  assert.throws(()=>fixture({...board,pads:[{...p,net:''},...board.pads.slice(1)]},{points}),/未分配/);
});

test('全部 15 个四点连通分组，逐对穷举校验补测排名和更新',()=>{
  const m=fixture(board,{points});
  const partitions=new Map();
  for(let i=0;i<256;i++) {
    const names=points.map((_,j)=>(i>>(j*2))&3);
    const pairs=[];
    for(let a=1;a<=4;a++) for(let b=a+1;b<=4;b++)
      if(names[a-1]===names[b-1]) pairs.push([a,b]);
    partitions.set(JSON.stringify(pairs),pairs);
  }
  assert.equal(partitions.size,15);
  for(const pairs of partitions.values()) {
    const result=diagnose(m,pairs);
    assert.equal(result.rows.length,7);
    for(const plan of [...rankTests(result),...rankTests(result,'direct')]) {
      const key=row=>plan.pins.map(pin=>row.map[pin-1]).sort().join('.');
      let split=0, separated=0;
      const options=predict(result,plan.pins);
      for(const [i,row] of result.rows.entries()) {
        for(const other of result.rows.slice(i+1)) if(key(row)!==key(other)) {
          split++;
          if(row.agrees!==other.agrees)separated++;
        }
        assert.ok(options.some(o=>o.reading.join('.')===key(row)));
      }
      assert.deepEqual([plan.split,plan.separated],[split,separated]);
      assert.equal(plan.worst,Math.max(...options.map(o=>o.count)));
      for(const o of options) {
        const e=plan.kind==='direct'?{kind:'direct',pin:plan.pins[0],meter:o.reading[0]}:
          {kind:'jumper',pins:plan.pins,seen:o.reading};
        const next=diagnose(m,pairs,[e]);
        assert.equal(next.matching,o.matching);
        assert.equal(next.rows.length,o.count);
      }
    }
  }
});
test('64 个端点，保留 2017 种针表，枚举 2016 种单线选择',()=>{
  const pads=Array.from({length:64},(_,i)=>({ref:'J',pin:String(i+1),net:'N'+(i>>1),line:i+1,x:i,y:0}));
  const m=fixture({pads,bound:true},{points:pads});
  const result=diagnose(m,pairsOf(m.target));
  assert.equal(result.total,2017);
  assert.equal(result.matching,33);
  assert.equal(groupsOf(result.observed).length,32);
  assert.equal(rankTests(result).length,2016);
});
