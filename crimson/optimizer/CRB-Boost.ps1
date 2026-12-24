# CRB Boost - sets a Windows PC up for what you use it for (gaming, work, create, code).
# Crimson runs it: "scan" only reads and prints a plan as JSON, "apply" does the picked items,
# "undo" puts every changed setting back to exactly what it was (kept in the -State file).
#
# Rules: only settings with a real, documented effect; security (Defender, memory integrity,
# firewall, updates) is never switched off; nothing is overclocked.
# Safety: a restore point comes before anything PC-wide, and without one no driver is installed. Every old
# value is saved before it is changed, every change is read back, and what did not take hold is put back.
# Crimson runs it twice when needed: once for this user's settings, once as admin (one Windows prompt)
# for PC-wide settings and drivers.

param(
  [ValidateSet('scan', 'drivers', 'apply', 'undo', 'health', 'load')][string]$Action = 'scan',
  [string]$Genres = '',
  [string]$Items = '',
  [string]$State = '',
  [string]$Log = '',
  [string]$Since = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Picked = @($Genres -split ',' | Where-Object { $_ })

$BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e'
$HIGHPERF = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
$DX = 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences'
$CV = 'Software\Microsoft\Windows\CurrentVersion'

# ---------- plain registry settings ----------
# reg: path, name, wanted number, what Windows does when the value is missing
$Settings = @(
  @{ id = 'gamemode'; use = 'gaming'; group = 'Windows'; label = 'Game Mode on'; why = 'games get priority, updates wait while you play'
     reg = , @('HKCU:\Software\Microsoft\GameBar', 'AutoGameModeEnabled', 1, 1) }
  @{ id = 'capture'; use = 'gaming'; not = 'create'; group = 'Windows'; label = 'Background game recording off'; why = 'frees graphics power; Win+Alt+R stops recording until you undo it'
     reg = @(@('HKCU:\System\GameConfigStore', 'GameDVR_Enabled', 0, 1), @("HKCU:\$CV\GameDVR", 'AppCaptureEnabled', 0, 1)) }
  @{ id = 'extensions'; use = 'code'; group = 'Windows'; label = 'Show file extensions'; why = 'see .js, .py and .exe in Explorer'
     reg = , @("HKCU:\$CV\Explorer\Advanced", 'HideFileExt', 0, 1) }
  @{ id = 'transparency'; low = $true; group = 'Windows'; label = 'Transparency effects off'; why = 'this PC has little memory, every bit helps'
     reg = , @("HKCU:\$CV\Themes\Personalize", 'EnableTransparency', 0, 1) }
  @{ id = 'hags'; use = 'gaming', 'create'; admin = $true; group = 'Graphics'; label = 'Hardware GPU scheduling on'; why = 'less work for the processor, needed for DLSS frame generation; after a restart'
     reg = , @('HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers', 'HwSchMode', 2, 0) }
  @{ id = 'longpaths'; use = 'code'; admin = $true; group = 'Windows'; label = 'Long file paths on'; why = 'no more "path too long" from node_modules, git and Python'
     reg = , @('HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem', 'LongPathsEnabled', 1, 0) }
  @{ id = 'restartnote'; use = 'work', 'create', 'code'; admin = $true; group = 'Windows'; label = 'Warn before an update restarts the PC'; why = 'no lost work or half-finished renders'
     reg = , @('HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings', 'RestartNotificationsAllowed2', 1, 0) }
  @{ id = 'trim'; admin = $true; group = 'Windows'; label = 'SSD TRIM on'; why = 'keeps the SSD fast; after a restart'
     reg = , @('HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem', 'DisableDeleteNotification', 0, 0) }
)

function Read-Reg([string]$path, [string]$name) {
  $k = Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
  if ($k -and $k.GetValueNames() -contains $name) { return , $k.GetValue($name) }
  return $null
}
function Write-Reg([string]$path, [string]$name, $value, [string]$type = 'DWord') {
  if (-not (Test-Path -LiteralPath $path)) { New-Item -Path $path -Force | Out-Null }
  New-ItemProperty -LiteralPath $path -Name $name -Value $value -PropertyType $type -Force | Out-Null
}

# ---------- Windows display + scheduling, NVIDIA (NVAPI) and AMD (ADLX), from the vendors' public headers ----------
$Native = @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class CrbNative {
  // --- displays ---
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public ushort dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra; public uint dmFields;
    public int dmPositionX, dmPositionY; public uint dmDisplayOrientation, dmDisplayFixedOutput;
    public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public ushort dmLogPixels; public uint dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
    public uint r1, r2, r3, r4, r5, r6, r7, r8;
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string dev, int i, ref DEVMODE m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsExW(string dev, ref DEVMODE m, IntPtr h, uint flags, IntPtr p);
  static DEVMODE New() { var m = new DEVMODE(); m.dmSize = (ushort)Marshal.SizeOf(typeof(DEVMODE)); return m; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsExW(string dev, IntPtr m, IntPtr h, uint flags, IntPtr p);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DEVICE {
    public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string text;
    public uint state; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string key;
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevicesW(string dev, uint i, ref DEVICE d, uint flags);
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out int paths, out int modes);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref int nPaths, [Out] byte[] paths, ref int nModes, [Out] byte[] modes, IntPtr topology);
  [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo([In, Out] byte[] packet);
  public class Screen {
    public string dev, adapter, id = "", name = "";        // \\.\DISPLAY1, its graphics card, the monitor itself
    public int w, h, hz, nativeW, nativeH, color = -1, bits = -1, plug = -1;  // color: 0 RGB, 1 YCbCr 4:4:4, 2 and 3 = less colour detail; plug: 5 HDMI, 10 DisplayPort
    public List<int[]> modes = new List<int[]>();
  }
  static byte[] Info(int type, int size, byte[] path, int at) {
    var b = new byte[size]; BitConverter.GetBytes(type).CopyTo(b, 0); BitConverter.GetBytes(size).CopyTo(b, 4); Array.Copy(path, at, b, 8, 12);
    return DisplayConfigGetDeviceInfo(b) == 0 ? b : null;
  }
  static string Text(byte[] b, int at, int bytes) { string t = Encoding.Unicode.GetString(b, at, bytes); int i = t.IndexOf('\0'); return i < 0 ? t : t.Substring(0, i); }
  public static List<Screen> Screens() {
    var all = new List<Screen>(); var d = new DEVICE(); d.cb = Marshal.SizeOf(typeof(DEVICE));
    for (uint i = 0; EnumDisplayDevicesW(null, i, ref d, 0); i++) {
      if ((d.state & 1) == 0) continue; // not part of the desktop
      var c = New(); if (!EnumDisplaySettingsW(d.name, -1, ref c)) continue;
      var s = new Screen { dev = d.name, adapter = d.text, w = (int)c.dmPelsWidth, h = (int)c.dmPelsHeight, hz = (int)c.dmDisplayFrequency };
      var m = New();
      for (int k = 0; EnumDisplaySettingsW(d.name, k, ref m); k++)
        if (m.dmBitsPerPel == c.dmBitsPerPel && (m.dmDisplayFlags & 2) == 0) s.modes.Add(new[] { (int)m.dmPelsWidth, (int)m.dmPelsHeight, (int)m.dmDisplayFrequency });
      all.Add(s);
    }
    int np, nm; if (GetDisplayConfigBufferSizes(2, out np, out nm) != 0) return all;
    var paths = new byte[np * 72]; var modes = new byte[nm * 64]; if (QueryDisplayConfig(2, ref np, paths, ref nm, modes, IntPtr.Zero) != 0) return all;
    for (int p = 0; p < np * 72; p += 72) {
      var src = Info(1, 84, paths, p); if (src == null) continue;
      var s = all.Find(x => x.dev == Text(src, 20, 64) && x.id == ""); if (s == null) continue;
      var t = Info(2, 420, paths, p + 20); if (t != null) { s.plug = BitConverter.ToInt32(t, 24); s.name = Text(t, 36, 128); s.id = Text(t, 164, 256); }
      var n = Info(3, 80, paths, p + 20); if (n != null) { s.nativeW = BitConverter.ToInt32(n, 20); s.nativeH = BitConverter.ToInt32(n, 24); }
      if (s.w < s.h != s.nativeW < s.nativeH) { int x = s.nativeW; s.nativeW = s.nativeH; s.nativeH = x; } // turned to portrait
      var a = Info(9, 32, paths, p + 20); if (a != null) { s.color = BitConverter.ToInt32(a, 24); s.bits = BitConverter.ToInt32(a, 28); }
    }
    return all;
  }
  // save = false only tries it: a restart brings the old picture back, whatever happens
  public static bool SetMode(string dev, int w, int h, int hz, bool save) {
    var m = New(); if (!EnumDisplaySettingsW(dev, -1, ref m)) return false;
    m.dmPelsWidth = (uint)w; m.dmPelsHeight = (uint)h; m.dmDisplayFrequency = (uint)hz; m.dmFields = 0x5C0000; // bits, width, height, frequency
    return ChangeDisplaySettingsExW(dev, ref m, IntPtr.Zero, 2, IntPtr.Zero) == 0 && ChangeDisplaySettingsExW(dev, ref m, IntPtr.Zero, save ? 1u : 0u, IntPtr.Zero) == 0;
  }
  public static bool SavedMode(string dev) { return ChangeDisplaySettingsExW(dev, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero) == 0; }

  // --- smooth text: 0 off, 1 grey, 2 ClearType ---
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool SpiGet(uint a, uint b, out int v, uint f);
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool SpiSet(uint a, uint b, IntPtr v, uint f);
  public static int GetText() { int on, type; SpiGet(0x4A, 0, out on, 0); SpiGet(0x200A, 0, out type, 0); return on == 0 ? 0 : type; }
  public static bool SetText(int v) { return SpiSet(0x4B, v == 0 ? 0u : 1u, IntPtr.Zero, 3) && (v == 0 || SpiSet(0x200B, 0, (IntPtr)v, 3)); }

  // --- mouse: threshold1, threshold2, acceleration ---
  [DllImport("user32.dll")] static extern bool SystemParametersInfoW(uint a, uint b, int[] v, uint f);
  public static int[] GetMouse() { var v = new int[3]; SystemParametersInfoW(3, 0, v, 0); return v; }
  public static bool SetMouse(int[] v) { return SystemParametersInfoW(4, 0, v, 3); }

  // --- hardware GPU scheduling: bit 0 supported, bit 1 on; -1 = unknown ---
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct OPENADAPTER { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; public uint h; public uint lo; public int hi; public uint src; }
  [StructLayout(LayoutKind.Sequential)] struct QUERYADAPTER { public uint h; public int type; public IntPtr data; public uint size; }
  [DllImport("gdi32.dll")] static extern int D3DKMTOpenAdapterFromGdiDisplayName(ref OPENADAPTER o);
  [DllImport("gdi32.dll")] static extern int D3DKMTQueryAdapterInfo(ref QUERYADAPTER q);
  [DllImport("gdi32.dll")] static extern int D3DKMTCloseAdapter(ref uint h);
  public static int Scheduling(string dev) {
    var o = new OPENADAPTER(); o.name = dev; if (D3DKMTOpenAdapterFromGdiDisplayName(ref o) != 0) return -1;
    IntPtr b = Marshal.AllocHGlobal(4); Marshal.WriteInt32(b, 0);
    var q = new QUERYADAPTER(); q.h = o.h; q.type = 70; q.data = b; q.size = 4; // KMTQAITYPE_WDDM_2_7_CAPS
    int r = D3DKMTQueryAdapterInfo(ref q), v = Marshal.ReadInt32(b); Marshal.FreeHGlobal(b); D3DKMTCloseAdapter(ref o.h);
    return r == 0 ? v & 3 : -1;
  }

  // --- NVIDIA: the global profile of the NVIDIA Control Panel ---
  [DllImport("nvapi64.dll", EntryPoint = "nvapi_QueryInterface", CallingConvention = CallingConvention.Cdecl)] static extern IntPtr NvQ(uint id);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int Nv0();
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvOut(out IntPtr h);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int Nv1(IntPtr h);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvProfile(IntPtr h, out IntPtr p);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvGetS(IntPtr h, IntPtr p, uint id, IntPtr s);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvSetS(IntPtr h, IntPtr p, IntPtr s);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvDel(IntPtr h, IntPtr p, uint id);
  static T Nv<T>(uint id) { IntPtr f = NvQ(id); if (f == IntPtr.Zero) throw new Exception("NVIDIA driver too old"); return (T)(object)Marshal.GetDelegateForFunctionPointer(f, typeof(T)); }
  static void Ok(int r, string what) { if (r != 0) throw new Exception("NVIDIA " + what + " failed (" + r + ")"); }
  // NVDRS_SETTING_V1, pack 4: version, wchar name[2048], id, type, location, isCurrentPredefined, isPredefinedValid, 4100-byte union, 4100-byte union
  const int SIZE = 12320, ID = 4100, PREDEFINED = 4112, CURRENT = 8220;
  static T Session<T>(Func<IntPtr, IntPtr, T> f) {
    Ok(Nv<Nv0>(0x0150e828)(), "start"); IntPtr h, p; Ok(Nv<NvOut>(0x0694d52e)(out h), "session");
    try { Ok(Nv<Nv1>(0x375dbd6b)(h), "load"); Ok(Nv<NvProfile>(0xda8466a0)(h, out p), "profile"); return f(h, p); }
    finally { Nv<Nv1>(0xdad9cff8)(h); }
  }
  static IntPtr Setting() { IntPtr s = Marshal.AllocHGlobal(SIZE); Marshal.Copy(new byte[SIZE], 0, s, SIZE); Marshal.WriteInt32(s, SIZE | (1 << 16)); return s; }
  // the value someone set, or null when it is NVIDIA's default
  public static int? NvGet(uint id) {
    return Session<int?>((h, p) => { IntPtr s = Setting(); try {
      int r = Nv<NvGetS>(0x73bf8338)(h, p, id, s); if (r == -160) return null; Ok(r, "read");
      return Marshal.ReadInt32(s, PREDEFINED) != 0 ? (int?)null : Marshal.ReadInt32(s, CURRENT);
    } finally { Marshal.FreeHGlobal(s); } });
  }
  public static void NvSet(uint id, int? value) {
    Session<int>((h, p) => {
      if (value == null) { if (Nv<NvDel>(0x53f0381e)(h, p, id) != 0) { int r = Nv<NvDel>(0xe4a26362)(h, p, id); if (r != -160) Ok(r, "reset"); } }
      else { IntPtr s = Setting(); try { Marshal.WriteInt32(s, ID, (int)id); Marshal.WriteInt32(s, CURRENT, value.Value); Ok(Nv<NvSetS>(0x577dd202)(h, p, s), "write"); } finally { Marshal.FreeHGlobal(s); } }
      Ok(Nv<Nv1>(0xfcbc7e14)(h), "save"); return 0; });
  }

  // G-SYNC on this screen: bit 0 on, bit 1 possible
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvName([MarshalAs(UnmanagedType.LPStr)] string dev, out uint id);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvInfo(uint id, int[] data);
  public static int Gsync(string dev) {
    Ok(Nv<Nv0>(0x0150e828)(), "start"); uint id; Ok(Nv<NvName>(0xae457190)(dev, out id), "screen");
    var v = new int[6]; v[0] = 24 | (1 << 16); Ok(Nv<NvInfo>(0xdf8fda57)(id, v), "G-SYNC state"); return v[1] & 3;
  }

  // --- AMD: ADLX, the library behind AMD Software. Numbers are the function order in AMD's headers ---
  [DllImport("amdadlx64.dll", CallingConvention = CallingConvention.Cdecl)] static extern int ADLXQueryFullVersion(out ulong v);
  [DllImport("amdadlx64.dll", CallingConvention = CallingConvention.Cdecl)] static extern int ADLXInitialize(ulong v, out IntPtr sys);
  [DllImport("amdadlx64.dll", CallingConvention = CallingConvention.Cdecl)] static extern int ADLXTerminate();
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int AmOut(IntPtr self, out IntPtr p);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int AmAt(IntPtr self, uint i, out IntPtr p);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int AmFeature(IntPtr self, IntPtr gpu, out IntPtr p);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int AmGetB(IntPtr self, out byte b);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int AmSetB(IntPtr self, byte b);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate uint AmNum(IntPtr self);
  static T Am<T>(IntPtr o, int slot) { return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), slot * IntPtr.Size), typeof(T)); }
  static void AmOk(int r) { if (r != 0 && r != 1 && r != 2) throw new Exception("AMD Software said no (" + r + ")"); }
  // One character per AMD graphics card (or per screen on one): 1 on, 0 off, - not supported. want = the same, or null to only read.
  static string Amd(bool screens, int feature, int setSlot, string want) {
    ulong v; AmOk(ADLXQueryFullVersion(out v)); IntPtr sys; AmOk(ADLXInitialize(v, out sys));
    var free = new List<IntPtr>(); var o = new StringBuilder();
    try {
      IntPtr list, d3; AmOk(Am<AmOut>(sys, screens ? 3 : 7)(sys, out d3)); free.Add(d3); IntPtr from = screens ? d3 : sys; AmOk(Am<AmOut>(from, screens ? 4 : 1)(from, out list)); free.Add(list);
      uint n = Am<AmNum>(list, 3)(list); if (string.IsNullOrEmpty(want)) want = null;  // PowerShell turns $null into ""
      if (want != null && want.Length != n) throw new Exception("other AMD cards or screens than before");
      for (uint i = 0; i < n; i++) {
        IntPtr gpu, f; AmOk(Am<AmAt>(list, 11)(list, i, out gpu)); free.Add(gpu); byte b;
        if (Am<AmFeature>(d3, feature)(d3, gpu, out f) != 0 || f == IntPtr.Zero) { o.Append('-'); continue; } free.Add(f);
        if (Am<AmGetB>(f, 3)(f, out b) != 0 || b == 0) { o.Append('-'); continue; }
        if (want != null && want[(int)i] != '-') AmOk(Am<AmSetB>(f, setSlot)(f, (byte)(want[(int)i] == '1' ? 1 : 0)));
        AmOk(Am<AmGetB>(f, 4)(f, out b)); o.Append(b != 0 ? '1' : '0');
      }
      return o.ToString();
    } finally { free.Reverse(); foreach (var p in free) Am<AmNum>(p, 1)(p); ADLXTerminate(); }
  }
  public static string AntiLag(string want) { return Amd(false, 3, 5, want); }
  public static string Chill(string want) { return Amd(false, 4, 8, want); }
  public static string FreeSync(string want) { return Amd(true, 9, 5, want); }
}
'@
function Use-Native { if (-not ('CrbNative' -as [type])) { Add-Type -TypeDefinition $Native } }
function Get-Key([string]$text) { ([BitConverter]::ToString([Security.Cryptography.SHA1]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($text))) -replace '-', '').Substring(0, 12).ToLower() }

# ---------- screens ----------
# The highest rate the monitor itself says it can do (its EDID, range limits), 0 = does not say
function Get-EdidHz([byte[]]$e) {
  foreach ($o in 54, 72, 90, 108) { if ($e.Length -ge 128 -and -not $e[$o] -and -not $e[$o + 1] -and $e[$o + 3] -eq 0xFD) { return $e[$o + 6] + $(if ($e[$o + 4] -band 2) { 255 } else { 0 }) } }
  0
}
function Get-Screens {
  foreach ($x in [CrbNative]::Screens()) {
    $p = $x.id -split '#'
    $edid = if ($p.Count -ge 3) { Read-Reg "HKLM:\SYSTEM\CurrentControlSet\Enum\DISPLAY\$($p[1])\$($p[2])\Device Parameters" 'EDID' }
    @{ dev = $x.dev; key = 'screen-' + (Get-Key $(if ($x.id) { $x.id } else { $x.dev })); name = $(if ($x.name) { $x.name } else { 'Screen' }); adapter = $x.adapter
      w = $x.w; h = $x.h; hz = $x.hz; nativeW = $x.nativeW; nativeH = $x.nativeH; color = $x.color; bits = $x.bits; plug = $x.plug; edidHz = (Get-EdidHz $edid); modes = $x.modes }
  }
}
function Get-Rates($x, $w, $h) { @($x.modes | Where-Object { $_[0] -eq $w -and $_[1] -eq $h } | ForEach-Object { $_[2] } | Sort-Object -Unique -Descending) }
# What this screen can do better than now, fastest first: its full resolution if that costs no Hz, then more Hz.
function Get-ScreenTarget($x) {
  $w = $x.w; $h = $x.h; $least = $x.hz + 2  # 59 and 60 are the same rate, rounded
  if ($x.nativeW * $x.nativeH -gt $w * $h) {
    $full = @(Get-Rates $x $x.nativeW $x.nativeH)
    if ($full.Count -and $full[0] -ge $x.hz - 1) { $w = $x.nativeW; $h = $x.nativeH; $least = $x.hz - 1 }
  }
  $rates = @(Get-Rates $x $w $h | Where-Object { $_ -ge $least })
  if ($rates.Count) { @{ w = $w; h = $h; rates = $rates } }
}
# Some cables only reach the top rate by dropping colour detail, which blurs text. That is not better.
function Test-LessColor($old, $new) { ($new.color -ge 2 -and $old.color -lt 2) -or ($new.bits -gt 0 -and $new.bits -lt [math]::Min($old.bits, 8)) }
function Ask-Screen([string]$text) { (New-Object -ComObject WScript.Shell).Popup($text, 15, 'Crimson', 4 + 32 + 256 + 4096) -eq 6 }
function Set-Screen($x) {
  $t = Get-ScreenTarget $x
  if (-not $t) { return $null }
  $kept = $false
  try {
    foreach ($hz in $t.rates) {
      if (-not [CrbNative]::SetMode($x.dev, $t.w, $t.h, $hz, $false)) { continue }
      Start-Sleep -Milliseconds 1500
      $now = Get-Screens | Where-Object { $_.key -eq $x.key }
      if (-not $now -or $now.w -ne $t.w -or $now.h -ne $t.h -or [math]::Abs($now.hz - $hz) -gt 1 -or (Test-LessColor $x $now)) { continue }
      if (-not (Ask-Screen "$($x.name) now shows $($t.w) x $($t.h) at $hz Hz.`n`nIs the picture good on every screen? Without a Yes it goes back in 15 seconds.")) { Say "SKIP  $($x.name): put back to $($x.hz) Hz, nobody said yes"; return $null }
      Save-Old $x.key @{ w = $x.w; h = $x.h; hz = $x.hz }
      $kept = [CrbNative]::SetMode($x.dev, $t.w, $t.h, $hz, $true)
      if ($kept) { return "$($x.name): $($t.w) x $($t.h) at $hz Hz" }
    }
    Say "SKIP  $($x.name): stays at $($x.hz) Hz, more only works with less colour detail or not at all"
    return $null
  } finally { if (-not $kept -and -not [CrbNative]::SetMode($x.dev, $x.w, $x.h, $x.hz, $false)) { [void][CrbNative]::SavedMode($x.dev) } }
}

# NVIDIA setting ids from NvApiDriverSettings.h
$NV = @{ 'nv-latency' = [uint32]0x007BA09E; 'nv-power' = [uint32]0x1057EB71; 'nv-gsync' = [uint32]0x1194F158 }  # 1 = low latency on; prefer maximum performance; G-SYNC for full screen (NVIDIA's default)

# ---------- what is in this PC ----------
# Every PC has something odd. One question Windows cannot answer must not stop the rest: note it, go on with the careful guess.
$Unread = New-Object Collections.ArrayList
function Try-Read([string]$what, [scriptblock]$do, $else = $null) { try { & $do } catch { [void]$Unread.Add("$what ($($_.Exception.Message))"); if ($null -ne $else) { $else } } }
# most drivers store the graphics memory as a number, some as raw bytes
function Get-Gb($v) { if ($v -is [byte[]]) { $v = if ($v.Length -ge 8) { [BitConverter]::ToInt64($v, 0) } elseif ($v.Length -ge 4) { [BitConverter]::ToUInt32($v, 0) } else { 0 } }; [math]::Round($v / 1GB) }
function Get-Specs {
  $Unread.Clear()
  Try-Read 'screen and graphics settings' { Use-Native }
  $os = Try-Read 'Windows version' { Get-CimInstance Win32_OperatingSystem }
  $cpu = Try-Read 'processor' { Get-CimInstance Win32_Processor | Select-Object -First 1 }
  $sticks = @(Try-Read 'memory' { Get-CimInstance Win32_PhysicalMemory } | Where-Object { $_ })
  $vram = @{}; $radeon = $null
  foreach ($k in @(Try-Read 'graphics memory' { Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue })) {
    if ($k.DriverDesc -and $k.'HardwareInformation.qwMemorySize') { $vram[$k.DriverDesc] = Try-Read 'graphics memory' { Get-Gb $k.'HardwareInformation.qwMemorySize' } }
    if ($k.RadeonSoftwareVersion) { $radeon = [string]$k.RadeonSoftwareVersion }
  }
  $gpus = @(Try-Read 'graphics card' { Get-CimInstance Win32_VideoController } | Where-Object { $_.PNPDeviceID -like 'PCI\*' } | ForEach-Object {
    $vendor = switch -Regex ($_.PNPDeviceID) { 'VEN_10DE' { 'nvidia' } 'VEN_1002' { 'amd' } 'VEN_8086' { 'intel' } default { 'other' } }
    @{ name = [string]$_.Name; vendor = $vendor; driver = $_.DriverVersion; vram = $vram[[string]$_.Name]; radeon = $(if ($vendor -eq 'amd') { $radeon } else { $null }) } })
  $screens = @(Try-Read 'screens' { Get-Screens })
  # a battery alone does not make a laptop: many desktops have one behind the wall socket (UPS)
  $pc = Try-Read 'kind of PC' { Get-CimInstance Win32_ComputerSystem }
  $laptop = -not $pc -or $pc.PCSystemType -eq 2 -or [bool](@(Try-Read 'kind of case' { Get-CimInstance Win32_SystemEnclosure }).ChassisTypes | Where-Object { $_ -in 8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32 })
  $letter = $env:SystemDrive.TrimEnd(':')
  $vol = Try-Read 'free space' { Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'" }
  $disk = try { Get-Partition -DriveLetter $letter | Get-Disk | Get-PhysicalDisk | Select-Object -First 1 } catch { $null }
  $bar = $null
  if ($gpus | Where-Object { $_.vendor -eq 'nvidia' }) {
    $smi = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
    $bar = try { if ((Test-Path $smi) -and (((& $smi -q -d MEMORY) -join "`n") -match 'BAR1[^\n]*\n\s*Total\s*:\s*(\d+) MiB')) { [int]$Matches[1] } } catch { $null }
  }
  @{
    os = $os.Caption -replace '^Microsoft ', ''; build = [int]$os.BuildNumber; cpu = ([string]$cpu.Name).Trim(); cores = $cpu.NumberOfCores
    ram = [math]::Round(($sticks | Measure-Object Capacity -Sum).Sum / 1GB); sticks = $sticks.Count
    ramNow = [int]($sticks | Measure-Object ConfiguredClockSpeed -Maximum).Maximum; ramRated = [int]($sticks | Measure-Object Speed -Maximum).Maximum
    gpus = $gpus; screens = $screens; laptop = $laptop; arm = ($cpu.Architecture -eq 12); bar = $bar; blocked = @(Try-Read 'battery and disk' { Get-Blockers } 'Crimson could not check the battery and the disk')
    hags = $(if ($screens.Count) { Try-Read 'GPU scheduling' { [CrbNative]::Scheduling($screens[0].dev) } -1 } else { -1 })
    diskType = [string]$disk.MediaType; diskOk = (-not $disk -or $disk.HealthStatus -eq 'Healthy'); freePct = $(if ($vol.Size) { [math]::Round(100 * $vol.FreeSpace / $vol.Size) } else { 100 }); freeGb = [math]::Round($vol.FreeSpace / 1GB)
    pagefile = [bool](Try-Read 'page file' { $pc.AutomaticManagedPagefile -or [bool](Get-CimInstance Win32_PageFileUsage) } $true)  # the second one only changes after a restart
  }
}

# Reasons to leave drivers and Windows repairs alone for now
function Get-Blockers {
  if (Get-CimInstance Win32_Battery | Where-Object { $_.BatteryStatus -in 1, 4, 5 }) { 'the PC runs on battery: plug it in first' }
  if ((Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')) { 'Windows still has to finish an update: restart first' }
  $free = (Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'").FreeSpace / 1GB
  if ($free -lt 10) { "only $([math]::Round($free)) GB free on $($env:SystemDrive): make room for at least 10 GB first" }
  $disk = try { Get-Partition -DriveLetter $env:SystemDrive.TrimEnd(':') | Get-Disk | Get-PhysicalDisk } catch { $null }
  if ($disk -and $disk.HealthStatus -eq 'Unhealthy') { 'the system disk is failing: back up your files first' }
}

# Two-chip Ryzen X3D (7900X3D, 7950X3D, 9900X3D, 9950X3D, laptop HX3D) park the slower half for games, and only in Balanced.
function Get-PowerTarget($s, $genres) {
  if ($s.cpu -match 'Ryzen 9 \d+\w*X3D') { return @($BALANCED, 'Balanced power plan', 'AMD needs it on this processor: only then games run on the fast 3D cache cores') }
  if ($s.laptop) { return @($BALANCED, 'Balanced power plan', 'fast when needed, and the battery and fans get a rest') }
  if ($genres -contains 'gaming' -or $genres -contains 'create') { return @($HIGHPERF, 'High performance power plan', 'the processor stays awake: steadier frame times and renders, a little more power') }
  return @($BALANCED, 'Balanced power plan', 'fast when needed, cool and quiet the rest of the time')
}
function Get-ActivePlan { if ((powercfg /getactivescheme) -join ' ' -match '([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})') { $Matches[1] } }
# High performance (text 13 in powrprof.dll, whatever the language) or any copy of Ultimate Performance (19)
function Test-FastPlan { [string](Read-Reg "HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes\$(Get-ActivePlan)" 'FriendlyName') -match 'powrprof\.dll,-(13|19),' }

# ---------- apps that start with Windows ----------
function Get-Startup {
  $src = @(
    @("HKCU:\$CV\Run", "HKCU:\$CV\Explorer\StartupApproved\Run", $false),
    @("HKLM:\$CV\Run", "HKLM:\$CV\Explorer\StartupApproved\Run", $true),
    @('HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', "HKLM:\$CV\Explorer\StartupApproved\Run32", $true),
    @([Environment]::GetFolderPath('Startup'), "HKCU:\$CV\Explorer\StartupApproved\StartupFolder", $false))
  foreach ($x in $src) {
    $names = if ($x[0] -like 'HK*') { $k = Get-Item -LiteralPath $x[0] -ErrorAction SilentlyContinue; if ($k) { $k.GetValueNames() } } else { Get-ChildItem -LiteralPath $x[0] -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object { $_.Name } }
    foreach ($n in $names) {
      if (-not $n -or $n -eq 'SecurityHealth') { continue }  # the Defender icon stays
      $flag = Read-Reg $x[1] $n
      if ($flag -is [byte[]] -and $flag.Length -and $flag[0] % 2) { continue }  # already off
      $id = 'startup-' + (Get-Key ($x[1] + '|' + $n))
      @{ id = $id; name = $n; key = $x[1]; admin = $x[2] }
    }
  }
}

function Get-WindowedValue([string]$old) {
  $keep = @($old -split ';' | Where-Object { $_ -and $_ -notmatch '^(SwapEffectUpgradeEnable|VRROptimizeEnable)=' })
  (@($keep) + 'SwapEffectUpgradeEnable=1' + 'VRROptimizeEnable=1') -join ';' | ForEach-Object { $_ + ';' }
}
# Games Windows has seen, still installed, without a graphics card choice
function Get-GamesWithoutGpu {
  $set = Get-Item -LiteralPath $DX -ErrorAction SilentlyContinue
  @(Get-ChildItem 'HKCU:\System\GameConfigStore\Children' -ErrorAction SilentlyContinue | ForEach-Object { $_.GetValue('MatchedExeFullPath') } | Sort-Object -Unique |
    Where-Object { $_ -and (Test-Path -LiteralPath $_) -and -not ($set -and [string]$set.GetValue($_) -match 'GpuPreference=') })
}

# ---------- the plan ----------
function Get-Plan($s, $genres) {
  $plan = New-Object Collections.ArrayList
  function Add-Item($id, $group, $label, $why, [bool]$done, [bool]$on = $true, [bool]$admin = $false) {
    [void]$plan.Add([ordered]@{ id = $id; group = $group; label = $label; why = $why; done = $done; on = $on; admin = $admin })
  }
  $gaming = $genres -contains 'gaming'
  $vendors = @($s.gpus | ForEach-Object { $_.vendor })

  $monitor = $genres -contains 'monitor'
  $full = @($genres | Where-Object { $_ -ne 'monitor' })  # Monitor alone leaves the rest of the PC as it is

  foreach ($x in $s.screens) {
    $t = Get-ScreenTarget $x
    if (-not $t) { Add-Item $x.key 'Monitor' "$($x.name) shows its best picture ($($x.w) x $($x.h), $($x.hz) Hz)" '' $true; continue }
    $new = if ($t.w -ne $x.w -or $t.h -ne $x.h) { "$($t.w) x $($t.h) at $($t.rates[0]) Hz instead of $($x.w) x $($x.h) at $($x.hz)" } else { "$($t.rates[0]) Hz instead of $($x.hz)" }
    Add-Item $x.key 'Monitor' "$($x.name): $new" 'only tried at first: it stays if you say the picture is good, and never at the cost of colour detail' $false
  }
  if (($gaming -or $monitor) -and $vendors -contains 'nvidia') {
    $vrr = @(foreach ($x in $s.screens) { try { [CrbNative]::Gsync($x.dev) } catch { } }) | Where-Object { $_ -band 2 }
    # only when it is switched off for everything; for a single screen see the tip
    if ($vrr) { $off = try { [CrbNative]::NvGet($NV['nv-gsync']) -eq 0 } catch { $false }; if ($off -or -not ($vrr | Where-Object { -not ($_ -band 1) })) { Add-Item 'nv-gsync' 'Monitor' 'G-SYNC on' 'the screen waits for the graphics card: no torn or stuttering picture in games' (-not $off) } }
  }
  if (($gaming -or $monitor) -and $vendors -contains 'amd') {
    $sync = try { [CrbNative]::FreeSync($null) } catch { '' }
    if ($sync -match '[01]') { Add-Item 'amd-freesync' 'Monitor' 'AMD: FreeSync on' 'the screen waits for the graphics card: no torn or stuttering picture in games' ($sync -notmatch '0') }
  }
  if ($monitor) { Try-Read 'text smoothing' { Add-Item 'cleartype' 'Monitor' 'Sharp text (ClearType)' 'smoother letters on flat screens' ([CrbNative]::GetText() -eq 2) } }
  if (($gaming -or $monitor) -and $s.build -ge 22000) {
    $old = [string](Read-Reg $DX 'DirectXUserGlobalSettings')
    Add-Item 'windowed' 'Monitor' 'Faster windowed games and variable refresh rate' 'borderless games get the low delay of full screen' ($old -match 'SwapEffectUpgradeEnable=1' -and $old -match 'VRROptimizeEnable=1')
  }
  if (-not $full.Count) { return , $plan }

  if ($gaming -and $vendors -contains 'nvidia') {
    try {
      Add-Item 'nv-latency' 'Graphics' 'NVIDIA: low latency mode on' 'mouse and keyboard feel quicker in games' ([CrbNative]::NvGet($NV['nv-latency']) -eq 1)
      # constant full clocks only make sense on a desktop that is mostly for games, and they cost power, heat and noise
      if (-not $s.laptop -and $full.Count -eq 1) { Add-Item 'nv-power' 'Graphics' 'NVIDIA: prefer maximum performance' 'the card does not clock down in the middle of a game; it gets warmer and louder' ([CrbNative]::NvGet($NV['nv-power']) -eq 1) $false }
    } catch { }
  }
  if ($gaming -and $vendors -contains 'amd') {
    try {
      $lag = [CrbNative]::AntiLag($null); $chill = [CrbNative]::Chill($null)
      if ($chill -match '1') { Add-Item 'amd-chill' 'Graphics' 'AMD: Radeon Chill off' 'it lowers your frame rate and blocks Anti-Lag' $false }
      if ($lag -match '[01]') { Add-Item 'amd-antilag' 'Graphics' 'AMD: Radeon Anti-Lag on' 'mouse and keyboard feel quicker in games' ($lag -notmatch '0') }
    } catch { }
  }
  if ($gaming -and $s.gpus.Count -gt 1) {
    $n = @(Get-GamesWithoutGpu).Count
    Add-Item 'gpupref' 'Graphics' $(if ($n) { "Use the strong graphics card for $n games" } else { 'Games use the strong graphics card' }) 'this PC has two; Windows sometimes picks the weak one' ($n -eq 0)
  }

  $p = Get-PowerTarget $s $genres
  Try-Read 'power plan' { Add-Item 'power' 'Windows' $p[1] $p[2] $(if ($p[0] -eq $HIGHPERF) { Test-FastPlan } else { (Get-ActivePlan) -eq $BALANCED }) }

  foreach ($x in $Settings) {
    if ($x.use -and -not ($x.use | Where-Object { $genres -contains $_ })) { continue }
    if ($x.not -and $genres -contains $x.not) { continue }
    if ($x.low -and ($s.ram -gt 8 -or -not $s.ram)) { continue }
    if ($x.id -eq 'trim' -and $s.diskType -eq 'HDD') { continue }
    $done = -not ($x.reg | Where-Object { $v = Read-Reg $_[0] $_[1]; if ($null -eq $v) { $v = $_[3] }; $v -ne $_[2] })
    if ($x.id -eq 'hags') {
      $done = $done -or $s.hags -eq 3
      # older cards gain nothing from it and can start to stutter
      if ($s.hags -lt 1 -or (-not $done -and -not ($s.gpus | Where-Object { $_.name -match 'RTX [45]0\d\d|RX [79]\d{3}' }))) { continue }
    }
    Add-Item $x.id $x.group $x.label $x.why $done $true ([bool]$x.admin)
  }
  if ($gaming) { Try-Read 'mouse' { Add-Item 'mouse' 'Windows' 'Mouse acceleration off' 'the same hand movement always turns the same distance; feels different on the desktop' ([CrbNative]::GetMouse()[2] -eq 0) $false } }
  if (-not $s.pagefile) { Add-Item 'pagefile' 'Windows' 'Page file on' 'without it big games and projects crash when memory is full; after a restart' $false $true $true }
  Add-Item 'sysfiles' 'Windows' 'Check Windows system files, repair if damaged' 'seconds if all is well, up to 30 minutes if not' $false $true $true
  foreach ($x in @(Try-Read 'startup apps' { Get-Startup } | Where-Object { $_ })) { Add-Item $x.id 'Starts with Windows (tick = switch off)' ($x.name -replace '\.lnk$', '') '' $false $false $x.admin }
  , $plan
}

# Things only you can do (BIOS, buying parts, closing the door on noise)
function Get-Tips($s, $genres) {
  if ($genres -contains 'gaming' -or $genres -contains 'monitor') {
    $strong = $s.gpus | Sort-Object { [int]$_.vram } -Descending | Select-Object -First 1
    foreach ($x in $s.screens) {
      $weak = $s.gpus | Where-Object { $_.name -eq $x.adapter -and $_.name -ne $strong.name -and [int]$_.vram -lt [int]$strong.vram }
      if ($weak -and -not $s.laptop) { "$($x.name) is plugged into the weak graphics chip ($($x.adapter)). Plug its cable into the $($strong.name) for far more speed." }
      $best = @(Get-Rates $x $x.w $x.h) + $x.hz | Measure-Object -Maximum
      if ($x.edidHz -gt $best.Maximum + 5) { "$($x.name) says it can do $($x.edidHz) Hz, but this connection only offers $($best.Maximum). A DisplayPort cable, another port or the monitor's own menu usually fixes that." }
      if ($x.adapter -match 'NVIDIA') { $g = try { [CrbNative]::Gsync($x.dev) } catch { 0 }; if ($g -eq 2 -and [CrbNative]::NvGet($NV['nv-gsync']) -ne 0) { "$($x.name) can do G-SYNC, but it is off for this screen: NVIDIA Control Panel > Set up G-SYNC. If the picture flickers then, leave it off." } }
    }
  }
  if (-not ($genres | Where-Object { $_ -ne 'monitor' })) { return }
  if ($s.blocked) { "No driver is installed and nothing is repaired right now: $($s.blocked -join '; ')." }
  if (-not $s.diskOk) { 'Windows says the system disk is not healthy. Back up your files today, before anything else.' }
  if ($s.freePct -lt 15) { "Only $($s.freeGb) GB free on $($env:SystemDrive). Windows slows down when it is nearly full: see Biggest files and Folder sizes." }
  if ($s.diskType -eq 'HDD') { 'Windows runs from a hard disk. Moving it to an SSD is the biggest speed-up this PC can get.' }
  if ($s.ramRated -gt $s.ramNow -and $s.ramNow -gt 0) { "Memory runs at $($s.ramNow) of $($s.ramRated) MT/s. Turn on EXPO or XMP in the BIOS." }
  if ($s.sticks -eq 1 -and -not $s.laptop) { 'Only one memory stick: a second equal one doubles the memory bandwidth, games gain a lot.' }
  if ($s.ram -lt 16 -and $s.ram -gt 0) { "$($s.ram) GB memory is tight today; 16 GB or more helps most." }
  if (($genres -contains 'gaming' -or $genres -contains 'create') -and $s.bar -and $s.bar -le 256) { 'Resizable BAR is off. Turn it on in the BIOS (with Above 4G Decoding) for more FPS in many games.' }
  if ($genres -contains 'gaming' -and $s.cpu -match 'Ryzen 9 \d+\w*X3D') { 'Keep the Xbox Game Bar installed: it tells this processor when a game runs.' }
}

# ---------- drivers from Windows Update (tested and signed through Microsoft) ----------
function Find-Drivers {
  $session = New-Object -ComObject Microsoft.Update.Session
  $session.ClientApplicationID = 'Crimson'
  $found = $session.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and Type='Driver'")
  $have = if ($found.Updates.Count) { Get-DriverMap } else { @{} }
  @{ session = $session; updates = @(foreach ($u in $found.Updates) { $k = Get-DriverKind $u.DriverClass $u.DriverHardwareID $u.DriverVerDate $have; if ($k) { @{ kind = $k; title = $u.Title; update = $u } } }) }
}
# Every hardware id in this PC with the date of its driver. weak = it does not work, or runs on Windows' emergency graphics driver.
function Get-DriverMap {
  $driver = @{}; $have = @{}
  Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceID -and $_.DriverDate } | ForEach-Object { $driver[$_.DeviceID] = $_ }
  foreach ($d in Get-CimInstance Win32_PnPEntity) {
    $x = $driver[$d.DeviceID]
    $e = @{ date = $x.DriverDate; weak = (-not $x -or $d.ConfigManagerErrorCode -notin 0, 22, 24, 45 -or ($x.DeviceClass -eq 'DISPLAY' -and $x.DriverProviderName -eq 'Microsoft')) }
    foreach ($id in @($d.HardwareID) + @($d.CompatibleID)) { if ($id -and (-not $have[$id.ToLower()] -or $e.weak)) { $have[$id.ToLower()] = $e } }
  }
  $have
}
# missing = a part without a working driver, newer = a part that already works. Never BIOS or firmware (a power
# cut there can kill the PC), nothing older than what is installed; working NVIDIA and AMD cards use their maker's installer.
function Get-DriverKind($class, $hardware, $date, $have) {
  if ($class -eq 'Firmware' -or $hardware -like 'UEFI\*') { return }
  $mine = $have[([string]$hardware).ToLower()]
  if (-not $mine -or $mine.weak) { return 'missing' }
  if ($mine.date -ge $date -or $hardware -match 'VEN_(10DE|1002)') { return }
  'newer'
}
function Install-Driver($session, $u) {
  if (-not $u.EulaAccepted) { $u.AcceptEula() }
  $one = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$one.Add($u)
  $dl = $session.CreateUpdateDownloader(); $dl.Updates = $one; [void]$dl.Download()
  $in = $session.CreateUpdateInstaller(); $in.Updates = $one; $r = $in.Install()
  @{ ok = ($r.ResultCode -eq 2); code = $r.ResultCode; restart = $r.RebootRequired }
}
function Find-BrokenDevices {
  # 22 switched off by you, 24 not there, 45 not plugged in
  @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' | Where-Object { $_.ConfigManagerErrorCode -notin 22, 24, 45 } | ForEach-Object { @{ name = $(if ($_.Name) { $_.Name } else { $_.PNPDeviceID }); code = $_.ConfigManagerErrorCode } })
}

# ---------- doing it ----------
function Say([string]$t) { if ($Log) { [IO.File]::AppendAllText($Log, $t + "`r`n") } else { $t } }
$Old = [ordered]@{}
$Safe = $false  # set once a restore point exists
function Open-State {
  $Old.Clear()
  # .bak is the state before the last write, for a power cut at the wrong moment
  foreach ($f in $State, "$State.bak") {
    if (-not $State -or -not (Test-Path -LiteralPath $f)) { continue }
    try { $j = Get-Content -LiteralPath $f -Raw | ConvertFrom-Json; if (-not $j) { throw 'empty' }; foreach ($p in $j.PSObject.Properties) { $Old[$p.Name] = $p.Value }; return } catch { $Old.Clear() }
  }
}
function Write-State {
  if (-not $State) { return }
  if (-not $Old.Count) { Remove-Item -LiteralPath $State, "$State.bak" -Force -ErrorAction SilentlyContinue; return }
  $b = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $Old -Depth 6))
  $f = New-Object IO.FileStream("$State.new", [IO.FileMode]::Create); try { $f.Write($b, 0, $b.Length); $f.Flush($true) } finally { $f.Dispose() }
  if (Test-Path -LiteralPath $State) { [IO.File]::Replace("$State.new", $State, "$State.bak") } else { [IO.File]::Move("$State.new", $State) }
}
# Written before the change, and never overwritten by a second run: undo goes back to the very first state.
function Save-Old([string]$id, $value) { if (-not $Old.Contains($id)) { $Old[$id] = $value; Write-State } }
function Remove-Old([string]$id) { $Old.Remove($id); Write-State }
function Get-Old([string]$path, [string]$name) { $v = Read-Reg $path $name; @{ had = ($null -ne $v); value = $v } }
function Restore-Reg([string]$path, [string]$name, $was, [string]$type = 'DWord') {
  if (-not $was.had) { Remove-ItemProperty -LiteralPath $path -Name $name -ErrorAction SilentlyContinue; return }
  $v = switch ($type) { 'DWord' { [int]$was.value } 'Binary' { [byte[]]@($was.value) } default { [string]$was.value } }
  Write-Reg $path $name $v $type
}

# Proven, not assumed: the newest number in Windows' own list has to go up.
function New-RestorePoint {
  $stop = @(Get-Blockers); if ($stop.Count) { throw $stop[0] }
  $key = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'; $name = 'SystemRestorePointCreationFrequency'
  $was = Get-Old $key $name; $why = 'Windows refused'
  $newest = { [int](Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Measure-Object SequenceNumber -Maximum).Maximum }
  $before = & $newest
  try {
    Write-Reg $key $name 0  # otherwise Windows quietly skips it when there is one from the last 24 hours
    foreach ($try in 1, 2) {
      try { Checkpoint-Computer -Description 'Before Crimson' -RestorePointType MODIFY_SETTINGS -WarningAction SilentlyContinue } catch { $why = $_.Exception.Message }
      if ((& $newest) -gt $before) { return 'Restore point made' + $(if ($try -eq 2) { ' (System Protection was off and is on now)' }) }
      if ($try -eq 1) { try { Enable-ComputerRestore -Drive "$($env:SystemDrive)\" } catch { $why = $_.Exception.Message; break } }
    }
    throw $why
  } finally { Restore-Reg $key $name $was }
}

function Set-One([string]$id, $genres) {
  $x = $Settings | Where-Object { $_.id -eq $id }
  if ($x) {
    Save-Old $id @($x.reg | ForEach-Object { Get-Old $_[0] $_[1] })
    foreach ($r in $x.reg) { Write-Reg $r[0] $r[1] $r[2] }
    return $x.label
  }
  if ($id -like 'screen-*') {
    $s = Get-Screens | Where-Object { $_.key -eq $id }
    if (-not $s) { throw 'this screen is not connected any more' }
    return Set-Screen $s
  }
  if ($id -like 'startup-*') {
    $a = Get-Startup | Where-Object { $_.id -eq $id }
    if (-not $a) { return $null }
    Save-Old $id @{ key = $a.key; name = $a.name; was = (Get-Old $a.key $a.name) }
    Write-Reg $a.key $a.name ([byte[]](@(3, 0, 0, 0) + [BitConverter]::GetBytes((Get-Date).ToFileTime()))) 'Binary'
    return "$($a.name -replace '\.lnk$', '') no longer starts with Windows"
  }
  switch ($id) {
    'power' {
      $want = (Get-PowerTarget (Get-Specs) $genres)
      Save-Old $id (Get-ActivePlan)
      powercfg /setactive $want[0] 2>&1 | Out-Null
      if ($LASTEXITCODE) { powercfg /duplicatescheme $want[0] $want[0] 2>&1 | Out-Null; powercfg /setactive $want[0] 2>&1 | Out-Null }
      if ($LASTEXITCODE) { throw 'Windows hides this plan here. Use Settings > System > Power > Power mode.' }
      return $want[1]
    }
    'windowed' { Save-Old $id (Get-Old $DX 'DirectXUserGlobalSettings'); Write-Reg $DX 'DirectXUserGlobalSettings' (Get-WindowedValue ([string](Read-Reg $DX 'DirectXUserGlobalSettings'))) 'String'; return 'Faster windowed games, variable refresh rate' }
    'gpupref' {
      $g = @(Get-GamesWithoutGpu); if (-not $g.Count) { return $null }
      Save-Old $id @($g | ForEach-Object { @{ exe = $_; was = (Get-Old $DX $_) } })
      foreach ($e in $g) { Write-Reg $DX $e ([string](Read-Reg $DX $e) + 'GpuPreference=2;') 'String' }
      return "$($g.Count) games use the strong graphics card"
    }
    'mouse' { Save-Old $id @([CrbNative]::GetMouse()); if (-not [CrbNative]::SetMouse(@(0, 0, 0))) { throw 'Windows refused' }; return 'Mouse acceleration off' }
    { $NV.ContainsKey($_) } { Save-Old $id @{ value = [CrbNative]::NvGet($NV[$id]) }; [CrbNative]::NvSet($NV[$id], 1); return @{ 'nv-power' = 'NVIDIA: prefer maximum performance'; 'nv-latency' = 'NVIDIA: low latency mode on'; 'nv-gsync' = 'G-SYNC on' }[$id] }
    'amd-chill' { $was = [CrbNative]::Chill($null); Save-Old $id $was; [void][CrbNative]::Chill(($was -replace '1', '0')); return 'AMD: Radeon Chill off' }
    'amd-antilag' { $was = [CrbNative]::AntiLag($null); Save-Old $id $was; [void][CrbNative]::AntiLag(($was -replace '0', '1')); return 'AMD: Radeon Anti-Lag on' }
    'amd-freesync' { $was = [CrbNative]::FreeSync($null); Save-Old $id $was; [void][CrbNative]::FreeSync(($was -replace '0', '1')); return 'AMD: FreeSync on' }
    'cleartype' { Save-Old $id ([CrbNative]::GetText()); if (-not [CrbNative]::SetText(2)) { throw 'Windows refused' }; return 'Sharp text (ClearType)' }
    'pagefile' {
      Save-Old $id $true
      Get-CimInstance Win32_ComputerSystem | Set-CimInstance -Property @{ AutomaticManagedPagefile = $true }
      return 'Page file on, Windows picks the size'
    }
    'restore' {
      try { $t = New-RestorePoint; $script:Safe = $true; return $t }
      catch { Say "SKIP  No restore point, so no driver will be installed: $($_.Exception.Message)"; return $null }
    }
    'sysfiles' {
      if ("$((Repair-WindowsImage -Online -CheckHealth).ImageHealthState)" -eq 'Healthy') { return 'Windows system files: no damage recorded' }
      $stop = @(Get-Blockers); if ($stop.Count) { throw "Windows system files are damaged, but $($stop[0])" }
      Say 'Windows system files are damaged, repairing (up to 30 minutes)...'
      Repair-WindowsImage -Online -RestoreHealth | Out-Null
      sfc.exe /scannow | Out-Null
      return 'Windows system files: ' + $(if ("$((Repair-WindowsImage -Online -CheckHealth).ImageHealthState)" -eq 'Healthy') { 'repaired' } else { 'still damaged, use Fix > Reset Windows if it makes trouble' })
    }
    { $_ -in 'windrivers', 'windrivers-new' } {
      if (-not $Safe) { Say 'SKIP  Drivers left alone: there is no restore point to go back to'; return $null }
      $f = Find-Drivers; $kind = if ($id -eq 'windrivers') { 'missing' } else { 'newer' }
      $list = @($f.updates | Where-Object { $_.kind -eq $kind }); $i = 0; $restart = $false; $bad = 0
      $before = @(Find-BrokenDevices | ForEach-Object { $_.name })
      foreach ($u in $list) {
        $i++; Say "Driver $i of $($list.Count): $($u.title)..."
        try {
          $r = Install-Driver $f.session $u.update
          if ($r.restart) { $restart = $true }
          if (-not $r.ok) { $bad++; Say "  did not install (code $($r.code)); the old driver stays" }
        } catch { $bad++; Say "  did not install: $($_.Exception.Message)" }
        # 14 = works after a restart
        $new = @(Find-BrokenDevices | Where-Object { $_.code -ne 14 -and $before -notcontains $_.name })
        if ($new.Count) { throw "$($new[0].name) stopped working after '$($u.title)'. No more drivers were installed. Restart; if it still does not work, go back to the restore point" }
      }
      return "Drivers installed: $($list.Count - $bad) of $($list.Count)" + $(if ($restart) { '. Restart to finish' } else { '' })
    }
  }
  throw 'unknown item'
}

function Undo-One([string]$id, $was) {
  $x = $Settings | Where-Object { $_.id -eq $id }
  if ($x) { $i = 0; foreach ($r in $x.reg) { Restore-Reg $r[0] $r[1] @($was)[$i++] }; return $x.label }
  if ($id -like 'startup-*') {
    # the saved file is only trusted for the four StartupApproved keys
    if ($was.key -notmatch '^HK(CU|LM):\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\(Run|Run32|StartupFolder)$') { throw 'unknown key' }
    Restore-Reg $was.key ([string]$was.name) $was.was 'Binary'; return "$($was.name -replace '\.lnk$', '') starts with Windows"
  }
  if ($id -like 'screen-*') {
    $s = Get-Screens | Where-Object { $_.key -eq $id }
    if (-not $s) { throw 'this screen is not connected' }
    if (-not [CrbNative]::SetMode($s.dev, [int]$was.w, [int]$was.h, [int]$was.hz, $true)) { throw 'the screen refused its old mode' }
    return "$($s.name): $($was.w) x $($was.h) at $($was.hz) Hz"
  }
  switch ($id) {
    'power' { if ($was -notmatch '^[0-9a-f-]{36}$') { throw 'unknown plan' }; powercfg /setactive $was; return 'Power plan' }
    'refresh' { foreach ($d in @($was)) { $s = Get-Screens | Where-Object { $_.dev -eq $d.dev }; if ($s) { [void][CrbNative]::SetMode($s.dev, $s.w, $s.h, [int]$d.hz, $true) } }; return 'Screen rate' }  # saved by Crimson 1.9
    'windowed' { Restore-Reg $DX 'DirectXUserGlobalSettings' $was 'String'; return 'Windowed games' }
    'gpupref' { foreach ($g in @($was)) { Restore-Reg $DX ([string]$g.exe) $g.was 'String' }; return 'Graphics card for games' }
    'mouse' { [void][CrbNative]::SetMouse([int[]]@($was)); return 'Mouse acceleration' }
    { $NV.ContainsKey($_) } { [CrbNative]::NvSet($NV[$id], $(if ($null -eq $was.value) { $null } else { [int]$was.value })); return @{ 'nv-power' = 'NVIDIA power mode'; 'nv-latency' = 'NVIDIA low latency mode'; 'nv-gsync' = 'G-SYNC' }[$id] }
    'amd-chill' { [void][CrbNative]::Chill([string]$was); return 'Radeon Chill' }
    'amd-antilag' { [void][CrbNative]::AntiLag([string]$was); return 'Radeon Anti-Lag' }
    'amd-freesync' { [void][CrbNative]::FreeSync([string]$was); return 'FreeSync' }
    'cleartype' { if (-not [CrbNative]::SetText([int]$was)) { throw 'Windows refused' }; return 'Text smoothing' }
    'pagefile' { return 'Page file (stays on, Windows needs it)' }
  }
  throw 'unknown item'
}

function Invoke-Apply($ids, $genres) {
  try { Use-Native } catch { }; Open-State  # without it only the screen and graphics items fail
  foreach ($id in $ids) {
    $first = -not $Old.Contains($id)
    try { $t = Set-One $id $genres; if ($t) { Say "OK    $t" } }
    catch {
      $why = $_.Exception.Message; $back = ''
      # half done is worse than not done
      if ($first -and $Old.Contains($id)) { try { [void](Undo-One $id $Old[$id]); Remove-Old $id; $back = ' (put back)' } catch { $back = ' (use Undo)' } }
      Say "FAIL  $($id): $why$back"
    }
  }
  if (-not ($ids | Where-Object { $Old.Contains($_) })) { return }
  # Windows, a driver or a company policy can quietly refuse a value, so look again
  foreach ($i in (Get-Plan (Get-Specs) $genres)) {  # without the brackets PowerShell sees one single item
    if ($i.id -like 'screen-*') { continue }  # looked at when it was tried; a faster rate it had to skip is still in the plan
    if ($i.done -or $ids -notcontains $i.id -or -not $Old.Contains($i.id)) { continue }
    try { [void](Undo-One $i.id $Old[$i.id]); Remove-Old $i.id; Say "FAIL  $($i.label): it did not take hold and was put back" } catch { Say "FAIL  $($i.label): it did not take hold. Use Undo" }
  }
}
function Invoke-Undo {
  try { Use-Native } catch { }; Open-State
  $ids = @($Old.Keys); [array]::Reverse($ids)  # last change first
  foreach ($id in $ids) {
    # what could not be put back stays saved for another try
    try { Say "BACK  $(Undo-One $id $Old[$id])"; Remove-Old $id } catch { Say "FAIL  $($id): $($_.Exception.Message)" }
  }
}
# Did the PC get worse? Crashes since then, next to the same time before, and parts that do not work now.
function Get-Health([datetime]$from) {
  $span = [math]::Max(1, ((Get-Date) - $from).TotalDays)
  $crashes = @(foreach ($q in @{ ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting' }, @{ ProviderName = 'Display'; Id = 4101 }, @{ ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41 }) {
    Get-WinEvent -FilterHashtable ($q + @{ LogName = 'System'; StartTime = $from.AddDays(-$span) }) -ErrorAction SilentlyContinue | ForEach-Object { $_.TimeCreated } })
  @{ since = @($crashes | Where-Object { $_ -ge $from }).Count; before = @($crashes | Where-Object { $_ -lt $from }).Count; broken = @(Find-BrokenDevices | ForEach-Object { $_.name }) }
}
# plain ASCII, so no code page can garble it
function Out-Json($o) { [regex]::Replace((ConvertTo-Json -InputObject $o -Depth 6 -Compress), '[^\x20-\x7e]', { param($m) '\u{0:x4}' -f [int][char]$m.Value }) }

switch ($Action) {
  'scan' {
    $s = Get-Specs; $r = @{ specs = $s; plan = (Get-Plan $s $Picked); tips = @(Try-Read 'tips' { Get-Tips $s $Picked }) }
    $r.unread = @($Unread | Select-Object -Unique)
    foreach ($x in $s.screens) { $x.Remove('modes') }
    Out-Json $r
  }
  'drivers' {
    $r = @{ updates = @(); broken = @(Find-BrokenDevices); error = $null }
    try { $r.updates = @((Find-Drivers).updates | ForEach-Object { @{ kind = $_.kind; title = $_.title } }) } catch { $r.error = 'Windows Update did not answer' }
    Out-Json $r
  }
  'apply' { Invoke-Apply @($Items -split ',' | Where-Object { $_ }) $Picked }
  'undo' { Invoke-Undo }
  'health' { Out-Json (Get-Health ([datetime]::Parse($Since, [Globalization.CultureInfo]::InvariantCulture, 'RoundtripKind').ToLocalTime())) }
}
