const limits=new Map();
export function createHandler({fetchImpl=fetch,env=process.env,now=Date.now}={}){
 return async function(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'Método não permitido.'});
  const token=req.headers.authorization;
  if(typeof token!=='string'||!/^Bearer [A-Za-z0-9_.-]+$/.test(token))return res.status(401).json({error:'Entre na sua conta.'});
  const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key,GOOGLE_PLACES_API_KEY:google}=env;
  if(!url||!key||!google)return res.status(503).json({error:'Google Places indisponível.'});
  const name=req.body?.name;
  if(typeof name!=='string'||!/^places\/[A-Za-z0-9_-]{5,200}\/photos\/[A-Za-z0-9_-]{5,1500}$/.test(name))return res.status(400).json({error:'Foto inválida.'});
  try{
   const base=url.replace(/\/$/,''),headers={apikey:key,Authorization:token};
   const auth=await fetchImpl(base+'/auth/v1/user',{headers,signal:AbortSignal.timeout(6000)});
   if(!auth.ok)return res.status(401).json({error:'Sessão inválida.'});
   const u=await auth.json();if(!u.id||u.is_anonymous)return res.status(403).json({error:'Acesso não autorizado.'});
   const member=await fetchImpl(base+'/rest/v1/workspace_members?select=user_id&user_id=eq.'+encodeURIComponent(u.id)+'&limit=1',{headers,signal:AbortSignal.timeout(6000)});
   if(!member.ok||!(await member.json()).some(x=>x.user_id===u.id))return res.status(403).json({error:'Acesso não autorizado.'});
   const t=now();for(const [id,q] of limits)if(t-q.start>3600000)limits.delete(id);
   const q=limits.get(u.id)||{start:t,count:0};if(q.count>=30)return res.status(429).json({error:'Limite de fotos atingido.'});limits.set(u.id,{...q,count:q.count+1});
   const photo=await fetchImpl('https://places.googleapis.com/v1/'+name+'/media?maxWidthPx=1200&skipHttpRedirect=true',{headers:{'X-Goog-Api-Key':google},signal:AbortSignal.timeout(10000)});
   console.info('[studio-photo] media',JSON.stringify({status:photo.status||200}));if(!photo.ok)return res.status(502).json({error:'Google Photos recusou a consulta (HTTP '+photo.status+').'});
   const p=await photo.json();const uri=new URL(p.photoUri);
   if(uri.protocol!=='https:'||!/(^|\.)googleusercontent\.com$/.test(uri.hostname))throw Error('invalid photo url');
   return res.status(200).json({url:uri.href});
  }catch{return res.status(502).json({error:'Não foi possível consultar a foto.'});}
 };
}
export default createHandler();
