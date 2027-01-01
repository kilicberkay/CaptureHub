# Changelog

All notable changes to CaptureHub are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.7.0] - 2027-01-01

### Added
- **After a capture** setting: open the editor, or also copy or download the capture right away.
- History: **star** captures to keep them when the history is full, select several and download them together, or combine them into one image or one PDF. Your marks are included.
- Editor: **line**, **callout** and **magnifier** tools.

### Fixed
- An incognito capture no longer pushes an ordinary capture out of a full history.

### Changed
- "Revert to original" in the editor is an icon, so the top bar fits on one line again.

## [1.6.0] - 2027-01-01

### Added
- **Private details**: when a page shows e-mail addresses, phone numbers or card numbers, the editor offers to pixelate them. You see every box first and can leave any of them out. The search runs in the browser; only the positions are stored, never the text.
- **Repeat last region** captures the same area again without selecting it. It is in the popup, and you can give it a shortcut in the browser.
- **Frame** puts the copied or downloaded image on a colored background with padding, a shadow and rounded corners.

### Changed
- The editor's top bar no longer shifts the image down when the first mark is added.

## [1.5.0] - 2027-01-01

### Added
- **Address and date** in the editor adds the page address and the capture date below the image when you copy or download it. Only the site and path are written, never the query part of the address.
- **Open image**: paste, drop or choose an image file and mark it up in the same editor. It is stored in the local history like a capture.

## [1.4.1] - 2027-01-01

### Fixed
- Full page capture no longer loses content under headers that shrink, or become fixed, while the page scrolls.
- An element wider than the window, or wider than the scrolling area around it (such as a wide table), is captured at full width, also when the table sits inside a scrolling panel or is taller than the screen.
- Web apps whose content area also scrolls sideways are captured at full width.
- Pages that show their content in an embedded frame from the same site are captured in full.
- Content that fades in when it scrolls into view is no longer captured half transparent.

### Changed
- The extension name and short description say what CaptureHub does (full page screenshot, PDF) in all 15 languages.

## [1.4.0] - 2027-01-01

### Added
- Download as PDF. A capture that fits one A4 page becomes a single page of its own size; a longer one is split into A4 pages, at an empty row near the page end when there is one. PDF can also be the default format.

## [1.3.1] - 2027-01-01

### Fixed
- Full page capture at browser zoom or display scales such as 110% and 125% no longer leaves thin transparent lines where two screens are joined, or at the bottom.
- Pages with scroll snapping are captured in full; before, parts of the image could be empty.
- A full-screen fixed background stays visible in a full page capture instead of turning white.
- An open dialog appears once, at the top of a full page capture; before, only its dimming was visible.

## [1.3.0] - 2026-12-27

### Fixed
- Full page capture of web apps: pages inside a fixed shell are no longer blank, pages that scroll in `body` or with smooth scrolling are no longer black or shifted, and a page whose window scrolls by a few pixels no longer hides the area that really scrolls.
- Content that is added while scrolling is part of a full page capture.
- Pages wider than the window are captured at full width.
- An element that continues inside a scrolling area is captured in full, and holding a region selection at the edge scrolls that area in web apps.
- Sticky headings and sidebars appear once, in their own place. Fixed headers inside open shadow roots, or with a CSS transition, no longer repeat. Horizontal scrollbars stay out of the image.
- Starting a capture while another one runs no longer breaks both. Switching tabs during a capture cancels it instead of mixing in the other tab.
- Element and region captures taller than the screen are no longer covered by a fixed header.
- Region selection works while a page has a modal dialog open; element selection reaches into open shadow roots.
- A failed region or element capture shows its reason on the toolbar icon.
- On the Chrome Web Store, the message now says that the page cannot be captured, instead of a general failure. A full disk is reported as such.
- Pixelation and line widths no longer change after cropping or rotating. Before, cropping could make pixelated text easier to read.
- Edits are no longer written back for a capture that was deleted while its editor was open; leftovers from earlier versions are removed at the next capture.
- Undo keeps less image data in memory for very long captures.
- History search treats Turkish İ, I, ı and i as the same letter.

### Changed
- Captures made in incognito windows are stored without address and title, stay out of the history and are deleted when the editor tab closes.
- Full page captures of web apps include the menu and the top and bottom bars around the scrolling area.
- The default region shortcut is now Alt+Shift+S; current Chromium versions do not assign Alt+Shift+R. Chrome keeps the shortcuts of existing installs, so check **Settings → Shortcuts** after updating.
- New store images and listing texts in 15 languages.

## [1.2.5] - 2026-10-25

### Changed
- The settings page uses the same layout as FillHub: a rounded sidebar card with the version and open-source label, a theme button and a heart in the top bar, and section cards with a short subtitle.
- Text fields, search fields and dropdowns share one style in settings, popup and editor: brand focus ring, and dark option lists in the dark theme.

## [1.2.4] - 2026-10-25

### Fixed
- Urdu interface: the "full page" wording uses the masculine form, and History is named تاریخچہ in the settings page and in the menu.

## [1.2.3] - 2026-10-25

Store listing only; the extension code is unchanged.

### Changed
- Urdu and Hindi short descriptions use the grammar and terms of the interface.

## [1.2.2] - 2026-10-25

Store listing only; the extension code is unchanged.

### Changed
- The short description now names the editor's tool as pixelation in each language, as the editor shows it.

## [1.2.1] - 2026-10-25

Store listing only; the extension code is unchanged.

### Changed
- The short description in the 15 interface languages now matches the Chrome Web Store listing.

## [1.2.0] - 2026-10-24

Improvements to existing features; no new tools.

### Capture
- Elements and regions taller than the screen are captured in full: the page is scrolled and stitched, as in a full
  page capture. While dragging a region, holding the pointer at the top or bottom edge scrolls the page.
- Element capture: ↑ selects the parent element, ↓ goes back, Enter captures the highlighted one.
- Full page capture scrolls through the page once before capturing, so lazy-loaded images are not left blank.
- Long pages are cut at up to 32,000 px instead of 16,000 px (less for very wide images).
- The reason for a failed shortcut or menu capture is shown in the toolbar icon's tooltip, next to the "!" badge.

### Editor
- Edits are saved automatically and come back when the capture is opened again from the history. **Revert to
  original** removes them (and can be undone); the original capture is always kept.
- Text can be edited after it is placed (double-click it, or click it with the Text tool) and can span several lines
  (Shift+Enter). Clearing a text removes it.
- Zoom from 25% to 400%: Ctrl+wheel (around the pointer), + and −, 0 to fit, 1 for 100%. The zoom button shows the
  current scale.
- Drawing stays smooth on long full page captures: the image and marks are cached, and only the preview is redrawn
  while the pointer moves.
- Ctrl+C copies the image.
- Spot healing and content-aware fill keep the texture of photos and patterns: when the surroundings are textured,
  matching patches are copied from them; flat backgrounds and gradients still use the smooth fill.
- WebP downloads larger than 16,383 px on a side are refused with a clear message (PNG and JPEG work).

### History
- Thumbnails in the history and the toolbar popup (they show the edited version).
- File name template: `{site}` (site name) and `{title}` (page title, up to 60 characters).

## [1.1.0] - 2026-10-24

### Added
- Spot healing brush (`J`): brush over text, icons, or the cursor, and the area is rebuilt from its surroundings.
- Content-aware fill (`F`): drag a rectangle and its content is replaced the same way. Both work best on the flat
  backgrounds, gradients, and interface surfaces of screenshots; on photographic texture the result is smooth rather
  than textured.
- Pen (`P`) for freehand lines, and ellipse (`E`, hold Shift for a circle).
- Eyedropper (`I`): pick the active color from anywhere on the screen.
- Rotate 90° and resize (the aspect ratio is kept) in the editor's top bar. Marks rotate and scale with the image.
- Every new action can be undone and redone.

### Changed
- Editor tools are shown as icons, with the name and shortcut in the tooltip, so all twelve fit in one row.

## [1.0.0] - 2026-10-24

First public release. It also includes the features of the unpublished 0.1.0 and 0.2.0 versions listed in [CHANGELOG.md](https://github.com/kilicberkay/CaptureHub/blob/main/CHANGELOG.md): visible area, full page, region and element capture, the annotation editor, export as PNG, JPEG or WebP, local history, and 15 languages.

### Added
- Support page in the settings (GitHub Sponsors, star, report an issue) and links to the privacy policy and source code.
- Right-click menu on the toolbar icon: visible area, full page, region, element, History and Settings.
- Default shortcuts for all four modes that do not clash with FillHub: Alt+Shift+V (visible), Alt+Shift+F (full page),
  Alt+Shift+R (region), Alt+Shift+E (element).
- History shows the title and site of the page each capture came from, can be searched, and can show a downloaded
  file in its folder.
- Editor: red and blue presets, a custom color picker, five sizes (XS, S, M, L, XL); the last color and size are remembered.
- Settings: export and import settings as a file, reset to defaults, a "System" theme that follows the operating
  system, and a live list of the current shortcuts.

### Changed
- Settings page: status messages appear as a small notice in the corner; sliders and links use the brand color in both themes.
- Theme changes apply at once to every open CaptureHub page, and pages open in the right theme without a dark flash.
- Downloads go through the browser's download manager (new `downloads` permission).

### Fixed
- Text tool: the text box closed as soon as it opened, so no text could be added.
- Element capture did nothing when a region selection was still open on the page (for example, left without Esc):
  the new selector exited early and the old region overlay stayed. A new selection now replaces the old one.
  Clicking without moving the mouse first also works.
- Color swatches looked empty in the dark theme.
- Full page captures no longer repeat the page's vertical scrollbar down the right edge.
- Changing the size of a selected number marker or text now resizes it.
- Lowering the history limit removes the extra captures at once, instead of at the next capture.
- Typing in the editor's format box no longer switches tools.
- Region selection dims the page as soon as it starts, before the first drag.
- Arabic and Urdu: image sizes (1280×713) and delay labels read correctly from right to left.
- Toolbar popup: no horizontal scrollbar with a long list, and the rows line up.
- Tab titles of the editor and settings follow the interface language.

## [0.2.0] - 2026-10-24

### Added
- Element capture: click any element on the page to capture its box.
- Delay before visible area and full page captures (0, 3, 5 or 10 seconds), shown as a countdown on the toolbar badge.
- Full page capture keeps fixed and sticky headers and footers at the top and bottom of the image only, and captures
  a single scrollable container when the window itself does not scroll.
- Editor tools: select and move (with handles, arrow-key nudges), numbered markers, highlighter, crop, S/M/L sizes.
- Undo and redo for every change, including crop.
- Export as PNG, JPEG or WebP, with a file name template and quality setting.
- Settings page: theme, language, export defaults, delay, history size, history management.
- Interface in 15 languages, following the browser language by default.
- Captures that were cut at 16000 px are marked, and the editor says so.

### Changed
- The history keeps the number of captures chosen in settings (10, 30 or 100) instead of a fixed 30.

## [0.1.0] - 2026-10-24

### Added
- Visible area capture, full page capture (scroll and stitch) and region capture (Ctrl+Shift+S, Esc cancels).
- Editor tab with rectangle, arrow, text and pixel blur tools, undo, copy to clipboard and PNG download.
- Local history of the last 30 captures, listed in the toolbar popup.
- Light and dark themes that match FillHub's design tokens.
