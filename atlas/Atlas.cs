using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.Windows.Forms;
[assembly:AssemblyTitle("CRB Atlas")]
[assembly:AssemblyVersion("1.0.0.0")]
class Atlas {
 [STAThread] static int Main(string[] args) {
  try {
   string edge=null;
   foreach(string root in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)}){
    var path=Path.Combine(root,@"Microsoft\Edge\Application\msedge.exe");
    if(File.Exists(path)){edge=path;break;}
   }
   if(edge==null)throw new Exception("Microsoft Edge is required. You can also use https://brknue.github.io/apps/atlas/ in a browser.");
   string html;
   using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("Atlas.html"))){html=reader.ReadToEnd();}
   if(!html.Contains("Research workspace")||!html.EndsWith("</html>"))throw new Exception("The embedded workspace is incomplete.");
   if(args.Length==1 && args[0]=="--self-test")return 0;
   var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CRB","Atlas");
   Directory.CreateDirectory(dir);
   var page=Path.Combine(dir,"index.html");
   if(!File.Exists(page)||File.ReadAllText(page)!=html)File.WriteAllText(page,html);
   Process.Start(new ProcessStartInfo(edge,"--app=\""+new Uri(page).AbsoluteUri+"\""){UseShellExecute=false});
   return 0;
  }catch(Exception e){
   if(args.Length==0)MessageBox.Show(e.Message,"CRB Atlas",MessageBoxButtons.OK,MessageBoxIcon.Error);
   return 1;
  }
 }
}
