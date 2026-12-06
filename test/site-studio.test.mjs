import test from 'node:test';
import assert from 'node:assert/strict';
import {extractHtml,createHandler} from '../api/site-studio.mjs';
const html='<!DOCTYPE html><html><head><title>Demo</title></head><body>Demo</body></html>';
const spec={layout:'editorial',visual:'architecture',headline:'Espaços com propósito',subtitle:'Conheça a proposta',services:[{title:'Projetos',description:'Planejamento de ambientes'},{title:'Interiores',description:'Soluções para espaços'},{title:'Consultoria',description:'Orientação personalizada'}],accent:'sand',about:'Uma proposta de arquitetura.'};
const id='12345678-1234-1234-1234-123456789012';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',OPENROUTER_API_KEY:'test-secret'};
const call=async(handler,body={},authorization='Bearer token')=>{
 const response={statusCode:0,body:null,setHeader(){},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}};
 await handler({method:'POST',headers:{authorization},body},response);return response;
};
const input={leadId:id,prompt:'Crie um site',confirmed:true};
test('extracts complete HTML and rejects truncated output',()=>{assert.equal(extractHtml('~~~html\n'+html+'\n~~~'),html);assert.throws(()=>extractHtml('<html><body>'));});
test('requires session and consent without calling provider',async()=>{const handler=createHandler({env,fetchImpl:async()=>{throw Error('unexpected');}});assert.equal((await call(handler,input,'')).statusCode,401);assert.equal((await call(handler,{...input,confirmed:false})).statusCode,400);});
test('checks membership and owned lead, sends only allowed fields to OpenRouter',async()=>{
 const requests=[];const handler=createHandler({env,fetchImpl:async(url,options)=>{
 requests.push({url:String(url),options});
 if(String(url).endsWith('/auth/v1/user'))return Response.json({id:'member'});
 if(String(url).includes('workspace_members'))return Response.json([{workspace_owner_id:'owner'}]);
 if(String(url).includes('/rest/v1/leads'))return Response.json([{business_name:'Empresa',category:'Arquitetura',city:'Taubaté',phone:'PRIVATE',notes:'PRIVATE'}]);
 return Response.json({choices:[{message:{content:JSON.stringify(spec)},finish_reason:'stop'}]});
 }});
 const res=await call(handler,input);assert.equal(res.statusCode,200);assert.match(res.body.html,/LP_DESIGN_V2/);assert.match(res.body.html,/Espaços com propósito/);assert.match(requests[2].url,/owner_id=eq.owner/);
 assert.equal(requests[3].url,'https://openrouter.ai/api/v1/chat/completions');
 const body=JSON.parse(requests[3].options.body);assert.equal(body.model,'openrouter/free');assert.ok(!JSON.stringify(body).includes('PRIVATE'));assert.equal(requests[3].options.headers.Authorization,'Bearer test-secret');
});
test('blocks nonmembers, missing key, inaccessible and reference-only leads',async()=>{
 for(const [member,key,leads,expected] of [[[],true,[],403],[[{workspace_owner_id:'owner'}],false,[],503],[[{workspace_owner_id:'owner'}],true,[],404],[[{workspace_owner_id:'owner'}],true,[{business_name:'Estabelecimento Google Maps'}],400]]){
 const h=createHandler({env:{...env,OPENROUTER_API_KEY:key?'test':''},fetchImpl:async u=>{if(u.includes('/auth/'))return Response.json({id:'member'});if(u.includes('workspace_members'))return Response.json(member);if(u.includes('/rest/v1/leads'))return Response.json(leads);throw Error('provider should not run');}});
 assert.equal((await call(h,input)).statusCode,expected);
 }
});
test('provider failure does not expose credential or upstream response',async()=>{
 const h=createHandler({env,fetchImpl:async u=>{if(u.includes('/auth/'))return Response.json({id:'member'});if(u.includes('workspace_members'))return Response.json([{workspace_owner_id:'owner'}]);if(u.includes('/rest/v1/leads'))return Response.json([{business_name:'Empresa'}]);return new Response('test-secret',{status:401});}});
 const r=await call(h,input);assert.equal(r.statusCode,502);assert.ok(!JSON.stringify(r.body).includes('test-secret'));
});

test('timeout retries with premium blueprint for a new site',async()=>{
 let attempts=0;const h=createHandler({env,fetchImpl:async(u,o)=>{
 if(u.includes('/auth/'))return Response.json({id:'member'});
 if(u.includes('workspace_members'))return Response.json([{workspace_owner_id:'owner'}]);
 if(u.includes('/rest/v1/leads'))return Response.json([{business_name:'Empresa <teste>',category:'Arquitetura'}]);
 const b=JSON.parse(o.body);attempts++;
 if(attempts===1){assert.equal(b.max_tokens,3600);assert.equal(b.response_format.type,'json_object');assert.equal(b.provider.require_parameters,true);throw new DOMException('timeout','TimeoutError');}
 assert.equal(b.max_tokens,2300);assert.equal(b.model,'openrouter/free');
 return Response.json({choices:[{message:{content:JSON.stringify(spec)}}]});
 }});
 const r=await call(h,input);assert.equal(attempts,2);assert.equal(r.statusCode,200);assert.equal(r.body.mode,'studio');assert.match(r.body.html,/Espaços com propósito/);assert.match(r.body.html,/Empresa &lt;teste&gt;/);assert.ok(!r.body.html.includes('Empresa <teste>'));
});
test('two failed edits never replace original HTML',async()=>{
 let attempts=0;const h=createHandler({env,fetchImpl:async(u)=>{
 if(u.includes('/auth/'))return Response.json({id:'member'});
 if(u.includes('workspace_members'))return Response.json([{workspace_owner_id:'owner'}]);
 if(u.includes('/rest/v1/leads'))return Response.json([{business_name:'Empresa'}]);
 attempts++;throw new DOMException('timeout','TimeoutError');
 }});
 const r=await call(h,{...input,html});assert.equal(attempts,2);assert.equal(r.statusCode,502);assert.match(r.body.error,/versão anterior/);assert.equal(r.body.html,undefined);
});

test('premium layouts use distinct compositions and preserve blueprint context',async()=>{
 const {renderBlueprint,readBlueprint}=await import('../api/site-studio-blueprint.mjs');
 const company={business_name:'Studio <X>',category:'Arquitetura'};
 for(const style of ['editorial','modern','bold']){
  const site=renderBlueprint(JSON.stringify(spec),company,{style});
  assert.match(site,new RegExp('<body class="'+style+'"'));
  assert.match(site,/data-lp-cover/);assert.match(site,/id="servicos"/);assert.match(site,/prefers-reduced-motion/);
  assert.equal(readBlueprint(site).layout,style);assert.ok(!site.includes('Studio <X>'));
 }
 assert.throws(()=>renderBlueprint(JSON.stringify({...spec,services:[]}),company));
});
test('custom mode does not silently return a tiny generic page',async()=>{
 const h=createHandler({env,fetchImpl:async u=>{
 if(u.includes('/auth/'))return Response.json({id:'member'});
 if(u.includes('workspace_members'))return Response.json([{workspace_owner_id:'owner'}]);
 if(u.includes('/rest/v1/leads'))return Response.json([{business_name:'Empresa'}]);
 return Response.json({choices:[{message:{content:html}}]});
 }});
 const r=await call(h,{...input,mode:'custom'});assert.equal(r.statusCode,502);assert.equal(r.body.html,undefined);
});

test('normalizes wrapped, translated and partial briefs without fabricating missing services',async()=>{
 const {normalizeBlueprint,renderBlueprint,readBlueprint}=await import('../api/site-studio-blueprint.mjs');
 const raw='~~~json\n'+JSON.stringify({briefing:{hero:{title:'Um novo espaço',description:'Conheça as possibilidades'},servicos:[{titulo:'Projetos',descricao:'A confirmar com a empresa'}]}})+'\n~~~';
 const normalized=normalizeBlueprint(raw);assert.equal(normalized.headline,'Um novo espaço');assert.equal(normalized.services.length,1);
 const site=renderBlueprint(raw,{business_name:'Empresa',category:'Arquitetura'});assert.equal(readBlueprint(site).services.length,1);
 assert.equal(normalizeBlueprint([{type:'text',text:JSON.stringify({headline:'Nova manchete'})}],spec).headline,'Nova manchete');
 assert.equal(normalizeBlueprint('{"headline":"Novo","subtitle":"Texto","services":["Projetos"],}',null).services[0].description,'');
 assert.throws(()=>normalizeBlueprint('sem json'),/brief_no_json/);
});
test('invalid first response receives a different structured repair prompt',async()=>{
 let attempts=0;const handler=createHandler({env,fetchImpl:async(u,o)=>{
 if(u.includes('/auth/'))return Response.json({id:'member'});
 if(u.includes('workspace_members'))return Response.json([{workspace_owner_id:'owner'}]);
 if(u.includes('/rest/v1/leads'))return Response.json([{business_name:'Empresa'}]);
 const body=JSON.parse(o.body);attempts++;
 assert.equal(body.response_format.type,'json_object');
 if(attempts===1)return Response.json({model:'mock',choices:[{message:{content:'texto inválido'},finish_reason:'stop'}]});
 assert.match(body.messages[0].content,/Obrigatório/);
 return Response.json({choices:[{message:{content:[{type:'text',text:JSON.stringify({title:'Título',subtitle:'Texto',services:[{name:'Serviço'}]})}]}}]});
 }});
 const r=await call(handler,input);assert.equal(attempts,2);assert.equal(r.statusCode,200);assert.match(r.body.html,/Título/);
});
