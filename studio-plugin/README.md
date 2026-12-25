# MaterialVariant preview sync plugin

This plugin is separate from the game project and is not included by `default.project.json`. It only runs in Studio when its toolbar button is clicked.

From the repository root, build the plugin model:

```powershell
rojo build .\studio-plugin\material-variant-previews.project.json -o "$env:TEMP\MaterialVariantPreviewSync.rbxm"
```

In Studio, install the generated model through **Plugins → Manage Plugins → Install from File**. Open the game place in Studio, then click **Material Previews → RefreshMaterialPreviews**. The plugin copies each direct `MaterialVariant` child’s `ColorMap` content ID into its `MaterialPickerColorMap` attribute. Save the place afterward. Run the refresh again after adding variants or changing their ColorMaps.

The plugin does not alter a variant’s maps, base material, or any block. The Paint picker reads the optional attribute and falls back to the existing base-material preview when it is missing. Roblox restricts direct ColorMap access to plugin scripts, so this Studio-side copy avoids protected-property access in game scripts.
