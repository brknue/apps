# Arachne

A research engine for Windows. It searches the web, reads the pages, follows links and writes an answer with numbered sources. It can also work out where a photo was taken and give you the result as a PDF. The models run on your own graphics card through [OLLM](https://brknue.github.io/OLLM/).

## Set it up

You need Windows 10 or 11, [OLLM](https://brknue.github.io/OLLM/) and [Node.js 22 or newer](https://nodejs.org/). Open OLLM once so it installs its engine.

There are two models. Arachne uses one at a time and switches in about 4 seconds.

| Model | Used for | Free graphics memory | Download |
|---|---|---|---|
| Arachne 4B | Fast answers and photos | about 5 GB | 3.2 GB |
| Arachne 9B | Deep and Deepest | about 7 GB | 5.9 GB |

One of them is enough. With only Arachne 9B, photos do not work.

1. In OLLM, open **Models** and download Arachne 4B, Arachne 9B or both. If your version of OLLM does not list them, run this in PowerShell instead:

```powershell
$from = "https://github.com/brknue/OLLM/releases/download/arachne-models-1"
$to = "$env:APPDATA\OLLM\models"
$files = @{
  "arachne-4b" = "Arachne-4B-Q4_K_M-00001-of-00002.gguf", "Arachne-4B-Q4_K_M-00002-of-00002.gguf", "mmproj-Arachne-4B-Q8_0.gguf"
  "arachne-9b" = "Arachne-9B-Q4_K_M-00001-of-00003.gguf", "Arachne-9B-Q4_K_M-00002-of-00003.gguf", "Arachne-9B-Q4_K_M-00003-of-00003.gguf"
}
foreach ($m in $files.Keys) { foreach ($f in $files[$m]) { curl.exe -fL --create-dirs -o "$to\$m\$f" "$from/$f" } }
```

2. Get this folder: `git clone --depth 1 https://github.com/brknue/apps`, then open PowerShell in `apps\arachne\app`.
3. Start it with `node server.mjs`. A window opens.

The models are Qwen3.5 4B and 9B with research instructions built in. `build-model.py` shows exactly how they were made.

`node test.mjs` runs the offline self-check.

## Choose how far it searches and how much it writes

**Search** decides how many pages it reads. Fast takes a few seconds. Deep takes about 20 seconds and shows a first answer in grey while it checks more pages. Deepest follows links for up to two minutes.

**Length** decides how much it writes, from one sentence (ultra short) to a report of several thousand words (full detail). Any length works with any search.

**PDF** saves the answer, all sources and the passages found on each page. You can also tick it after the answer is there. Microsoft Edge makes the file, so nothing extra is installed.

Type a follow-up such as "and in Austria?" and Arachne turns it into a full question. Earlier answers stay further down the page.

## Use it inside OLLM

`mcp.mjs` offers the web research as a tool. Add an MCP server in OLLM with the command `node` and the full path of `mcp.mjs`.

## Reach it from the web

Off until you set a password. `"your password" | node server.mjs --set-password` stores only a salted scrypt hash in `%LOCALAPPDATA%\Arachne\settings.json`. Put Cloudflare's [cloudflared.exe](https://github.com/cloudflare/cloudflared/releases) into a folder named `tunnel` next to `server.mjs`. Arachne then keeps a tunnel open while it runs, and everything behind it asks for the password. After five wrong tries an address has to wait 15 minutes. If the PC is off, the website and a page that is still open on your phone both say so.

The tunnel's address changes with every start. To publish the current one, create a gist with a file `arachne.json`, sign in with the GitHub CLI, and add the gist's id to `settings.json` as `"gist"`.

## Where the results come from

Parallel, Tavily, Firecrawl and You.com (free searches without an account, each with its own limit), Mwmbl, Bing News, Wikipedia, OpenAlex, Hacker News, GitHub, Europe PMC, Bluesky, Lemmy, and OpenStreetMap for addresses. Your questions go to these services. Photos stay on your PC; only words and place names read from them are searched.
