# Atlas

[Open the web app](https://brknue.github.io/apps/atlas/) · [Download Atlas for Windows](https://brknue.github.io/apps/atlas/Atlas.exe)

Atlas is a public-source research workspace. The portable Windows launcher requires Windows 10/11 with Microsoft Edge and .NET Framework 4.8. The executable is unsigned. SHA-256 for version 1.0.0:

    667352B57E44B0D3C1318957C62CE5D7A6121F6203BD48EF019795509ACC399F

Run build.cmd in this folder to rebuild it with the Windows .NET Framework compiler. Atlas.exe --self-test checks Edge discovery and the embedded workspace. For direct launch from an updated Crimson build, place Atlas.exe in %LOCALAPPDATA%\Programs\Atlas. The web version also works independently.

## Using Atlas

- Choose a provider and search. All sources sends your query to Wikipedia, Crossref and Open Library. Results depend on network access, service availability and usage limits. Each provider has a direct fallback.
- Use + for an independent tab. Save results, compare them, add notes and export a text file with dated citations. Open tabs restore on the same device. Closing a tab removes its data.
- The directory opens third-party sites separately. Their terms, accounts and fees are independent. Atlas does not install these tools. OLLM links directly to the official Windows installer for v0.2.1.
- The Windows launcher extracts the embedded page to %LOCALAPPDATA%\CRB\Atlas and opens it in Edge app mode. Notes, queries and results use local browser storage, unencrypted, separate from the web edition. Export before clearing browser data. Avoid confidential material.
