import { MaterialService } from "@rbxts/services";

export const MATERIAL_VARIANT_PREVIEW_ATTRIBUTE = "MaterialPickerColorMap";

export type MaterialSelection = {
	readonly baseMaterial: Enum.Material;
	readonly variantName?: string;
};

export type MaterialVariantResolution =
	| { readonly success: true; readonly variant: MaterialVariant | undefined }
	| { readonly success: false; readonly message: string };

export function resolveMaterialVariant(selection: MaterialSelection): MaterialVariantResolution {
	if (selection.variantName === undefined) {
		return { success: true, variant: undefined };
	}

	const variant = MaterialService.FindFirstChild(selection.variantName);
	if (!variant) {
		return {
			success: false,
			message: `Material variant '${selection.variantName}' is missing from MaterialService`,
		};
	}
	if (!variant.IsA("MaterialVariant")) {
		return {
			success: false,
			message: `MaterialService child '${selection.variantName}' is not a MaterialVariant`,
		};
	}
	if (variant.BaseMaterial !== selection.baseMaterial) {
		return {
			success: false,
			message: `Material variant '${selection.variantName}' does not use base material '${selection.baseMaterial.Name}'`,
		};
	}

	return { success: true, variant };
}

export function materialSelectionFromPart(part: BasePart): MaterialSelection {
	return part.MaterialVariant === ""
		? { baseMaterial: part.Material }
		: { baseMaterial: part.Material, variantName: part.MaterialVariant };
}
