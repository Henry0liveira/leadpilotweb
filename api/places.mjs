const fields='places.id,places.displayName,places.formattedAddress,places.businessStatus,places.websiteUri,places.nationalPhoneNumber,places.internationalPhoneNumber,places.rating,places.userRatingCount,places.googleMapsUri,places.attributions,nextPageToken';
const limits=new Map();
export function createHandler({fetchImpl=fetch,env=process.env,now=Date.now}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Método não permitido.'});}
  const token=req.headers.authorization;
  if(typeof token!=='string'||!/^Bearer [A-Za-z0-9_.-]+$/.test(token))return res.status(401).json({error:'Entre na sua conta.'});
  const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key,GOOGLE_PLACES_API_KEY:google}=env;
  if(!url||!key||!google)return res.status(503).json({error:'Integração indisponível.'});
  try{
   const {category,city,pageToken,limit=20,placeId,placeIds,studioDetails=false}=req.body||{};
   const batch=placeIds!==undefined;
   const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
   if(batch&&(!Array.isArray(placeIds)||!placeIds.length||placeIds.length>6||!placeIds.every(validId)||placeId!==undefined))return res.status(400).json({error:'Selecione até seis fichas válidas.'});
   const details=placeId!==undefined;
   if(details&&(typeof placeId!=='string'||!/^[A-Za-z0-9_-]{5,200}$/.test(placeId)))return res.status(400).json({error:'Identificador inválido.'});
   if(![20,40,60].includes(limit))return res.status(400).json({error:'Limite inválido.'});
   if(!details&&!batch&&(typeof city!=='string'||typeof category!=='string'||!city.trim()||!category.trim()||city.length>120||category.length>100||(pageToken!=null&&(typeof pageToken!=='string'||pageToken.length>4096))))return res.status(400).json({error:'Informe cidade e segmento válidos.'});
   const base=url.replace(/\/$/,'');const headers={apikey:key,Authorization:token};
   const auth=await fetchImpl(base+'/auth/v1/user',{headers,signal:AbortSignal.timeout(8000)});
   if(!auth.ok)return res.status(401).json({error:'Sessão inválida.'});
   const user=await auth.json();
   if(!user.id||user.is_anonymous)return res.status(403).json({error:'Acesso não autorizado.'});
   const membership=await fetchImpl(base+'/rest/v1/workspace_members?select=user_id,workspace_owner_id&user_id=eq.'+encodeURIComponent(user.id)+'&limit=1',{headers,signal:AbortSignal.timeout(8000)});
   const memberships=membership.ok?await membership.json():[];const member=memberships.find(m=>m.user_id===user.id);if(!member)return res.status(403).json({error:'Acesso restrito à equipe LeadPilot.'});
   const time=now();for(const [id,v] of limits)if(time-v.start>=3600000)limits.delete(id);
   const quota=limits.get(user.id)||{start:time,last:0,count:0};
   if(batch){
    if(!member.workspace_owner_id)return res.status(403).json({error:'Workspace indisponível.'});
    const ids=[...new Set(placeIds)];
    if(quota.count+ids.length>30||(quota.count&&time-quota.last<2500))return res.status(429).json({error:'Limite de consultas atingido. Atualize a ficha depois.'});
    const params=new URLSearchParams({select:'google_place_id',owner_id:'eq.'+member.workspace_owner_id,google_place_id:'in.('+ids.join(',')+')'});
    const owned=await fetchImpl(base+'/rest/v1/leads?'+params,{headers,signal:AbortSignal.timeout(6000)});
    if(!owned.ok)return res.status(403).json({error:'Não foi possível verificar os leads.'});
    const allowed=new Set((await owned.json()).map(x=>x.google_place_id));
    if(ids.some(x=>!allowed.has(x)))return res.status(403).json({error:'Ficha fora do workspace.'});
    limits.set(user.id,{start:quota.start,last:time,count:quota.count+ids.length});
    const results=await Promise.allSettled(ids.map(async id=>{const r=await fetchImpl('https://places.googleapis.com/v1/places/'+encodeURIComponent(id),{headers:{'X-Goog-Api-Key':google,'X-Goog-FieldMask':'id,displayName,formattedAddress,websiteUri,nationalPhoneNumber,internationalPhoneNumber,googleMapsUri,primaryTypeDisplayName,attributions'},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('place unavailable');const p=await r.json();return {id,name:p.displayName?.text||'',category:p.primaryTypeDisplayName?.text||'',address:p.formattedAddress||'',phone:p.nationalPhoneNumber||p.internationalPhoneNumber||null,website:p.websiteUri||null,maps:p.googleMapsUri||null,attributions:p.attributions||[]};}));
    return res.status(200).json({places:results.filter(x=>x.status==='fulfilled').map(x=>x.value),unavailable:ids.filter((x,i)=>results[i].status==='rejected')});
   }
   if(quota.count+limit/20>30||(quota.count&&time-quota.last<2500))return res.status(429).json({error:'Limite de consultas atingido. Aguarde antes de pesquisar novamente.'});
   limits.set(user.id,{start:quota.start,last:time,count:quota.count+limit/20});
   if(details){
    const detailMask='id,displayName,formattedAddress,websiteUri,nationalPhoneNumber,internationalPhoneNumber,rating,userRatingCount,googleMapsUri,primaryTypeDisplayName,attributions';
     const getDetails=mask=>fetchImpl('https://places.googleapis.com/v1/places/'+encodeURIComponent(placeId),{headers:{'X-Goog-Api-Key':google,'X-Goog-FieldMask':mask,'Accept-Language':'pt-BR'},signal:AbortSignal.timeout(10000)});
     let r=await getDetails(detailMask+(studioDetails===true?',photos,reviews,regularOpeningHours':''));
     let notice='';
     if(studioDetails===true){console.info('[studio-places] details',JSON.stringify({status:r.status||200}));if(!r.ok&&[400,403].includes(r.status)){notice='A ficha completa foi recusada (HTTP '+r.status+'). Tentando ficha com fotos, sem avaliações completas.';r=await getDetails(detailMask+',photos');}}

    if(!r.ok)return res.status(r.status===429?429:502).json({error:'Não foi possível consultar a ficha (HTTP '+r.status+').'});
    const p=await r.json();
     let photos=[];
     if(studioDetails===true){
      photos=(p.photos||[]).slice(0,6).map(x=>({name:x.name,googleMapsUri:x.googleMapsUri||null,authorAttributions:x.authorAttributions||[]}));
      await Promise.allSettled(photos.slice(0,3).map(async x=>{
       try{
        if(typeof x.name!=='string'||!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(x.name))throw Error('invalid_photo_reference');
        const media=await fetchImpl('https://places.googleapis.com/v1/'+x.name+'/media?maxWidthPx=1200&skipHttpRedirect=true',{headers:{'X-Goog-Api-Key':google},signal:AbortSignal.timeout(8000)});
        console.info('[studio-places] photo',JSON.stringify({status:media.status||200}));
        if(!media.ok){x.error='Google Photos HTTP '+media.status;return;}
        const body=await media.json();const u=new URL(body.photoUri);
        if(u.protocol!=='https:'||!/(^|\.)googleusercontent\.com$/.test(u.hostname))throw Error('invalid_photo_uri');
        x.url=u.href;
       }catch(e){x.error=e.name==='TimeoutError'?'Tempo limite da foto':'Foto não pôde ser exibida';console.warn('[studio-places] photo failed',JSON.stringify({reason:e.name==='TimeoutError'?'timeout':'invalid_or_unavailable'}));}
      }));
      console.info('[studio-places] result',JSON.stringify({photos:photos.length,loaded:photos.filter(x=>x.url).length,reviewCount:(p.reviews||[]).length}));
     }
     return res.status(200).json({place:{id:p.id,name:p.displayName?.text||'',category:p.primaryTypeDisplayName?.text||'',address:p.formattedAddress||'',phone:p.nationalPhoneNumber||p.internationalPhoneNumber||null,website:p.websiteUri||null,rating:p.rating??null,reviews:p.userRatingCount??null,maps:p.googleMapsUri||null,attributions:p.attributions||[],...(studioDetails===true?{photos,notice,reviewDetails:(p.reviews||[]).slice(0,5).map(x=>({rating:x.rating,googleMapsUri:x.googleMapsUri||null,text:x.text?.text||'',authorAttribution:x.authorAttribution||{},relativePublishTimeDescription:x.relativePublishTimeDescription||''})),hours:p.regularOpeningHours?.weekdayDescriptions||[]}: {})}});
   }
   const places=[],seen=new Set();let cursor=pageToken||null,notice='';
   for(let i=0;i<limit/20;i++){
    const r=await fetchImpl('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':google,'X-Goog-FieldMask':fields},body:JSON.stringify({textQuery:category.trim()+' em '+city.trim()+', Brasil',languageCode:'pt-BR',regionCode:'BR',pageSize:20,...(cursor?{pageToken:cursor}:{})}),signal:AbortSignal.timeout(10000)});
    if(!r.ok){if(places.length){notice='Consulta parcial: o Google recusou a próxima página (HTTP '+r.status+').';break;}return res.status(r.status===429?429:502).json({error:r.status===429?'Limite da API Google atingido.':'Google Places recusou a consulta (HTTP '+r.status+'). Verifique faturamento, restrições da chave e Places API (New).'});}
    const data=await r.json();if(data.places!=null&&!Array.isArray(data.places))throw Error('Formato inválido');
    for(const p of data.places||[]){if(!p?.id||seen.has(p.id)||p.businessStatus==='CLOSED_PERMANENTLY')continue;seen.add(p.id);places.push({id:p.id,name:p.displayName?.text||'',address:p.formattedAddress||'',phone:p.nationalPhoneNumber?.trim()||p.internationalPhoneNumber?.trim()||null,phoneChecked:true,website:p.websiteUri?.trim()||null,websiteChecked:true,rating:p.rating??null,reviews:p.userRatingCount??null,maps:p.googleMapsUri||null,attributions:p.attributions||[]});}
    cursor=data.nextPageToken||null;if(!cursor)break;
   }
   return res.status(200).json({places,nextPageToken:cursor,notice,coverage:{total:places.length,withPhone:places.filter(p=>p.phone).length,withWebsite:places.filter(p=>p.website).length}});
  }catch{return res.status(502).json({error:'Não foi possível consultar os estabelecimentos.'});}
 };
}
export default createHandler();
