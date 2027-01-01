# Chrome Web Store listing: CaptureHub (English)

**Name:** CaptureHub: Full Page Screenshot & PDF

**Summary (132 characters max):**
Take a full page screenshot, or capture a region or element. Annotate, pixelate private details, save as PNG, JPEG or PDF.

**Category:** Productivity

**Language:** English (default); localized summary and description in 14 more languages, one file each (`<locale>.md`)

**Single purpose:** Take screenshots of the current web page and annotate them.

## Description

CaptureHub takes a screenshot of any web page and opens it in an editor, ready to mark up, copy or save.

CAPTURE

- Visible area (Alt+Shift+V): what is on screen right now
- Full page (Alt+Shift+F): scrolls the page and joins it into one image. Works in web apps where only the content area scrolls; headers and menus appear once
- Region (Alt+Shift+S): drag to select, and hold at the edge to continue past the screen
- Element (Alt+Shift+E): click a single card, table or image
- Capture the last region again, or open an image from a file or the clipboard

MARK UP

- Arrows, boxes, ellipses, pen, text, highlighter and numbered steps
- Lines, callouts and a magnifier for small details
- Pixelate names, addresses and numbers
- Private details: finds e-mail addresses, phone and card numbers on the page and pixelates them after you confirm
- Erase details with the spot healing brush and content-aware fill
- Crop, rotate and resize, with undo and redo

SAVE AND FIND AGAIN

- Copy to the clipboard, or save as PNG, JPEG, WebP or PDF
- Combine several captures into one image or PDF, and star the ones you want to keep
- A frame with a colored background, or the page address and date below the image
- Searchable history with page title and site; edits are saved automatically
- Optional 3, 5 or 10 second delay to open a menu or tooltip first
- 15 interface languages, light and dark theme

PRIVACY

No account, no analytics, no network requests. Captures, history and settings stay on your device. CaptureHub can access a tab only when you start a capture there.

Chrome does not allow its own pages or the Chrome Web Store to be captured. On macOS, press Option instead of Alt. You can change the shortcuts at chrome://extensions/shortcuts.

Free and open source (MIT): https://github.com/kilicberkay/CaptureHub
Privacy policy: https://github.com/kilicberkay/CaptureHub/blob/main/PRIVACY.md
Support the project: https://github.com/sponsors/kilicberkay

## Permission justifications

- **activeTab:** Used when you click the toolbar icon, press a shortcut or choose a capture mode, so CaptureHub can
  capture the tab you are viewing. No access to other sites.
- **scripting:** Used to measure the page, scroll it for full page captures, and show the region and element
  selector on the page you are capturing.
- **storage:** Used to save your settings and your local capture history, including the address and title of each captured
  page. All of it stays on your device and is deleted with the capture.
- **contextMenus:** Adds the capture modes, History and Settings to the toolbar icon's right-click menu.
- **downloads:** Saves edited captures through the browser's download manager and shows a downloaded capture in its
  folder when you ask from the history.

## Screenshots

Each image carries a localized headline (`tools/lib/store-text.mjs`). In order:

1. `01-editor.png`: the editor with a box, a callout, numbered markers, a highlight and a pixelated address.
2. `02-full-page.png`: a real full page capture of a long page.
3. `03-region.png`: region selection in progress, with the toolbar popup.
4. `04-hide-details.png`: names pixelated and order numbers erased, before and after.
5. `05-history.png`: the local capture history.

## Assets

- Icon: `store/assets/store-icon-128.png`
- Small promo tile: `store/assets/promo/<locale>/promo-small-440x280.png`
- Marquee: `store/assets/promo/<locale>/promo-marquee-1400x560.png`
- GitHub social preview: `store/assets/social-preview-1280x640.png`
- Screenshots (1280×800): `store/assets/screenshots/<locale>/`

## Privacy

See `PRIVACY.md` in the repository. CaptureHub collects no data.
