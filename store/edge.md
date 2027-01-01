# Microsoft Edge Add-ons submission

`npm run edge` builds the package and writes `dist/edge/`: the zip, the logo, and one folder per language with
`description.txt`, `search-terms.txt`, five screenshots and two promo tiles. The package is the same one that goes to the
Chrome Web Store.

## Steps

1. Register as an Edge extension developer in [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/).
2. **Create new extension**, then upload `capturehub-<version>.zip`.
3. **Availability:** Public, all markets.
4. **Properties:** category Productivity; website `https://github.com/kilicberkay/CaptureHub`; support contact
   `https://github.com/kilicberkay/CaptureHub/issues`; mature content off.
5. **Privacy:** copy the answers below.
6. **Store listings:** the name and the short description come from the package. For each language, paste
   `description.txt`, add the lines of `search-terms.txt` as separate terms, and upload `logo-300.png`, the two promo
   tiles and the five screenshots from that language's folder. Start with English. The description and the logo are
   required for every language; the other languages can be added in a later update.
7. Paste the certification notes, then **Publish**. Microsoft says the review can take up to seven business days.

## Privacy answers

- **Single purpose:** Take screenshots of the current web page and annotate them.
- **Permission justifications:** copy them from [`listing/en.md`](listing/en.md#permission-justifications), one per
  permission.
- **Remote code:** No.
- **Data usage:** no data type is collected; confirm the disclosures.
- **Privacy policy URL:** `https://github.com/kilicberkay/CaptureHub/blob/main/PRIVACY.md`

## Certification notes

> No account or test login is needed. Open any web page, click the CaptureHub icon and choose Visible area, Full page,
> Region or Element; the editor opens with the capture. Browser pages (edge://) and the extension stores cannot be
> captured; the browser does not allow it. All data stays on the device and the extension makes no network requests.
