// SPDX-License-Identifier: MIT
// +Y is vertical. Both sets of terminals are numbered left to right, back to front.
export function createBench(THREE, canvas) {
  const T = THREE
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'})
  renderer.setClearColor(0,0)
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(20,1,1,60)
  const X = 1.47, Z = [-1.40,.68], PORT = [-3.44,3.42]
  const W = 6.18, D = 8.24, R = .54, floor = -.59
  const levels = {value:new T.Vector4()}, materials = new Map(), geometries = new Set()
  const pinsAt = [], metersAt = [], leads = [], plungers = [], coils = []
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
  function part(parent,geo,material,x=0,y=0,z=0){
    geometries.add(geo)
    const m=place(parent,new T.Mesh(geo,material),x,y,z)

    return m
  }
  const silver=mat(0xc9c7c1,.78,.84), steel=mat(0x797972,.86,.95)
  const gold=mat(0xf4b145,.84,.88), gasket=mat(0x282728,.19), dark=mat(0x131416,.12)
  const ceramic=mat(0xfcfbf7,.46,0,`
    vec2 q=vec2(abs(p.x)-(p.z<0.?2.06:1.47),abs(p.z+.01)-3.43);
    float socket=length(q)-.375;
    float f=sd(p.xz,vec2(3.09,4.12),.54);
    float jig=sd(p.xz-vec2(0.,-.36),vec2(2.341,1.712),.315);
    float contactShade=sd(p.xz-vec2(.064,-.244),vec2(2.341,1.712),.315);
    outC*=1.-.36*bell(socket,.069)-.15*bell(socket,.166);
    outC*=1.-.46*bell(jig,.071)-.18*bell(contactShade,.197);
    outC*=.955-.075*(p.x*.15+p.z*.166);
    outC+=.051*bell(f+.15,.065);
    outC*=1.-.15*smoothstep(.0,.42,-p.y);
  `)
  const porcelain=mat(0xf9f8f2,.42,0,`
    vec2 q=vec2(abs(p.x)-1.47,abs(p.z+.36)-1.04);
    float foot=length(q)-.361;
    vec2 q2=p.xz-vec2(.116,-.154);
    vec2 shade=vec2(abs(q2.x)-1.47,abs(q2.y)-1.04);
    outC*=1.-.35*bell(foot,.079)-.13*bell(foot,.24)-.22*bell(length(shade)-.255,.308);
    outC*=.99-.078*(p.x*.17+p.z*.19)-levels.y*.28;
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
  function slab(parent,x,y,z,w,d,r,h,b,m){
    return part(parent,casework(w,d,r,h,b),m,x,y,z)
  }
  function lathe(parent,x,z,profile,m,segments=48){
    return part(parent,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments),m,x,0,z)
  }
  function puck(parent,x,z,r,bottom,top,m,b=.016){
    return lathe(parent,x,z,[[r-b,bottom],[r,bottom+b],[r,top-b],[r-b*.3,top-b*.2],[r-b,top],[0,top]],m)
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
        vec2 d=abs(q)-vec2(2.55,3.58);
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
  const board=place(scene,new T.Group(),0,0,0)
  const substrate=mat(0xd8d5c9,.35,.17)
  const crown=mat(0xffc967,.71,.82)
  const copper=mat(0xc77a35,.57,.74)
  const cap=mat(0xef5e15,.44)
  const backplate=mat(0xfffdf9,.39,0,`
    vec2 a=vec2(abs(local.x)-1.47,abs(local.z)-1.04);
    outC*=.961-.31*bell(length(a)-.29,.075)-.18*bell(length(a)-.29,.19);
    outC*=1.-.072*(p.x*.15+p.z*.166);
  `)
  slab(scene,0,.055,-.36,4.68,3.424,.319,.137,.051,steel)
  slab(scene,0,.156,-.36,4.742,3.474,.339,.152,.065,porcelain)
  slab(board,0,.048,-.36,4.97,3.706,.396,.096,.044,substrate)
  slab(board,0,.145,-.36,4.985,3.721,.396,.164,.076,backplate)
  // A true helical spring around each plunger, shared between the four locations.
  class Helix extends T.Curve {
    getPoint(t,v=new T.Vector3()){
      const a=tau*4.4*t
      return v.set(.168*Math.cos(a),.442+.341*t,.168*Math.sin(a))
    }
  }
  const spring=new T.TubeGeometry(new Helix(),112,.028,8,false)
  for(let i=1;i<=4;i++){
    const s=i%2?-1:1, row=i>2?1:0, dir=row?1:-1
    const x=s*X,z=Z[row],mz=PORT[row]
    pinsAt[i]=new T.Vector3(x,1.07,z)
    const mx=row?x:s*2.06
    metersAt[i]=new T.Vector3(mx,.245,mz)
    const screwX=s*2.673, screwZ=dir*3.64
    puck(scene,screwX,screwZ,.116,-.018,.016,steel)
    puck(scene,screwX,screwZ,.096,.006,.033,silver,.011)
    part(scene,new T.CylinderGeometry(.041,.04,.008,6),gasket,screwX,.033,screwZ)
    // The base of a spring contact is also the crimp point for a test lead.
    puck(scene,x,z,.365,.213,.291,gasket)
    lathe(scene,x,z,[[.343,.259],[.349,.301],[.335,.337],[.306,.351],[.241,.351],[.233,.319]],gold)
    puck(scene,x,z,.242,.28,.416,steel)
    puck(scene,x,z,.226,.397,.454,gold)
    puck(scene,x,z,.114,.432,.797,copper)
    coils[i]=part(scene,spring,crown,x,0,z)
    const tip=place(scene,new T.Group(),x,0,z)
    plungers[i]=tip
    lathe(tip,0,0,[[.119,.636],[.119,.759],[.199,.766],[.211,.781],[.211,.825],[.194,.841],
      [.119,.841],[.119,.946],[.158,.963],[.161,1.004],[.129,1.04],[.058,1.068],[0,1.072]],crown)
    // Remote fixed meter sockets.
    puck(scene,mx,mz,.372,-.018,.054,gasket)
    lathe(scene,mx,mz,[[.357,.04],[.369,.078],[.347,.126],[.318,.154],[.232,.154],[.218,.091]],silver)
    puck(scene,mx,mz,.242,.073,.197,dark)
    lathe(scene,mx,mz,[[.229,.18],[.24,.215],[.209,.243],[.147,.243],[.132,.216],[.132,.171]],gold)
    // Board contacts sit over the same four spring tips.
    puck(board,x,z,.296,.219,.247,gasket,.011)
    puck(board,x,z,.268,.235,.278,gold)
    puck(board,x,z,.18,.26,.286,copper,.012)
    puck(board,x,z,.13,.28,.299,crown,.008)
    puck(board,2.2*s,-.36+dir*1.51,.087,.216,.242,steel,.012)
    puck(board,2.2*s,-.36+dir*1.51,.063,.229,.252,silver,.009)
  }
  const jumper=place(scene,new T.Group(),0,0,0)
  const plugs=[]
  for(let i=0;i<2;i++){
    const grip=place(jumper,new T.Group(),0,0,0)
    plugs.push(grip)
    lathe(grip,0,0,[[.194,.878],[.217,.902],[.217,1.054],[.199,1.075],[.179,1.075],[.179,.878],[.194,.878]],silver)
    lathe(grip,0,0,[[.215,1.005],[.23,1.039],[.23,1.215],[.214,1.252],[.177,1.277],[.147,1.308],[.128,1.332],[0,1.332]],cap)
    lathe(grip,0,0,[[.215,.993],[.225,1.009],[.225,1.031],[.215,1.039]],gasket)
  }
  // Removable raceway. The hollow underside straddles the lower pair of
  // wires. The two end walls each have two open-bottom cable cut-outs.
  const lid=place(scene,new T.Group(),0,0,2.237)
  const enamel=mat(0xf9f8f4,.49,0,`
    vec2 q=vec2(abs(local.x)-1.837,local.z);
    float rim=sd(local.xz,vec2(2.127,.663),.217);
    outC*=.994-.048*local.x-.055*local.z-.22*bell(length(q)-.113,.079);
    outC+=.042*bell(rim+.118,.039);
  `)
  const ivory=mat(0xeeeae3,.35,0,`
    outC*=.99-.29*exp(-max(0.,p.y)*11.)-.122*bell(abs(p.y-.62),.083);
    outC+=.038*bell(abs(abs(p.x)-1.657),.039);
  `)
  slab(lid,0,.745,0,4.256,1.326,.217,.202,.086,enamel)
  slab(lid,0,.654,0,4.168,1.251,.169,.057,.021,steel)
  const rubber=mat(0x999892,.22)
  for(const side of [-1,1]){
    const x=side*1.837,z=side*.553
    slab(lid,side*1.84,.316,0,.396,1.173,.137,.631,.041,ivory)
    slab(lid,0,.316,z,2.31,.091,.042,.631,.032,ivory)
    slab(lid,0,.588,z,3.43,.087,.042,.093,.024,ivory)
    // Each short strain relief is open at the bottom, so it can be
    // lifted off the wire together with the rest of the shroud.
    for(const sign of [-1,1]){
      const g=sign*X
      slab(lid,g-sign*.037,.542,side*.625,.558,.038,.016,.112,.014,rubber)
      slab(lid,g-sign*.242,.245,side*.625,.148,.038,.016,.49,.012,rubber)
      slab(lid,g+sign*.192,.245,side*.625,.100,.038,.016,.49,.012,rubber)
    }
    puck(lid,x,0,.127,.835,.853,steel,.005)
    puck(lid,x,0,.104,.845,.869,silver,.01)
    part(lid,new T.CylinderGeometry(.041,.038,.006,6),gasket,x,.869,0)
  }
  const lidShade=new T.ShaderMaterial({
    vertexShader,transparent:true,depthWrite:false,uniforms:{alpha:{value:1}},
    fragmentShader:`
      varying vec3 local;
      varying vec3 p;
      uniform float alpha;
      void main(){
        vec2 d=abs(local.xy)-vec2(1.867,.433);
        float r=max(0.,length(max(d,vec2(0.)))-.178);
        float a=.32*exp(-r*r/.013)+.22*exp(-r*r/.126);
        a*=1.-smoothstep(2.8,3.0,abs(p.x));
        gl_FragColor=vec4(.205,.151,.117,a*alpha);
      }`
  })
  materials.set('lidShade',lidShade)
  const footprint=part(scene,new T.PlaneGeometry(6.1,3.32),lidShade,0,.002,2.29)
  footprint.rotation.x=-Math.PI/2
  const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
  function uncap(u){
    lid.visible=footprint.visible=u<1
    const raise=smooth(u/.275)
    const slide=clamp((u-.25)/.75)
    const x=slide*slide*(17.5+65*slide**16)
    lid.position.set(x,.788*raise,2.237)
    footprint.position.x=x+.052
    lidShade.uniforms.alpha.value=(1-.77*raise)*(1-smooth(x/4.9))
    return 1-smooth((u-.63)/.325)
  }
  // The shader lights one continuous route from the first meter socket to the
  // second, even though two leads and a single removable jumper form that route.
  function insulation(color,id){
    const coat=mat(color,.55,0,`
      float u=mix(pathStart,pathEnd,coord.x);
      float pulse=bell(abs(u-levels.x),.034);
      float shown=1.-smoothstep(levels.x-.008,levels.x+.008,u);
      outC+=enabled*levels.z*(shown*vec3(.028,.056,.064)+pulse*vec3(1.28,.981,.644));
    `,id)
    coat.fragmentShader='uniform float pathStart,pathEnd,enabled;\n'+coat.fragmentShader
    for(const k of ['pathStart','pathEnd','enabled'])coat.uniforms[k]={value:0}
    return coat
  }
  const cordShadow=new T.ShaderMaterial({
    uniforms:{levels,hover:{value:0}},
    vertexShader,transparent:true,depthWrite:false,side:T.DoubleSide,
    fragmentShader:`
      varying vec2 coord;
      varying vec3 p;
      uniform vec4 levels;
      uniform float hover;
      void main(){
        float a=exp(-4.72*coord.y*coord.y)*smoothstep(.0,.148,min(coord.x,1.-coord.x));
        if(p.y>.12&&hover>.5){
          vec2 d=abs(p.xz+vec2(0.,.36))-vec2(2.032,1.398);
          a*=.52*(1.-smoothstep(.205,.285,length(max(d,vec2(0.)))));
        }
        gl_FragColor=vec4(.203,.145,.081,.263*a*(p.y>.12?levels.w:1.));
      }`
  })
  materials.set('shade',cordShadow)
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
  function cable(parent,color,id){
    const body=part(parent,ribbon(M),insulation(color,id))
    const shadow=part(scene,ribbon(1),cordShadow)
    body.frustumCulled=shadow.frustumCulled=false
    return {body,shadow}
  }
  for(let i=1;i<=4;i++)leads[i]=cable(scene,0x33383b,i)
  const bridge=cable(jumper,0xff6510,5)
  const vec=(x,y,z)=>new T.Vector3(x,y,z)
  const pt=vec(),tangent=vec(),axis=vec(),binormal=vec(),normal=vec()
  const up=vec(0,1,0),dir=vec(),right=vec(),curve=new T.CatmullRomCurve3()
  function bend(cord,points,radius,isJump=false,seat=0){
    curve.points=points
    curve.updateArcLengths()
    const g=cord.body.geometry.attributes,h=cord.shadow.geometry.attributes
    dir.subVectors(points.at(-1),points[0])
    if(Math.hypot(dir.x,dir.z)<.01)dir.subVectors(points[2],points[0])
    axis.crossVectors(up,dir).normalize()
    for(let j=0;j<=N;j++){
      const t=j/N
      if(seat===1){
        // Sample both exterior tails with the same spacing and light
        // response regardless of the hidden path's length and torsion.
        curve.getPoint(t,pt)
        curve.getTangent(t,tangent)
        axis.crossVectors(up,tangent).normalize()
      }else{
        curve.getPointAt(t,pt)
        curve.getTangentAt(t,tangent)
        axis.addScaledVector(tangent,-axis.dot(tangent)).normalize()
      }
      binormal.crossVectors(tangent,axis).normalize()
      for(let col=0;col<=M;col++){
        const a=tau*col/M,k=j*(M+1)+col
        normal.copy(axis).multiplyScalar(Math.cos(a)).addScaledVector(binormal,Math.sin(a))
        g.position.setXYZ(k,pt.x+radius*normal.x,pt.y+radius*normal.y,pt.z+radius*normal.z)
        g.normal.setXYZ(k,normal.x,normal.y,normal.z)
        g.uv.setXY(k,t,col/M)
      }
      const horizontal=Math.hypot(tangent.x,tangent.z)
      if(horizontal>.06)right.set(tangent.z/horizontal,0,-tangent.x/horizontal)
      else right.set(dir.z,0,-dir.x).normalize()
      for(let col=0;col<2;col++){
        const u=2*col-1,r=u*(.222+.26*pt.y)*(1-.53*seat)
        h.position.setXYZ(j*2+col,pt.x+right.x*r+.119*pt.y,isJump ? .234:.001,pt.z+right.z*r+.181*pt.y)
        h.uv.setXY(j*2+col,t,u)
      }
    }
    for(const attr of [g.position,g.normal,g.uv,h.position,h.uv])attr.needsUpdate=true
  }
  function route(i,cross,seat){
    const start=pinsAt[i],side=Math.sign(start.x),row=i>2?1:0
    const x=start.x,z=start.z,mz=PORT[row]
    const phase=row?cross:0
    const k=clamp((phase-.125)/.75), swap=k*k*(3-2*k)
    const lift=Math.sin(Math.PI*.5*Math.min(1,phase/.176,(1-phase)/.176))**2
    const rise=lift*(i===3 ? .973 : .318)
    const endX=metersAt[i].x*(1-2*swap)
    const endZ=mz+Math.sin(swap*Math.PI)**2*(i===3?-.39:.114)
    const b=i===3 ? .313*swap : 0
    const points=[]
    const steps=row&&seat?40:20
    for(let j=0;j<=steps;j++){
      const v=j/steps
      const t=1-(1-v)**1.57
      const blend=t*t*(3-2*t)
      const bow=side*(row ? .059 : .457)*Math.sin(t*Math.PI)
      const y=.354+.095*Math.sin(t*Math.PI)+b*4*t*(1-t)+rise*blend-.177*v**7
      const p=vec(x+(endX-x)*t+bow,y,z+(endZ-z)*t)
      if(row&&seat){
        // Keep a straight tail through each slot. Inside the raceway
        // the two cores pass on different levels.
        const hidden=cross>=.5
        const u=clamp((v-.25)*2),turn=smooth(u)
        const inlet=1.57,outlet=2.904
        const z1=v<.25?z+(inlet-z)*4*v:v>.75?outlet+(mz-outlet)*4*(v-.75):
          inlet+(outlet-inlet)*turn+3*.621*u*(1-u)*(1-2*u)
        const lift=smooth((z1-1.58)/.57)*smooth((2.89-z1)/.57)
        const tail=smooth((z1-outlet)/(mz-outlet))
        const y1=.354+lift*(hidden?(i===3?.144:-.124):.02)-tail*.177
        p.x+=(x*(1-(hidden?2:0)*turn)-p.x)*seat
        p.y+=(y1-p.y)*seat
        p.z+=(z1-p.z)*seat
      }
      points.push(p)
    }
    bend(leads[i],points,.106,false,row?seat:0)
  }
  const knots=Array.from({length:7},()=>vec())
  const end=vec(),ray=vec()
  function afloat(from,x,y){
    // The socket centre follows the pointer on a horizontal working plane.
    // At grazing angles stop before the far clip while staying on the ray.
    ray.set(x*2/width-1,1-y*2/height,.5).unproject(camera).sub(camera.position)
    const h=camera.position.y-from.y-.94
    const scale=ray.y<0?Math.min(25,-h/ray.y):25
    return end.copy(camera.position).addScaledVector(ray,scale)
  }
  const bow=vec()
  function attach(from,to,free){
    plugs[0].position.set(from.x,0,from.z)
    plugs[1].position.set(to.x,to.y-from.y,to.z)
    const dx=to.x-from.x,dz=to.z-from.z,d=Math.hypot(dx,dz)
    const close=free?clamp((2.36-d)/1.65):0
    const curl=close*close*(3-2*close)
    // Keep identical geometry when the two seated endpoints are reversed.
    let bx=0,bz=0
    if(free){
      // Keep the loop normal continuous as the moving end crosses the
      // first plug. A sideways arc leaves room for the raised metal ferrule.
      if(!bow.lengthSq())bow.set(-Math.sign(from.x),0,-.1).normalize()
      if(d>.06){
        const side=bow.x*dz-bow.z*dx<0?-1:1
        bow.set(side*dz/d,0,-side*dx/d)
      }
      bx=bow.x*(.78*curl+.235)
      bz=bow.z*(.78*curl+.235)
      // A tight loop projects back on itself. Fade the ribbon before
      // overlapping strips can darken a single point of the ceramic.
      levels.value.w=clamp((d-1.82)/1.03)
    }else{
      bow.set(0,0,0)
      if(dx===0)bx=-Math.sign(from.x)*.406
      else if(dz===0)bz=-.139
      else {bx=.194*dz/dx;bz=-.194}
    }
    function knot(i,t,h,bow){
      const p=knots[i].lerpVectors(from,to,t)
      p.y+=h-1.07
      p.x+=bx*bow
      p.z+=bz*bow
    }
    knot(0,0,1.277,0)
    knot(1,.056,1.537,.232)
    knot(2,.214,free?1.798:1.679,.746)
    knot(3,.5,free?1.968:1.746,1)
    knot(4,.786,free?2.013:1.679,.746)
    knot(5,.944,free?1.646:1.537,.232)
    knot(6,1,1.277,0)
    bend(bridge,knots,.133,true)
  }
  function pulse(cord,on,start,end){
    const u=cord.body.material.uniforms
    u.enabled.value=on?1:0
    u.pathStart.value=start
    u.pathEnd.value=end
  }
  const clamp=x=>Math.min(1,Math.max(0,x))
  const valid=n=>Number.isInteger(n)&&n>=1&&n<=4
  const point=vec()
  let width=0,height=0,dpr=0,lastCross=-1,lastSeat=-1,lastA=0,lastB=0,disposed=false
  function render({lift=1,jumper:insert=1,pins=[1,3],cross=1,yaw=0,pitch=0,zoom=1,progress=0,freeEnd=null,cover=0}={}){
    if(disposed)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const size=Math.max(w,h), minRatio=Math.min(1.5,1080/size)
    const ratio=Math.min(Math.max(globalThis.devicePixelRatio||1,minRatio),2,2304/size)
    if(w!==width||h!==height||ratio!==dpr){
      width=w;height=h;dpr=ratio
      renderer.setDrawingBufferSize(w,h,ratio)
    }
    const a=valid(pins[0])?pins[0]:1
    const drag=lift>=1&&Number.isFinite(freeEnd?.x)&&Number.isFinite(freeEnd?.y)
    const snap=drag&&valid(freeEnd.snap)&&freeEnd.snap!==a
    const free=drag&&!snap
    const b=snap?freeEnd.snap:valid(pins[1])&&pins[1]!==a?pins[1]:a===3?4:3
    lift=clamp(lift)
    insert=clamp(insert)
    cross=clamp(cross)
    cover=clamp(cover)
    const seat=uncap(1-cover)
    // In the fully closed pose only identical exterior tails are shown.
    // Replace the interior with its actual route the moment the lid rises.
    const wiring=cover===1?0:cross
    if(lastCross!==wiring||lastSeat!==seat)for(let i=1;i<=4;i++){
      if(lastCross<0||i>2)route(i,wiring,seat)
    }
    lastCross=wiring
    lastSeat=seat
    // A board can only occupy the pins before the jumper is lowered.
    const drop=drag?0:1-insert*Math.min(1,Math.max(0,(lift-.76)/.24))
    board.visible=lift<1
    board.position.set(0,.925+lift*1.60+lift**4*7.85,-(lift**4)*6.38)
    jumper.visible=drop<1
    const approach=clamp((drop-.169)/.831)
    jumper.position.set(a===1?Math.sin(approach*Math.PI)**2*.562:0,drop*1.28+drop**4*8.4,-(approach**4)*5.5)
    bridge.shadow.visible=drop<.235
    cordShadow.uniforms.hover.value=free?1:0
    for(let i=1;i<=4;i++){
      const compression=.149*Math.max(0,1-lift*10.8)
      plungers[i].position.y=-compression
      coils[i].scale.y=1-compression/.341
      coils[i].position.y=.442*(1-coils[i].scale.y)
      pulse(leads[i],(i<3||cover===0)&&(i===a||i===b),i===a ? .31:.615,i===a?0:1)
    }
    pulse(bridge,true,.31,.615)
    const closed=!drag&&drop<.001 && progress>0 && (cross===0||cross===1)
    levels.value.set(clamp(progress),Math.max(0,1-lift*2),closed?1:0,Math.max(0,1-drop/.235))
    const az=yaw-.097,angle=Math.min(1.12,Math.max(.14,.622+pitch)),distance=27
    const aim=.849*Math.sin(angle), cx=aim*Math.sin(az), cz=aim*Math.cos(az)
    camera.position.set(cx+Math.sin(az)*Math.sin(angle)*distance,.18+Math.cos(angle)*distance,cz+Math.cos(az)*Math.sin(angle)*distance)
    camera.up.set(-Math.sin(az),0,-Math.cos(az))
    camera.lookAt(cx,.18,cz)
    camera.aspect=w/h
    const c=Math.abs(Math.cos(az)),s=Math.abs(Math.sin(az))
    const span=Math.max(8.04/camera.aspect,8.15,(W*c+D*s+.86)/camera.aspect,(D*c+W*s)*Math.cos(angle)+1.18)
    camera.fov=360/Math.PI*Math.atan(span/(distance*2))
    camera.zoom=Math.max(.2,zoom)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if(free||lastA!==a||lastB!==b){
      const from=pinsAt[a]
      attach(from,free?afloat(from,freeEnd.x,freeEnd.y):pinsAt[b],free)
      lastA=a
      lastB=free?0:b
    }
    renderer.render(scene,camera)
  }
  function project(n,kind='pin'){
    if(!pinsAt[n]||!width||disposed)return null
    point.copy(kind==='meter'?metersAt[n]:pinsAt[n])
    if(kind==='board')point.set(point.x,board.position.y+.299,point.z+board.position.z)
    else if(kind!=='meter')point.y+=plungers[n].position.y
    point.project(camera)
    return {x:(point.x+1)*width/2,y:(1-point.y)*height/2}
  }
  function pick(x,y){
    if(disposed||!width||x<0||y<0||x>width||y>height)return 0
    let hit=0,nearest=Infinity
    for(let n=1;n<=4;n++){
      const tip=project(n)
      point.copy(pinsAt[n])
      point.y=.35
      point.project(camera)
      const dx=(point.x+1)*width/2-tip.x,dy=(1-point.y)*height/2-tip.y
      const px=x-tip.x,py=y-tip.y
      const t=clamp((px*dx+py*dy)/(dx*dx+dy*dy||1))
      const d=Math.hypot(px-t*dx,py-t*dy)
      const scale=height*camera.projectionMatrix.elements[5]/54
      const radius=Math.min(.79*scale,Math.max(22,.36*scale))
      if(d<radius&&d<nearest){nearest=d;hit=n}
    }
    return hit
  }
  function destroy(){
    if(disposed)return
    disposed=true
    for(const g of geometries)g.dispose()
    for(const m of materials.values())m.dispose()
    renderer.dispose()
  }
  return {render,project,pick,destroy}
}
