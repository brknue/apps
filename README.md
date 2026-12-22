# CRB Apps

[Browse apps](https://brknue.github.io/apps/) · [Live News](https://brknue.github.io/apps/news/) · [Second Brain](https://brknue.github.io/apps/secondbrain/) · [Crimson](https://brknue.github.io/apps/crimson/) · [Releases](https://github.com/brknue/apps/releases)

Open **Find** or press **Ctrl+K** (⌘K on Mac) to search across the collection. Use the arrow keys and Enter to open a result. Stars save shortcuts in the current browser. Search terms stay in the browser.

## Updating the collection

Keep the nine repositories side by side under their GitHub names, including capitalization. The OLLM and crbhub sites publish from their docs folders. From the apps checkout, use Node 18 or newer to run

```sh
node build-directory.mjs
node check-sites.mjs
git diff -- directory.json
```

The builder reads the project, app, lesson, game and paper catalogs. Review the manual entries in build-directory.mjs when adding a standalone site. Commit the regenerated index with catalog changes. The offline check verifies the indexed destinations, game modules, shared navigation and root-relative links. Check external downloads separately against the published release assets.

## Shared UI

The sites load crb.css, directory.js and intro/intro.js from this repository. Publish shared files before updating references in other repositories. Preview changes at desktop and mobile widths. Use `?nointro` to skip the animation or `?intro` to replay it.
