export function workspaceBrowser(id: string, port: number, secret: string) {
  return `import {createInterface} from "node:readline";
import {readFileSync} from "node:fs";
const endpoint=${JSON.stringify("http://127.0.0.1:" + port + "/api/buabot/bots/" + encodeURIComponent(id) + "/browser/agent")};
async function call(name,params={}){
 const response=await fetch(endpoint,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json","X-Bot-Access":readFileSync(${JSON.stringify(secret)},"utf8")},body:JSON.stringify({name,params})});
 const result=await response.json();
 if(!response.ok||result.error)throw Error(result.error||"Browser unavailable");
 return result.value;
}
const [action,params]=process.argv.slice(2);
if(action==="--mcp"){
 for await(const line of createInterface({input:process.stdin})){
  const {id,method,params}=JSON.parse(line);
  if(id===undefined)continue;
  try{
   let result;
   if(method==="initialize")result={protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:"openbua",version:"1.0.0"}};
   else if(method==="tools/list")result={tools:await call("catalog")};
   else if(method==="tools/call")result={content:await call(params.name,params.arguments)};
   else if(method==="ping")result={};
   else throw Error("Unknown method");
   console.log(JSON.stringify({id,jsonrpc:"2.0",result}));
  }catch(e){console.log(JSON.stringify({id,jsonrpc:"2.0",error:{code:-32000,message:e.message}}))}
 }
}else{
 const value=await call(action||"catalog",JSON.parse(params||"{}"));
 console.log(JSON.stringify(value));
}
`;
}
