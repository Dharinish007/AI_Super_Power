---
name: chrome-test
description: Live Chrome extension testing from the user's point of view using Chrome DevTools MCP. Activates when the user says "Test the extension", invokes /chrome-test, or asks to visually test and inspect Console, Network, Service Worker, UI, messaging, and storage in Chrome.
---

# Chrome Extension Testing Mode (`chrome-test`)

Use this skill whenever the user says **"Test the extension"** or asks for live browser/visual testing of the Chrome extension.

## Core Rules

1. **Read-only by default:** Do **not** modify any code unless the user explicitly asks you to fix a bug.
2. **Never assume a test passed:** Verify every behavior directly in the browser and report only observed results.
3. **Fail loudly if tools are missing:** If Chrome DevTools MCP (or browser target/extension access) is unavailable, state exactly what is missing and stop.

## Testing Workflow (User Point of View)

1. **Attach / Open in Chrome (Chrome DevTools MCP)**
   - List open pages/targets or open the target site (`chatgpt.com`, `claude.ai`, `gemini.google.com`, or local test page).
   - Confirm the unpacked extension is loaded and active.

2. **Inspect Runtime Health**
   - **Console:** Check for errors, uncaught exceptions, and warnings in the page context, content script, and side panel.
   - **Network:** Inspect failed requests, blocked calls, or unexpected status codes.
   - **Service Worker:** Inspect `background/service-worker.js` logs and verify it wakes/handles events without errors.

3. **Test User-Facing Flows**
   - **Page UI / Pills:** Verify the Context and Capsule pills render, respond to clicks/drags, and toggle cleanly (`Alt+T`).
   - **Side Panel:** Open the side panel via toolbar action, test tabs (Context, Capsules, Skills, Settings), Refresh, and Copy diagnostics.
   - **Content Scripts & Messaging:** Verify page-to-content-script and content-script-to-side-panel (`panel` port) updates work during navigation and streaming.
   - **Storage:** Verify settings/capsules persist in `chrome.storage.local` without quota or serialization errors.

4. **Reproduce & Diagnose Bugs**
   - Reproduce any failure with exact user steps.
   - Trace the root cause across `MAIN` world, `ISOLATED` content script, `Side Panel`, and `Service Worker`.

## Report Format

For every run, report:
- **Environment & Targets Checked:** Page URL(s), Side Panel, Service Worker.
- **Observed Results:** What passed and what failed (with exact console/network messages).
- **Bugs Found** (if any):
  - **File path(s)**
  - **Error details**
  - **Root cause**
  - **Recommended fix**
- **Next Step:** Ask if the user wants you to apply the fix(es).
