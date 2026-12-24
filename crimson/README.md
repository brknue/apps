# Crimson

A Windows app (Android later). It opens on a big eye drawn in coloured letters that follows your mouse. Click the iris: you fall into the pupil, everything goes black, a faint orange light comes up in the upper left and the menu appears one entry at a time, as plain white text with no frames:

| Menu | Inside |
|---|---|
| **Processes** | 36 tools in four groups. **Clean:** **Optimize this PC** (see below) · Optimizer on USB stick · clear recent files list · clear clipboard · browser cache (only closed browsers; logins stay) · Recycle Bin (asks first). **Check:** PC report · running processes (end one; core Windows processes are protected) · battery health · network · internet speed · saved Wi-Fi · disk health · installed programs · biggest files · folder sizes · uptime and updates · security status · PC specs (CPU, GPU + video memory, RAM sticks, board, BIOS age) · what slows it down now · startup apps (on/off) · crash history (30 days) · drivers and devices · who uses the internet (connections, open ports) · download speed test. **Tweak** (each has an undo): power plan · dark/light mode · visual effects · file extensions · Game Mode · shutdown timer · weekly clean (Task Scheduler runs temp, thumbnail and DNS cleanup every Sunday; turn off any time). **Fix:** restart Explorer · repair Windows files (sfc + DISM, asks for admin) · reset network (DNS, new IP, Winsock; asks for admin) · Reset Windows (opens Windows' own *Reset this PC*) |
| **Apps** | Desktop and web apps, including **Atlas 3** for OSINT: 13 built-in tools, an AI agent (your API key or offline Ollama) and God’s Eye View, OSIRIS, Bluehood and OpenPlanter running in its tabs. Place Atlas.exe in %LOCALAPPDATA%\\Programs\\Atlas for direct launch. Otherwise Crimson opens its web version. Other entries include Desktop (**OLLM**: downloads the newest OLLM installer with progress, checks its SHA-256 against the release, starts the setup, or starts OLLM if it is installed; CrbHub and CrbPDF, started if installed), Install them (Budget, Cards, Tasks, Calc — web, Windows and Android; started if installed), Quick tools (Units, Passwords, Timer, Notes, Split, Typing — in this repo), Play and learn, Science, Electronics, Everyday |
| **Research** | the 14 papers from [brknue/research](https://github.com/brknue/research), each as *paper* or *easy explained*; tools (Plain Wiki, Know); Explore (Seltene Erden, Genetik verstehen, periodic table, night sky, brain, heart, organs, countries) |
| **Homepage** | every CRB site (plain, Learning, Games, Research, Websites, Apps, Crimson, CrbHub, OLLM), the GitHub repositories, and **Check for updates** (asks GitHub for the newest release; *Update now* downloads it, closes Crimson, installs it and starts it again) |

Clicking a menu entry pushes the others back and opens its sub menu; the small arrow (◀) next to it, or <kbd>Esc</kbd>, closes it. <kbd>Esc</kbd> on the main menu goes back to the eye. <kbd>Enter</kbd> on the eye opens the menu; the arrow keys move through it. The **search** line under the menus (or <kbd>/</kbd>) finds any entry in all four menus. **upload crimson** (above the search) puts the newest Crimson from GitHub onto a USB stick, or into any folder you pick. <kbd>F11</kbd> toggles full screen.

## Get the app

- **Download:** [Crimson-Windows-1.10.0.zip](https://github.com/brknue/apps/releases/download/crimson-v1.10.0/Crimson-Windows-1.10.0.zip) — unzip anywhere, start `Crimson.exe` (Windows may warn once because the app isn't signed: *More info → Run anyway*).
- **Install with a desktop shortcut:** the PowerShell lines on https://brknue.github.io/apps/crimson/ download it into `%LOCALAPPDATA%\Programs\Crimson` and put Crimson on your desktop.
- **Use it in the browser** (phone, tablet, PC): https://brknue.github.io/apps/crimson/renderer/ — every CRB site has a *Crimson* button. Menus and links work there; the PC tools need the Windows app.
- **New version:** bump `version` in `package.json` and push a tag `crimson-vX.Y.Z`; `.github/workflows/crimson.yml` builds it on Windows and attaches the zip to a release.

Build it yourself:

```bash
cd crimson
npm install
npm start           # run from source
npm test            # safety checks
node test/boost-live.js     # applies and undoes the optimizer's settings on this PC, compares before and after
npx electron test/drivers.js  # downloads AMD's driver installer and checks its signature (does not run it)
npm run package     # dist/Crimson-win32-x64/Crimson.exe
```

## Optimize this PC

Pick one or two uses: **Gaming**, **Work**, **Creating**, **Coding**. **Monitor** is an extra you can add, or use alone: then only the picture is touched. *Check this PC* reads the hardware and the settings and shows a plan for exactly that; untick what you don't want, then *Optimize*. Nothing changes before that click.

| | What it does |
|---|---|
| **Drivers** | missing drivers from Windows Update; newer ones for parts that already work are listed but not ticked (never firmware, never older than yours) · the newest **NVIDIA** driver for your exact card (Studio for creating, Game Ready otherwise) or **AMD** Adrenalin, straight from the maker; its digital signature is checked, then its installer opens and you follow it · Intel graphics come through Windows Update |
| **Graphics** | NVIDIA: low latency mode, maximum performance (gaming only, not ticked) · AMD: Anti-Lag on, Chill off · hardware GPU scheduling on cards that gain from it · games on the strong card in PCs with two |
| **Monitor** | every screen at its full resolution and the highest Hz it offers itself, never at the cost of colour detail. Each new mode is only tried first: it stays when you say the picture is good, otherwise it goes back after 15 seconds · G-SYNC or FreeSync · variable refresh rate for windowed games · sharp text · tells you about a weak cable or the wrong socket |
| **Windows** | the right power plan (laptops and two-chip Ryzen X3D stay on Balanced) · Game Mode · background recording off · page file · SSD TRIM · long paths and file extensions for coding · warning before an update restarts the PC · system files checked and repaired · you choose which apps stop starting with Windows |
| **Clean up** | temp files, thumbnail cache, DNS cache; recycle bin and Disk Cleanup only when you tick them |
| **Tips** | what only you can do: EXPO/XMP, Resizable BAR, a full or failing disk, a single memory stick, broken devices |

*Undo my last optimization* puts every setting back to exactly what it was before the first run (drivers, cleaned files and the page file stay). Windows asks for admin rights once, only when the plan has something marked *(admin)*. It never switches off Defender, memory integrity, the firewall or updates, and it overclocks nothing.

**So that the PC does not get worse:**

- A restore point comes before anything PC-wide, and Crimson checks that Windows really made it. Without one, no driver is installed.
- On battery, with a Windows restart pending, under 10 GB free or with a failing system disk, drivers and system repairs wait.
- Drivers go in one at a time. If a part stops working after one, no more are installed.
- The old value of every setting is saved before it changes. Afterwards everything is read back, and what failed or did not take hold is put back.
- A graphics driver less than a week old is not ticked, and neither is AMD's on a laptop, where the maker's own is safer.
- When you open the page again, it compares crashes and broken parts with before, and offers *Undo* and *Go back to the restore point*.

## What it will and won't do

- Cleaning only deletes files inside folders named `Temp` (older than one day), the thumbnail cache, the DNS cache, and — only when you tick it — the recycle bin. Documents, pictures and programs are never touched. Nothing is uploaded; the only things installed are drivers you left ticked.
- The USB copy only writes to drives Windows reports as removable, checked again right before copying.
- **Wiping the whole PC is left to Windows.** Crimson does not erase disks itself: *Reset Windows* opens *Settings → System → Recovery → Reset this PC*, where you choose *Remove everything*; Windows shows what will be erased and asks before it starts.
- Links open in your normal browser and only go to `brknue.github.io` or `github.com/brknue`.
- The page has no Node access (sandboxed, context isolation, strict CSP); it can only call the few functions in `preload.js`, and `main.js` checks each call. The packaged exe has Electron's fuses set (no Node mode, no `--inspect`, only its own integrity-checked `app.asar`).

## Files

- `renderer/eye.js` — the eye: painted on a hidden canvas each frame, then drawn as one coloured character per cell
- `renderer/menu.js`, `style.css` — the black screen, the orange light and the menus
- `renderer/data.js` — what Apps / Research / Homepage list
- `src/ollm.js` — Download OLLM: newest stable release of brknue/OLLM, verified download, install and start
- `src/boost.js`, `src/gpudriver.js`, `optimizer/CRB-Boost.ps1` — Optimize this PC: the plan, applying and undoing it; the NVIDIA and AMD driver download
- `main.js`, `preload.js`, `src/` — the window and the Windows actions (`src/tools.js`: the 30 extra Processes tools, one fixed PowerShell script per button; `src/update.js`: the update check)
- `optimizer/CRB-Optimizer.ps1` — the stand-alone cleaner that also goes onto USB sticks

## Android

The whole interface is a plain web page (`renderer/`), so an Android version can wrap it (for example with Capacitor, as CrbPDF does). Without the Windows part, Apps, Research and Homepage work and the Processes tools say they need the PC app.
