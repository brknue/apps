# CrbPDF

**124 free PDF tools that run entirely on your own device.** No uploads, no AI, no account, works offline.
Simple menu, plain black-and-white design, and a search box to find any tool instantly.

- **Web (any device, incl. iPhone & iPad):** https://brknue.github.io/apps/crbpdf/
- **Windows & Android downloads:** see [Releases](https://github.com/brknue/apps/releases) (tags `crbpdf-v*`)

## Privacy & security
- Everything happens in your browser / app. A Content-Security-Policy blocks every network request, so files physically cannot be sent anywhere.
- The desktop app additionally blocks all non-local requests and disables Node.js in the page.
- Password protection uses real **AES-256** PDF encryption (revision 6). Redaction rebuilds affected pages so covered content is truly removed.

## Tools (124)
| Category | Tools |
|---|---|
| Organize (19) | Merge, Split by ranges, Split every N pages, Split into single pages, Split by file size, Split by bookmarks, Extract pages, Remove pages, Organize (visual drag & drop), Rotate, Reverse, Duplicate pages, Insert blank pages, Insert PDF into PDF, Remove blank pages, Alternate & mix, Odd/even pages, Move pages, Remove duplicate pages |
| Optimize & clean (13) | Compress (real image recompression), Repair, Grayscale, Black & white, Flatten, Rasterize, Remove metadata / annotations / JavaScript / attachments / bookmarks / form fields / images |
| Convert to PDF (15) | JPG/PNG/WEBP/GIF/BMP/SVG to PDF, Scan to PDF (camera), SVG, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), HTML, Text, Markdown, CSV, RTF, Code, EPUB, Email (.eml), JSON/XML |
| Convert from PDF (15) | PDF to JPG, PNG, WEBP, Word, PowerPoint, Excel, Text, HTML, Markdown, CSV, JSON, long image, PDF/A, EPUB, Extract images |
| Edit & annotate (26) | Edit PDF, Add text, Add image, Sign, Highlight & annotate, White-out, Add links, Sticky notes, Create fillable form, Fill form, Export / import form data, Watermark (text & image), Page numbers, Header & footer, Bates numbering, Stamps, Bookmarks editor, Metadata editor, Add / extract attachments, Background colour, Page border, Invert colours (dark mode), QR code |
| Page layout (15) | Crop, Auto-crop, Change page size, Scale, Margins, N-up, Booklet, Poster/tiles, Split double pages, Cut into grid, Join pages, Mirror, Note pages, Opening view, Page labels |
| Security (8) | Protect (AES-256), Unlock, Restrict permissions, Sanitize, Redact, Checksums, Compare PDFs, PDF inspector |
| View & analyze (7) | PDF reader, Search, Word count, Read aloud, Extract links, List fonts, Count pages |
| Create (6) | Blank PDF, Printable paper, Calendar, Photo contact sheet, Write a PDF, Cover page |

Not included on purpose: OCR and translation — both need AI/machine-learning models.

## Build
```bash
npm ci
npm run build        # -> dist/CrbPDF.html (single offline file, ~5 MB)
npm start            # desktop app (Electron)
npm run dist:win     # Windows installer + portable exe in release/
npm run cap:sync     # Android project (needs Android SDK); CI builds the APK
```
Pushing a tag `crbpdf-vX.Y.Z` builds the Windows and Android apps on GitHub Actions and attaches them to a release.

Built on open-source engines: [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT), [JSZip](https://github.com/Stuk/jszip) (MIT), DejaVu fonts (free license), Electron, Capacitor.
