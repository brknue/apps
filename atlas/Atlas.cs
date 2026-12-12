using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
[assembly:AssemblyTitle("CRB Atlas")]
[assembly:AssemblyVersion("3.0.0.0")]
class Launcher {
 public static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CRB","Atlas");
 static readonly string sdk=Path.Combine(Root,"sdk-1.0.864.35");
 static readonly string core="Microsoft.Web.WebView2.Core.dll",loader="WebView2Loader.dll";
 static readonly string[] hashes={"966B9271B90BDDF080E6A21167A2EB78B16AA94544F6BAFAF66301F8EE91DD53","244B9B08356842A2451FD6F34B56F1134CA2618BD4BA92BB7AC7E8D0A036D7E7"};
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern IntPtr LoadLibraryW(string path);
 static bool Match(string file,int n){
  if(!File.Exists(file))return false;
  using(var sha=SHA256.Create())using(var f=File.OpenRead(file))return BitConverter.ToString(sha.ComputeHash(f)).Replace("-","")==hashes[n];
 }
 static bool Ready(string dir){return Match(Path.Combine(dir,core),0)&&Match(Path.Combine(dir,loader),1);}
 static string ResolveSdk(){
  if(Ready(sdk))return sdk;
  string existing=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Logi","LogiPluginService");
  if(Ready(existing))return existing;
  string v="1.0.864.35";
  Directory.CreateDirectory(sdk);
  using(var client=new WebClient()){
   var data=client.DownloadData("https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/"+v+"/microsoft.web.webview2."+v+".nupkg");
   using(var zip=new ZipArchive(new MemoryStream(data))){
    foreach(var item in zip.Entries){
     int n=item.Name==core?0:item.Name==loader?1:-1;
     if(n<0||item.Length>2000000)continue;
     var tmp=Path.Combine(sdk,Guid.NewGuid().ToString()+".tmp");
     try{using(var input=item.Open())using(var output=File.Create(tmp))input.CopyTo(output);
      if(Match(tmp,n))File.Copy(tmp,Path.Combine(sdk,item.Name),true);
     }finally{File.Delete(tmp);}
    }
   }
  }
  if(!Ready(sdk))throw new Exception("The Microsoft WebView2 SDK could not be verified.");
  return sdk;
 }
 [STAThread] static int Main(string[] args){
  bool test=args.Length>0&&args[0]=="--self-test";
  try{
   var dir=ResolveSdk();
   if(LoadLibraryW(Path.Combine(dir,loader))==IntPtr.Zero)throw new Exception("WebView2 loader unavailable.");
   var runtime=Assembly.LoadFrom(Path.Combine(dir,core));
   AppDomain.CurrentDomain.AssemblyResolve+=(o,e)=>e.Name==runtime.FullName?runtime:null;
   var web=Path.Combine(Root,"workspace");Directory.CreateDirectory(web);
   string page;
   using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("Atlas.html")))page=reader.ReadToEnd();
   if(!page.Contains("data-atlas=\"3\"")||!page.EndsWith("</html>"))throw new Exception("Workspace incomplete.");
   if(!test)File.WriteAllText(Path.Combine(web,"index.html"),page);
   return Start(web,test);
  }catch(Exception e){if(test)Console.Error.WriteLine(e);else MessageBox.Show(e.Message+"\nAtlas requires the Microsoft Edge WebView2 runtime. Web edition: https://brknue.github.io/apps/atlas/","Atlas",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}
 }
 [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
 static int Start(string web,bool test){
  if(String.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString(null)))throw new Exception("WebView2 runtime is missing.");
  if(test)return 0;
  Application.EnableVisualStyles();Application.Run(new AtlasWindow(web));return 0;
 }
}
class AtlasWindow:Form {
 const string Host="workspace.atlas.invalid";
 const string Home="https://workspace.atlas.invalid/index.html";
 readonly string folder;
 readonly TabControl tabs=new TabControl();
 readonly TextBox url=new TextBox();
 readonly Label status=new Label();
 CoreWebView2Environment env;
 static Color ink=Color.FromArgb(15,15,15),orange=Color.FromArgb(255,134,46);
 CoreWebView2Controller Current{get{return tabs.SelectedTab==null?null:tabs.SelectedTab.Tag as CoreWebView2Controller;}}
 Button ActionButton(string name,int x,int width,Action run,bool primary){
  Button b=new Button{Text=name,Left=x,Top=6,Width=width,Height=32,FlatStyle=FlatStyle.Flat,BackColor=primary?orange:ink,ForeColor=primary?Color.Black:Color.White};
  b.FlatAppearance.BorderSize=0;b.Click+=(o,e)=>run();return b;
 }
 public AtlasWindow(string path){
  folder=path;Text="Atlas 3   /   CRB";Width=1280;Height=880;MinimumSize=new Size(780,480);BackColor=ink;ForeColor=Color.White;Font=new Font("Segoe UI",10);
  var bar=new Panel{Dock=DockStyle.Top,Height=44,Width=ClientSize.Width};
  bar.Controls.Add(ActionButton("+  Tab",6,74,()=>Open(Home),true));
  bar.Controls.Add(ActionButton("\u2190",84,36,()=>{if(Current!=null&&Current.CoreWebView2.CanGoBack)Current.CoreWebView2.GoBack();},false));
  bar.Controls.Add(ActionButton("\u2192",120,36,()=>{if(Current!=null&&Current.CoreWebView2.CanGoForward)Current.CoreWebView2.GoForward();},false));
  bar.Controls.Add(ActionButton("Reload",156,66,()=>{if(Current!=null)Current.CoreWebView2.Reload();},false));
  url.SetBounds(236,11,bar.Width-505,24);url.Anchor=AnchorStyles.Left|AnchorStyles.Right|AnchorStyles.Top;url.BackColor=Color.FromArgb(35,35,35);url.ForeColor=Color.White;url.BorderStyle=BorderStyle.FixedSingle;
  url.KeyDown+=(o,e)=>{if(e.KeyCode!=Keys.Enter)return;e.SuppressKeyPress=true;var target=url.Text.Trim();if(target.IndexOf("://")<0)target=(target.StartsWith("localhost")||target.StartsWith("127.0.0.1")?"http://":"https://")+target;if(Allowed(target))Open(target);else status.Text="  Only HTTPS addresses (or local tools on localhost) can open.";};
  bar.Controls.Add(url);
  var install=ActionButton("Install to Desktop",bar.Width-251,156,Install,false);
  install.Anchor=AnchorStyles.Right|AnchorStyles.Top;bar.Controls.Add(install);
  var close=ActionButton("Close \u00d7",bar.Width-89,84,CloseTab,false);close.Anchor=AnchorStyles.Right|AnchorStyles.Top;bar.Controls.Add(close);
  tabs.Dock=DockStyle.Fill;tabs.SizeMode=TabSizeMode.Fixed;tabs.ItemSize=new Size(175,32);tabs.DrawMode=TabDrawMode.OwnerDrawFixed;
  tabs.DrawItem+=(o,e)=>{if(e.Index<0||e.Index>=tabs.TabCount)return;var rect=e.Bounds;bool selected=tabs.SelectedIndex==e.Index;e.Graphics.FillRectangle(selected?Brushes.Black:Brushes.DimGray,rect);TextRenderer.DrawText(e.Graphics,tabs.TabPages[e.Index].Text,Font,rect,selected?orange:Color.White,TextFormatFlags.VerticalCenter|TextFormatFlags.HorizontalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);};
  tabs.SelectedIndexChanged+=(o,e)=>Sync();
  status.Dock=DockStyle.Bottom;status.Height=24;status.Text="  Starting Atlas\u2026";status.ForeColor=Color.Silver;
  Controls.Add(tabs);Controls.Add(status);Controls.Add(bar);
  Shown+=async(o,e)=>{try{env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Launcher.Root,"Browser"),null);Open(Home);}catch(Exception ex){status.Text=ex.Message;}};
  FormClosing+=(o,e)=>{Repos.StopAll();foreach(TabPage p in tabs.TabPages)if(p.Tag!=null)((CoreWebView2Controller)p.Tag).Close();};
 }
 void Install(){
  if(MessageBox.Show("Install Atlas for your Windows account and add an Atlas shortcut to your desktop?","Install Atlas",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
  try{
   var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Atlas");
   var target=Path.Combine(dir,"Atlas.exe");
   var desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
   var shortcut=Path.Combine(desktop,"Atlas.lnk");
   if(File.Exists(shortcut)&&MessageBox.Show("Replace the existing Atlas desktop shortcut?","Atlas",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
   Directory.CreateDirectory(dir);
   if(!String.Equals(target,Application.ExecutablePath,StringComparison.OrdinalIgnoreCase)){
    if(File.Exists(target)&&MessageBox.Show("Replace the Atlas application in your Programs folder?","Atlas",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
    File.Copy(Application.ExecutablePath,target,true);
   }
   dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
   dynamic link=shell.CreateShortcut(shortcut);
   link.TargetPath=target;link.WorkingDirectory=dir;link.Description="CRB Atlas";link.Save();
   if(!File.Exists(shortcut))throw new IOException("Could not create the desktop shortcut.");
   MessageBox.Show("Atlas is installed. Open it from your desktop or Crimson.","Atlas");
  }catch(Exception e){MessageBox.Show(e.Message,"Installation failed");}
 }
 static bool Allowed(string address){Uri u;return Uri.TryCreate(address,UriKind.Absolute,out u)&&u.UserInfo.Length==0&&!String.IsNullOrEmpty(u.Host)&&(u.Scheme=="https"||(u.Scheme=="http"&&(u.Host=="localhost"||u.Host=="127.0.0.1")));}
 void Sync(){
  foreach(TabPage page in tabs.TabPages){var c=page.Tag as CoreWebView2Controller;if(c!=null)c.IsVisible=page==tabs.SelectedTab;}
  if(Current!=null){Current.Bounds=tabs.SelectedTab.ClientRectangle;url.Text=Current.CoreWebView2.Source;status.Text="  "+url.Text;}
 }
 void CloseTab(){var page=tabs.SelectedTab;if(page==null)return;var c=Current;page.Tag=null;if(c!=null)c.Close();tabs.TabPages.Remove(page);page.Dispose();if(tabs.TabCount==0)Open(Home);else Sync();}
 protected override bool ProcessCmdKey(ref Message msg,Keys key){
  if(key==(Keys.Control|Keys.T)){Open(Home);return true;}
  if(key==(Keys.Control|Keys.W)){CloseTab();return true;}
  if(key==(Keys.Control|Keys.L)){url.Focus();url.SelectAll();return true;}
  return base.ProcessCmdKey(ref msg,key);
 }
 async void Open(string address){
  if(env==null||!Allowed(address))return;
  var page=new TabPage("Loading\u2026"){BackColor=ink};tabs.TabPages.Add(page);tabs.SelectedTab=page;
  try{
   var controller=await env.CreateCoreWebView2ControllerAsync(page.Handle);
   if(page.IsDisposed||IsDisposed){controller.Close();return;}
   page.Tag=controller;controller.Bounds=page.ClientRectangle;
   page.Resize+=(s,e)=>{if(page.Tag!=null)controller.Bounds=page.ClientRectangle;};
   var browser=controller.CoreWebView2;
   browser.Settings.AreHostObjectsAllowed=false;
   bool home=address==Home;
   browser.Settings.IsWebMessageEnabled=home;
   if(home)browser.WebMessageReceived+=(s,e)=>{Uri src;if(Uri.TryCreate(e.Source,UriKind.Absolute,out src)&&src.Host==Host)Bridge.Handle(browser,e.TryGetWebMessageAsString());};
   if(home)browser.SetVirtualHostNameToFolderMapping(Host,folder,CoreWebView2HostResourceAccessKind.Deny);
   browser.NavigationStarting+=(s,e)=>{
    if(!Allowed(e.Uri)){e.Cancel=true;status.Text="  Blocked a non-HTTPS address.";return;}
    if(home&&new Uri(e.Uri).Host!=Host){var next=e.Uri;e.Cancel=true;BeginInvoke(new Action(()=>Open(next)));}
   };
   browser.NewWindowRequested+=(s,e)=>{e.Handled=true;var target=e.Uri;if(Allowed(target)&&e.IsUserInitiated)BeginInvoke(new Action(()=>Open(target)));};
   browser.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
   browser.DocumentTitleChanged+=(s,e)=>{if(page.IsDisposed)return;page.Text=home?"Atlas":browser.DocumentTitle;tabs.Invalidate();};
   browser.SourceChanged+=(s,e)=>{if(page==tabs.SelectedTab)url.Text=browser.Source;};
   browser.NavigationCompleted+=(s,e)=>{if(page==tabs.SelectedTab)status.Text=e.IsSuccess?"  "+browser.Source:"  Could not open page: "+e.WebErrorStatus;};
   Sync();browser.Navigate(address);
  }catch(Exception ex){if(!page.IsDisposed)page.Text="Unavailable";status.Text="  "+ex.Message;}
 }
}
