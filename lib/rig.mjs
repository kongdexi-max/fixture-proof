// SPDX-License-Identifier: MIT
// World +Y is up. Endpoint IDs run across the switches, then across the lamps.
export function createRig(THREE, canvas) {
  const T = THREE
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'})
  renderer.setClearColor(0,0)
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(20,1,1,60)
  const X = 1.62, PAD = 1.02, LAMP = 2.31, KEY = -2.31
  const W = 6.7, D = 7.05, R = .54, floor = -.59
  const levels = {value:new T.Vector4()}, materials = new Map(), geometries = new Set()
  const hits = [], centers = [], rockers = [], wires = [], glows = []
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
    uniform vec4 levels;
    uniform vec3 ink;
    uniform float gloss,metal,side;
    float sq(float a){return a*a;}
    float sd(vec2 q,vec2 b,float r) {
      vec2 d=abs(q)-b+r;
      return min(max(d.x,d.y),0.)+length(max(d,vec2(0.)))-r;
    }
    float bell(float d,float s){return exp(-sq(max(0.,d)/s));}
    float lamp(){return side<0.?levels.x:levels.y;}
    float spill(vec3 q){
      vec3 d=q-vec3(1.62,.31,2.31);
      float b=levels.y*exp(-1.51*dot(d,d));
      d.x+=3.24;
      return b+levels.x*exp(-1.51*dot(d,d));
    }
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
      outC+=spill(p)*hot*(.34+.34*N.y)*(1.-.57*metal);
  `
  const footer = `
      gl_FragColor=vec4(outC,1.);
      #include <colorspace_fragment>
    }`
  function mat(hex,gloss=.3,metal=0,extra='',side=0){
    const id=[hex,gloss,metal,extra,side].join('/')
    if(!materials.has(id))materials.set(id,new T.ShaderMaterial({
      vertexShader,fragmentShader:header+extra+footer,
      uniforms:{levels,ink:{value:new T.Color(hex)},gloss:{value:gloss},metal:{value:metal},side:{value:side}}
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
    if(hit){m.userData.id=hit; hits.push(m)}
    return m
  }
  const silver=mat(0xc9c7c1,.78,.84), steel=mat(0x797972,.86,.95)
  const gold=mat(0xf4b145,.84,.88), gasket=mat(0x282728,.19), dark=mat(0x131416,.12)
  const ceramic=mat(0xfcfbf7,.46,0,`
    vec2 a=vec2(abs(p.x)-1.62,p.z);
    vec2 s=a-vec2(sign(p.x)*.089,.085);
    float k=sd(a-vec2(0.,-2.31),vec2(.88,.92),.29);
    float l=length(a-vec2(0.,2.31))-.87;
    float t=length(vec2(a.x,abs(a.y)-1.02))-.289;
    float d=min(k,min(l,t));
    float shadow=min(sd(s-vec2(0.,-2.31),vec2(.9,.94),.29),
                     length(s-vec2(0.,2.31))-.91);
    float f=sd(p.xz,vec2(3.35,3.525),.54);
    outC*=1.-.35*bell(d,.048)-.108*bell(d,.14)-.165*bell(shadow,.245);
    outC*=.944-.092*(p.x*.13+p.z*.176);
    outC+=.127*spill(p)*hot;
    outC+=.049*bell(f+.15,.065);
    outC*=1.-.15*smoothstep(.0,.42,-p.y);
  `)
  // Revolve a continuous profile around a rounded rectangle.
  function casework(w,d,r,h,b){
    const rows=[], pos=[], norm=[], indices=[], steps=10
    for(let top=0;top<2;top++){
      for(let i=0;i<=6;i++){
        const a=(i/6+top-1)*Math.PI/2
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
  function lathe(parent,x,z,profile,m,id,segments=64){
    return part(parent,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments),m,x,0,z,id)
  }
  function puck(parent,x,z,r,bottom,top,m,id,b=.016){
    return lathe(parent,x,z,[[r-b,bottom],[r,bottom+b],[r,top-b],[r-b*.3,top-b*.2],[r-b,top],[0,top]],m,id)
  }
  slab(scene,0,-.206,0,W,D,R,.41,.144,ceramic)
  slab(scene,0,-.414,0,W-.17,D-.17,R-.05,.072,.029,steel)
  slab(scene,0,-.489,0,W-.055,D-.055,R,.129,.061,mat(0xd4d2ca,.56,.22))
  slab(scene,0,-.554,0,W-.44,D-.44,R-.14,.075,.035,gasket)
  const shadow=new T.ShaderMaterial({
    vertexShader,transparent:true,depthWrite:false,
    fragmentShader:`
      varying vec3 p;
      float sd(vec2 q) {
        vec2 d=abs(q)-vec2(2.81,2.985);
        return max(length(max(d,vec2(0.)))-.54,0.);
      }
      void main(){
        float d=sd(p.xz), e=sd(p.xz-vec2(.14,.15));
        float s=.238*exp(-d*d/.013)+.153*exp(-e*e/.148)+.074*exp(-e*e/.67);
        gl_FragColor=vec4(.246,.206,.166,s);
      }`
  })
  materials.set('shadow',shadow)
  part(scene,new T.PlaneGeometry(13,13),shadow,0,floor,0).rotation.x=-Math.PI/2
  for(const side of [-1,1]){
    const x=X*side, i=side<0?1:2
    for(const end of [-1,1]){
      const z=PAD*end, id=end<0?i:i+2
      centers[id]=new T.Vector3(x,.173,z)
      const fx=side*2.92,fz=end*3.08
      puck(scene,fx,fz,.114,-.014,.019,steel)
      puck(scene,fx,fz,.093,.014,.036,silver,0,.008)
      part(scene,new T.CylinderGeometry(.041,.04,.008,6),gasket,fx,.036,fz)
      puck(scene,x,z,.286,-.03,.049,gasket,id)
      puck(scene,x,z,.269,.025,.101,gold,id)
      puck(scene,x,z,.217,.093,.137,steel,id)
      lathe(scene,x,z,[[.223,.092],[.229,.123],[.221,.158],[.21,.17],[.155,.17],[.142,.146],[.14,.126]],gold,id)
      puck(scene,x,z,.146,.122,.145,dark,id,.006)
    }
    slab(scene,x,.061,KEY,1.76,1.84,.293,.187,.081,steel,i)
    slab(scene,x,.123,KEY,1.693,1.762,.259,.153,.064,gasket,i)
    slab(scene,x,.195,KEY,1.49,1.60,.206,.07,.031,dark,i)
    const rocker=place(scene,new T.Group(),x,.28,KEY)
    rockers.push(rocker)
    slab(rocker,0,0,0,1.377,1.43,.151,.389,.097,mat(0x2d3034,.49,0,`
      outC*=1.-.48*smoothstep(.05,.32,-local.y+.12);
      outC+=.018*smoothstep(-.55,.55,-local.z);
      float on=side<0.?levels.z:levels.w;
      float glow=sd(local.xz+vec2(0.,.39),vec2(.31,.039),.038);
      outC+=on*vec3(.36,.083,.009)*(.63*bell(glow,.067)+.37*bell(glow,.18));
    `,side),i)
    slab(rocker,0,.194,-.39,.72,.134,.066,.023,.01,mat(0x111214,.26),i)
    const stripe=mat(0x919497,.19,0,`
      outC=mix(outC,vec3(1.,.46,.095),side<0.?levels.z:levels.w);
    `,side)
    slab(rocker,0,.203,-.39,.67,.096,.047,.021,.01,stripe,i)
    puck(scene,x,LAMP,.875,-.02,.097,steel,i+2)
    puck(scene,x,LAMP,.843,.069,.151,gasket,i+2)
    lathe(scene,x,LAMP,[[.803,.11],[.826,.135],[.828,.173],[.797,.213],[.763,.229],[.72,.229],[.684,.19],[.672,.15]],silver,i+2)
    puck(scene,x,LAMP,.72,.142,.193,gasket,i+2)
    lathe(scene,x,LAMP,[[.678,.176],[.682,.205],[.672,.231],[.635,.241],[.616,.216],[.60,.20]],gold,i+2)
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
      vec3 wall=mix(vec3(.12,.041,.004),amber,.16+.062*ribs+.126*facets);
      vec3 core=vec3(.46,.21,.061)*(.71+.16*sin(u*14.)+.29*q.y);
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
    lathe(scene,x,LAMP,profile,lens,i+2,80)
    const halo = new T.ShaderMaterial({
      vertexShader,transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
      uniforms:{levels,side:{value:side}},fragmentShader:`
        varying vec2 coord;
        uniform vec4 levels; uniform float side;
        void main(){
          float d=length(coord-.5)*2.;
          float a=side<0.?levels.x:levels.y;
          gl_FragColor=vec4(1.,.478,.087,a*.41*exp(-5.1*d*d)*(1.-smoothstep(.87,1.,d)));
        }`
    })
    materials.set('halo'+i,halo)
    glows.push(part(scene,new T.PlaneGeometry(3.5,3.5),halo,x,.85,LAMP+.192))
  }
  // Reuse the same buffers while moving the two leads between sockets.
  const N=72, M=12
  function ribbon(m){
    const g=new T.BufferGeometry()
    const size=(N+1)*(m+1),idx=[]
    for(const [key,s] of [['position',3],['normal',3],['uv',2]]){
      g.setAttribute(key,new T.BufferAttribute(new Float32Array(size*s),s).setUsage(T.DynamicDrawUsage))
    }
    for(let i=0;i<N;i++)for(let j=0;j<m;j++){
      const a=i*(m+1)+j,b=a+m+1
      idx.push(a,a+1,b,b,a+1,b+1)
    }
    g.setIndex(idx)
    return g
  }
  for(const side of [-1,1]){
    const coat=mat(side<0?0xf56719:0x323539,.52,0,`
      float pulse = max(0.,1.-abs(coord.x-travel)/.112);
      float path = 1.-smoothstep(travel-.012,travel+.012,coord.x);
      outC+=energized*(vec3(.36,.113,.016)*path+vec3(1.2,.95,.64)*pulse);
    `,side)
    coat.fragmentShader='uniform float energized,travel;\n'+coat.fragmentShader
    coat.uniforms.energized={value:0}
    coat.uniforms.travel={value:0}
    const shade=new T.ShaderMaterial({
      vertexShader,transparent:true,depthWrite:false,side:T.DoubleSide,
      fragmentShader:`
        varying vec2 coord;
        void main(){
          float a=exp(-4.8*coord.y*coord.y)*smoothstep(.0,.136,min(coord.x,1.-coord.x));
          gl_FragColor=vec4(.21,.14,.063,.245*a);
        }`
    })
    materials.set('leadShadow'+side,shade)
    const cord=part(scene,ribbon(M),coat), penumbra=part(scene,ribbon(1),shade)
    penumbra.frustumCulled=cord.frustumCulled=false
    const plug=place(scene,new T.Group(),side*X,.15,PAD)
    lathe(plug,0,0,[[0,-.122],[.037,-.122],[.053,-.105],[.053,-.019],[.05,.019],[0,.019]],gold,0,24)
    lathe(plug,0,0,[[0,-.018],[.088,-.018],[.102,-.004],[.102,.028],[.094,.033],[0,.033]],steel,0,24)
    wires.push({side,cord,penumbra,plug})
  }
  const pt=new T.Vector3(),prev=new T.Vector3(),next=new T.Vector3(),normal=new T.Vector3()
  const tangent=new T.Vector3(),axis=new T.Vector3(),binormal=new T.Vector3()
  function lead({side,cord,penumbra,plug},phase){
    // Withdraw the pins first. Route the orange lead above the other one.
    const s=clamp((phase-.155)/.69)
    const cross=s*s*(3-2*s)
    const lift=Math.sin(Math.PI*.5*Math.min(1,phase/.185,(1-phase)/.185))**2
    const spread=Math.sin(Math.PI*cross)**2
    const high=side<0
    const arch=.318+cross*(high ? .317 : .043)
    const endLift=lift*(high ? .95 : .261), endShift=spread*(high ? -.38 : .16)
    const endZ=PAD+endShift
    plug.position.set(side*X*(1-2*cross),.15+endLift,endZ)
    function at(t,v){
      const a=t*t*(3-2*t)
      return v.set(side*X*(1-2*a*cross),.151+arch*4*t*(1-t)+endLift*a,(2*PAD+endShift)*a-PAD)
    }
    const g=cord.geometry.attributes,h=penumbra.geometry.attributes
    for(let i=0;i<=N;i++){
      const t=i/N
      at(t,pt)
      tangent.subVectors(at(t+.0001,next),at(t-.0001,prev)).normalize()
      axis.set(PAD+endShift*.5,0,side*X*cross).normalize()
      binormal.crossVectors(tangent,axis).normalize()
      for(let j=0;j<=M;j++){
        const a=tau*j/M,k=i*(M+1)+j
        normal.copy(axis).multiplyScalar(Math.cos(a)).addScaledVector(binormal,Math.sin(a))
        const r=.097+((t<.085||t>.915) ? .01 : 0)
        g.position.setXYZ(k,pt.x+r*normal.x,pt.y+r*normal.y,pt.z+r*normal.z)
        g.normal.setXYZ(k,normal.x,normal.y,normal.z)
        g.uv.setXY(k,t,j/M)
      }
      for(let j=0;j<2;j++){
        const u=j*2-1,r=u*(.201+.304*pt.y)
        h.position.setXYZ(i*2+j,pt.x+axis.x*r+.158*pt.y,.002,pt.z+axis.z*r+.21*pt.y)
        h.uv.setXY(i*2+j,t,u)
      }
    }
    for(const attr of [g.position,g.normal,g.uv,h.position,h.uv])attr.needsUpdate=true
  }

  const ray = new T.Raycaster(), mouse=new T.Vector2(), point=new T.Vector3()
  let width=0,height=0,dpr=0,lastCross=-1,disposed=false
  const clamp=(x=0)=>Math.max(0,Math.min(1,x))
  function render({left,right,bulbL,bulbR,cross=0,yaw=0,pitch=0,zoom=1,source=0,progress=0,wires:mask}={}){
    if(disposed)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const size=Math.max(w,h), minRatio=Math.min(1.5,1080/size)
    const ratio=Math.min(Math.max(globalThis.devicePixelRatio||1,minRatio),2,2304/size)
    if(w!==width||h!==height||ratio!==dpr){
      width=w;height=h;dpr=ratio
      renderer.setDrawingBufferSize(w,h,ratio)
    }
    levels.value.set(clamp(bulbL),clamp(bulbR),clamp(left),clamp(right))
    rockers[0].rotation.x=.294*(1-2*levels.value.z)
    rockers[1].rotation.x=.294*(1-2*levels.value.w)
    cross=clamp(cross)
    for(const wire of wires){
      if(cross!==lastCross)lead(wire,cross)
      const visible=mask?.[wire.side<0?0:1]!==false
      wire.cord.visible=wire.penumbra.visible=wire.plug.visible=visible
      const u=wire.cord.material.uniforms
      u.energized.value=source===(wire.side<0?1:2)?1:0
      u.travel.value=clamp(progress)
    }
    lastCross=cross
    const az=yaw-.114,angle=Math.min(1.21,Math.max(.045,.564+pitch)),distance=25
    const aim=.88*Math.sin(angle), cx=aim*Math.sin(az), cz=aim*Math.cos(az)
    camera.position.set(cx+Math.sin(az)*Math.sin(angle)*distance,.1+Math.cos(angle)*distance,cz+Math.cos(az)*Math.sin(angle)*distance)
    camera.up.set(-Math.sin(az),0,-Math.cos(az))
    camera.lookAt(cx,.1,cz)
    camera.aspect=w/h
    const c=Math.abs(Math.cos(az)),s=Math.abs(Math.sin(az))
    const span=Math.max(8.22/camera.aspect,7.91,(W*c+D*s+.77)/camera.aspect,(D*c+W*s)*Math.cos(angle)+.8)
    camera.fov=360/Math.PI*Math.atan(span/(distance*2))
    camera.zoom=Math.max(.2,zoom)
    camera.updateProjectionMatrix()
    for(const glow of glows)glow.quaternion.copy(camera.quaternion)
    renderer.render(scene,camera)
  }
  function project(id,kind){
    if(!centers[id]||!width||disposed)return null
    point.copy(centers[id])
    if(kind==='device'){
      point.z=id<3?KEY:LAMP
      point.y=id<3 ? .47 : .59
    }
    point.project(camera)
    return {x:(point.x+1)*width/2,y:(1-point.y)*height/2}
  }
  function pick(x,y){
    if(!width||disposed||x<0||y<0||x>width||y>height)return 0
    mouse.set(x*2/width-1,1-y*2/height)
    ray.setFromCamera(mouse,camera)
    const hit=ray.intersectObjects(hits,false)[0]
    if(hit)return hit.object.userData.id
    for(let id=1;id<=4;id++){
      const s=project(id)
      if(Math.hypot(x-s.x,y-s.y)<Math.min(18,.046*width))return id
    }
    return 0
  }
  function destroy(){
    if(disposed)return
    disposed=true
    for(const g of geometries)g.dispose()
    for(const m of materials.values())m.dispose()
    renderer.dispose()
  }
  return {render,pick,project,destroy}
}

