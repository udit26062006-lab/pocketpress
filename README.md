<img src="./src/lake.svg" width="144" align="right" alt="PocketPress sample landscape">

# PocketPress

A mobile-friendly tool that fits photos to an upload limit or turns several images into one small PDF. It works entirely in your browser.

**[Open PocketPress](https://udit26062006-lab.github.io/pocketpress/)** · [Download the single-file app](https://github.com/udit26062006-lab/pocketpress/raw/refs/heads/main/index.html) · [Get the source ZIP](https://github.com/udit26062006-lab/pocketpress/archive/refs/heads/main.zip)

Open the app on a phone or computer without signing in. To use it offline, save `index.html` and open that file in a modern browser.

## Try it in under a minute

1. Select **Try a sample** or **Choose photos**.
2. Open **Paste rules** and enter `JPG under 100 KB, 300 × 400 px`. Check the detected settings and select **Apply settings**.
3. Pick **White padding** to keep the whole picture or **Centre crop** to fill the frame.
4. Select **Fit to 100 KB**. Check the preview, dimensions and byte count, then download your JPG.

For a multi-page document, select **PDF** before trying the sample, or pick several photos together. Tap a thumbnail to rotate, remove or move a page. The size limit applies to the finished document.

## What it handles

| Input or setting | Behaviour |
| --- | --- |
| JPG, PNG or WebP | Choose, paste or drop images up to 40 MB and 65 megapixels each. Transparent areas become white. |
| JPG output | One photo. Choose exact dimensions up to 4,096 pixels per side and 12 megapixels total, or let the app scale it down proportionally. |
| PDF output | Up to 20 images, one per A4 page. Portrait or landscape follows the image. Existing PDFs are not input files. |
| File size | Set a maximum from 1 KB to 25 MB. One KB is 1,000 bytes. One MB is 1,000,000 bytes. |
| Pasted requirements | Common English phrases, file sizes and pixel dimensions. Review the detected values. For a size range, only the upper limit is applied. |

PocketPress measures the finished file before enabling download. It adjusts JPEG quality and, when allowed, the resolution. If exact dimensions cannot fit, it asks you to adjust the settings. Very small limits can reduce legibility. Review small text before submitting a document.

## Privacy

Images are processed using the browser’s Canvas and Blob APIs. The app contains no analytics, third-party scripts or upload endpoint. The **Share** button shares the tool link only. Clear the photos or close the tab to discard the working session. Downloads remain on your device.

## Development

The project has no runtime or build dependencies beyond a browser and, for development, Node.js 20 or newer.

```sh
node build.mjs
node --test
```

Edit the files in `src/`, then rebuild and commit `index.html` alongside your changes. The build embeds the styles, JavaScript and sample illustration into that one file. Tests check common upload rules, byte budgets, PDF offsets, geometry and whether the generated file is current.

To host a copy on GitHub Pages, publish from the root of the default branch. There is no server to configure.

When reporting an issue, include your browser, the settings you tried and the error message. Use the built-in sample in place of personal documents.
