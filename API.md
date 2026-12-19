# Developer API

Work in the assembled runtime. Keep Node alive for repeated calls. JS reads the staged exports once through module initialization and caches. PHP opens its own read-only SQLite snapshot. Both work offline.

## Node and Electron

    const cards = require('./local.cjs')
    const serials = require('../seven.json')
    const first = cards.evaluate(serials[0])
    console.log(first.identity, first.level, first.properties)
    const results = cards.batch(serials)
    const wire = cards.parse(cards.encode('28, 0, "EchoLogDef", "demo"|'))
    console.log(wire.serial, wire.hex, wire.tokens)

Batch is synchronous and throws on the first invalid input. For independent failures pipe UTF-8 text with one serial per line to node local.cjs and parse each JSON output line. No image is rendered. For HTTP, start node server.cjs and POST the raw serial as text/plain to /decode on the printed port. Read JSON on success, handle 400 and 413. CARD_BODY_LIMIT can lower the default 16,384 character ceiling. Keep diagnostics local.

In an Electron main process with a compatible Node version, bind an explicit channel and restrict the sender to the trusted application window. Use context isolation and a small preload bridge.

    const {ipcMain} = require('electron')
    const api = require('./local.cjs')
    ipcMain.handle('card:evaluate', (event, input) => {
      if (event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame ||
          typeof input !== 'string' || input.length > 16384) throw Error('Invalid request')
      return api.evaluate(input)
    })

For a Discord bot use a bounded local worker queue, evaluate only validated strings, request images for final selections and avoid logging submissions. For inverse generation let your own constraint solver propose ordered, scoped candidates for target attributes. Evaluate locally, compare per field, refine, encode the chosen candidate and optionally render. Penalize missing or estimated properties explicitly. No solver or image recognition is included.

## PHP

    require 'Bl4ItemCards/private/Investigations.php';
    require_once 'Bl4ItemCards/private/GdCard.php';
    $item = Investigations::evaluate($serial);
    $png = (new GdCard())->render($item, 1, 'mattmab', 'native', null);

For independent operation retain Bl4ItemCards and router.php in their generated relative positions. Start the loopback command in README. Send POST with Content-Type application/json and a string serial in the object. Use exact media type for JSON. The PHP preview uses the same local API.

| Route | Response |
|---|---|
| /api.php?format=json or /preview.php | Structured model. No image selection required |
| /api.php?format=png or /api.php | PNG bytes, scale 1 or 2 for 850 or 1700 px |
| /api.php?format=base64 | JSON with mime, scale and base64 containing the same PNG |
| /api.php?format=webp | Lossless VP8L, width 850 by default or 546, scale 1 |

Image options accept presentation extended (default) or native, watermark mattmab (default), amw, tacklebox, gzo or funk. Both browser previews default to MATTMAB. Set `watermark` to `funk` to request the same signature for PNG, Base64 PNG and WebP. The option does not change the dimensions or the calculation. Case insensitive, no whitespace trimming. Use integer dimensions. JSON ignores image choices. Native follows category visibility and limits. Extended includes additional context. Preserve the model's presentation object unchanged.

    import json, urllib.request
    from pathlib import Path
    serial = json.loads(Path('../seven.json').read_bytes())[0]
    def call(fmt, **options):
        req = urllib.request.Request('http://127.0.0.1:8787/api.php?format='+fmt,
            json.dumps(dict(serial=serial, **options)).encode(),
            {'Content-Type':'application/json'})
        with urllib.request.urlopen(req, timeout=30) as response:
            return response.read()
    print(json.loads(call('json'))['identity'])
    Path('preview.webp').write_bytes(call('webp', width=546, presentation='native'))

Check identity, level, parts, properties, tiles and presentation independently. Use display for formatted text. Inspect resolution, estimate, status and available reasons before consuming numeric values. Estimated properties can retain unresolved status and a null exact value. Preserve ≈, unknowns and dashes. Resolved means supported by the evaluator. Legality, native agreement, visibility and activation are separate questions.

Image requests can return 400 invalid options, 405 method, 415 media type, 413 size or render bounds, 422 unsupported serial or 500 rendering failure. Structured requests return 400 for method/media and 422 for invalid inputs including oversized bodies. Read error when present. Shared limits can return 429 with Retry-After or 503. Enforce 32,768 body bytes, 16,384 serial bytes and 4,096 Base85 characters for PHP. Rendering caps are 6,000 logical rows and 14 million output pixels. Use structured data for larger items.

X-Card-Cache reports HIT or MISS. The private png-cache keys incorporate implementation and resource version, layout, item version, decoded serial, normalized options and WebP width. Base64 shares PNG. Budget disk and purge stale caches offline. Investigation recording is off unless CARD_RECORD_UNRESOLVED=1. This stores private input locally. CARD_PER_MINUTE defaults off. A positive value enables per-address buckets and CARD_GLOBAL_MINUTE (default 300). Keep private writable storage outside public routing. For network exposure use a real web server, allowlist routes, deny private paths, set timeouts, TLS, request and concurrency limits and review privacy. Never serve the checkout or use PHP's development server publicly.

## GN1 release · Grenade names

The PHP and JavaScript evaluators now rank eligible grenade prefixes in source order and fill a selected slot from the tail before the next selection. Repeated prefixes can appear. This applies only to standard grenade headers with one eligible title and two to five prefix slots. Unsupported cases keep the previous naming path. Existing estimate flags still apply. No request fields, response formats or weapon calculations changed. Research credit goes to FunkYouSHiFT.

## FR1 cyclic fire rate

For a restricted set of mixed magazine pairs on Soul Survivor and Asher's Rise, the resolved Fire rate property reports primary cyclic cadence. The image uses the same value rounded to one decimal place. DPS retains its separate comparison calculation and can disagree with a calculation using the displayed rate. Reload, capacity, projectile count and damage retain their previous rules. Repeated source groups and burst modes use the existing fallback. No request or response schema changes.

## B1 release notes

B1 retains GN1 naming and FR1 cyclic fire rate. Two narrowly matched
compositions use ordered magazine modifiers when part identities are clear.

* The supported Raiden burst combination updates damage, rate, reload
  and cycle DPS. Charge time enters the cycle once.
* The supported mixed TK's Wave combination updates five-projectile damage
  and fire rate only. The damage estimate marker stays visible. DPS keeps
  its previous estimate and can understate output.

Other magazine orders and counts retain the existing fallback unless they
match a supported pattern. B1 changes no request parameters or response
schemas. Refresh cached images when upgrading. Run `node b1-test.cjs`
in the prepared runtime to check both matches and adjacent exclusions.

## CC3 release notes

CC3 extends B1 for specific ordered magazine combinations. Raiden burst
combinations can carry a duplicate of either supported group. The mixed
five-projectile TK's Wave pattern accepts additional paired and repeated
orders for damage and cyclic rate. Other orders retain their fallbacks.

For the original eligible repeated pattern, estimated DPS can now include
a small positive reload duration even when the tile displays 0.0s. The
estimate marker remains. Shorter combinations and high values can still
understate DPS. No changes to the API contract, artwork or naming rules.
Run node b1-test.cjs to check B1 and CC3 in a prepared runtime.

## D1 release notes

D1 retains CC3 and updates estimated DPS for two restricted five-projectile combinations. High-capacity repeats can display an abbreviated estimate through level 70. Read the DPS property's full field for the grouped estimate. Shorter eligible 50-round combinations use the final reload override in the firing cycle. Both paths retain the estimate marker and resolution. Neither confirms gameplay DPS. Other magazine selections and fallback rules are unchanged.

The request parameters, response envelopes and branding options are unchanged. Consumers should keep the confidence state when displaying estimates.

## S6 weapon naming

For Vladof assault rifles at a displayed magazine ratio of 1.20, naming uses the available capacity before rounding. The displayed round count stays unchanged. For Vladof, Tediore and Torgue assault rifles near the 1.15 fire-rate threshold, the evaluator compares the single-precision ratio with the decimal threshold. When the strategy rules out all stat prefixes, an eligible single title can appear alone. Existing licensing, disabled-prefix and uncertainty checks still apply.

These changes affect names only. Clients can continue using the existing request and response fields. Preserve estimated names and their status. A matching name alone cannot establish the original parts or serial.
