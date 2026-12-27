// SPDX-License-Identifier: MIT
// World +Y is up. Endpoint IDs run across the switches, then across the lamps.
export function createStation(THREE, canvas) {
  const T = THREE
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'})
  renderer.setClearColor(0,0)
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(20,1,1,60)
  const X=1.22, KEY=-1.02, LAMP=1.01, CZ=-1.17, BW=5.02, BD=4.04
  const W=7.51, D=8.26, R=.53, floor=-1.14
  const levels = {value:new T.Vector4()}, materials = new Map(), geometries = new Set()
  const hits=[], lamps=[], centers=[], rockers=[], arms=[], pins=[], coils=[], textures=[]
  const motion={value:new T.Vector4()}, gripShadow={value:new T.Vector3()}, PCBHeight=.126
  const tau = Math.PI*2
  const vertexShader = `
    varying vec3 p,n,local;
    varying vec2 coord;
    void main(){
      p = (modelMatrix*vec4(position,1.)).xyz;
      local = position;
      n = mat3(modelMatrix)*normal;
      coord = uv;
      gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
    }`
  const header = `
    varying vec3 p,n,local;
    varying vec2 coord;
    uniform vec4 levels,motion;
    uniform vec3 gripShadow;
    uniform vec3 ink;
    uniform float gloss,metal,side;
    float sq(float a){return a*a;}
    float sd(vec2 q,vec2 b,float r) {
      vec2 d=abs(q)-b+r;
      return min(max(d.x,d.y),0.)+length(max(d,vec2(0.)))-r;
    }
    float bell(float d,float s){return exp(-sq(max(0.,d)/s));}
    float lamp(){return side<0.?levels.x:levels.y;}
    const vec3 hot = vec3(1.,.34,.042);
    // Long softboxes and a narrow strip reflected in polished edges.
    vec3 studio(vec3 v,float blur){
      float b=.012+blur*.20;
      vec3 c=mix(vec3(.085,.073,.062),vec3(.48,.50,.55),smoothstep(-.16-b,.2+b,v.y));
      c+=vec3(.29,.25,.21)*(1.-smoothstep(-.78,-.38,v.y));
      c+=vec3(3.2,3.02,2.8)*smoothstep(.31-b,.31+b,-v.x)*smoothstep(.14-b,.14+b,v.y)
         *(1.-smoothstep(.38-b,.38+b,abs(v.z+.37)));
      c+=vec3(1.8,1.93,2.1)*smoothstep(.18-b,.18+b,v.x)
         *(1.-smoothstep(.16-b,.16+b,abs(v.z+.24)))*smoothstep(-.55,.08,v.y);
      c+=vec3(.92,.84,.72)*smoothstep(.30-b,.30+b,v.z)*smoothstep(.35-b,.35+b,v.y);
      c+=vec3(.62,.63,.64)*bell(abs(v.x-.44),.092+blur*.189)*bell(v.y+.23,.38);
      return c;
    }
    void main(){
      vec3 N=normalize(n),V=normalize(cameraPosition-p);
      vec3 refl=reflect(-V,N);
      float nv=max(dot(N,V),0.);
      float edge=pow(1.-nv,4.);
      float key=max(0.,dot(N,normalize(vec3(-.55,1.,-.63))));
      float fill=max(0.,dot(N,normalize(vec3(.85,.45,.3))));
      float diffuse=.326+.128*N.y+.545*key+.109*fill;
      vec3 env=studio(refl,1.-gloss);
      vec3 outC=ink*diffuse*(1.-.88*metal)
          +env*mix(vec3(.035+.24*edge)*gloss,mix(ink,vec3(.97),edge),metal);

  `
  const footer = `
      gl_FragColor=vec4(outC,1.);
      #include <colorspace_fragment>
    }`
  function mat(hex,gloss=.3,metal=0,extra='',side=0){
    const id=[hex,gloss,metal,extra,side].join('/')
    if(!materials.has(id))materials.set(id,new T.ShaderMaterial({
      vertexShader,fragmentShader:header+extra+footer,
      uniforms:{levels,motion,gripShadow,ink:{value:new T.Color(hex)},gloss:{value:gloss},metal:{value:metal},side:{value:side}}
    }))
    return materials.get(id)
  }
  function place(parent,obj,x,y,z){
    obj.position.set(x,y,z)
    parent.add(obj)
    return obj
  }
  function part(parent,geo,material,x=0,y=0,z=0,hit=0){
    geometries.add(geo)
    const m=place(parent,new T.Mesh(geo,material),x,y,z)
    if(hit){m.userData.id=hit;hits.push(m)}

    return m
  }
  const silver=mat(0xc9c7c1,.78,.84), steel=mat(0x797972,.86,.95)
  const gold=mat(0xfabf5f,.84,.88), gasket=mat(0x282728,.19), dark=mat(0x131416,.12)
  // Revolve a continuous profile around a rounded rectangle.
  function casework(w,d,r,h,b){
    const rows=[], pos=[], norm=[], indices=[], steps=Math.min(w,d)<.32?4:10
    for(let top=0;top<2;top++){
      const fillets=Math.min(w,d)<.32?3:6
      for(let i=0;i<=fillets;i++){
        const a=(i/fillets+top-1)*Math.PI/2
        rows.push([r-b+b*Math.cos(a),(h/2-b)*(top?1:-1)+b*Math.sin(a),Math.cos(a),Math.sin(a)])
      }
    }
    const count=(steps+1)*4
    for(const [radius,y,nx,ny] of rows){
      for(let c=0;c<4;c++){
        const x0=(c===0||c===3?1:-1)*(w/2-r),z0=(c<2?1:-1)*(d/2-r)
        for(let i=0;i<=steps;i++){
          const a=(c+i/steps)*Math.PI/2, x=Math.cos(a),z=Math.sin(a)
          pos.push(x0+radius*x,y,z0+radius*z)
          norm.push(x*nx,ny,z*nx)
        }
      }
    }
    for(let j=0;j<rows.length-1;j++)for(let i=0;i<count;i++){
      const a=j*count+i,b=j*count+(i+1)%count
      indices.push(a,a+count,b,b,a+count,b+count)
    }
    const last=(rows.length-1)*count
    for(let i=1;i<count-1;i++)indices.push(0,i,i+1,last,last+i+1,last+i)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
    g.setIndex(indices)
    return g
  }
  function slab(parent,x,y,z,w,d,r,h,b,m,id){
    return part(parent,casework(w,d,r,h,b),m,x,y,z,id)
  }
  function lathe(parent,x,z,profile,m,id,segments=40){
    return part(parent,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments),m,x,0,z,id)
  }
  function puck(parent,x,z,r,bottom,top,m,id,b=.016){
    return lathe(parent,x,z,[[r-b,bottom],[r,bottom+b],[r,top-b],[r-b*.3,top-b*.2],[r-b,top],[0,top]],m,id)
  }
  const chassis=place(scene,new T.Group(),0,0,0)
  const shadow=new T.ShaderMaterial({
    vertexShader,transparent:true,depthWrite:false,
    fragmentShader:`
      varying vec3 p;
      float sd(vec2 q) {
        vec2 d=abs(q)-vec2(3.225,3.6);
        return max(length(max(d,vec2(0.)))-.53,0.);
      }
      void main(){
        float d=sd(p.xz), e=sd(p.xz-vec2(.159,.214));
        float s=.238*exp(-d*d/.013)+.171*exp(-e*e/.219)+.091*exp(-e*e/.97);
        gl_FragColor=vec4(.246,.206,.166,s);
      }`
  })
  materials.set('shadow',shadow)
  part(chassis,new T.PlaneGeometry(13,13),shadow,0,floor,0).rotation.x=-Math.PI/2
  const ivory=mat(0xfaf9f4,.42), ceramic=mat(0xf8f7f3,.39,0,`
    vec2 a=vec2(abs(p.x),p.z+1.17);
    float bed=sd(vec2(p.x,a.y),vec2(2.883,2.315),.294);
    float ram=length(vec2(a.x-3.031,a.y))-.392;
    float panel=sd(p.xz-vec2(0.,2.62),vec2(3.52,1.37),.31);
    float d=min(bed,min(ram,panel));
    outC*=1.-.4*bell(d,.076)-.174*bell(d,.233);
    outC*=.964-.078*(p.x*.18+p.z*.145);
    outC+=.047*bell(sd(p.xz,vec2(3.755,4.13),.53)+.17,.083);
    outC*=1.-.16*smoothstep(.0,.65,-p.y);
  `)
  const inner=mat(0xe7e5dc,.56,.12,`
    vec2 a=vec2(abs(p.x),abs(p.z+1.17));
    float post=length(a-vec2(2.678,1.622))-.227;
    float peg=length(a-vec2(2.15,1.66))-.146;
    float probe=length(a-vec2(1.22,.775))-.216;
    float d=min(post,min(peg,probe));
    float b=sd(p.xz-motion.xy,vec2(2.51,2.02),.18);
    outC*=1.-.41*bell(d,.064)-.18*bell(d,.208);
    outC*=1.-(.095+.29*(1.-motion.z))*bell(b,.42+.58*motion.z);
    outC*=1.-.14*bell(sd(p.xz+vec2(0.,1.17),vec2(2.85,2.27),.3)+.12,.067);
  `)
  // Layered cast chassis with a clean seam, a gasket and an inset probe bed.
  slab(chassis,0,-.954,0,W-.50,D-.49,R-.13,.352,.109,gasket)
  slab(chassis,0,-.708,0,W-.067,D-.067,R,.602,.153,mat(0xd5d3cc,.49,.26))
  slab(chassis,0,-.508,0,W-.164,D-.164,R-.06,.153,.048,steel)
  slab(chassis,0,-.263,0,W,D,R,.526,.157,ceramic)
  slab(chassis,0,.031,CZ,5.83,4.67,.339,.107,.045,steel)
  slab(chassis,0,.1,CZ,5.75,4.596,.304,.116,.049,inner)

  function screw(parent,x,y,z,r=.103){
    puck(parent,x,z,r,y-.015,y+.022,steel,0,.011)
    puck(parent,x,z,r*.859,y+.012,y+.038,silver,0,.009)
    part(parent,new T.CylinderGeometry(.381*r,.381*r,.009,6),gasket,x,y+.038,z)
  }
  const crown=mat(0xffc963,.75,.86), alloy=mat(0xa9a79d,.64,.65)
  const chromed=mat(0xd7d5cd,.93,.95)
  class Spring extends T.Curve {
    getPoint(t,v=new T.Vector3()){
      const a=tau*4.75*t
      return v.set(.119*Math.cos(a),.339*t,.119*Math.sin(a))
    }
  }
  const spring=new T.TubeGeometry(new Spring(),94,.021,7)
  for(const side of [-1,1]){
    screw(chassis,side*3.295,0,-3.691)
    for(const end of [-1,1]){
      // The locating shoulders remain outside the circuit board's edges.
      const px=side*2.678,pz=CZ+end*1.622
      puck(chassis,px,pz,.228,.149,.22,gasket)
      puck(chassis,px,pz,.208,.207,.28,silver)
      lathe(chassis,px,pz,[[.161,.26],[.161,1.032],[.153,1.091],[.093,1.179],[.061,1.194],[0,1.194]],chromed)
      puck(chassis,px,pz,.1615,.487,.548,steel,0,.007)
      const sx=side*2.15,sz=CZ+end*1.66
      puck(chassis,sx,sz,.146,.15,.582,steel)
      puck(chassis,sx,sz,.142,.567,.65,gasket)
      const x=side*X,z=CZ+end*.775
      puck(chassis,x,z,.216,.136,.233,steel)
      puck(chassis,x,z,.183,.218,.302,gold)
      puck(chassis,x,z,.094,.296,.624,alloy)
      coils.push(part(chassis,spring,crown,x,.299,z))
      const pin=place(chassis,new T.Group(),x,0,z)
      pins.push(pin)
      lathe(pin,0,0,[[.087,.471],[.087,.619],[.148,.631],[.148,.676],[.117,.704],[.088,.704],
        [.088,.808],[.134,.819],[.134,.858],[.097,.901],[.048,.92],[0,.92]],crown)
    }
    // Two opposed swing clamps. Their feet rotate over reserved blank areas
    // first, then descend in a straight line to press the PCB onto the stops.
    const x=side*3.031
    puck(chassis,x,CZ,.426,-.005,.137,gasket)
    puck(chassis,x,CZ,.402,.127,.238,silver)
    puck(chassis,x,CZ,.36,.222,.688,alloy)
    puck(chassis,x,CZ,.367,.426,.457,steel,0,.009)
    puck(chassis,x,CZ,.35,.684,.751,gasket)
    puck(chassis,x,CZ,.301,.74,.796,chromed)
    const shaft=puck(chassis,x,CZ,.189,.755,1.772,chromed)
    const arm=place(chassis,new T.Group(),x,0,CZ)
    arms.push({side,arm,shaft})
    puck(arm,0,0,.271,.126,.471,steel)
    slab(arm,.38,.326,0,1.408,.596,.268,.326,.103,ivory)
    slab(arm,.392,.203,0,1.338,.518,.239,.109,.049,alloy)
    puck(arm,0,0,.202,.46,.535,steel)
    puck(arm,0,0,.162,.517,.568,chromed)
    part(arm,new T.CylinderGeometry(.073,.073,.012,6),gasket,0,.568,0)
    puck(arm,.846,0,.169,0,.117,gasket)
    puck(arm,.846,0,.184,.098,.178,silver)
  }
  const texturesForCanvas=(w,h)=>{
    const surface=canvas.ownerDocument.createElement('canvas')
    surface.width=w; surface.height=h
    const map=new T.CanvasTexture(surface)
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())
    textures.push(map)
    return [surface.getContext('2d'),map]
  }
  // The display is a real tilted panel. Only its pixels use a canvas texture.
  const consoleHead=place(chassis,new T.Group(),0,.535,2.71)
  consoleHead.rotation.x=.447
  const casing=mat(0xfcfbf7,.46,0,`
    float frame=sd(local.xz,vec2(2.804,.875),.244);
    outC*=1.-.3*bell(frame,.071)-.089*bell(frame,.158);
    outC*=.92-.077*local.x*.28;
  `)
  slab(consoleHead,0,-.605,0,7.16,2.425,.36,1.385,.131,casing)
  slab(consoleHead,0,.092,0,5.672,1.822,.277,.092,.041,steel)
  slab(consoleHead,0,.137,0,5.595,1.755,.246,.083,.033,gasket)
  const [ctx,screenMap]=texturesForCanvas(1536,448)
  screenMap.colorSpace=T.SRGBColorSpace
  const glass=mat(0x101819,.93,0,`
    vec2 uv=vec2(.5+local.x/5.45,.5-local.z/1.626);
    vec3 pixels=texture2D(printed,uv).rgb;
    float bar=1.-smoothstep(.014,.024,abs(local.z-.544));
    float ext=1.-smoothstep(1.744,1.762,abs(local.x));
    if(motion.w>0.&&motion.w<1.){
      vec3 progress=mix(vec3(1.,.492,.082),vec3(.114,.103,.074),step(motion.w,local.x/3.5+.5));
      pixels+=progress*bar*ext;
    }
    vec3 reflection=env*.010+vec3(.011,.014,.017)*smoothstep(-.08,.21,-local.x*.26-local.z);
    outC=mix(outC,pixels+reflection,smoothstep(.72,.96,N.y+.12*N.z));
  `)
  glass.fragmentShader='uniform sampler2D printed;\n'+glass.fragmentShader
  glass.uniforms.printed={value:screenMap}
  slab(consoleHead,0,.18,0,5.45,1.626,.212,.065,.029,glass)
  for(const side of [-1,1]){
    for(let j=-2;j<=2;j++)
      slab(consoleHead,side*3.191,.087,.169*j,.329,.06,.029,.023,.011,steel)
  }
  let lastMode=''
  function display(test){
    const mode=test<0?(test===-2?'复测':'不合格'):test>=1?'合格':test>0?'检测中':'待测'
    if(mode===lastMode)return
    lastMode=mode
    const good=mode==='合格', busy=mode==='检测中', bad=mode==='不合格'
    const col=good?'#63ffb2':bad?'#ff8060':busy?'#ffc16b':mode==='复测'?'#ffcb78':'#e6efed'
    ctx.fillStyle=good?'#092a20':bad?'#2e1310':'#101919'
    ctx.fillRect(0,0,1536,448)
    ctx.save()
    ctx.font='700 273px "Microsoft YaHei","Noto Sans SC",sans-serif'
    ctx.fillStyle=col
    ctx.textAlign='center';ctx.textBaseline='alphabetic'
    ctx.shadowColor=col+'44';ctx.shadowBlur=17
    const glyphs=ctx.measureText(mode)
    const baseline=(busy?188:224)+(glyphs.actualBoundingBoxAscent-glyphs.actualBoundingBoxDescent)/2
    ctx.fillText(mode,good?600:768,baseline)
    if(good){
      ctx.beginPath();ctx.arc(1084,224,124,0,tau);ctx.fill()
      ctx.shadowBlur=0
      ctx.lineWidth=34;ctx.lineCap='round';ctx.lineJoin='round'
      ctx.strokeStyle='#072d22'
      ctx.beginPath();ctx.moveTo(1026,224);ctx.lineTo(1068,265);ctx.lineTo(1152,179);ctx.stroke()
    }
    ctx.restore()
    screenMap.needsUpdate=true
  }

  const shade=new T.ShaderMaterial({
    vertexShader,transparent:true,depthWrite:false,
    fragmentShader:`
      varying vec3 p;
      float radius(vec2 a){
        vec2 d=abs(a)-vec2(2.338,1.848);
        return max(length(max(d,vec2(0.)))-.172,0.);
      }
      void main(){
        float d=radius(p.xz),e=radius(p.xz-vec2(.058,.064));
        float opacity=.32*exp(-d*d/.005)+.16*exp(-e*e/.056)+.099*exp(-e*e/.236);
        gl_FragColor=vec4(.176,.163,.121,opacity);
      }`
  })
  materials.set('pcb-shadow',shade)
  const under=part(scene,new T.PlaneGeometry(10,10),shade,0,-.042,0)
  under.rotation.x=-Math.PI/2
  const pcb=place(scene,new T.Group(),0,0,CZ)
  const [mask,maskMap]=texturesForCanvas(1506,1212)
  maskMap.colorSpace=T.SRGBColorSpace
  function etch(){
    mask.fillStyle='#0d664e'
    mask.fillRect(0,0,1506,1212)
    mask.translate(753,606);mask.scale(300,300)
    mask.lineJoin='round';mask.lineCap='round'
    const trace=(pts,col='#258365',w=.023)=>{
      mask.beginPath();mask.strokeStyle=col;mask.lineWidth=w
      for(const [x,z] of pts)mask.lineTo(x,z)
      mask.stroke()
    }
    const circle=(x,z,r,col)=>{
      mask.beginPath();mask.fillStyle=col;mask.arc(x,z,r,0,tau);mask.fill()
    }
    const via=(x,z)=>{
      circle(x,z,.043,'#7db59b');circle(x,z,.023,'#164c3b')
    }
    const silk=(x,z,w,d)=>{
      mask.strokeStyle='#e2e9cc';mask.lineWidth=.019
      mask.strokeRect(x-w*.5,z-d*.5,w,d)
    }
    for(const s of [-1,1])for(const e of [-1,1]){
      mask.save();mask.scale(s,e)
      for(let i=0;i<4;i++){
        const b=.074*i
        trace([[.089+b,.277],[.089+b,.553],[.656+b,1.12],[1.34,1.12]])
        trace([[.276,.076+b],[.751,.076+b],[1.206,.531+b],[1.206,1.25]])
        trace([[1.456,.887],[1.456,1.163+b],[1.855,1.562+b],[2.034,1.562+b]])
        trace([[1.794,.638+b],[2.06+.072*i,.638+b],[2.283+.018*i,.849+b]])
      }
      trace([[.021,.8],[.415,1.194],[.415,1.611],[.652,1.848],[1.729,1.848]],'#2a8267',.043)
      for(let i=0;i<8;i++)via(.613+i*.16,1.895)
      for(let i=0;i<6;i++)via(2.363,.211+i*.222)
      silk(1.22,1.018,1.326,1.31)
      silk(.409,1.327,.179,.858)
      silk(1.952,.927,.169,.81)
      mask.restore()
    }
    silk(0,0,.85,.85)
    circle(-.475,-.371,.038,'#e0e5cc')
    maskMap.needsUpdate=true
  }
  etch()
  const boardMat=mat(0x336b51,.37,0,`
    vec3 c=texture2D(printed,vec2(.5+local.x/5.02,.5-local.z/4.04)).rgb;
    vec2 a=vec2(abs(local.x)-1.22,local.z);
    float d=min(sd(a-vec2(0.,-1.02),vec2(.582,.556),.169),length(a-vec2(0.,1.01))-.523);
    d=min(d,sd(local.xz,vec2(.373),.045));
    float castShade=1.-.48*bell(d,.075)-.194*bell(d,.24);
    c*=castShade*(.863+.126*diffuse-.057*local.x-.036*local.z);
    vec2 castPoint=vec2(abs(local.x-.068),local.z-.057)-gripShadow.xy;
    c*=1.-gripShadow.z*(.35*bell(length(castPoint)-.156,.064)+.202*bell(length(castPoint)-.211,.185));
    vec2 shadowPos=local.xz-vec2(.061,.093);
    vec2 keyPos=vec2(abs(shadowPos.x)-1.22,shadowPos.y);
    float castDist=min(sd(keyPos-vec2(0.,-1.02),vec2(.571,.56),.16),length(keyPos-vec2(0.,1.01))-.536);
    c*=1.-.29*bell(castDist,.129);
    c+=.013*env;
    c+=hot*.386*(local.x<0.?levels.x:levels.y)*bell(length(a-vec2(0.,1.01)),.677);
    outC=mix(outC,c,smoothstep(.43,.94,N.y));
  `)
  boardMat.fragmentShader='uniform sampler2D printed;\n'+boardMat.fragmentShader
  boardMat.uniforms.printed={value:maskMap}
  slab(pcb,0,.036,0,BW-.004,BD-.004,.171,.072,.016,mat(0xbca875,.27,.33))
  slab(pcb,0,.095,0,BW,BD,.172,.062,.014,boardMat)
  const deck=place(pcb,new T.Group(),0,PCBHeight,0)
  // Black quad flat package, metallized leads, passives and four gold fiducials.
  const ceramicCap=mat(0xc2a07f,.37),pinsMetal=mat(0xcfd3d0,.63,.63)
  slab(deck,0,.075,0,.661,.661,.055,.145,.02,mat(0x262a29,.31))
  puck(deck,-.221,-.221,.038,.139,.153,dark,0,.005)
  const leg=casework(.037,.149,.011,.038,.008)
  for(let i=0;i<4;i++){
    const bank=place(deck,new T.Group(),0,0,0)
    bank.rotation.y=i*Math.PI/2
    for(let j=-3;j<=3;j++)part(bank,leg,pinsMetal,.081*j,.023,.354)
  }
  for(const side of [-1,1]){
    const x=side*X,i=side<0?1:2
    for(const e of [-1,1]){
      puck(deck,side*2.15,e*1.66,.133,-.012,.016,gold,0,.007)
      puck(deck,side*2.15,e*1.66,.074,.011,.02,dark,0,.004)
      for(let j=0;j<3;j++){
        const u=side*(j===0?1.968:.409),v=e*(j===0?1.15:.845+j*.246)
        slab(deck,u,.023,v,.146,.207,.016,.043,.011,pinsMetal)
        slab(deck,u,.052,v,.131,.112,.011,.055,.009,j===1?dark:ceramicCap)
      }
      for(let j=0;j<3;j++)puck(deck,side*(.762+.235*j),e*.172,.061,-.014,.016,crown,0,.008)
    }
    const keyset=place(deck,new T.Group(),x,0,KEY)
    const lampSet=place(deck,new T.Group(),x,0,LAMP)
    keyset.scale.setScalar(.626)
    lampSet.scale.setScalar(.632)
    centers[i]=new T.Vector3(x,.272,KEY)
    centers[i+2]=new T.Vector3(x,.353,LAMP)
    slab(keyset,0,.061,0,1.76,1.84,.293,.187,.081,steel,i)
    slab(keyset,0,.123,0,1.693,1.762,.259,.153,.064,gasket,i)
    slab(keyset,0,.195,0,1.49,1.60,.206,.07,.031,dark,i)
    const rocker=place(keyset,new T.Group(),0,.28,0)
    rockers.push(rocker)
    slab(rocker,0,0,0,1.377,1.43,.151,.389,.097,mat(0x2d3034,.49,0,`
      outC*=1.-.48*smoothstep(.05,.32,-local.y+.12);
      outC+=.018*smoothstep(-.55,.55,-local.z);
      float on=side<0.?levels.z:levels.w;
      float glow=sd(local.xz+vec2(0.,.39),vec2(.31,.039),.038);
      outC+=on*vec3(.36,.083,.009)*(.63*bell(glow,.067)+.37*bell(glow,.18));
    `,side),i)
    slab(rocker,0,.194,-.39,.72,.134,.066,.023,.01,mat(0x111214,.26),i)
    const stripe=mat(0xc3c5c7,.23,0,`
      outC=mix(outC,vec3(1.,.46,.095),side<0.?levels.z:levels.w);
    `,side)
    slab(rocker,0,.203,-.39,.67,.096,.047,.021,.01,stripe,i)
    puck(lampSet,0,0,.875,-.02,.097,steel,i+2)
    puck(lampSet,0,0,.843,.069,.151,gasket,i+2)
    lathe(lampSet,0,0,[[.803,.11],[.826,.135],[.828,.173],[.797,.213],[.763,.229],[.72,.229],[.684,.19],[.672,.15]],silver,i+2)
    puck(lampSet,0,0,.72,.142,.193,gasket,i+2)
    lathe(lampSet,0,0,[[.678,.176],[.682,.205],[.672,.231],[.635,.241],[.616,.216],[.60,.20]],gold,i+2)
    const lens=mat(0xdf8125,.95,.08,`
      float a=lamp();
      vec2 q = local.xz/.631;
      float r=length(q);
      vec2 uv=q-.2*V.xz*(1.-r*r);
      float u=length(uv);
      float theta=atan(uv.y,uv.x);
      float facets=.5+.5*sin(theta*32.+u*5.);
      float ribs=.5+.5*cos(u*53.);
      vec3 amber=vec3(.95,.34,.049);
      vec3 wall=mix(vec3(.21,.052,.002),amber,.16+.062*ribs+.126*facets);
      vec3 core=vec3(.66,.213,.028)*(.71+.16*sin(u*14.)+.29*q.y);
      core+=vec3(.31,.147,.03)*bell(abs(u-.41),.021);
      core+=vec3(.24,.118,.024)*bell(u,.14);
      outC=mix(core,wall,smoothstep(.48,.52,u));
      outC*=.53+.45*smoothstep(-.85,.55,q.y);
      outC*=1.-.68*bell(abs(r-.92),.047);
      outC+=amber*.42*bell(abs(r-.965),.017);
      outC=mix(outC,vec3(1.,.246,.008)+vec3(1.,.93,.97)*bell(r,.60)
            +vec3(.17,.112,.022)*(ribs+facets)*smoothstep(.44,.58,r),a);
      outC+=.107*env+.29*edge;
      outC+=vec3(.9,.86,.78)*smoothstep(.89,1.,dot(refl,normalize(vec3(-.49,.68,-.53))));
    `,side)
    const profile=[[.613,.193],[.627,.226],[.63,.278]]
    for(let k=1;k<=24;k++){
      const a=Math.PI*.5*k/24
      profile.push([.63*Math.cos(a),.278+.524*Math.sin(a)])
    }
    lathe(lampSet,0,0,profile,lens,i+2,64)
    const halo=new T.ShaderMaterial({
      vertexShader,transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
      uniforms:{levels,side:{value:side}},fragmentShader:`
        varying vec2 coord;
        uniform vec4 levels;uniform float side;
        void main(){
          float d=length(coord-.5)*2.;
          float a=side<0.?levels.x:levels.y;
          gl_FragColor=vec4(1.,.422,.048,a*.476*exp(-5.*d*d)*(1.-smoothstep(.83,1.,d)));
        }`
    })
    materials.set('lamp'+i,halo)
    lamps.push(part(scene,new T.PlaneGeometry(2.27,2.27),halo))
  }
  // Join the unmoving trim and chip leads by material. All of these meshes
  // use just a translation in their parent; switches and actuators stay separate.
  const hardware=new Set([silver,steel,gold,gasket,dark,alloy,crown,chromed,ceramicCap,pinsMetal])
  const moving=new Set([...coils,...arms.map(a=>a.shaft)])
  function pack(parent){
    const groups=new Map()
    for(const item of parent.children){
      if(item.isGroup){pack(item);continue}
      if(moving.has(item)||item.userData.id||!hardware.has(item.material))continue
      if(!groups.has(item.material))groups.set(item.material,[])
      groups.get(item.material).push(item)
    }
    for(const [material,parts] of groups){
      if(parts.length<2)continue
      const positions=[],normals=[],indices=[]
      for(const piece of parts){
        const g=piece.geometry,off=positions.length/3
        const {position,normal}=g.attributes
        const {x,y,z}=piece.position
        for(let j=0;j<position.count;j++){
          positions.push(position.getX(j)+x,position.getY(j)+y,position.getZ(j)+z)
          normals.push(normal.getX(j),normal.getY(j),normal.getZ(j))
        }
        for(const k of g.index.array)indices.push(k+off)
        parent.remove(piece)
      }
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
      g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
      g.setIndex(indices)
      part(parent,g,material)
    }
  }
  pack(scene)
  geometries.clear()
  scene.traverse(o=>{if(o.isMesh)geometries.add(o.geometry)})
  // lift 1 presents the separate PCB, lift 0 seats it. A closed clamp
  // compresses the gold probes by exactly the gap to the four hard stops.
  const unit=x=>Math.min(1,Math.max(0,x))
  const ease=(x,a,b)=>{const k=unit((x-a)/(b-a));return k*k*(3-2*k)}
  let width=0,height=0,dpr=0,disposed=false,solo=false
  function render({lift=0,clamp=1,test=0,yaw=0,pitch=0,zoom=1,withdraw=0,left=0,right=0,bulbL=0,bulbR=0,boardOnly=false}={}){
    if(disposed)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const size=Math.max(w,h), minRatio=Math.min(1.5,1080/size)
    const ratio=Math.min(Math.max(globalThis.devicePixelRatio||1,minRatio),2,2304/size)
    if(w!==width||h!==height||ratio!==dpr){
      width=w;height=h;dpr=ratio
      renderer.setDrawingBufferSize(w,h,ratio)
    }
    solo=!!boardOnly
    chassis.visible=!solo
    under.visible=solo
    lift=solo?0:unit(lift)
    const grip=lift>0?0:unit(clamp)
    const turn=ease(grip,0,.491), seat=ease(grip,.491,.778)
    const stroke=.27*ease(grip,.778,1)
    const face=1.628-.582*seat-stroke
    for(const {side,arm,shaft} of arms){
      arm.rotation.y=(1+side*turn)*Math.PI*.5
      arm.position.y=face
      shaft.scale.y=(face+.195-.755)/1.017
      shaft.position.y=.755*(1-shaft.scale.y)
    }
    for(let i=0;i<4;i++){
      pins[i].position.y=-stroke
      coils[i].scale.y=1-stroke/.339
    }
    const released=ease(lift,.69,1)
    pcb.position.set(-released*.61,.92-stroke+2.49*lift,CZ+.759*released)
    pcb.rotation.y=.132*released
    pcb.rotation.x=.079*released
    // Pull the board out past the open clamps, never through them.
    if(!solo&&lift===1&&withdraw>0){
      pcb.position.y+=4.6*unit(withdraw)
      pcb.position.z-=6.5*unit(withdraw)
    }
    if(solo)pcb.position.set(0,0,0)
    gripShadow.value.set(3.031-.846*Math.sin(turn*Math.PI*.5),-.846*Math.cos(turn*Math.PI*.5),
        solo?0:turn*(.29+.71*seat))
    levels.value.set(unit(bulbL),unit(bulbR),unit(left),unit(right))
    rockers[0].rotation.x=.294*(1-2*levels.value.z)
    rockers[1].rotation.x=.294*(1-2*levels.value.w)
    motion.value.set(pcb.position.x+.196*lift,pcb.position.z+.331*lift,lift,test)
    if(!solo)display(test)
    const az=yaw-(solo ? .109:.151),angle=Math.max(.21,Math.min(1.183,(solo ? .509:.766)+pitch)),distance=solo?22:30
    const aim=(solo ? .391:.846)*Math.sin(angle)-.367*lift
    const targetY=solo ? .11:.187+.259*lift
    camera.position.set((aim+Math.sin(angle)*distance)*Math.sin(az),targetY+distance*Math.cos(angle),(aim+distance*Math.sin(angle))*Math.cos(az))
    camera.up.set(-Math.sin(az),0,-Math.cos(az))
    camera.lookAt(aim*Math.sin(az),targetY,aim*Math.cos(az))
    camera.aspect=w/h
    const c=Math.abs(Math.cos(az)),s=Math.abs(Math.sin(az))
    const span=solo
      ? Math.max(5.93/camera.aspect,4.95,(BW*c+BD*s+.592)/camera.aspect,(BD*c+BW*s)*Math.cos(angle)+.753)
      : Math.max(9.845/camera.aspect,9.39,(W*c+D*s+1.14)/camera.aspect,(D*c+W*s)*Math.cos(angle)+2.527)+.467*lift
    camera.fov=360/Math.PI*Math.atan(span/(2*distance))
    camera.zoom=Math.max(.2,zoom)
    camera.updateProjectionMatrix()
    pcb.updateMatrixWorld(true)
    for(let i=0;i<2;i++){
      const halo=lamps[i]
      halo.visible=(i?levels.value.y:levels.value.x)>0
      if(halo.visible){
        halo.position.copy(centers[i+3]).applyMatrix4(deck.matrixWorld)
        halo.quaternion.copy(camera.quaternion)
      }
    }
    renderer.render(scene,camera)
  }
  const point=new T.Vector3()
  function project(id,kind='device'){
    if(disposed||!width)return null
    if(solo&&(kind==='screen'||id==='screen'||kind==='pin'))return null
    if(kind==='screen'||id==='screen')consoleHead.localToWorld(point.set(0,.212,0))
    else if(kind==='board'||id===0)deck.localToWorld(point.set(0,.12,0))
    else if(centers[id]){
      point.copy(centers[id])
      if(kind==='pin'){
        point.z=CZ+(id<3?-.775:.775)
        point.y=.92+pins[0].position.y
      }else deck.localToWorld(point)
    }else return null
    point.project(camera)
    return {x:(point.x+1)*width/2,y:(1-point.y)*height/2}
  }
  const mouse=new T.Vector2(),ray=new T.Raycaster()
  function pick(x,y){
    if(disposed||!width||!(x>=0&&x<=width&&y>=0&&y<=height))return 0
    mouse.set(2*x/width-1,1-2*y/height)
    ray.setFromCamera(mouse,camera)
    return ray.intersectObjects(hits,false)[0]?.object.userData.id||0
  }
  function destroy(){
    if(disposed)return
    disposed=true
    for(const g of geometries)g.dispose()
    for(const m of materials.values())m.dispose()
    for(const t of textures)t.dispose()
    renderer.dispose()
  }
  return {render,project,pick,destroy}
}
