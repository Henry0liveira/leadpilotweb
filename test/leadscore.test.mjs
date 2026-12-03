import test from 'node:test';import assert from 'node:assert/strict';import {celularBR,formatCelular,whatsappLink,siteStatus,hasRealSite,scorePlace,enrich,digitalPresence} from '../leadscore.js';
test('Brazil mobile formatting and landline exclusion',()=>{assert.equal(celularBR('(12) 99999-1234'),'5512999991234');assert.equal(celularBR('+55 12 99999-1234'),'5512999991234');assert.equal(celularBR('(12) 3456-7890'),'');assert.equal(celularBR('00000000000'),'');assert.equal(formatCelular('5512999991234'),'(12) 99999-1234');assert.equal(whatsappLink('1234567890'),'');});
test('social hosts, actual websites and unknown data',()=>{assert.equal(siteStatus('https://instagram.com/empresa'),'social');assert.equal(hasRealSite('https://instagram.com.example.org'),true);assert.equal(siteStatus('',false),'unknown');assert.equal(siteStatus('',true),'absent');});
test('score does not mistake unknown for absence',()=>{assert.equal(scorePlace({}).score,0);assert.equal(scorePlace({websiteChecked:true}).score,55);assert.ok(scorePlace({website:'https://instagram.com/a',phone:'(12) 99999-1234'}).score>scorePlace({website:'https://example.org',phone:'(12) 99999-1234'}).score);assert.equal(enrich({phone:'(12) 99999-1234'}).cellular,'5512999991234');});

test('confirmed no site and mobile yield hot priority; unknown does not',()=>{assert.equal(scorePlace({websiteChecked:true,phone:'(12) 99999-1234'}).priority,'Quente');assert.equal(scorePlace({}).priority,'Frio');assert.equal(scorePlace({websiteChecked:true}).priority,'Morno');});

test('both sources preserve verification and do not treat local IDs as Place IDs',()=>{assert.equal(enrich({id:'ChIJexample'},'places').googlePlaceId,'ChIJexample');assert.equal(enrich({id:'local'},'maps').googlePlaceId,null);assert.equal(enrich({websiteChecked:false},'maps').websiteState,'unknown');assert.equal(enrich({websiteChecked:true},'maps').websiteState,'absent');});

test('website and social presence are independent',()=>{const both=digitalPresence({website:'https://empresa.com',socialLinks:['https://instagram.com/empresa']});assert.equal(both.websiteState,'present');assert.equal(both.socialState,'present');const social=digitalPresence({website:'https://instagram.com/empresa'});assert.equal(social.websiteState,'absent');assert.equal(social.socialState,'present');const site=digitalPresence({website:'https://empresa.com'});assert.equal(site.websiteState,'present');assert.equal(site.socialState,'unknown');const none=digitalPresence({websiteChecked:true,socialChecked:true},'maps');assert.equal(none.websiteState,'absent');assert.equal(none.socialState,'absent');const platform=digitalPresence({website:'https://ifood.com.br/empresa'});assert.equal(platform.websiteState,'absent');assert.equal(platform.socialState,'unknown');assert.equal(platform.platformLinks.length,1);const incomplete=digitalPresence({},'maps');assert.equal(incomplete.websiteState,'unknown');assert.equal(incomplete.socialState,'unknown');});

test('commercial WhatsApp links normalize mobile and landline without inventing digits',async()=>{
 const {whatsappPhone,whatsappContactLink}=await import('../leadscore.js');
 assert.equal(whatsappPhone('(12) 99999-1234'),'5512999991234');
 assert.equal(whatsappPhone('+55 (12) 3456-7890'),'551234567890');
 assert.equal(whatsappContactLink('5512999991234','Olá!'),'https://wa.me/5512999991234?text=Ol%C3%A1!');
 assert.equal(whatsappContactLink('00000000000'),'');
 assert.equal(whatsappContactLink('https://example.org/5512999991234'),'');
});
test('official Places match requires unique matching identity, not local scanner id',async()=>{
 const {matchOfficialPlace}=await import('../leadscore.js');
 const place={id:'local',name:'Clínica ABC',phone:'(12) 99999-1234',address:'Rua A, 1'};
 const exact={id:'ChIJreal',name:'Clinica ABC',phone:'+55 12 99999-1234'};
 assert.equal(matchOfficialPlace(place,[exact]).id,'ChIJreal');
 assert.equal(matchOfficialPlace(place,[exact,{...exact,id:'ChIJother'}]),null);
 assert.equal(matchOfficialPlace(place,[{id:'ChIJwrong',name:'Clínica ABC',phone:'12988881234'}]),null);
 assert.equal(matchOfficialPlace(place,[{id:'ChIJaddress',name:'Clínica ABC',address:'Rua A, 1'}]).id,'ChIJaddress');
 assert.equal(matchOfficialPlace({name:'Clínica ABC'},[exact]),null);
});
