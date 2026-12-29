import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {lookupTunnelViaDoh,requestTunnelWithAddress,probeTunnelViaDoh} from '../../services/tunnel-dns-probe.mjs';

test('DNS fallback accepts public A answers only and rejects invalid hostnames',async()=>{
 let count=0,seen;
 const fetchImpl=async(url,options)=>{count++;seen={url:String(url),options};return {ok:true,text:async()=>JSON.stringify({Status:0,Answer:[{type:1,data:'127.0.0.1'},{type:1,data:'1.1.1.1'}]})}};
 assert.equal(await lookupTunnelViaDoh('demo.trycloudflare.com',{fetchImpl}),'1.1.1.1');
 assert.match(seen.url,/^https:\/\/cloudflare-dns\.com\/dns-query\?/);assert.equal(seen.options.redirect,'error');
 assert.equal(await lookupTunnelViaDoh('api.trycloudflare.com',{fetchImpl}),null);
 assert.equal(await lookupTunnelViaDoh('example.com',{fetchImpl}),null);assert.equal(count,1);
 assert.equal(await lookupTunnelViaDoh('demo.trycloudflare.com',{fetchImpl:async()=>({ok:true,text:async()=>'{bad'})}),null);
});

test('fallback request preserves TLS hostname, forbids redirects and checks body',async()=>{
 let options,url,lookup;
 const requestImpl=(u,o,callback)=>{
  url=u;options=o;const req=new EventEmitter();req.end=()=>queueMicrotask(()=>{
   const res=new EventEmitter();res.statusCode=200;res.resume=()=>{};res.destroy=()=>{};callback(res);res.emit('data',Buffer.from('{"ok":true}'));res.emit('end');
  });req.destroy=()=>{};return req;
 };
 assert.equal(await requestTunnelWithAddress('https://demo.trycloudflare.com','1.1.1.1',{requestImpl}),true);
 assert.equal(url.href,'https://demo.trycloudflare.com/healthz');assert.equal(options.servername,'demo.trycloudflare.com');assert.equal(options.rejectUnauthorized,true);assert.equal(options.family,4);
 options.lookup('demo.trycloudflare.com',{},(_err,ip,family)=>{lookup=[ip,family]});assert.deepEqual(lookup,['1.1.1.1',4]);options.lookup('demo.trycloudflare.com',{all:true},(_err,ips)=>{lookup=ips});assert.deepEqual(lookup,[{address:'1.1.1.1',family:4}]);
 assert.equal(await requestTunnelWithAddress('https://evil.example','1.1.1.1',{requestImpl}),false);
 assert.equal(await requestTunnelWithAddress('https://demo.trycloudflare.com','127.0.0.1',{requestImpl}),false);
 assert.equal(await probeTunnelViaDoh('https://demo.trycloudflare.com',{lookup:async()=>null,request:()=>{throw Error('must not call')}}),false);
 assert.equal(await probeTunnelViaDoh('https://demo.trycloudflare.com/path',{lookup:()=>{throw Error('must not call')}}),false);
});
