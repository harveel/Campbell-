import "dotenv/config";
import EmbeddedPostgres from "embedded-postgres";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
const execFileAsync=promisify(execFile);
const pg=new EmbeddedPostgres({databaseDir:resolve(".local-pg"),user:"postgres",password:"postgres",port:5433,persistent:true});
const children=[];
const run=(args)=>new Promise((resolve,reject)=>{
 const p=spawn(process.execPath,args,{stdio:"inherit",env:process.env});
 p.on("error",reject);p.on("exit",code=>code===0?resolve():reject(Error("Command failed: "+code)));
});
async function waitFor(url) {
 for(let i=0;i<90;i++) {
  try { const r=await fetch(url);if(r.ok)return await r.text(); } catch {}
  await new Promise(r=>setTimeout(r,1000));
 }
 throw Error("Timed out: "+url);
}
try {
 await pg.start();
 try {await pg.createDatabase("sitesite")} catch {}
 const prisma=resolve("node_modules/prisma/build/index.js");
 await run([prisma,"migrate","deploy"]);
 await run([prisma,"db","seed"]);
 const runner=resolve("scripts/run-surface.mjs");
 for(const surface of ["website","portal"]) children.push(spawn(process.execPath,[runner,surface,"dev"],{stdio:"inherit",env:process.env}));
 const home=await waitFor("http://127.0.0.1:3002/");
 const portfolio=await waitFor("http://127.0.0.1:3002/portfolio");
 const login=await waitFor("http://127.0.0.1:3001/login");
 const health=await waitFor("http://127.0.0.1:3002/api/health");
 if(!home.includes("We Build Dreams") || !portfolio.includes("Our portfolio") || !login.includes("Sign in to continue")) throw Error("Unexpected page content");
 console.log("Smoke checks passed. Health:",health);
} catch(e) {console.error(e);process.exitCode=1}
finally {
 for(const child of children) {
  if(child.pid) {
   try { if(process.platform==="win32") await execFileAsync("taskkill",["/PID",String(child.pid),"/T","/F"]); else child.kill("SIGTERM") } catch {}
  }
 }
 try { await pg.stop() } catch {}
}
