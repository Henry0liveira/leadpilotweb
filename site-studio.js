import {accessToken,user} from './supabase.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emptyPrompt='Crie um site institucional moderno, responsivo, com apresentação da empresa, serviços, diferenciais e chamada para contato.';
let owner=null,selected='',projects=new Map(),busy=false,requestId=0,formPrompt='',confirmed=false,status='',device='desktop',tab='preview',generationMode='studio',designStyle='auto',research=null,researchBusy=false;
function setOwner(id){
 if(owner===id)return;
 requestId++;owner=id;selected='';projects=new Map();busy=false;formPrompt='';confirmed=false;status='';device='desktop';tab='preview';generationMode='studio';designStyle='auto';research=null;researchBusy=false;
 if(!id)return;
 try{const raw=JSON.parse(localStorage.getItem('lp.site-studio.'+id)||'{}');for(const [k,v] of Object.entries(raw)){if(v&&typeof v.html==='string'&&v.html.length<=180000)projects.set(k,{html:v.html,history:Array.isArray(v.history)?v.history.filter(x=>typeof x==='string').slice(-6):[],cover:typeof v.cover==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v.cover)&&v.cover.length<1500000?v.cover:''});}}catch{}
}
function persist(){try{localStorage.setItem('lp.site-studio.'+owner,JSON.stringify(Object.fromEntries(projects)));return true;}catch{return false;}}
export function resetStudio(){setOwner(null);}
export function selectStudioLead(id,leadId){setOwner(id);if(busy)return;selected=String(leadId);formPrompt='';confirmed=false;status='';research=null;researchBusy=false;}
const safeLink=value=>{try{const u=new URL(value);return u.protocol==='https:'||u.protocol==='http:'?u.href:'';}catch{return '';}};
const getProject=()=>projects.get(selected)||{html:'',history:[],cover:''};
const withCover=(html,cover)=>{if(!cover||!html.includes('data-lp-cover'))return html;const doc=new DOMParser().parseFromString(html,'text/html');const target=doc.querySelector('[data-lp-cover]');if(!target)return html;const image=doc.createElement('img');image.className='cover-image';image.alt='Imagem fornecida para o demonstrativo';image.src=cover;target.replaceChildren(image);const caption=doc.querySelector('[data-lp-caption]');if(caption)caption.textContent='Imagem fornecida';return '<!DOCTYPE html>'+doc.documentElement.outerHTML;};
const previewDocument=html=>{
 const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; media-src 'none'";
 return '<!doctype html><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+html.replace(/^\s*<!doctype html\s*>/i,'');
};
function researchMarkup(lead){
 const data=research?.leadId===selected?research.data:null;
 const link=(url,label)=>safeLink(url)?'<a href="'+esc(safeLink(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':'';
 if(!selected)return '';
 const maps=lead?.google_place_id?'https://www.google.com/maps/search/?api=1&query=Google&query_place_id='+encodeURIComponent(lead.google_place_id):'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([lead?.business_name,lead?.city].filter(Boolean).join(' '));
 if(!data)return '<div class="ss-research"><strong>Pesquisa comercial · Google Maps</strong><p>Consulte telefone, avaliação, fotos, site e horário na ficha ao vivo.</p><button type="button" class="btn outline small" data-ss-research '+(researchBusy||busy?'disabled':'')+'>'+(researchBusy?'Consultando…':'Consultar ficha do lead')+'</button> '+link(maps,'Abrir Google Maps')+'<small>'+esc(research?.error||'Dados de Maps são somente referência, não são copiados ao site ou enviados ao Gemini.')+'</small></div>';
 const social=/instagram\.com|facebook\.com|linkedin\.com|tiktok\.com/i.test(data.website||'');
 return '<div class="ss-research"><strong>Google Maps · ficha ao vivo</strong><h3>'+esc(data.name)+'</h3><p>'+esc(data.address||'Endereço não informado')+'</p><p>Telefone: '+esc(data.phone||'Não informado')+'</p><p>Nota: '+esc(data.rating??'—')+' / 5 · '+esc(data.reviews??'—')+' avaliações</p><p>'+link(data.website,social?'Rede social informada':'Site informado')+' '+link(data.maps||maps,'Ver ficha e avaliações')+'</p><small>Outras redes sociais não são fornecidas diretamente pelo Places. Confirme em fonte própria.</small><div class="ss-map-photos">'+(data.photos||[]).map((p,i)=>'<figure><button type="button" class="btn outline small" data-ss-photo="'+i+'" '+(p.url?'disabled':'')+'>'+(p.url?'Foto consultada':'Ver foto '+(i+1))+'</button>'+(safeLink(p.url)?'<img src="'+esc(safeLink(p.url))+'" alt="Foto da ficha Google Maps" referrerpolicy="no-referrer">':'')+'<figcaption>'+ (p.authorAttributions||[]).map(a=>link(a.uri,a.displayName||'Autor')||esc(a.displayName||'Autor')).join(' · ')+'</figcaption></figure>').join('')+'</div>'+ (data.reviewDetails||[]).map(r=>'<div class="ss-review"><strong>'+esc(r.rating)+' ★ · '+(link(r.authorAttribution?.uri,r.authorAttribution?.displayName||'Autor')||esc(r.authorAttribution?.displayName||'Autor'))+'</strong><small>'+esc(r.relativePublishTimeDescription)+'</small><p>'+esc(r.text)+'</p></div>').join('')+'<small>Fonte: Google Maps. '+(data.attributions||[]).map(a=>link(a.providerUri,a.provider||'Fonte')||esc(a.provider||'')).join(' · ')+' Fotos e avaliações exibidas para consulta temporária. Utilize material próprio ou licenciado no demonstrativo.</small></div>';
}
export function studioMarkup(id,leads){
 setOwner(id);
 if(selected&&!leads.some(l=>String(l.id)===selected)&&leads.length&&!busy)selected='';
 const p=getProject();
 const lead=leads.find(l=>String(l.id)===selected);
 const options=leads.map(l=>'<option value="'+esc(l.id)+'" '+(String(l.id)===selected?'selected':'')+'>'+esc(l.business_name)+' · '+esc(l.category||'Empresa')+'</option>').join('');
 return '<section class="panel site-studio"><div class="ss-top"><div><div class="panel-kicker">ORBYTA · WEBSITE STUDIO</div><h2>Da oportunidade ao demonstrativo.</h2><p>Direção de arte, layouts responsivos e conteúdo personalizado. Sem HTML simplificado como fallback.</p></div><span class="ss-model">✦ Google Gemini</span></div><div class="ss-layout"><div class="ss-controls"><label>Lead do CRM ou prospecção<select data-ss-lead '+(busy?'disabled':'')+'><option value="">Selecione uma empresa</option>'+options+'</select></label>'+researchMarkup(lead)+'<label>Motor de criação<select data-ss-mode '+(busy?'disabled':'')+'><option value="studio" '+(generationMode==='studio'?'selected':'')+'>Studio Premium · recomendado</option><option value="custom" '+(generationMode==='custom'?'selected':'')+'>Autoral · HTML livre (mais lento)</option></select></label><label>Direção visual<select data-ss-style '+(busy||generationMode==='custom'?'disabled':'')+'>'+[['auto','Automática'],['editorial','Editorial / arquitetura'],['modern','Moderna / tecnológica'],['bold','Expressiva / serviços']].map(([v,label])=>'<option value="'+v+'" '+(designStyle===v?'selected':'')+'>'+label+'</option>').join('')+'</select></label><div class="ss-chat"><div class="ss-message"><strong>Site Studio</strong><p>'+ (p.html?'Seu demonstrativo está pronto para revisão. Descreva a próxima alteração.':'Selecione um lead e gere um demonstrativo com os dados comerciais autorizados.')+'</p></div></div><form data-ss-form><label>Solicitação<textarea data-ss-prompt maxlength="4000" rows="5" placeholder="'+esc(p.html?'Ex.: mude a paleta para azul e melhore o topo':emptyPrompt)+'" '+(busy?'disabled':'')+'>'+esc(formPrompt)+'</textarea></label><label class="ss-check"><input data-ss-confirm type="checkbox" '+(confirmed?'checked':'')+' '+(busy?'disabled':'')+'> Autorizo enviar ao Google Gemini o nome, segmento, cidade e o conteúdo informado, de fonte própria ou licenciada.</label><button class="btn primary" type="submit" '+(busy?'disabled':'')+'>'+(busy?'Criando design…':p.html?'Aplicar alteração com IA':'Gerar site automaticamente')+'</button>'+(p.html?'<button class="btn outline" type="button" data-ss-rebuild '+(busy?'disabled':'')+'>Refazer do zero com novo design</button>':'')+'<p data-ss-status role="status">'+esc(status)+'</p></form><label>Foto de capa própria ou autorizada<input data-ss-cover type="file" accept="image/jpeg,image/png,image/webp" '+(!p.html||!p.html.includes('data-lp-cover')||busy?'disabled':'')+'></label>'+(p.cover?'<button type="button" class="btn outline small" data-ss-remove-cover>Remover foto de capa</button>':'')+'<small>Rascunhos ficam neste navegador. Não são publicados ou enviados automaticamente.</small></div><div class="ss-workspace"><div class="ss-toolbar"><button type="button" class="btn outline small" data-ss-tab="preview" aria-pressed="'+(tab==='preview')+'">Prévia</button><button type="button" class="btn outline small" data-ss-tab="code" aria-pressed="'+(tab==='code')+'">Código</button><span class="ss-spacer"></span><button type="button" class="btn outline small" data-ss-device="desktop" aria-pressed="'+(device==='desktop')+'">Desktop</button><button type="button" class="btn outline small" data-ss-device="mobile" aria-pressed="'+(device==='mobile')+'">Celular</button><button type="button" class="btn outline small" data-ss-undo '+(!p.history.length||busy?'disabled':'')+'>Desfazer</button><button type="button" class="btn primary small" data-ss-download '+(!p.html?'disabled':'')+'>Exportar HTML</button></div><div class="ss-stage">'+(!p.html?'<div class="ss-empty"><span>✧</span><h3>Seu próximo site começa aqui.</h3><p>O resultado aparecerá nesta área.</p></div>':tab==='code'?'<textarea class="ss-code" readonly aria-label="Código HTML">'+esc(p.html)+'</textarea>':'<iframe title="Prévia isolada do demonstrativo" class="ss-frame '+(device==='mobile'?'ss-mobile':'')+'" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>')+'</div></div></div></section>';
}
export function mountStudio(root,id,leads){
 const studio=root.querySelector('.site-studio');if(!studio)return;
 const redraw=()=>{if(owner!==id||user()?.id!==id||!studio.isConnected)return;studio.outerHTML=studioMarkup(id,leads);mountStudio(root,id,leads);};
 const researchButton=studio.querySelector('[data-ss-research]');
 if(researchButton)researchButton.onclick=async()=>{
  if(researchBusy||busy)return;const lead=leads.find(l=>String(l.id)===selected),leadId=selected;if(!lead)return;
  if(!lead.google_place_id){research={leadId,error:'Este lead não tem Place ID vinculado. Abra o Google Maps ou cadastre a referência pelo Prospector.'};redraw();return;}
  researchBusy=true;redraw();
  try{const token=await accessToken();const r=await fetch('/api/places',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({placeId:lead.google_place_id,studioDetails:true}),cache:'no-store'});const d=await r.json();if(!r.ok||!d.place)throw Error(d.error||'Ficha indisponível.');if(owner===id&&selected===leadId)research={leadId,data:d.place};}
  catch(e){if(owner===id&&selected===leadId)research={leadId,error:e.message};}
  finally{if(owner===id&&selected===leadId){researchBusy=false;const current=root.querySelector('.site-studio');if(current){current.outerHTML=studioMarkup(id,leads);mountStudio(root,id,leads);}}}
 };
 studio.querySelectorAll('[data-ss-photo]').forEach(button=>button.onclick=async()=>{
  const leadId=selected,p=research?.data?.photos?.[Number(button.dataset.ssPhoto)];if(!p||p.url)return;button.disabled=true;
  try{const token=await accessToken();const r=await fetch('/api/studio-place-photo',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({name:p.name}),cache:'no-store'});const d=await r.json();if(!r.ok||!safeLink(d.url))throw Error(d.error||'Foto indisponível');if(owner===id&&selected===leadId){p.url=d.url;redraw();}}
  catch(e){if(button.isConnected){button.textContent='Foto indisponível — tentar novamente';button.disabled=false;}}
 });
 const frame=studio.querySelector('iframe');if(frame)frame.srcdoc=previewDocument(withCover(getProject().html,getProject().cover));
 studio.querySelector('[data-ss-lead]').onchange=e=>{selectStudioLead(id,e.target.value);redraw();};
 studio.querySelector('[data-ss-mode]').onchange=e=>{generationMode=e.target.value;redraw();};
 studio.querySelector('[data-ss-style]').onchange=e=>{designStyle=e.target.value;};
 studio.querySelector('[data-ss-cover]').onchange=async e=>{
  const file=e.target.files?.[0],lead=selected;if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>1000000){status='Use uma imagem JPG, PNG ou WebP de até 1 MB.';redraw();return;}
  try{
   const cover=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
   if(owner!==id||selected!==lead||user()?.id!==id)return;
   projects.set(lead,{...getProject(),cover});status=persist()?'Foto adicionada ao demonstrativo.':'Foto disponível nesta sessão; armazenamento cheio.';redraw();
  }catch{status='Não foi possível carregar a foto.';redraw();}
 };
 const removeCover=studio.querySelector('[data-ss-remove-cover]');if(removeCover)removeCover.onclick=()=>{projects.set(selected,{...getProject(),cover:''});persist();redraw();};
 studio.querySelector('[data-ss-prompt]').oninput=e=>{formPrompt=e.target.value;};
 studio.querySelector('[data-ss-confirm]').onchange=e=>{confirmed=e.target.checked;};
 studio.querySelectorAll('[data-ss-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.ssTab;redraw();});
 studio.querySelectorAll('[data-ss-device]').forEach(b=>b.onclick=()=>{device=b.dataset.ssDevice;tab='preview';redraw();});
 studio.querySelector('[data-ss-undo]').onclick=()=>{const p=getProject();if(busy||!p.history.length)return;projects.set(selected,{html:p.history.at(-1),history:p.history.slice(0,-1),cover:p.cover});status=persist()?'Versão anterior restaurada.':'Versão restaurada nesta sessão; armazenamento local cheio.';redraw();};
 studio.querySelector('[data-ss-download]').onclick=()=>{const p=getProject(),html=withCover(p.html,p.cover);if(!html)return;const blob=new Blob([html],{type:'text/html;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='demonstrativo-'+selected+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
 const generate=async(rebuild=false)=>{
  if(busy)return;
  if(!selected||!confirmed){status='Selecione um lead e confirme a autorização dos dados.';redraw();return;}
  const lead=leads.find(l=>String(l.id)===selected);
  if(lead?.business_name==='Estabelecimento Google Maps'){status='Complete a ficha com dados próprios ou autorizados antes de gerar.';redraw();return;}
  const p=getProject(),prompt=formPrompt.trim()||(!p.html||rebuild?emptyPrompt:'');
  if(!prompt){status='Descreva a alteração que deseja realizar.';redraw();return;}
  const leadId=selected,epoch=++requestId;busy=true;status=generationMode==='studio'?'Criando direção de arte com Gemini Flash-Lite…':'Gerando HTML autoral com Gemini…';redraw();
  try{
   const token=await accessToken();
   const response=await fetch('/api/site-studio',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({leadId,prompt,html:p.html,confirmed:true,mode:generationMode,style:designStyle,rebuild}),cache:'no-store',signal:AbortSignal.timeout(118000)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||typeof data.html!=='string'||!data.html)throw Error((data.error||'Não foi possível gerar o site.')+(data.diagnostic?' ['+data.diagnostic+']':''));
   if(epoch!==requestId||owner!==id||user()?.id!==id)return;
   projects.set(leadId,{html:data.html,history:[...p.history,p.html].slice(-6),cover:p.cover});
   formPrompt='';tab='preview';status=persist()?(data.mode==='studio'?'Design Studio Premium gerado'+(data.model?' · '+data.model:'')+'. Revise antes de apresentar.':'Site autoral gerado. Revise antes de apresentar.'):'Demonstrativo gerado, mas o armazenamento local está cheio.';
  }catch(err){if(epoch===requestId&&owner===id)status=err.message||'Falha na geração.';}
  finally{if(epoch===requestId&&owner===id){busy=false;const current=root.querySelector('.site-studio');if(current&&user()?.id===id){current.outerHTML=studioMarkup(id,leads);mountStudio(root,id,leads);}}}
 };
 studio.querySelector('[data-ss-form]').onsubmit=e=>{e.preventDefault();void generate(false);};
 const rebuildButton=studio.querySelector('[data-ss-rebuild]');if(rebuildButton)rebuildButton.onclick=()=>{if(confirm('Refazer o design? A versão anterior será mantida no histórico.'))void generate(true);};
}
