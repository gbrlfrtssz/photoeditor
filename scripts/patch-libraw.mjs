// Builds src/vendor/libraw.js from libraw-wasm-nothread 1.6.0-nothread.1 (dist/libraw.js).
// The page's security policy forbids code made from text and this page has no reason to let the decoder load anything,
// so: the two `new Function` call builders become plain closures, and every network path is removed. libraw.wasm is not changed.
// Usage: node scripts/patch-libraw.mjs <package>/dist/libraw.js src/vendor/libraw.js
import { readFileSync, writeFileSync } from 'node:fs'
let s = readFileSync(process.argv[2], 'utf8')
const between = (a, b, to) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('Not found once: ' + a); s = s.slice(0, i) + to + s.slice(j) }
const swap = (a, to) => between(a, s.slice(s.indexOf(a) + a.length, s.indexOf(a) + a.length + 20), to)
// Method call from JavaScript into C++ (embind "craftInvokerFunction")
between('function vn(e,r,t,n){', 'function Fr(', `function vn(types,isMethod,returns,isAsync){
var needs=Pr(types),useStack=Cr(types)&&!isAsync&&!needs;if(Cr(types)&&!useStack)needs=true;var count=types.length-2;
return function(humanName,throwError,invoker,fn,runDestructors,fromRet,toThis,...rest){var save,restore;if(useStack){save=rest.shift();restore=rest.shift()}
var toArg=rest.slice(0,count),dtor=rest.slice(count);
return function(...args){var d=needs?[]:null,wired=[],self,rv,sp=useStack?save():0;
try{if(isMethod){self=toThis(d,this);wired.push(self)}for(var i=0;i<count;++i)wired.push(toArg[i](d,args[i]));rv=invoker(fn,...wired)}finally{if(useStack)restore(sp)}
if(needs)runDestructors(d);else{var k=0;for(var c=isMethod?1:2;c<types.length;++c)if(types[c].destructorFunction!==null)dtor[k++](c===1?self:wired[c-2+(isMethod?1:0)])}
if(returns)return fromRet(rv)}}}
`)
// Method call from C++ into JavaScript (embind "_emval_create_invoker")
between('In=(e,r,t)=>{var n=8,', ',Hn=e=>', `In=(e,r,t)=>{var [ret,...argTypes]=zn(e,r),toWire=ret.toWireType.bind(ret),read=argTypes.map(d=>d.readValueFromPointer.bind(d));
var h=function(handle,name,destructors,args){var a=read.map((f,i)=>f(args+i*8)),o,out;
if(t===0)out=T.toValue(handle)(...a);else if(t===1){o=T.toValue(handle);out=o[He(name)](...a)}else if(t===2)out=new(T.toValue(handle))(...a);else out=a[0];
if(!ret.isVoid)return Wn(toWire,destructors,out)};return xn(xe("methodCaller",h))}`)
// Loading: the caller always passes instantiateWasm
s = s.replaceAll('import.meta.url', '""')
between('new URL("libraw.wasm",""', '}', '""')
s = s.replace(/await fetch\(e,\{credentials:"same-origin"\}\)/, '(()=>{throw new Error("no network")})()').replace(/fetch\(r,\{credentials:"same-origin"\}\)/, '(()=>{throw new Error("no network")})()').replaceAll('XMLHttpRequest', 'NoNetwork')
s = s.replace(/\/\/# sourceMappingURL.*$/m, '')
for (const bad of ['new Function', 'fetch(', 'XMLHttpRequest', 'import.meta', 'eval(']) if (s.includes(bad)) throw new Error('Still there: ' + bad)
writeFileSync(process.argv[3], '/* LibRaw for WebAssembly, from libraw-wasm-nothread 1.6.0-nothread.1 (ISC, see LICENSES.txt). Changed by scripts/patch-libraw.mjs. */\n' + s)
// Fallback copy of the decoder for places that cannot serve a .wasm file or let the page fetch it: node scripts/patch-libraw.mjs <glue> <out> <libraw.wasm> <libraw.wasm.js>
if (process.argv[5]) writeFileSync(process.argv[5], `window.__librawWasm="${readFileSync(process.argv[4]).toString('base64')}"\n`)
