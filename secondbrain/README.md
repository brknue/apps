# Second Brain

Your notes as a 3D map: a black hole in the middle (real light bending, accretion disk with temperature colours and Doppler beaming, photon ring, nebula and Milky Way, drawn on the GPU), one coloured cloud of stars per category, one star per note, lines for links. Click a star to read it, edit it in the Pages panel, press <kbd>/</kbd> to search. Drag to turn, right-drag (or Shift+drag) to move, scroll to zoom; clicking a star flies there, Home goes back to the black hole.

- **Notes** are plain Markdown files in `Documents\Second Brain\<Category>\[subfolders\]<Title>.md`. Link notes with `[[Title]]`. Edit them here, in any editor, or let an agent do it: the map updates by itself.
- **Works with Obsidian:** open the same folder as an Obsidian vault. Top folders are the categories (`02 Projects` shows as *Projects*), deeper folders group notes, folders starting with `.` or `_` (settings, templates) are skipped. Properties, tags, tasks, callouts, tables and code blocks show in the Pages panel. New notes from agents land in `01 Inbox`.
- **Download:** [SecondBrain-Setup-1.1.1.exe](https://github.com/brknue/apps/releases/download/secondbrain-v1.1.1/SecondBrain-Setup-1.1.1.exe) — installs for your user (no admin) with a desktop shortcut.
- **Light on the PC:** the space renders at reduced resolution and lowers itself when frames get slow; the map is capped at 60 fps.

## Connect Claude Code and Codex

The app is also an MCP server with four tools: `list_notes`, `search_notes`, `read_note`, `write_note`.
After installing, the agent command is the app itself in Node mode:

- command: `%LOCALAPPDATA%\Programs\SecondBrain\SecondBrain.exe`
- args: `%LOCALAPPDATA%\Programs\SecondBrain\resources\app.asar.unpacked\mcp-cli.js`
- env: `ELECTRON_RUN_AS_NODE=1`

**Claude Code** (`~/.claude.json`, under `"mcpServers"`):

```json
"second-brain": {
  "type": "stdio",
  "command": "C:\\Users\\YOU\\AppData\\Local\\Programs\\SecondBrain\\SecondBrain.exe",
  "args": ["C:\\Users\\YOU\\AppData\\Local\\Programs\\SecondBrain\\resources\\app.asar.unpacked\\mcp-cli.js"],
  "env": { "ELECTRON_RUN_AS_NODE": "1" }
}
```

**Codex** (`~/.codex/config.toml`):

```toml
[mcp_servers.second-brain]
command = 'C:\Users\YOU\AppData\Local\Programs\SecondBrain\SecondBrain.exe'
args = ['C:\Users\YOU\AppData\Local\Programs\SecondBrain\resources\app.asar.unpacked\mcp-cli.js']
env = { ELECTRON_RUN_AS_NODE = "1" }
```

## Build

```bash
npm install
npm start      # run from source
npm test       # notes store + agent protocol checks
npm run dist   # release/SecondBrain-Setup-<version>.exe
```

New version: bump `version` in `package.json` and push a tag `secondbrain-vX.Y.Z`.
