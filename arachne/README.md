# Arachne

A research engine for Windows. It searches the web, reads the pages, follows links and writes an answer with numbered sources. It can also work out where a photo was taken. The model runs on your own graphics card through [OLLM](https://brknue.github.io/OLLM/).

## Set it up

You need Windows 10 or 11, a graphics card with about 5 GB of free memory, [OLLM](https://brknue.github.io/OLLM/), [Node.js 22 or newer](https://nodejs.org/) and [uv](https://docs.astral.sh/uv/).

1. Open OLLM once so it installs its engine, then download **Qwen3.5 4B** in it.
2. Get this folder: `git clone --depth 1 https://github.com/brknue/apps`, then open PowerShell in `apps\arachne\app`.
3. Build the model. It is a copy of Qwen3.5 4B with research instructions built in, and takes 3 GB:

```powershell
$m = "$env:APPDATA\OLLM\models"
uv run --no-project --with gguf python build-model.py "$m\qwen3.5-4b\Qwen3.5-4B-Q4_K_M.gguf" "$m\arachne-4b\Arachne-4B-Q4_K_M.gguf"
Copy-Item "$m\qwen3.5-4b\mmproj-Qwen3.5-4B-Q8_0.gguf" "$m\arachne-4b\mmproj-Arachne-4B-Q8_0.gguf"
```

4. Start it with `node server.mjs`. A window opens.

`node test.mjs` runs the offline self-check.

## Use it inside OLLM

`mcp.mjs` offers the web research as a tool. Add an MCP server in OLLM with the command `node` and the full path of `mcp.mjs`.

## Reach it from the web

Off until you set a password. `"your password" | node server.mjs --set-password` stores only a salted scrypt hash in `%LOCALAPPDATA%\Arachne\settings.json`. Put Cloudflare's [cloudflared.exe](https://github.com/cloudflare/cloudflared/releases) into a folder named `tunnel` next to `server.mjs`. Arachne then keeps a tunnel open while it runs, and everything behind it asks for the password. After five wrong tries an address has to wait 15 minutes.

The tunnel's address changes with every start. To publish the current one, create a gist with a file `arachne.json`, sign in with the GitHub CLI, and add the gist's id to `settings.json` as `"gist"`.

## Where the results come from

Parallel, Tavily, Firecrawl and You.com (free searches without an account, each with its own limit), Mwmbl, Bing News, Wikipedia, OpenAlex, Hacker News, GitHub, Europe PMC, Bluesky, Lemmy, and OpenStreetMap for addresses. Your questions go to these services. Photos stay on your PC; only words and place names read from them are searched.
