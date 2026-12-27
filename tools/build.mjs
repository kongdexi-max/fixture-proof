import {fileURLToPath} from 'node:url';
import {build,transform} from 'esbuild';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';

const path=name=>new URL('../'+name,import.meta.url);
const text=name=>readFile(path(name),'utf8');
const bundle=await build({
  entryPoints:[fileURLToPath(path('web/main.mjs'))],
  bundle:true,format:'iife',minify:true,charset:'utf8',target:'es2022',
  loader:{'.eprj3':'binary','.epcb2':'binary'},write:false,legalComments:'inline'
});
const license=(await Promise.all(['LICENSE','node_modules/three/LICENSE'].map(text))).join('\n');
const script='/*!\n'+license.replaceAll('*/','* /')+'\n*/\n'+bundle.outputFiles[0].text;
const hash=createHash('sha256').update(script).digest('hex').slice(0,16);
const name='work-'+hash+'.js';
const styles=(await Promise.all(['base','story','desk','timing'].map(n=>text('web/'+n+'.css')))).join('\n');
const css=await transform(styles,{loader:'css',minify:true,charset:'utf8',target:'es2022'});
if (css.warnings.length) throw Error(css.warnings[0].text);
const html=(await text('web/index.html')).replace('/* styles */',()=>css.code).replace('./main.mjs','./'+name);
const output=new Map([['index.html',html],[name,script]]);
const serve=process.argv.includes('--serve');
if(!serve) {
  await mkdir(path('dist'),{recursive:true});
  for (const [file,body] of [...output].reverse()) await writeFile(path('dist/'+file),body);
  console.log('已生成 dist/index.html 和 dist/'+name);
} else {
  const port=Number(process.env.PORT||4173);
  const server=createServer((req,res)=>{
    const key=req.url.split('?')[0].slice(1)||'index.html';
    if (!['GET','HEAD'].includes(req.method) || !output.has(key)) {res.writeHead(404);res.end();return}
    res.writeHead(200,{
      'Content-Type':(key.endsWith('.html')?'text/html':'text/javascript')+'; charset=utf-8',
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; base-uri 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; connect-src 'none'; form-action 'none'; frame-ancestors 'none'"
    });
    res.end(req.method==='HEAD'?'':output.get(key));
  });
  server.listen(port,'127.0.0.1',()=>console.log('打开 http://127.0.0.1:'+server.address().port+'/'));
}
