# Ctrl-held Base64 selection decoder with tooltip (MV3)

A Manifest V3 extension that watches text selections on every page and, while Ctrl is held, decodes the selected Base64 and shows a tooltip beside the selection. A URL result renders a clickable link plus three actions (open in new tab, copy, open + copy); plain text renders the decoded string plus a single copy button; anything that fails validation shows a pt-BR "not valid Base64" message. Decoding goes through `atob → Uint8Array → TextDecoder('utf-8', {fatal:true})` so multibyte text comes out correct and invalid UTF-8 is rejected for free. Tab opening is routed through the service worker via `chrome.runtime.sendMessage` to dodge popup-blocker heuristics, and the worker re-validates the URL before `chrome.tabs.create`. All vanilla JS, no build step; icons are committed PNGs.

Watch for: the charset regex accepts a mixed standard+URL-safe alphabet in one token (possible, cosmetic — no real decoder emits this, harmless); the service worker returns `false` for non-`OPEN_TAB` messages which is correct MV3 practice (confirmed, not a concern); no automated UI test exists so tooltip rendering/positioning is verified only by the documented manual smoke test (confirmed, inherent to a no-build extension).

**Verdict**: APPROVED

## High-level view

The whole feature lives in one content script: Ctrl state is tracked through capturing `keydown`/`keyup` on `Control`, selection through a ~120ms-debounced `selectionchange`, and `showIfReady()` only renders when both Ctrl is held and a non-empty selection with a non-zero rect exists. Release of Ctrl, window blur, empty selection, and scroll-away all tear the tooltip down, so there is no lingering-UI failure mode.

Decoding is layered defensively: trim, length floor, charset regex (standard + URL-safe), normalize URL-safe to standard, pad to a multiple of 4 (rejecting the impossible `mod === 1`), `atob`, strict UTF-8 decode, then a control-character ratio check. Every branch is wrapped so a bad selection returns a sentinel instead of throwing. The spot-check confirmed sensible outcomes across padded, unpadded, whitespace-wrapped, and non-text inputs with no exceptions.

The trust boundary is handled correctly: the content script sends only `{type:'OPEN_TAB', url}`, and the service worker independently re-parses the URL and enforces http/https before creating a tab, rather than trusting the sender. Permissions are minimal (`clipboardWrite`, `tabs`) with no host permissions, matching the behavior actually used.

Known gap is coverage, not correctness: the decode algorithm is exercised by a standalone Node replica, but the DOM-dependent behavior (tooltip appearance, positioning, button actions, clipboard) is only covered by a manual procedure because no browser runs in this environment. That is the standard ceiling for an unpacked MV3 extension and is documented.

<details>
<summary>Issues (3)</summary>

1. **Silent no-op on form-field selections** — `getSelectionInfo()` returns null when the selection rect collapses to zero size, which skips Base64 selected inside some `<input>`/`<textarea>` contexts; fails closed (no tooltip) but may surface as "it doesn't work in text boxes." Confirm whether that's acceptable or whether a fallback anchor is wanted. (confirmed)
2. **Mixed-alphabet acceptance** — the charset regex `^[A-Za-z0-9+/\-_]+={0,2}$` accepts a single token containing both standard (`+/`) and URL-safe (`-_`) characters, which no real encoder produces; harmless permissiveness, optional to tighten into two alternatives if strictness is desired. (possible)
3. **No automated UI coverage** — tooltip rendering, positioning, button actions, and clipboard paths have no automated test; rely on the documented manual smoke test. Inherent to a no-build MV3 extension, not a defect. (confirmed)

</details>

<details>
<summary>Details</summary>

### Ctrl + selection trigger and teardown

A `ctrlHeld` guard means a key-repeat storm of `keydown` on `Control` only renders on the first transition into "held" rather than on every repeat event, and `selectionchange` is debounced at 120ms against the rapid-fire it produces during a drag-select. Teardown is covered from every direction — `keyup`, `window blur` (so lost focus can't leave a stale "Ctrl is held" belief), empty/collapsed selection, and a scroll that no longer has a valid selection — so no path leaves a tooltip orphaned on the page.

`getSelectionInfo()` returns null when the selection rect is zero-width-and-height, which quietly skips selections inside some `<input>`/`<textarea>` contexts where the range rect collapses. This fails closed (no tooltip) rather than positioning one at `(0,0)`, so it's a sensible guard, but it does mean Base64 selected inside a form field may silently show nothing — worth knowing if a user reports "it doesn't work in text boxes."

### Layered Base64 validation

The strict `TextDecoder('utf-8', {fatal:true})` doubles as a garbage filter: byte sequences that aren't valid UTF-8 throw and are caught, so random Base64-shaped noise that decodes to invalid UTF-8 is rejected instead of shown, and the control-character ratio check (≥15% non-tab/newline/CR) screens the rest. The spot-check confirmed outcomes end to end with no input throwing: `aGVsbG8=`→`hello`, `YQ==`→`a`, whitespace-wrapped `aHR0cHM6Ly9hLmNvbQ`→`https://a.com` (URL mode), `test`→rejected (control-heavy bytes), `//////`→rejected, `data:text/plain;base64,QQ==`→rejected on charset.

The charset regex accepts a mixed alphabet — a token like `a+b-c` containing both `+/` and `-_` passes even though no encoder emits a mixed string. It never causes a crash (normalization maps both into the standard alphabet before `atob`); tightening it into two alternatives (`[A-Za-z0-9+/]+` OR `[A-Za-z0-9\-_]+`) is optional.

### URL detection and the trust boundary

URL detection restricts to `http:`/`https:` via the `URL` constructor, so `mailto:`, `data:`, and other schemes fall through to plain-text mode rather than offering an "open in new tab" for an unexpected scheme. The service worker is the security-relevant half and does not trust the sender's URL: it re-parses with `new URL()` and re-enforces http/https before `chrome.tabs.create`, so a compromised or spoofed content-script message still can't open a `javascript:`/`file:` tab. "Open + copy" runs the copy locally regardless of the worker's reply, so a slow or failed tab-open never blocks the clipboard action.

### Test coverage

Covered: the decode/validate algorithm via `tools/decode-check.js`, a standalone Node replica that mirrors the content-script logic and whose recorded output matches expected results for URL, multibyte, plain-text, and rejected inputs; plus manifest JSON parse, file-existence cross-check, PNG signatures, and `node --check` syntax on both scripts.

Not tested (automated): tooltip appearance/positioning, the Ctrl-held gating in a live DOM, the three button actions, `chrome.tabs.create` round-trip, and the clipboard paths — these are DOM/browser-dependent and are left to the documented manual smoke test in the README because no browser is available in this environment. This is the standard verification ceiling for an unpacked MV3 extension, not a shortfall of this change.

</details>

<details>
<summary>File map</summary>

- `manifest.json` — MV3 manifest; content script on `<all_urls>`, service worker, `clipboardWrite`+`tabs`, three icons.
- `src/content.js` — Ctrl+selection detection, layered Base64 decode/validate, URL vs text vs error tooltip, clipboard, open-tab messaging.
- `src/background.js` — service worker; re-validates URL and opens it via `chrome.tabs.create`.
- `src/tooltip.css` — isolated `.b64d-` tooltip styles with `all:initial`/`all:unset` resets and max z-index.
- `icons/icon16.png`, `icon48.png`, `icon128.png` — committed placeholder PNGs.
- `tools/decode-check.js` — standalone Node replica of the decode algorithm (verification).
- `tools/generate-icons.js` — regenerates the icon PNGs.
- `README.md` / `VERIFICATION.md` — pt-BR usage docs and recorded verification evidence.

</details>
