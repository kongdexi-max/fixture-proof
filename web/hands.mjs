import * as THREE from 'three';
import {reduce} from './common.mjs';

export const unit=t=>Math.min(1,Math.max(0,t));
export function ease(t,a=0,b=1){
  const x=unit((t-a)/(b-a));
  return x*x*(3-2*x);
}

// Keep the current renderer when moving from the switches to the clamp.
// Only the interaction bindings change. The film and the scanner share no
// live state with this surface.
export function surface(object,practice,make,flat,controls){
  if(practice.device?.make!==make){
    release(practice);
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    object.append(canvas);
    let view=null;
    try {
      if(canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'}))view=make(THREE,canvas);
    } catch {view=null}
    practice.device={make,canvas,view,yaw:0,pitch:0};
  }
  const device=practice.device;
  const {canvas}=device;
  const fallback=document.createElement('div'), layer=document.createElement('div');
  fallback.className='flat';layer.className='handles';
  object.replaceChildren(canvas,fallback,layer);
  let current,gesture=null,alive=true,frame=0;
  const handles=new Map();
  const events=new AbortController();
  const listen=(el,name,fn)=>el.addEventListener(name,fn,{signal:events.signal});
  const clamped=(v,limit)=>Math.max(-limit,Math.min(limit,v));
  function at(id,kind){
    if(device.view)return device.view.project(id,kind);
    const target=fallback.querySelector(`[data-at="${kind}${id}"]`);
    if(!target)return null;
    const r=target.getBoundingClientRect(),parent=object.getBoundingClientRect();
    return {x:r.left+r.width/2-parent.left,y:r.top+r.height/2-parent.top};
  }
  function redraw(next=current){
    if(!alive||!next)return;
    current=next;
    canvas.hidden=!device.view;
    fallback.hidden=!!device.view;
    if(device.view)device.view.render({...next,yaw:(next.yaw||0)+device.yaw,pitch:(next.pitch||0)+device.pitch});
    else fallback.innerHTML=flat(next);
    for(const button of handles.values()){
      const point=at(+button.dataset.n,button.dataset.kind);
      if(!point)continue;
      button.style.left=point.x+'px';button.style.top=point.y+'px';
    }
    controls.align?.(at);
  }
  function stop(){cancelAnimationFrame(frame);frame=0}
  function animate(ms,sample,done){
    stop();
    const start=performance.now();
    function next(now){
      if(!alive)return;
      const t=reduce()||!ms?1:unit((now-start)/ms);
      redraw(sample(t));
      if(t<1)frame=requestAnimationFrame(next);
      else{frame=0;done?.()}
    }
    next(start);
  }
  function handle(kind,id,name){
    const key=kind+id;
    const btn=document.createElement('button');
    btn.type='button';btn.className='handle';
    btn.setAttribute('aria-label',name);
    Object.assign(btn.dataset,{touch:key,n:id,kind});
    // Screen readers and keyboards synthesize a click without pointerup.
    btn.onclick=e=>{if(e.detail===0&&!btn.disabled&&!controls.busy?.())controls.tap(key)};
    handles.set(key,btn);layer.append(btn);
    return btn;
  }
  function point(e){
    const {left,top}=object.getBoundingClientRect();
    return {x:e.clientX-left,y:e.clientY-top};
  }
  function down(e){
    if(!e.isPrimary||e.button!==0||gesture||controls.busy?.())return;
    const p=point(e);
    const handle=e.target.closest('[data-touch]');
    if(handle?.disabled)return;
    const zone=handle?.dataset.touch||'';
    const key=(zone&&zone!=='board0'?zone:controls.hit?.(p,device.view))||zone;
    gesture={...p,id:e.pointerId,key,yaw:device.yaw,pitch:device.pitch,mode:'',origin:current};
    object.setPointerCapture(e.pointerId);
    if(key)handles.get(key)?.classList.add('held');
    controls.contact?.(gesture);
  }
  function move(e){
    const g=gesture;
    if(!g||g.id!==e.pointerId)return;
    const p=point(e),dx=p.x-g.x,dy=p.y-g.y;
    if(!g.mode&&Math.hypot(dx,dy)>7){
      controls.relax?.(g);
      g.mode=controls.mode?.(g.key,dx,dy)||'orbit';
      object.dataset.drag=g.mode;
    }
    if(g.mode==='orbit'){
      if(!device.view)return;
      device.yaw=clamped(g.yaw+dx*.004,.43);
      device.pitch=clamped(g.pitch+dy*.003,.25);
      redraw();
    } else if(g.mode)controls.move(g,p,dx,dy);
  }
  function finish(e,abort){
    const g=gesture;
    if(!g||e&&e.pointerId!==g.id)return;
    if(!abort)move(e);
    gesture=null;delete object.dataset.drag;
    handles.get(g.key)?.classList.remove('held');
    if(object.hasPointerCapture(g.id))object.releasePointerCapture(g.id);
    controls.release?.(g,abort);
    if(g.mode==='orbit'){
      if(abort){device.yaw=g.yaw;device.pitch=g.pitch;redraw()}
    } else if(g.mode)controls.end(g,e?point(e):null,abort);
    else if(!abort&&g.key)controls.tap(g.key);
  }
  listen(object,'pointerdown',down);
  listen(object,'pointermove',move);
  listen(object,'pointerup',e=>finish(e,false));
  for(const name of ['pointercancel','lostpointercapture'])listen(object,name,e=>finish(e,true));
  listen(window,'blur',()=>finish(null,true));
  listen(window,'keydown',e=>{if(e.key==='Escape'){
    if(gesture)finish(null,true);else controls.escape?.();
  }});
  listen(canvas,'webglcontextlost',()=>{
    finish(null,true);
    device.view?.destroy();device.view=null;
    redraw();
  });
  const observer=new ResizeObserver(()=>redraw());
  observer.observe(object);
  function destroy(){
    alive=false;stop();observer.disconnect();events.abort();
    if(gesture&&object.hasPointerCapture(gesture.id))object.releasePointerCapture(gesture.id);
  }
  return {animate,stop,redraw,handle,at,layer,handles,destroy,get state(){return current},get view(){return device.view}};
}

export function release(practice){
  practice.device?.view?.destroy();
  practice.device=null;
}
