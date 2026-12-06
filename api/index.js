import { getConfig, listGalleryFiles, getFile, commitFile } from "../lib/github.js";
import { fileInventory, updatePromptRecords } from "../lib/prompt-files.js";
function authorized(req) { return Boolean(process.env.ADMIN_PASSWORD && req.headers["x-admin-password"] === process.env.ADMIN_PASSWORD); }
function send(res,status,body){res.status(status).json(body);}
export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method==="OPTIONS")return res.status(204).end();
  if(!authorized(req))return send(res,401,{error:"Unauthorized. Enter the Admin Panel password."});
  try{
    const url=new URL(req.url,"http://localhost"),action=url.searchParams.get("action");
    if(req.method==="GET"&&action==="config")return send(res,200,{config:getConfig()});
    if(req.method==="GET"&&action==="files")return send(res,200,{files:await listGalleryFiles()});
    if(req.method==="GET"&&action==="file"){
      const file=await getFile(url.searchParams.get("path")||"");
      return send(res,200,{...file,records:fileInventory(file.content)});
    }
    if(req.method==="POST"&&action==="render"){
      const {path,records}=req.body||{};if(!path||!Array.isArray(records))throw Error("Path and records are required.");
      const file=await getFile(path);return send(res,200,{content:updatePromptRecords(file.content,records)});
    }
    if(req.method==="POST"&&action==="publish"){
      const {changes,message}=req.body||{};if(!Array.isArray(changes)||!changes.length||changes.length>20)throw Error("Provide between 1 and 20 file changes.");
      const results=[];
      for(const change of changes){
        if(!change.path||typeof change.content!=="string"||!change.sha)throw Error("Each change needs path, content and original SHA.");
        results.push({path:change.path,commit:(await commitFile({...change,message})).commit?.html_url||null});
      }
      return send(res,200,{ok:true,results});
    }
    return send(res,404,{error:"Unknown API action."});
  }catch(error){return send(res,400,{error:error.message||"Request failed."});}
}
