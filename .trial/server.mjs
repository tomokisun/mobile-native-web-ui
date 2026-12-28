import http from 'node:http';
let reports = Array.from({length: 40}, (_, i) => ({ id: String(i+1), site: `第${i+1}工区`, body: `作業内容 ${i+1}`, weather: 'sunny', comments: [] })).reverse();
const seen = new Set();
http.createServer(async (q, r) => {
  let b=''; for await (const c of q) b+=c;
  const h={'Access-Control-Allow-Origin': q.headers.origin ?? '*','Access-Control-Allow-Headers':'Authorization, Content-Type, Idempotency-Key','Access-Control-Allow-Methods':'GET,POST,DELETE','Content-Type':'application/json'};
  const send=(s,o)=>{console.log(new Date().toISOString(),q.method,q.url,s,q.headers.authorization??'-');r.writeHead(s,h);r.end(o===undefined?'':JSON.stringify(o));};
  if(q.method==='OPTIONS') return send(204);
  if(!q.headers.authorization || q.headers.authorization==='Bearer ') return send(401,{message:'login'});
  const u=new URL(q.url,'http://x'); const p=u.pathname.split('/').filter(Boolean);
  if(q.method==='GET'&&p.length===1){const o=Number(u.searchParams.get('offset')??0);return send(200,{items:reports.slice(o,o+15),next:o+15<reports.length?o+15:null});}
  const x=reports.find(v=>v.id===p[1]);
  if(q.method==='GET') return x?send(200,x):send(404,{message:'no'});
  const k=q.headers['idempotency-key']; if(k&&seen.has(k)) return send(200,{}); if(k) seen.add(k);
  const d=JSON.parse(b||'{}');
  if(p[2]==='comments'){x.comments.push(d.text);return send(200,{});}
  if(!d.site) return send(422,{message:'現場名が必要です'});
  const n={id:String(reports.length+1),comments:[],...d};reports=[n,...reports];send(201,n);
}).listen(8787);
