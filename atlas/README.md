# CRB Atlas 3

[Download Atlas.exe for Windows x64](https://brknue.github.io/apps/atlas/Atlas.exe?v=3) · [Use the web workspace](https://brknue.github.io/apps/atlas/)

Atlas is an OSINT workspace for Windows. Everything opens inside Atlas: websites in its own tabs, tools and AI answers in the workspace. Open Atlas.exe, then choose **Install to Desktop** to install it for your account and add a desktop shortcut (Crimson finds it there too). It is unsigned.

## What is inside

- **Tools**: 13 built-in OSINT lookups whose results show in the app: domain WHOIS (RDAP), DNS records, subdomains from certificate logs, IP intelligence (location, network, open ports, CVEs), website scan with security headers, Wayback history, username search on 16 sites, GitHub profiles, place lookup, global news, vulnerabilities (NVD), publications and a web page reader. Results can be saved as sources or added to notes. In the Windows app the requests go through Atlas itself, so browser CORS limits do not apply.
- **Agent**: an AI investigator that uses those 13 tools by itself and answers with sources. Pick a provider and paste your API key: Kimi (Moonshot API), OpenRouter, OpenAI, Anthropic, or any OpenAI-compatible server. For no key at all, pick **Ollama · on this PC**: Atlas installs Ollama and pulls the model for you.
  - Kimi K3.1 Pro is the strongest Kimi model (2.8 trillion parameters). That is far too large for a home PC, so in Ollama it runs as `kimi-k3.1-pro:cloud` (run `ollama signin` once). For a fully offline agent pull a model that fits your GPU, such as `qwen3:8b`.
- **Repos**: God's Eye View, OSIRIS, Bluehood and OpenPlanter are downloaded from GitHub, installed and run on your PC, then open in an Atlas tab. Their optional API keys are entered in the same place.
  - God's Eye View and OSIRIS need [Node.js](https://nodejs.org) 20 or newer. The first start compiles for a few minutes. OSIRIS's map needs your own tile server in `BASEMAP_URL`; without one use its hosted version, which also opens in a tab.
  - Bluehood needs [Python](https://python.org) 3.11 or newer and Bluetooth. It targets Linux; on Windows Atlas starts it with a small shim and it scans Bluetooth LE only.
  - OpenPlanter needs Python 3.10 or newer. Describe an investigation and press **Run investigation**. It uses OpenRouter, OpenAI, Anthropic, Cerebras or Ollama; output streams into the card and files go to `%LOCALAPPDATA%\CRB\Atlas\investigations`.
- **Sources**: 9 featured tools and 300 national open-data portals from [Open Knowledge's directory](https://github.com/okfn/dataportals.org), filterable by country. Each opens in an Atlas tab.
- **Results, Saved, Notes**: publication search, saved sources and notes per research tab, exported with dated citations.

## Privacy and safety

- API keys are encrypted for your Windows account with DPAPI in `%LOCALAPPDATA%\CRB\Atlas\keys.dat`. The page only sees key names; Atlas adds the values to requests itself. (The web edition keeps keys in browser storage instead.)
- Only the Atlas home page can use the bridge to the app. Websites in other tabs cannot, and their camera, location and microphone requests are denied. Only HTTPS sites and local tools on `localhost` open.
- Atlas runs only the commands it defines for the four GitHub projects. Their code runs on your PC with your user rights, as if you installed them yourself.
- Use these tools on public information and on systems you are allowed to test. Username matches are names, not proof of identity.

## Requirements and building

Windows x64, .NET Framework 4.8 and the Microsoft Edge WebView2 Evergreen Runtime. Atlas uses the WebView2 SDK 1.0.864.35, found in its SDK cache, an existing Logi install, or downloaded from NuGet on first run. Both DLL hashes must match pinned values.

Build with `build.cmd` followed by the path to the .NET Framework `Microsoft.Web.WebView2.Core.dll` from that SDK. `Atlas.exe --self-test` checks the SDK, runtime and embedded page. Tests: `node test/tools.test.mjs` runs every OSINT tool against the live services; `test\host-test.cmd <Core.dll>` builds `HostTest.exe`, which checks the key store and fetch bridge, and installs and starts the GitHub tools you name (for example `HostTest.exe bluehood openplanter`) in a temporary folder.

Installed files are under `%LOCALAPPDATA%\Programs\Atlas`. App data, keys and installed GitHub tools are under `%LOCALAPPDATA%\CRB\Atlas`.
