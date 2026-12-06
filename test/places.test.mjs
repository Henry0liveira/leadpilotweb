import test from 'node:test';import assert from 'node:assert/strict';import {createHandler} from '../api/places.mjs';
function res(){return {code:0,data:null,setHeader(){},status(c){this.code=c;return this},json(d){this.data=d;return this}}}
const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public-test',GOOGLE_PLACES_API_KEY:'fake-test'};
const req={method:'POST',headers:{authorization:'Bearer aaa.bbb.ccc'},body:{city:'Taubaté',category:'Cafés'}};
test('unauthenticated requests cannot call upstream',async()=>{const r=res();await createHandler({env,fetchImpl:()=>{throw Error('unexpected')}})({...req,headers:{}},r);assert.equal(r.code,401)});
test('workspace membership required',async()=>{const r=res();let n=0;await createHandler({env,fetchImpl:async()=>({ok:true,json:async()=>++n===1?{id:'not-member'}:[]})})(req,r);assert.equal(r.code,403)});
test('authorized search maps results and keeps key server side',async()=>{const r=res();let n=0;await createHandler({env,fetchImpl:async(url,opt)=>{n++;if(n===1)return {ok:true,json:async()=>({id:'member-test'})};if(n===2)return {ok:true,json:async()=>[{user_id:'member-test'}]};assert.equal(url,'https://places.googleapis.com/v1/places:searchText');assert.equal(opt.headers['X-Goog-Api-Key'],'fake-test');return {ok:true,json:async()=>({places:[{id:'one',displayName:{text:'Example'},nationalPhoneNumber:'123',rating:4.8}],nextPageToken:'next'})}}})(req,r);assert.equal(r.code,200);assert.equal(r.data.places[0].phone,'123');assert.equal(r.data.places[0].website,null);assert.equal(r.data.nextPageToken,'next');assert.ok(!JSON.stringify(r.data).includes('fake-test'))});

test('expanded official search', async () => {
 let n=0; const r=res();
 const fetchImpl=async(url,opt)=>{
  n++;
  if(n===1)return {ok:true,json:async()=>({id:'expanded-member'})};
  if(n===2)return {ok:true,json:async()=>[{user_id:'expanded-member'}]};
  assert.ok(opt.headers['X-Goog-FieldMask'].includes('places.internationalPhoneNumber'));
  if(n===3)return {ok:true,json:async()=>({places:[{id:'a',internationalPhoneNumber:'+55 12 99999-1234'}],nextPageToken:'second'})};
  assert.equal(JSON.parse(opt.body).pageToken,'second');
  return {ok:true,json:async()=>({places:[{id:'a'},{id:'b',websiteUri:'https://instagram.com/example'}]})};
 };
 await createHandler({env,fetchImpl})({...req,body:{...req.body,limit:40}},r);
 assert.equal(r.code,200);assert.equal(r.data.places.length,2);assert.equal(r.data.places[0].phone,'+55 12 99999-1234');assert.equal(r.data.coverage.withPhone,1);assert.equal(r.data.coverage.withWebsite,1);
});

test('authorized details lookup returns live fields and no API key',async()=>{let n=0;const r=res();await createHandler({env,fetchImpl:async(url,opt)=>{n++;if(n===1)return {ok:true,json:async()=>({id:'details-member'})};if(n===2)return {ok:true,json:async()=>[{user_id:'details-member'}]};assert.equal(url,'https://places.googleapis.com/v1/places/ChIJtest');assert.ok(opt.headers['X-Goog-FieldMask'].includes('internationalPhoneNumber'));return {ok:true,json:async()=>({id:'ChIJtest',displayName:{text:'Example'},internationalPhoneNumber:'+55 12 99999-1234',formattedAddress:'Rua A'})};}})({...req,body:{placeId:'ChIJtest'}},r);assert.equal(r.code,200);assert.equal(r.data.place.name,'Example');assert.equal(r.data.place.phone,'+55 12 99999-1234');assert.ok(!JSON.stringify(r.data).includes('fake-test'));});
test('invalid details identifier rejected before upstream',async()=>{const r=res();await createHandler({env,fetchImpl:()=>{throw Error('unexpected')}})({...req,body:{placeId:'../bad'}},r);assert.equal(r.code,400);});

test('visible CRM places are resolved by batch only for owned references',async()=>{const r=res();let googleCalls=0;const fetchImpl=async(u,opt)=>{if(u.includes('/auth/'))return Response.json({id:'batch-member'});if(u.includes('workspace_members'))return Response.json([{user_id:'batch-member',workspace_owner_id:'owner'}]);if(u.includes('/rest/v1/leads'))return Response.json([{google_place_id:'ChIJabc'},{google_place_id:'ChIJxyz'}]);googleCalls++;return Response.json({id:u.split('/').at(-1),displayName:{text:'Nome real'},primaryTypeDisplayName:{text:'Arquitetura'}});};await createHandler({env,fetchImpl})({...req,body:{placeIds:['ChIJabc','ChIJxyz']}},r);assert.equal(r.code,200);assert.equal(r.data.places.length,2);assert.equal(r.data.places[0].name,'Nome real');assert.equal(googleCalls,2);});
test('CRM batch rejects unowned references without Google request',async()=>{const r=res();await createHandler({env,fetchImpl:async u=>{if(u.includes('/auth/'))return Response.json({id:'foreign-member'});if(u.includes('workspace_members'))return Response.json([{user_id:'foreign-member',workspace_owner_id:'owner'}]);if(u.includes('/rest/v1/leads'))return Response.json([]);throw Error('unexpected Google request');}})({...req,body:{placeIds:['ChIJabc']}},r);assert.equal(r.code,403);});

test('studio details resolves actual photo media in the same authenticated request',async()=>{
 const r=res();let mediaCalls=0;
 await createHandler({env,fetchImpl:async(u,o)=>{
 if(u.includes('/auth/'))return Response.json({id:'studio-photos-test'});
 if(u.includes('workspace_members'))return Response.json([{user_id:'studio-photos-test'}]);
 if(u.includes('/media?')){mediaCalls++;assert.equal(o.headers['X-Goog-Api-Key'],'fake-test');return Response.json({photoUri:'https://lh3.googleusercontent.com/p/photo'});}
 assert.ok(o.headers['X-Goog-FieldMask'].includes('photos'));return Response.json({id:'ChIJabc',displayName:{text:'Real'},photos:[{name:'places/ChIJabc/photos/PHOTOabc',authorAttributions:[{displayName:'Autor'}]}]});
 }})({...req,body:{placeId:'ChIJabc',studioDetails:true}},r);
 assert.equal(r.code,200);assert.equal(mediaCalls,1);assert.equal(r.data.place.photos[0].url,'https://lh3.googleusercontent.com/p/photo');assert.equal(r.data.place.photos[0].authorAttributions[0].displayName,'Autor');
});
