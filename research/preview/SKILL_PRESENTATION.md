# Loveless passive presentation

## Reproduction and evidence

The Loveless passive exports are unframed glyphs. Drawing one directly fills
the entire cell with a white icon. The drawing path now multiplies the
existing backing and glyph by separate colors and centers the glyph at
70% of the backing size. The rank follows the tree color. Unknown trees,
missing backing art and other DLC keep the previous rendering path.

Steam build 26007962, local CSS evidence under uiresources

- _shared/css/oakgame.css lines 1183–1216 supplies the two RGB matrices.
  SHA256 69fa111da8bb3e6d07532359fa7b18788289e94e4b6c2f642f559fb97e0b4ad3
- item_card/css/item_card.css lines 1875–1882, 2037–2044 and 2295
  specify 3.5 rem inside 5 rem and the backing texture.
  SHA256 00ad72dce1288d3bc83d765f143f9724b82d4b372ec89dcde39355e0c5710b59

Across 21 archived standalone cards, all 1,002 illustrated Loveless
passives agreed with the graph color. Eight disagreed with the filename.
The count includes repeated grants. This checks color selection only.

## Missing description

The tooltip lookup previously discarded definitions without headers.
For an icon-bearing child with its own header and no type or body, follow
two explicit parent references through typed skill definitions. Preserve
authored blanks and abstain on duplicated definitions or conflicting
types. Rebuild the PHP skill database to pick up the compiler change.

One of 770 local skill rows changed. The description matched a fresh
standalone game widget. The chain in Nexus-Data-uitooltipdata0.json runs
from record 0 entry 61 through record 0 entry 0 to record 4 entry 0.
Local file SHA256 619faa5156504cee4f4278494cc15c4f28ff75e9dcfca642cc4b772b14ebfffd.
Those locations document the observation and are never lookup keys.

## Checks

Run `node research/preview/skill-presentation-test.cjs` and
`php research/preview/skill-badge-test.php` with PHP GD enabled.
Both use synthetic inputs. The first also checks that the runtime ships
PositionPreview.php, required by CardTiles.php for heavy ordnance.

Local before/after renders covered two Loveless cards and two other class
mods in native and extended modes. Controls stayed byte-identical in
PHP and pixel-identical in Canvas. The two Loveless cards drew 82 and
83 layered icons per mode in Canvas. Local seven-category qualification
passed after restoring the missing runtime file. Local game export and
art hashes differ from the pinned collection. Requalify on the original
inputs before deployment. No production API or exact pixel parity claim.
