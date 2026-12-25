local ChangeHistoryService = game:GetService("ChangeHistoryService")
local MaterialService = game:GetService("MaterialService")

local PREVIEW_ATTRIBUTE = "MaterialPickerColorMap"

local toolbar = plugin:CreateToolbar("Material Previews")
local refreshButton = toolbar:CreateButton(
	"RefreshMaterialPreviews",
	"Copy MaterialVariant ColorMap IDs to Paint picker preview attributes",
	""
)
refreshButton.ClickableWhenViewportHidden = true

refreshButton.Click:Connect(function()
	ChangeHistoryService:SetWaypoint("Before Material Preview Refresh")

	local scanned = 0
	local updated = 0
	local withoutColorMap = 0

	for _, child in ipairs(MaterialService:GetChildren()) do
		if not child:IsA("MaterialVariant") then
			continue
		end

		scanned += 1
		local colorMap = child.ColorMap
		local currentPreview = child:GetAttribute(PREVIEW_ATTRIBUTE)

		if colorMap ~= nil and colorMap ~= "" then
			if currentPreview ~= colorMap then
				child:SetAttribute(PREVIEW_ATTRIBUTE, colorMap)
				updated += 1
			end
		else
			withoutColorMap += 1
			if currentPreview ~= nil then
				child:SetAttribute(PREVIEW_ATTRIBUTE, nil)
				updated += 1
			end
		end
	end

	ChangeHistoryService:SetWaypoint("After Material Preview Refresh")
	print(
		string.format(
			"Material preview refresh complete: %d variants scanned, %d attributes updated, %d without a ColorMap.",
			scanned,
			updated,
			withoutColorMap
		)
	)
end)
