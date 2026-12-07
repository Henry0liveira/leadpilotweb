
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../api/places.mjs';
test('batch details return successful names even when another place fails',async()=>{
 const seen=[];const fetchImpl=async(url)=>{seen.push(url);if(url.includes('/auth/v1/'))return {ok:true,json:async()=>({id:'batch-test'})};if(url.includes('workspace_members'))return {ok:true,json:async()=>[{user_id:'batch-test'}]};if(url.endsWith('placeB'))return {ok:false,status:404};return {ok:true,json:async()=>({id:'placeA',displayName:{text:'Empresa A'}})};};
 const handler=createHandler({fetchImpl,env:{SUPABASE_URL:'https://example.com',SUPABASE_PUBLISHABLE_KEY:'key',GOOGLE_PLACES_API_KEY:'google'},now:()=>100000});
 let status,body;const res={setHeader(){},status(n){status=n;return this;},json(x){body=x;return this;}};
 await handler({method:'POST',headers:{authorization:'Bearer token'},body:{placeIds:['placeA','placeA','placeB']}},res);
 assert.equal(status,200);assert.deepEqual(body.places.map(p=>p.name),['Empresa A']);assert.equal(seen.filter(u=>u.includes('places.googleapis.com')).length,2);
 await handler({method:'POST',headers:{authorization:'Bearer token'},body:{placeIds:['placeA']}},res);
 assert.equal(status,429);assert.equal(body.retryAfterMs,2500);
 await handler({method:'POST',headers:{authorization:'Bearer token'},body:{placeIds:['x']}},res);assert.equal(status,400);
});
