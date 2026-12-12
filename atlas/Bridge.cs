using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// Messages from the trusted Atlas home page only (see AtlasWindow.Open). External sites never get this bridge.
static class Bridge {
 static readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=int.MaxValue};
 static readonly HttpClient http=MakeClient();
 static HttpClient MakeClient(){
  ServicePointManager.SecurityProtocol|=SecurityProtocolType.Tls12;
  var c=new HttpClient(new HttpClientHandler{AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate,AllowAutoRedirect=true});
  c.Timeout=Timeout.InfiniteTimeSpan;
  c.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent","Mozilla/5.0 (Windows NT 10.0; Win64; x64) CRB-Atlas/3.0");
  return c;
 }
 public static string Str(Dictionary<string,object> m,string k){object v;return m!=null&&m.TryGetValue(k,out v)&&v!=null?Convert.ToString(v):null;}
 public static async void Handle(CoreWebView2 web,string text){
  string id=null;
  try{
   var m=json.Deserialize<Dictionary<string,object>>(text);id=Str(m,"id");
   object result=await Run(Str(m,"type"),m);
   web.PostWebMessageAsString(json.Serialize(new Dictionary<string,object>{{"id",id},{"ok",true},{"result",result}}));
  }catch(Exception e){
   var inner=e is AggregateException&&e.InnerException!=null?e.InnerException:e;
   try{web.PostWebMessageAsString(json.Serialize(new Dictionary<string,object>{{"id",id},{"ok",false},{"result",inner.Message}}));}catch{}
  }
 }
 static Task<object> Done(object o){var t=new TaskCompletionSource<object>();t.SetResult(o);return t.Task;}
 static Task<object> Run(string type,Dictionary<string,object> m){
  switch(type){
   case "fetch":return Fetch(m);
   case "keys.list":return Done(Secrets.Names());
   case "keys.set":Secrets.Set(Str(m,"name"),Str(m,"value"));return Done(Secrets.Names());
   case "repo":return Done(Repos.Act(Str(m,"action"),Str(m,"name"),m));
   case "status":return Done(Repos.Status());
   default:throw new Exception("Unknown request.");
  }
 }
 static async Task<object> Fetch(Dictionary<string,object> m){
  Uri u;
  if(!Uri.TryCreate(Str(m,"url"),UriKind.Absolute,out u)||(u.Scheme!="https"&&u.Scheme!="http"))throw new Exception("Only http and https addresses can be fetched.");
  var req=new HttpRequestMessage(new HttpMethod((Str(m,"method")??"GET").ToUpperInvariant()),u);
  string ctype=null;
  var hs=m.ContainsKey("headers")?m["headers"] as Dictionary<string,object>:null;
  if(hs!=null)foreach(var h in hs){
   var v=Secrets.Fill(Convert.ToString(h.Value));
   if(h.Key.Equals("content-type",StringComparison.OrdinalIgnoreCase))ctype=v;else req.Headers.TryAddWithoutValidation(h.Key,v);
  }
  var body=Str(m,"body");
  if(body!=null){req.Content=new StringContent(body,Encoding.UTF8);req.Content.Headers.Remove("Content-Type");req.Content.Headers.TryAddWithoutValidation("Content-Type",ctype??"application/json");}
  int seconds=m.ContainsKey("timeout")?Math.Max(5,Math.Min(900,Convert.ToInt32(m["timeout"]))):60;
  using(var cts=new CancellationTokenSource(TimeSpan.FromSeconds(seconds))){
   HttpResponseMessage res;
   try{res=await http.SendAsync(req,cts.Token);}catch(TaskCanceledException){throw new Exception("Timed out after "+seconds+" s: "+u.Host);}
   catch(HttpRequestException e){throw new Exception("Could not reach "+u.Host+(e.InnerException!=null?": "+e.InnerException.Message:""));}
   var text=await res.Content.ReadAsStringAsync();
   if(text.Length>4000000)text=text.Substring(0,4000000);
   var head=new Dictionary<string,object>();
   foreach(var h in res.Headers.Concat(res.Content.Headers))head[h.Key.ToLowerInvariant()]=String.Join(", ",h.Value);
   return new Dictionary<string,object>{{"status",(int)res.StatusCode},{"url",res.RequestMessage.RequestUri.ToString()},{"headers",head},{"body",text}};
  }
 }
}

// API keys, encrypted for the current Windows user with DPAPI. The page only ever sees names; values are filled into requests here.
static class Secrets {
 static readonly string file=Path.Combine(Launcher.Root,"keys.dat");
 static readonly byte[] salt=Encoding.UTF8.GetBytes("CRB.Atlas.keys.v1");
 static readonly JavaScriptSerializer json=new JavaScriptSerializer();
 static readonly object gate=new object();
 static Dictionary<string,string> Load(){
  try{if(File.Exists(file))return json.Deserialize<Dictionary<string,string>>(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(file),salt,DataProtectionScope.CurrentUser)));}catch{}
  return new Dictionary<string,string>();
 }
 public static string Get(string name){lock(gate){string v;return Load().TryGetValue(name,out v)?v:null;}}
 public static List<string> Names(){lock(gate)return Load().Keys.OrderBy(k=>k).ToList();}
 public static void Set(string name,string value){
  if(name==null||!Regex.IsMatch(name,"^[A-Z0-9_]{2,60}$"))throw new Exception("Invalid key name.");
  lock(gate){
   var all=Load();
   if(String.IsNullOrWhiteSpace(value))all.Remove(name);else all[name]=value.Trim();
   Directory.CreateDirectory(Launcher.Root);
   File.WriteAllBytes(file,ProtectedData.Protect(Encoding.UTF8.GetBytes(json.Serialize(all)),salt,DataProtectionScope.CurrentUser));
  }
 }
 public static string Fill(string s){return s==null?null:Regex.Replace(s,@"\{\{key:([A-Z0-9_]{2,60})\}\}",x=>Get(x.Groups[1].Value)??"");}
}

class RepoDef {public string Id,Slug,Branch,Kind;public int Port;public string[] Env;}
class RepoState {public string State="idle";public readonly StringBuilder Log=new StringBuilder();public Process Proc;}

// Downloads, installs and runs the GitHub tools locally. Only the commands defined here can run; the page picks a repo and an action.
static class Repos {
 static readonly string root=Path.Combine(Launcher.Root,"repos");
 public static readonly RepoDef[] Defs={
  new RepoDef{Id="eye",Slug="jcdavis131/gods-eye-view",Branch="master",Kind="node",Port=3101,Env=new[]{"OPENSKY_CLIENT_ID","OPENSKY_CLIENT_SECRET"}},
  new RepoDef{Id="osiris",Slug="simplifaisoul/osiris",Branch="master",Kind="node",Port=3102,Env=new[]{"BASEMAP_URL","BASEMAP_TILESET","SHODAN_API_KEY","CLOUDFLARE_API_TOKEN","GEMINI_API_KEY_1","ETHERSCAN_API_KEY","HELIUS_API_KEY","OPENSKY_CLIENT_ID","OPENSKY_CLIENT_SECRET","N2YO_API_KEY","AIS_API_KEY"}},
  new RepoDef{Id="bluehood",Slug="dannymcc/bluehood",Branch="master",Kind="python",Port=3103,Env=new string[0]},
  new RepoDef{Id="openplanter",Slug="ShinMegamiBoson/OpenPlanter",Branch="main",Kind="python",Port=0,Env=new[]{"OPENAI_API_KEY","ANTHROPIC_API_KEY","OPENROUTER_API_KEY","CEREBRAS_API_KEY","EXA_API_KEY","VOYAGE_API_KEY"}}
 };
 static readonly Dictionary<string,RepoState> states=Defs.Select(d=>d.Id).Concat(new[]{"ollama"}).ToDictionary(k=>k,k=>new RepoState());
 // Bluehood targets Linux; on Windows it needs no Unix socket or POSIX signal handlers. BLE scanning uses bleak's WinRT backend.
 const string BluehoodShim="import asyncio, pathlib, sys\r\nfor c in (asyncio.ProactorEventLoop, asyncio.SelectorEventLoop):\r\n    c.add_signal_handler = lambda self, *a, **k: None\r\nclass _Server:\r\n    def close(self): pass\r\n    async def wait_closed(self): pass\r\nasync def _unix(*a, path=None, **k):\r\n    p = pathlib.Path(path); p.parent.mkdir(parents=True, exist_ok=True); p.touch(); return _Server()\r\nasyncio.start_unix_server = _unix\r\nsys.argv = ['bluehood', '--port', sys.argv[1]]\r\nfrom bluehood.daemon import main\r\nmain()\r\n";
 static RepoDef Def(string id){var d=Defs.FirstOrDefault(x=>x.Id==id);if(d==null)throw new Exception("Unknown tool.");return d;}
 static string Dir(RepoDef d){return Path.Combine(root,d.Id);}
 static bool Installed(RepoDef d){return File.Exists(Path.Combine(Dir(d),".atlas-installed"));}
 static void Log(RepoState s,string line){lock(s.Log){s.Log.Append(line).Append('\n');if(s.Log.Length>200000)s.Log.Remove(0,s.Log.Length-150000);}}
 static bool Busy(RepoState s){return s.State=="installing"||s.State=="running"||s.State=="starting";}
 public static Dictionary<string,object> Status(){
  var o=new Dictionary<string,object>();
  foreach(var kv in states){
   var d=Defs.FirstOrDefault(x=>x.Id==kv.Key);string log;lock(kv.Value.Log)log=kv.Value.Log.ToString();
   if(log.Length>8000)log=log.Substring(log.Length-8000);
   o[kv.Key]=new Dictionary<string,object>{{"state",kv.Value.State},{"installed",d==null?OllamaExe()!=null:Installed(d)},{"url",d!=null&&d.Port>0?"http://localhost:"+d.Port+"/":null},{"log",log}};
  }
  o["keys"]=Secrets.Names();
  return o;
 }
 public static object Act(string action,string id,Dictionary<string,object> m){
  if(id=="ollama")return Ollama(action,Bridge.Str(m,"model"));
  var d=Def(id);var s=states[id];
  if(action=="stop"){Kill(s);return "stopped";}
  if(Busy(s))throw new Exception(id+" is busy. Stop it first.");
  lock(s.Log)s.Log.Clear();
  if(action=="install"){s.State="installing";Task.Run(()=>Install(d,s));return "installing";}
  if(!Installed(d))throw new Exception("Install it first.");
  if(action=="start"&&d.Port>0){Start(d,s);return "starting";}
  if(action=="task"&&d.Id=="openplanter"){RunTask(d,s,m);return "running";}
  throw new Exception("Unsupported action.");
 }
 static void Install(RepoDef d,RepoState s){
  try{
   var dir=Dir(d);var url="https://codeload.github.com/"+d.Slug+"/zip/refs/heads/"+d.Branch;
   Log(s,"Downloading "+url);
   byte[] zip;using(var wc=new WebClient())zip=wc.DownloadData(url);
   Log(s,"Extracting "+(zip.Length/1048576.0).ToString("0.0")+" MB");
   string keep=null;var envFile=Path.Combine(dir,".env.local");if(File.Exists(envFile))keep=File.ReadAllText(envFile);
   if(Directory.Exists(dir))Directory.Delete(dir,true);
   Directory.CreateDirectory(dir);var full=Path.GetFullPath(dir)+Path.DirectorySeparatorChar;
   using(var a=new ZipArchive(new MemoryStream(zip)))foreach(var e in a.Entries){
    int cut=e.FullName.IndexOf('/');if(cut<0||cut==e.FullName.Length-1)continue;
    var target=Path.GetFullPath(Path.Combine(dir,e.FullName.Substring(cut+1)));
    if(!target.StartsWith(full,StringComparison.OrdinalIgnoreCase))continue;
    if(e.FullName.EndsWith("/")){Directory.CreateDirectory(target);continue;}
    Directory.CreateDirectory(Path.GetDirectoryName(target));e.ExtractToFile(target,true);
   }
   if(keep!=null)File.WriteAllText(envFile,keep);
   if(d.Kind=="node"){
    Need(s,"cmd.exe","/c npm install --no-audit --no-fund",dir,d,"npm install failed. Atlas needs Node.js 20 or newer from nodejs.org.");
   }else{
    Need(s,"cmd.exe","/c python -m venv .venv",dir,d,"Could not create a Python environment. Atlas needs Python 3.11 or newer from python.org.");
    Need(s,Path.Combine(dir,".venv","Scripts","python.exe"),"-m pip install --disable-pip-version-check .",dir,d,"pip install failed.");
    if(d.Id=="bluehood")File.WriteAllText(Path.Combine(dir,"atlas_run.py"),BluehoodShim);
   }
   File.WriteAllText(Path.Combine(dir,".atlas-installed"),DateTime.UtcNow.ToString("o"));
   Log(s,"Installed. Press Start"+(d.Port>0?"":" a task")+".");s.State="installed";
  }catch(Exception e){Log(s,"ERROR: "+e.Message);s.State="failed";}
 }
 static void Need(RepoState s,string file,string args,string dir,RepoDef d,string fail){
  Log(s,"> "+args.Replace("/c ",""));
  var p=Exec(s,file,args,dir,Env(d));p.WaitForExit();
  if(p.ExitCode!=0)throw new Exception(fail+" (exit "+p.ExitCode+")");
 }
 static Dictionary<string,string> Env(RepoDef d){
  var e=new Dictionary<string,string>{{"PYTHONIOENCODING","utf-8"},{"PYTHONUTF8","1"},{"NO_COLOR","1"},{"BROWSER","none"},{"NEXT_TELEMETRY_DISABLED","1"}};
  if(d!=null)foreach(var k in d.Env){var v=Secrets.Get(k);if(v!=null)e[k]=v;}
  return e;
 }
 static Process Exec(RepoState s,string file,string args,string dir,Dictionary<string,string> env){
  var info=new ProcessStartInfo(file,args){WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
  foreach(var kv in env)info.EnvironmentVariables[kv.Key]=kv.Value;
  var p=new Process{StartInfo=info,EnableRaisingEvents=true};
  DataReceivedEventHandler h=(o,e)=>{if(e.Data!=null)Log(s,Regex.Replace(e.Data,@"\x1b\[[0-9;?]*[A-Za-z]",""));};
  p.OutputDataReceived+=h;p.ErrorDataReceived+=h;
  p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();
  return p;
 }
 static void Watch(RepoState s,Process p){s.Proc=p;p.Exited+=(o,e)=>{Log(s,"Process ended (exit "+SafeExit(p)+").");s.State="stopped";s.Proc=null;};}
 static string SafeExit(Process p){try{return p.ExitCode.ToString();}catch{return "?";}}
 static void Start(RepoDef d,RepoState s){Start(d,s,false);}
 static void Start(RepoDef d,RepoState s,bool retried){
  var dir=Dir(d);var env=Env(d);env["PORT"]=d.Port.ToString();
  if(d.Id=="osiris")File.WriteAllLines(Path.Combine(dir,".env.local"),d.Env.Where(k=>env.ContainsKey(k)).Select(k=>k+"="+env[k]));
  if(d.Id=="bluehood")env["BLUEHOOD_DATA_DIR"]=Path.Combine(dir,"data");
  s.State="starting";
  Log(s,"Starting on http://localhost:"+d.Port+"/ (the first start compiles and can take a few minutes)");
  var p=d.Kind=="node"?Exec(s,"cmd.exe","/c npm run dev -- --port "+d.Port,dir,env):Exec(s,Path.Combine(dir,".venv","Scripts","python.exe"),"atlas_run.py "+d.Port,dir,env);
  Watch(s,p);s.State="running";
  // Next.js stops once to print a security notice for a pinned vulnerable version and asks for the same command again.
  if(d.Kind=="node"&&!retried)p.Exited+=(o,e)=>{string log;lock(s.Log)log=s.Log.ToString();if(log.Contains("Retry the same command")){Log(s,"Next.js paused for a notice; starting again.");Start(d,s,true);}};
 }
 static string Quote(string a){return "\""+Regex.Replace(a.Replace("\"","\\\""),@"(\\+)$","$1$1")+"\"";}
 static void RunTask(RepoDef d,RepoState s,Dictionary<string,object> m){
  var task=Bridge.Str(m,"task");var provider=Bridge.Str(m,"provider")??"auto";var model=Bridge.Str(m,"model");
  if(String.IsNullOrWhiteSpace(task)||task.Length>4000)throw new Exception("Describe the investigation in under 4000 characters.");
  if(!Regex.IsMatch(provider,"^(auto|openai|anthropic|openrouter|cerebras|ollama)$"))throw new Exception("OpenPlanter does not support that provider.");
  var ws=Path.Combine(Launcher.Root,"investigations");Directory.CreateDirectory(ws);
  var args="--task "+Quote(task)+" --workspace "+Quote(ws)+" --provider "+provider+(String.IsNullOrWhiteSpace(model)?"":" --model "+Quote(model));
  s.State="running";Log(s,"Investigation workspace: "+ws);
  Watch(s,Exec(s,Path.Combine(Dir(d),".venv","Scripts","openplanter-agent.exe"),args,ws,Env(d)));
 }
 static void Kill(RepoState s){
  var p=s.Proc;if(p==null){if(!Busy(s))s.State="stopped";return;}
  try{using(var k=Process.Start(new ProcessStartInfo("taskkill","/T /F /PID "+p.Id){CreateNoWindow=true,UseShellExecute=false}))k.WaitForExit(8000);}catch{}
 }
 public static void StopAll(){foreach(var s in states.Values)Kill(s);}
 public static string OllamaExe(){
  var local=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Ollama","ollama.exe");
  if(File.Exists(local))return local;
  foreach(var p in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){try{var f=Path.Combine(p.Trim(),"ollama.exe");if(File.Exists(f))return f;}catch{}}
  return null;
 }
 static object Ollama(string action,string model){
  var s=states["ollama"];
  if(action=="install"){
   if(Busy(s))throw new Exception("Already working.");
   s.State="installing";
   Task.Run(()=>{try{
    var setup=Path.Combine(Launcher.Root,"OllamaSetup.exe");Log(s,"Downloading the official installer from ollama.com…");
    using(var wc=new WebClient())wc.DownloadFile("https://ollama.com/download/OllamaSetup.exe",setup);
    Log(s,"Opening the Ollama installer. Finish it, then pull a model.");
    using(var p=Process.Start(new ProcessStartInfo(setup){UseShellExecute=true}))p.WaitForExit();
    s.State="installed";Log(s,OllamaExe()!=null?"Ollama is installed.":"Installer closed. Ollama was not found yet.");
   }catch(Exception e){s.State="failed";Log(s,"ERROR: "+e.Message);}});
   return "installing";
  }
  if(action=="pull"){
   var exe=OllamaExe();if(exe==null)throw new Exception("Install Ollama first.");
   if(model==null||!Regex.IsMatch(model,@"^[a-z0-9][a-z0-9._:/-]{0,80}$"))throw new Exception("Invalid model name.");
   if(Busy(s))throw new Exception("Already working.");
   lock(s.Log)s.Log.Clear();
   s.State="running";Log(s,"> ollama pull "+model);
   Watch(s,Exec(s,exe,"pull "+model,Launcher.Root,new Dictionary<string,string>()));
   return "running";
  }
  if(action=="stop"){Kill(s);return "stopped";}
  throw new Exception("Unsupported action.");
 }
}
