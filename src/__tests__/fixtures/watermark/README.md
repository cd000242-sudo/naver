# Watermark calibration fixtures

The three clean JPEGs are the existing image corpus. The nine synthetic press
overlays remain defined as SVG in `../../helpers/watermarkVariants.ts`.

`overlay-<variant>-<width>x<height>.png` pins the transparent raster of each SVG
at the two corpus resolutions (800×600 and 800×800). Rendering `<text>` at test
time used the host's installed fonts: the original stack starts with Windows'
Malgun Gothic. Linux substituted Korean glyphs and the bottom caption on
`clean-base-3` stopped meeting the unchanged detector threshold.

The recorded PNGs preserve the Windows calibration pixels without requiring a
font download or substituting glyphs on CI. They are generated test artwork,
not copies of font binaries. `overlay-manifest.json` records SHA256 for both the
PNG and source SVG; tests check those hashes, dimensions and alpha channels.
No detection threshold or existing detection assertion was changed.

To intentionally regenerate on the reviewed Windows host with Malgun Gothic:

```powershell
npx tsx src/__tests__/helpers/generateWatermarkOverlays.ts
```

The generator compares the old SVG composite against the PNG composite for
all 27 base/overlay combinations and refuses a changed JPEG. At initial capture
all 27 were byte-identical. Review regenerated artwork and rerun the watermark
and strict collection integration suites before committing it.

Unknown sizes and variants fail explicitly. All current callers use the three
fixed corpus images; introducing a new size requires adding its calibration
fixture deliberately instead of silently invoking host-dependent font fallback.
