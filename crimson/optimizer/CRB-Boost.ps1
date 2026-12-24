# CRB Boost - sets a Windows PC up for what you use it for (gaming, work, create, code).
# Crimson runs it: "scan" only reads and prints a plan as JSON, "apply" does the picked items,
# "undo" puts every changed setting back to exactly what it was (kept in the -State file).
#
# Rules: only settings with a real, documented effect; security (Defender, memory integrity,
# firewall, updates) is never switched off; nothing is overclocked.
# Crimson runs it twice when needed: once for this user's settings, once as admin (one Windows prompt)
# for PC-wide settings and drivers.

param(
  [ValidateSet('scan', 'drivers', 'apply', 'undo', 'load')][string]$Action = 'scan',
  [string]$Genres = '',
  [string]$Items = '',
  [string]$State = '',
  [string]$Log = ''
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
  // width, height, Hz now, highest Hz at this resolution
  public static int[] Display(string dev) {
    var c = New(); if (!EnumDisplaySettingsW(dev, -1, ref c)) return null;
    uint max = c.dmDisplayFrequency; var m = New();
    for (int i = 0; EnumDisplaySettingsW(dev, i, ref m); i++)
      if (m.dmPelsWidth == c.dmPelsWidth && m.dmPelsHeight == c.dmPelsHeight && m.dmBitsPerPel == c.dmBitsPerPel && (m.dmDisplayFlags & 2) == 0 && m.dmDisplayFrequency > max) max = m.dmDisplayFrequency;
    return new[] { (int)c.dmPelsWidth, (int)c.dmPelsHeight, (int)c.dmDisplayFrequency, (int)max };
  }
  public static bool SetHz(string dev, int hz) {
    var m = New(); if (!EnumDisplaySettingsW(dev, -1, ref m)) return false;
    m.dmDisplayFrequency = (uint)hz; m.dmFields = 0x5C0000; // bits, width, height, frequency
    return ChangeDisplaySettingsExW(dev, ref m, IntPtr.Zero, 2, IntPtr.Zero) == 0 && ChangeDisplaySettingsExW(dev, ref m, IntPtr.Zero, 1, IntPtr.Zero) == 0;
  }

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
  // One character per AMD graphics card: 1 on, 0 off, - not supported. want = the same, or null to only read.
  static string Amd(int feature, int setSlot, string want) {
    ulong v; AmOk(ADLXQueryFullVersion(out v)); IntPtr sys; AmOk(ADLXInitialize(v, out sys));
    var free = new List<IntPtr>(); var o = new StringBuilder();
    try {
      IntPtr list, d3; AmOk(Am<AmOut>(sys, 1)(sys, out list)); free.Add(list); AmOk(Am<AmOut>(sys, 7)(sys, out d3)); free.Add(d3);
      uint n = Am<AmNum>(list, 3)(list);
      for (uint i = 0; i < n; i++) {
        IntPtr gpu, f; AmOk(Am<AmAt>(list, 11)(list, i, out gpu)); free.Add(gpu); byte b;
        if (Am<AmFeature>(d3, feature)(d3, gpu, out f) != 0 || f == IntPtr.Zero) { o.Append('-'); continue; } free.Add(f);
        if (Am<AmGetB>(f, 3)(f, out b) != 0 || b == 0) { o.Append('-'); continue; }
        if (want != null && i < want.Length && want[(int)i] != '-') AmOk(Am<AmSetB>(f, setSlot)(f, (byte)(want[(int)i] == '1' ? 1 : 0)));
        AmOk(Am<AmGetB>(f, 4)(f, out b)); o.Append(b != 0 ? '1' : '0');
      }
      return o.ToString();
    } finally { free.Reverse(); foreach (var p in free) Am<AmNum>(p, 1)(p); ADLXTerminate(); }
  }
  public static string AntiLag(string want) { return Amd(3, 5, want); }
  public static string Chill(string want) { return Amd(4, 8, want); }
}
'@
function Use-Native { if (-not ('CrbNative' -as [type])) { Add-Type -TypeDefinition $Native } }
function Get-Screens { Add-Type -AssemblyName System.Windows.Forms; @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { $_.DeviceName }) }

# NVIDIA setting ids from NvApiDriverSettings.h
$NV = @{ 'nv-latency' = [uint32]0x007BA09E; 'nv-power' = [uint32]0x1057EB71 }  # pre-rendered frames 1 = low latency on; 1 = prefer maximum performance

# ---------- what is in this PC ----------
function Get-Specs {
  Use-Native
  $os = Get-CimInstance Win32_OperatingSystem
  $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
  $sticks = @(Get-CimInstance Win32_PhysicalMemory)
  $vram = @{}; $radeon = $null
  Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.DriverDesc -and $_.'HardwareInformation.qwMemorySize') { $vram[$_.DriverDesc] = [math]::Round($_.'HardwareInformation.qwMemorySize' / 1GB) }
    if ($_.RadeonSoftwareVersion) { $radeon = [string]$_.RadeonSoftwareVersion }
  }
  $gpus = @(Get-CimInstance Win32_VideoController | Where-Object { $_.PNPDeviceID -like 'PCI\*' } | ForEach-Object {
    $vendor = switch -Regex ($_.PNPDeviceID) { 'VEN_10DE' { 'nvidia' } 'VEN_1002' { 'amd' } 'VEN_8086' { 'intel' } default { 'other' } }
    @{ name = $_.Name; vendor = $vendor; driver = $_.DriverVersion; vram = $vram[$_.Name]; radeon = $(if ($vendor -eq 'amd') { $radeon } else { $null }) } })
  $screens = @(foreach ($d in Get-Screens) { $m = [CrbNative]::Display($d); if ($m) { @{ dev = $d; w = $m[0]; h = $m[1]; hz = $m[2]; max = $m[3] } } })
  $letter = $env:SystemDrive.TrimEnd(':')
  $vol = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'"
  $disk = try { Get-Partition -DriveLetter $letter | Get-Disk | Get-PhysicalDisk } catch { $null }
  $bar = $null
  if ($gpus | Where-Object { $_.vendor -eq 'nvidia' }) {
    $smi = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
    if ((Test-Path $smi) -and (((& $smi -q -d MEMORY) -join "`n") -match 'BAR1[^\n]*\n\s*Total\s*:\s*(\d+) MiB')) { $bar = [int]$Matches[1] }
  }
  @{
    os = $os.Caption -replace '^Microsoft ', ''; build = [int]$os.BuildNumber; cpu = $cpu.Name.Trim(); cores = $cpu.NumberOfCores
    ram = [math]::Round(($sticks | Measure-Object Capacity -Sum).Sum / 1GB); sticks = $sticks.Count
    ramNow = [int]($sticks | Measure-Object ConfiguredClockSpeed -Maximum).Maximum; ramRated = [int]($sticks | Measure-Object Speed -Maximum).Maximum
    gpus = $gpus; screens = $screens; laptop = [bool](Get-CimInstance Win32_Battery); bar = $bar
    hags = $(if ($screens.Count) { [CrbNative]::Scheduling($screens[0].dev) } else { -1 })
    diskType = [string]$disk.MediaType; diskOk = (-not $disk -or $disk.HealthStatus -eq 'Healthy'); freePct = [math]::Round(100 * $vol.FreeSpace / $vol.Size); freeGb = [math]::Round($vol.FreeSpace / 1GB)
    pagefile = [bool](Get-CimInstance Win32_PageFileUsage)
  }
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
  $sha = [Security.Cryptography.SHA1]::Create()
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
      $id = 'startup-' + ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($x[1] + '|' + $n))) -replace '-', '').Substring(0, 12).ToLower()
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

  foreach ($x in $s.screens) {  # 59 and 60 are the same rate, rounded
    if ($x.max -gt $x.hz + 1) { Add-Item 'refresh' 'Graphics' "Screen at $($x.max) Hz instead of $($x.hz)" 'your screen can do more than it is set to; Windows asks if you can see it' $false; break }
  }
  if ($s.screens.Count -and -not ($plan | Where-Object { $_.id -eq 'refresh' })) { Add-Item 'refresh' 'Graphics' "Screen at its highest rate ($($s.screens[0].hz) Hz)" '' $true }

  if ($gaming -and $vendors -contains 'nvidia') {
    try {
      Add-Item 'nv-latency' 'Graphics' 'NVIDIA: low latency mode on' 'mouse and keyboard feel quicker in games' ([CrbNative]::NvGet($NV['nv-latency']) -eq 1)
      # constant full clocks only make sense on a desktop that is mostly for games
      if (-not $s.laptop -and $genres.Count -eq 1) { Add-Item 'nv-power' 'Graphics' 'NVIDIA: prefer maximum performance' 'the card does not clock down in the middle of a game' ([CrbNative]::NvGet($NV['nv-power']) -eq 1) }
    } catch { }
  }
  if ($gaming -and $vendors -contains 'amd') {
    try {
      $lag = [CrbNative]::AntiLag($null); $chill = [CrbNative]::Chill($null)
      if ($chill -match '1') { Add-Item 'amd-chill' 'Graphics' 'AMD: Radeon Chill off' 'it lowers your frame rate and blocks Anti-Lag' $false }
      if ($lag -match '[01]') { Add-Item 'amd-antilag' 'Graphics' 'AMD: Radeon Anti-Lag on' 'mouse and keyboard feel quicker in games' ($lag -notmatch '0') }
    } catch { }
  }
  if ($gaming -and $s.build -ge 22000) {
    $old = [string](Read-Reg $DX 'DirectXUserGlobalSettings')
    Add-Item 'windowed' 'Graphics' 'Faster windowed games and variable refresh rate' 'borderless games get the low delay of full screen' ($old -match 'SwapEffectUpgradeEnable=1' -and $old -match 'VRROptimizeEnable=1')
  }
  if ($gaming -and $s.gpus.Count -gt 1) {
    $n = @(Get-GamesWithoutGpu).Count
    Add-Item 'gpupref' 'Graphics' $(if ($n) { "Use the strong graphics card for $n games" } else { 'Games use the strong graphics card' }) 'this PC has two; Windows sometimes picks the weak one' ($n -eq 0)
  }

  $p = Get-PowerTarget $s $genres
  Add-Item 'power' 'Windows' $p[1] $p[2] $(if ($p[0] -eq $HIGHPERF) { Test-FastPlan } else { (Get-ActivePlan) -eq $BALANCED })

  foreach ($x in $Settings) {
    if ($x.use -and -not ($x.use | Where-Object { $genres -contains $_ })) { continue }
    if ($x.not -and $genres -contains $x.not) { continue }
    if ($x.low -and $s.ram -gt 8) { continue }
    if ($x.id -eq 'trim' -and $s.diskType -eq 'HDD') { continue }
    $done = -not ($x.reg | Where-Object { $v = Read-Reg $_[0] $_[1]; if ($null -eq $v) { $v = $_[3] }; $v -ne $_[2] })
    if ($x.id -eq 'hags') { if ($s.hags -lt 1) { continue }; $done = $done -or $s.hags -eq 3 }
    Add-Item $x.id $x.group $x.label $x.why $done $true ([bool]$x.admin)
  }
  if ($gaming) { Add-Item 'mouse' 'Windows' 'Mouse acceleration off' 'the same hand movement always turns the same distance; feels different on the desktop' ([CrbNative]::GetMouse()[2] -eq 0) $false }
  if (-not $s.pagefile) { Add-Item 'pagefile' 'Windows' 'Page file on' 'without it big games and projects crash when memory is full; after a restart' $false $true $true }
  Add-Item 'sysfiles' 'Windows' 'Check Windows system files, repair if damaged' 'seconds if all is well, up to 30 minutes if not' $false $true $true
  foreach ($x in Get-Startup) { Add-Item $x.id 'Starts with Windows (tick = switch off)' ($x.name -replace '\.lnk$', '') '' $false $false $x.admin }
  , $plan
}

# Things only you can do (BIOS, buying parts, closing the door on noise)
function Get-Tips($s, $genres) {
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
  $have = @{}
  if ($found.Updates.Count) { Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.HardWareID -and $_.DriverDate } | ForEach-Object { $have[$_.HardWareID.ToLower()] = $_.DriverDate } }
  $list = @($found.Updates | Where-Object { Test-WantedDriver $_.DriverClass $_.DriverHardwareID $_.DriverVerDate $have })
  @{ session = $session; updates = $list }
}
# No BIOS/firmware (a power cut there can kill the PC) and nothing older than what is installed.
function Test-WantedDriver($class, $hardware, $date, $have) {
  if ($class -eq 'Firmware') { return $false }
  $mine = $have[([string]$hardware).ToLower()]
  -not ($mine -and $mine -ge $date)
}
function Find-BrokenDevices {
  # 22 switched off by you, 24 not there, 45 not plugged in
  @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' | Where-Object { $_.ConfigManagerErrorCode -notin 22, 24, 45 } | ForEach-Object { @{ name = $(if ($_.Name) { $_.Name } else { $_.PNPDeviceID }); code = $_.ConfigManagerErrorCode } })
}

# ---------- doing it ----------
function Say([string]$t) { if ($Log) { [IO.File]::AppendAllText($Log, $t + "`r`n") } else { $t } }
$Old = [ordered]@{}
function Open-State {
  $Old.Clear()
  if ($State -and (Test-Path -LiteralPath $State)) { $j = Get-Content -LiteralPath $State -Raw | ConvertFrom-Json; foreach ($p in $j.PSObject.Properties) { $Old[$p.Name] = $p.Value } }
}
# Written before the change, and never overwritten by a second run: undo goes back to the very first state.
function Save-Old([string]$id, $value) {
  if ($Old.Contains($id)) { return }
  $Old[$id] = $value
  if ($State) { [IO.File]::WriteAllText($State, (ConvertTo-Json -InputObject $Old -Depth 6)) }
}
function Get-Old([string]$path, [string]$name) { $v = Read-Reg $path $name; @{ had = ($null -ne $v); value = $v } }
function Restore-Reg([string]$path, [string]$name, $was, [string]$type = 'DWord') {
  if (-not $was.had) { Remove-ItemProperty -LiteralPath $path -Name $name -ErrorAction SilentlyContinue; return }
  $v = switch ($type) { 'DWord' { [int]$was.value } 'Binary' { [byte[]]@($was.value) } default { [string]$was.value } }
  Write-Reg $path $name $v $type
}

function Set-One([string]$id, $genres) {
  $x = $Settings | Where-Object { $_.id -eq $id }
  if ($x) {
    Save-Old $id @($x.reg | ForEach-Object { Get-Old $_[0] $_[1] })
    foreach ($r in $x.reg) { Write-Reg $r[0] $r[1] $r[2] }
    return $x.label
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
    'refresh' {
      $all = @(foreach ($d in Get-Screens) { $m = [CrbNative]::Display($d); if ($m -and $m[3] -gt $m[2] + 1) { @{ dev = $d; hz = $m[2]; max = $m[3] } } })
      if (-not $all.Count) { return $null }
      Save-Old $id $all
      $set = @($all | Where-Object { [CrbNative]::SetHz($_.dev, $_.max) })
      if (-not $set.Count) { throw 'the screen refused the higher rate' }
      # like Windows itself: no answer in 15 seconds (black screen) puts it back
      if ((New-Object -ComObject WScript.Shell).Popup("Can you see this? Your screen now runs at $($set[0].max) Hz.`n`nWithout an answer it goes back in 15 seconds.", 15, 'Crimson', 4 + 32 + 4096) -ne 6) {
        $set | ForEach-Object { [void][CrbNative]::SetHz($_.dev, $_.hz) }; return 'Screen rate put back'
      }
      return "Screen at $($set[0].max) Hz"
    }
    'windowed' { Save-Old $id (Get-Old $DX 'DirectXUserGlobalSettings'); Write-Reg $DX 'DirectXUserGlobalSettings' (Get-WindowedValue ([string](Read-Reg $DX 'DirectXUserGlobalSettings'))) 'String'; return 'Faster windowed games, variable refresh rate' }
    'gpupref' {
      $g = @(Get-GamesWithoutGpu); if (-not $g.Count) { return $null }
      Save-Old $id @($g | ForEach-Object { @{ exe = $_; was = (Get-Old $DX $_) } })
      foreach ($e in $g) { Write-Reg $DX $e ([string](Read-Reg $DX $e) + 'GpuPreference=2;') 'String' }
      return "$($g.Count) games use the strong graphics card"
    }
    'mouse' { Save-Old $id @([CrbNative]::GetMouse()); if (-not [CrbNative]::SetMouse(@(0, 0, 0))) { throw 'Windows refused' }; return 'Mouse acceleration off' }
    { $NV.ContainsKey($_) } { Save-Old $id @{ value = [CrbNative]::NvGet($NV[$id]) }; [CrbNative]::NvSet($NV[$id], 1); return $(if ($id -eq 'nv-power') { 'NVIDIA: prefer maximum performance' } else { 'NVIDIA: low latency mode on' }) }
    'amd-chill' { $was = [CrbNative]::Chill($null); Save-Old $id $was; [void][CrbNative]::Chill(($was -replace '1', '0')); return 'AMD: Radeon Chill off' }
    'amd-antilag' { $was = [CrbNative]::AntiLag($null); Save-Old $id $was; [void][CrbNative]::AntiLag(($was -replace '0', '1')); return 'AMD: Radeon Anti-Lag on' }
    'pagefile' {
      Save-Old $id $true
      Get-CimInstance Win32_ComputerSystem | Set-CimInstance -Property @{ AutomaticManagedPagefile = $true }
      return 'Page file on, Windows picks the size'
    }
    'restore' {
      try { Checkpoint-Computer -Description 'Before Crimson' -RestorePointType MODIFY_SETTINGS -WarningAction Stop; return 'Restore point made' }
      catch { if ("$_" -match '1440') { return 'Restore point: there is one from the last 24 hours' }; Say "SKIP  No restore point: $($_.Exception.Message)"; return $null }
    }
    'sysfiles' {
      if ("$((Repair-WindowsImage -Online -CheckHealth).ImageHealthState)" -eq 'Healthy') { return 'Windows system files: no damage recorded' }
      Say 'Windows system files are damaged, repairing (up to 30 minutes)...'
      Repair-WindowsImage -Online -RestoreHealth | Out-Null
      sfc.exe /scannow | Out-Null
      return 'Windows system files: ' + $(if ("$((Repair-WindowsImage -Online -CheckHealth).ImageHealthState)" -eq 'Healthy') { 'repaired' } else { 'still damaged, use Fix > Reset Windows if it makes trouble' })
    }
    'windrivers' {
      $f = Find-Drivers; $n = $f.updates.Count; $i = 0; $restart = $false; $bad = 0
      foreach ($u in $f.updates) {
        $i++; Say "Driver $i of ${n}: $($u.Title)..."
        try {
          if (-not $u.EulaAccepted) { $u.AcceptEula() }
          $one = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$one.Add($u)
          $dl = $f.session.CreateUpdateDownloader(); $dl.Updates = $one; [void]$dl.Download()
          $in = $f.session.CreateUpdateInstaller(); $in.Updates = $one; $r = $in.Install()
          if ($r.RebootRequired) { $restart = $true }
          if ($r.ResultCode -ne 2) { $bad++; Say "  did not install (code $($r.ResultCode)); the old driver stays" }
        } catch { $bad++; Say "  did not install: $($_.Exception.Message)" }
      }
      return "Drivers installed: $($n - $bad) of $n" + $(if ($restart) { '. Restart to finish' } else { '' })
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
  switch ($id) {
    'power' { if ($was -notmatch '^[0-9a-f-]{36}$') { throw 'unknown plan' }; powercfg /setactive $was; return 'Power plan' }
    'refresh' { foreach ($d in @($was)) { [void][CrbNative]::SetHz([string]$d.dev, [int]$d.hz) }; return 'Screen rate' }
    'windowed' { Restore-Reg $DX 'DirectXUserGlobalSettings' $was 'String'; return 'Windowed games' }
    'gpupref' { foreach ($g in @($was)) { Restore-Reg $DX ([string]$g.exe) $g.was 'String' }; return 'Graphics card for games' }
    'mouse' { [void][CrbNative]::SetMouse([int[]]@($was)); return 'Mouse acceleration' }
    { $NV.ContainsKey($_) } { [CrbNative]::NvSet($NV[$id], $(if ($null -eq $was.value) { $null } else { [int]$was.value })); return $(if ($id -eq 'nv-power') { 'NVIDIA power mode' } else { 'NVIDIA low latency mode' }) }
    'amd-chill' { [void][CrbNative]::Chill([string]$was); return 'Radeon Chill' }
    'amd-antilag' { [void][CrbNative]::AntiLag([string]$was); return 'Radeon Anti-Lag' }
    'pagefile' { return 'Page file (stays on, Windows needs it)' }
  }
  throw 'unknown item'
}

function Invoke-Apply($ids, $genres) {
  Use-Native; Open-State
  foreach ($id in $ids) {
    try { $t = Set-One $id $genres; if ($t) { Say "OK    $t" } }
    catch { Say "FAIL  $($id): $($_.Exception.Message)" }
  }
}
function Invoke-Undo {
  Use-Native; Open-State
  $left = [ordered]@{}
  foreach ($id in @($Old.Keys)) {
    try { Say "BACK  $(Undo-One $id $Old[$id])" }
    catch { $left[$id] = $Old[$id]; Say "FAIL  $($id): $($_.Exception.Message)" }
  }
  # what could not be put back stays in the file for another try
  if ($left.Count) { [IO.File]::WriteAllText($State, (ConvertTo-Json -InputObject $left -Depth 6)) } else { Remove-Item -LiteralPath $State -Force -ErrorAction SilentlyContinue }
}
function Out-Json($o) { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; ConvertTo-Json -InputObject $o -Depth 6 -Compress }

switch ($Action) {
  'scan' { $s = Get-Specs; Out-Json @{ specs = $s; plan = (Get-Plan $s $Picked); tips = @(Get-Tips $s $Picked) } }
  'drivers' {
    $r = @{ updates = @(); broken = @(Find-BrokenDevices); error = $null }
    try { $r.updates = @((Find-Drivers).updates | ForEach-Object { @{ title = $_.Title; mb = [math]::Round($_.MaxDownloadSize / 1MB) } }) } catch { $r.error = 'Windows Update did not answer' }
    Out-Json $r
  }
  'apply' { Invoke-Apply @($Items -split ',' | Where-Object { $_ }) $Picked }
  'undo' { Invoke-Undo }
}
