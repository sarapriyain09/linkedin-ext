# LinkedIn Personal CRM Extension

This is a Chrome Extension (Manifest V3) skeleton that captures visible LinkedIn profile data on demand and stores it locally as a lightweight personal CRM. It is intentionally manual-by-design: nothing runs until you click the capture button.

## Features included in the skeleton
- Popup UI with capture, edit, save, tagging, status, notes, and CSV export
- Storage in `chrome.storage.local`
- Content script that scrapes only visible DOM nodes once you trigger it
- Context-menu shortcut (`Save to Personal CRM`) that mirrors the popup capture button
- Clear disclaimer block so the intent is explicit

## Getting started
1. Install dependencies and build the TypeScript sources:
   ```bash
   cd chrome-extension
   npm install
   npm run build
   ```
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the generated `dist` folder.
3. Open any LinkedIn profile manually, click the extension action, and press **Capture profile**.

## Project layout
```
chrome-extension/
├── public/          # Static assets copied as-is
│   ├── manifest.json
│   ├── popup.html
│   └── styles.css
├── src/             # TypeScript sources
│   ├── background.ts
│   ├── contentScript.ts
│   └── popup.ts
├── package.json
└── tsconfig.json
```

## Next steps
- Replace the placeholder icon paths in `manifest.json` with your own assets
- Wire up an API client if/when you add a backend
- Swap the CSV exporter for a richer exporter (Notion, Airtable, etc.) if needed
- Layer on authentication and syncing logic once you introduce a server
