// Optional mechanical impacts. Keep the page silent until an explicit
// gesture. No audio files, microphone, timing input or network requests.
const impacts={
  switch:[[0,14,3600,.21],[19,22,1160,.13]],
  plug:[[0,10,5100,.13],[13,20,2120,.18]],
  clamp:[[0,34,710,.22],[27,22,2750,.17],[48,54,510,.13]],
  open:[[0,24,1540,.19],[34,28,2800,.09]],
  slide:[[0,21,2390,.1],[24,121,1430,.06],[165,22,680,.13]]
};
export function contactSound(){
  let audio=null,enabled=false;
  function hit(which){
    if(!enabled||audio?.state!=='running')return;
    const time=audio.currentTime+.002;
    for(const [offset,ms,hz,volume] of impacts[which]){
      const n=Math.round(audio.sampleRate*ms/1000);
      const sound=audio.createBuffer(1,n,audio.sampleRate);
      const samples=sound.getChannelData(0);
      let band=0,low=0;
      const f=2*Math.sin(Math.PI*Math.min(.15,hz/audio.sampleRate));
      for(let i=0;i<n;i++){
        const t=i/n;
        const noise=Math.random()*2-1;
        low+=f*band;
        band+=f*(noise-low-.52*band);
        const force=Math.min(1,i/14)*Math.exp(-4.9*t)*(1-t);
        samples[i]=volume*(band+noise*.12)*force;
      }
      const src=audio.createBufferSource();
      src.buffer=sound;src.connect(audio.destination);src.start(time+offset/1000);
    }
  }
  function bind(button){
    if(!window.AudioContext){button.hidden=true;return}
    function state(){
      const name=enabled?'关闭操作音':'开启操作音';
      button.title=name;button.setAttribute('aria-label',name);
      button.setAttribute('aria-pressed',String(enabled));
      const waves=enabled?'M15 9Q18 12 15 15 M18 6Q24 12 18 18':'M16 9.5l5 5m-5 0 5-5';
      button.innerHTML=`<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true"><path d="M3 9H7L12 5V19L7 15H3Z ${waves}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    state();
    button.onclick=async()=>{
      try{
        if(!audio)audio=new AudioContext({latencyHint:'interactive'});
        enabled=!enabled;state();
        if(enabled){await audio.resume();hit('switch')}
        else await audio.suspend();
      }catch{enabled=false;button.hidden=true}
    };
  }
  return {hit,bind};
}
