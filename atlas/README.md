# CRB Atlas 2

[Download Atlas.exe for Windows x64](https://brknue.github.io/apps/atlas/Atlas.exe?v=2) · [Use the web workspace](https://brknue.github.io/apps/atlas/)

The Windows app hosts HTTPS sites in native WebView2 tabs. Open Atlas.exe, then choose **Install to Desktop** to install it for your account, add a shortcut and let Crimson 1.7.1 find it. The portable app also works without installation. It is unsigned.

SHA-256 of the published executable

    D95E13459B9E62E9E882C81FED079ADF109FC7ADC90973810341B5491DAD838C

## Using Atlas

- Search articles and books with Wikipedia, Crossref and Open Library. Choosing all three sends the query to all three providers. Online access and provider limits apply.
- Filter the directory by country, keyword or domain. The nine featured tools are followed by 300 distinct HTTPS hosts from [Open Knowledge’s public domain portal directory](https://github.com/okfn/dataportals.org), marked active when selected. The registry is a snapshot. Individual sites may move or require sign-in.
- The upper tab strip controls websites. The workspace tabs separate searches, sources and notes. Save results and export dated citations with your notes before closing a research tab. Multiple views of the workspace use the same local storage.
- Data is stored locally without encryption in the WebView2 profile. The web edition and the Windows edition use separate storage. Avoid confidential material.
- God’s Eye View and OSIRIS open their hosted interfaces in the Windows app. Third-party sites can restrict embedding or authentication. Camera, location, microphone and other permission requests are denied. OpenPlanter is a separate desktop product. Its official MSI link is available below the directory. Atlas does not install third-party projects or run their code as local agents.

## Requirements

Windows x64, .NET Framework 4.8 and the Microsoft Edge WebView2 Evergreen Runtime. The app uses the Microsoft WebView2 SDK 1.0.864.35 with the installed browser runtime. It looks for the pinned Microsoft binaries in its own SDK cache and an existing compatible Logi installation. Otherwise it retrieves the official Microsoft NuGet package on first run. Both DLL hashes must match the pinned values.

Build with build.cmd followed by the path to the .NET Framework Microsoft.Web.WebView2.Core.dll from that SDK. Atlas.exe --self-test checks the SDK, runtime and embedded HTML. Installed files are under %LOCALAPPDATA%\\Programs\\Atlas. The app data folder is %LOCALAPPDATA%\\CRB\\Atlas.
