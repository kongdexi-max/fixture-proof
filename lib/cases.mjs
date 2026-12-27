import { startRun, idealRows, validateRun } from './session.mjs';
import { atMeter } from './proof.mjs';
import { simulateScan } from './scan.mjs';

export const cases = {
  hidden:'两次接反，仪表仍看到两条直线',
  bridge:'撤下板接一根独立跳线，拆穿接反',
  retest:'只改测试机接线，复测同一块坏板',
  good:'独立跳线符合预测，板端关系相符',
  symmetric:'对调桥两端，仍然无从区分',
  slow:'四个独立触点，扫描过快却出现三对低电平',
  unknown:'一个未知读数，暂停判断',
  conflict:'空床出现导通，当前针表假设失效',
  open:'四点全都允许互换，补一次未必够'
};
export function demoRun(design,name) {
  if (!Object.hasOwn(cases,name)) throw Error('未知案例');
  if(name==='retest')return correctedScan(design);
  const points=['TP1.1','TP2.1','TP3.1','TP4.1'];
  const run=startRun(design,{points,uncertain:name==='open'?[1,2,3,4]:[3,4]},'model');
  run.scan=idealRows([1,2,1,2]);
  if (name==='slow') {
    const {forward,reverse}=simulateScan({groups:[[1],[2],[3],[4]]});
    run.scan={forward,reverse};
  }
  if (name==='unknown') run.scan.reverse[0]='-1?1';
  if (name==='conflict') run.checks.push({kind:'empty',scan:idealRows([1,1,3,4])});
  if (name==='symmetric'||name==='open') run.checks.push({kind:'jumper',pins:[3,4],scan:idealRows([1,2,3,3])});
  if (['bridge','good'].includes(name))
    run.checks.push({kind:'jumper',pins:[1,3],scan:idealRows(name==='good'?[1,2,1,4]:[1,2,3,1])});
  return run;
}

// Keep the physical board identified by the independent jumper. Restore only
// the fixture's nominal connections, then calculate both scans from scratch.
// This is a counterfactual model. No prior scan or jumper is copied to it.
function correctedScan(design){
  const before=validateRun(design,demoRun(design,'bridge'));
  if (before.result?.rows.length!==1) throw Error('未确定唯一的样板接法，无法复测');
  const {physical}=before.result.rows[0];
  const after=startRun(design,{points:before.model.pads.map(({ref,pin,line})=>({ref,pin,line})),
    nominal:before.model.nominal,uncertain:[]},'model');
  after.scan=idealRows(atMeter(before.model,physical));
  return after;
}
