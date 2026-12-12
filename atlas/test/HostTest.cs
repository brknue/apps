// Exercises Bridge.cs without a window: key store, fetch bridge and repo install/start.
// Build: test\host-test.cmd   Run: HostTest.exe [repo ids...]   (uses a temporary data folder, never your real keys)
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Reflection;
using System.Threading.Tasks;
using System.Collections.Generic;
class Launcher {public static readonly string Root=Path.Combine(Path.GetTempPath(),"atlas-host-test");}
static class HostTest {
 static int fails;
 static void Check(bool ok,string what){Console.WriteLine((ok?"PASS ":"FAIL ")+what);if(!ok)fails++;}
 static object Fetch(Dictionary<string,object> m){
  var f=typeof(Bridge).GetMethod("Fetch",BindingFlags.NonPublic|BindingFlags.Static);
  try{return ((Task<object>)f.Invoke(null,new object[]{m})).Result;}catch(Exception e){var x=e;while(x.InnerException!=null)x=x.InnerException;return x;}
 }
 static Dictionary<string,object> St(string id){return (Dictionary<string,object>)Repos.Status()[id];}
 static int Main(string[] args){
  Directory.CreateDirectory(Launcher.Root);
  Secrets.Set("TEST_KEY","s3cret-value");
  Check(Secrets.Fill("Bearer {{key:TEST_KEY}}")=="Bearer s3cret-value","key is filled into a header");
  Check(!File.ReadAllText(Path.Combine(Launcher.Root,"keys.dat")).Contains("s3cret"),"key file is encrypted");
  Check(Secrets.Names().Contains("TEST_KEY"),"key name is listed");
  var r=Fetch(new Dictionary<string,object>{{"url","https://postman-echo.com/headers"},{"headers",new Dictionary<string,object>{{"X-Test","{{key:TEST_KEY}}"}}}}) as Dictionary<string,object>;
  Check(r!=null&&(int)r["status"]==200&&((string)r["body"]).Contains("s3cret-value"),"fetch sends filled header");
  Check(Fetch(new Dictionary<string,object>{{"url","file:///C:/Windows/win.ini"}}) is Exception,"fetch refuses file:// addresses");
  Secrets.Set("TEST_KEY","");Check(!Secrets.Names().Contains("TEST_KEY"),"empty value removes key");
  foreach(var id in args){
   Repos.Act("install",id,new Dictionary<string,object>());
   var until=DateTime.Now.AddMinutes(20);
   while((string)St(id)["state"]=="installing"&&DateTime.Now<until)Thread.Sleep(3000);
   var s=St(id);Check((bool)s["installed"],id+" installs ("+s["state"]+")");
   if(!(bool)s["installed"]){Console.WriteLine(((string)s["log"]).Split('\n').Reverse().Take(25).Reverse().Aggregate((a,b)=>a+"\n"+b));continue;}
   if(id=="openplanter"){var h=Path.Combine(Launcher.Root,"repos","openplanter",".venv","Scripts","openplanter-agent.exe");Check(File.Exists(h),"openplanter-agent.exe exists");continue;}
   Repos.Act("start",id,new Dictionary<string,object>());
   var url=(string)s["url"];bool up=false;
   for(int i=0;i<100&&!up;i++){Thread.Sleep(3000);var res=Fetch(new Dictionary<string,object>{{"url",url},{"timeout",120}}) as Dictionary<string,object>;up=res!=null&&(int)res["status"]<500;if((string)St(id)["state"]=="stopped")break;}
   Check(up,id+" serves "+url);
   if(!up)Console.WriteLine(((string)St(id)["log"]).Split('\n').Reverse().Take(25).Reverse().Aggregate((a,b)=>a+"\n"+b));
   Repos.Act("stop",id,null);Thread.Sleep(2000);Check((string)St(id)["state"]=="stopped",id+" stops");
  }
  Console.WriteLine(fails==0?"all host checks passed":fails+" host check(s) failed");
  return fails==0?0:1;
 }
}
