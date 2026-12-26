import { Players, RunService, Workspace } from "@rbxts/services";
import { BlockSelectionControl } from "client/gui/buildmode/BlockSelection";
import { MaterialColorEditControl } from "client/gui/buildmode/MaterialColorEditControl";
import { ToggleControl } from "client/gui/controls/ToggleControl";
import { LogControl } from "client/gui/static/LogControl";
import { BlockEditor } from "client/tools/additional/BlockEditor";
import { PolygonGeometry } from "client/tools/additional/PolygonGeometry";
import { ToolBase } from "client/tools/ToolBase";
import { Control } from "engine/client/gui/Control";
import { Interface } from "engine/client/gui/Interface";
import { InputController } from "engine/client/InputController";
import { Component } from "engine/shared/component/Component";
import { ComponentChild } from "engine/shared/component/ComponentChild";
import { ObservableValue } from "engine/shared/event/ObservableValue";
import { BlockManager } from "shared/building/BlockManager";
import { BuildingManager } from "shared/building/BuildingManager";
import { SharedBuilding } from "shared/building/SharedBuilding";
import { Colors } from "shared/Colors";
import type { BlockSelectionControlDefinition } from "client/gui/buildmode/BlockSelection";
import type { ToggleControlDefinition } from "client/gui/controls/ToggleControl";
import type { MainScreenLayout } from "client/gui/MainScreenLayout";
import type { BuildingMode } from "client/modes/build/BuildingMode";
import type { ClientBuilding } from "client/modes/build/ClientBuilding";
import type { PlayerDataStorage } from "client/PlayerDataStorage";
import type { Theme } from "client/Theme";
import type { PolygonGeometryPoint, PolygonPlacement } from "client/tools/additional/PolygonGeometry";
import type { MaterialSelection } from "shared/building/MaterialSelection";

type PolygonMode = "triangle" | "line" | "shape";
type PointAlignment = "top" | "center" | "bottom";

const defaultColor: Color4 = { color: Color3.fromRGB(255, 255, 255), alpha: 1 };
const defaultMaterial: MaterialSelection = { baseMaterial: Enum.Material.Plastic, variantName: undefined };
const pointLimitMessage = `A shape can contain at most ${PolygonGeometry.maximumPoints} points.`;

const createSphere = (name: string, parent: Model) => {
	const sphere = new Instance("Part");
	sphere.Name = name;
	sphere.Shape = Enum.PartType.Ball;
	sphere.Anchored = true;
	sphere.CanCollide = false;
	sphere.CanQuery = false;
	sphere.CanTouch = false;
	sphere.Material = Enum.Material.Neon;
	sphere.Color = Color3.fromRGB(255, 255, 255);
	sphere.Transparency = 0.35;
	sphere.Parent = parent;
	return sphere;
};

class PolygonToolScene extends Component {
	constructor(tool: PolygonTool, mainScreen: MainScreenLayout, blockList: BlockList, di: DIContainer, theme: Theme) {
		super();

		const inventoryTemplate = Interface.getInterface<{
			readonly Main: {
				readonly Left: {
					readonly Inventory: BlockSelectionControlDefinition;
				};
			};
		}>().Main.Left.Inventory;
		const inventory = inventoryTemplate.Clone();
		inventory.Name = "PolygonInventory";
		inventory.Visible = false;
		inventory.Parent = inventoryTemplate.Parent;
		this.onEnable(() => (inventory.Visible = true));
		this.onDisable(() => (inventory.Visible = false));
		this.onDestroy(() => inventory.Destroy());

		const blockSelector = this.parent(
			di.resolveForeignClass(BlockSelectionControl, [
				inventory,
				(block) => tool.geometryMode.get() !== "triangle" || block.id === "wedge1x1",
			]),
		);

		const applyModeFilter = (mode: PolygonMode) => {
			blockSelector.setBlockFilter((block) => mode !== "triangle" || block.id === "wedge1x1");
			if (mode === "triangle") {
				const wedge = blockList.blocks["wedge1x1"];
				tool.selectedBlock.set(wedge);
				blockSelector.selectedBlock.set(wedge);
			} else if (mode === "shape" && tool.selectedBlock.get()?.id === "wedge1x1") {
				const defaultBlock = blockList.blocks["block"];
				tool.selectedBlock.set(defaultBlock);
				blockSelector.selectedBlock.set(defaultBlock);
			}
		};

		blockSelector.selectedBlock.set(tool.selectedBlock.get());
		this.event.subscribeObservable(blockSelector.selectedBlock, (block) => tool.selectedBlock.set(block));
		this.event.subscribeObservable(
			tool.selectedBlock,
			(block) => {
				if (blockSelector.selectedBlock.get() !== block) blockSelector.selectedBlock.set(block);
			},
			true,
		);
		this.event.subscribeObservable(tool.geometryMode, applyModeFilter);
		applyModeFilter(tool.geometryMode.get());

		const materialLayer = this.parentGui(mainScreen.bottom.push());
		const materialColor = materialLayer.parent(MaterialColorEditControl.autoCreate(true, true));
		materialColor.autoSubscribeMaterialSelection(tool.selectedMaterial, tool.selectedColor);

		const modeLayer = this.parentGui(mainScreen.bottom.push());
		const modeButtons = [
			["TRIANGLE", "triangle"],
			["LINE", "line"],
			["SHAPE", "shape"],
		] as const;
		for (const [text, mode] of modeButtons) {
			const button = modeLayer.addButton(text);
			button.addButtonAction(() => tool.geometryMode.set(mode));
			this.event.subscribeObservable(
				tool.geometryMode,
				(current) => button.themeButton(theme, current === mode ? "buttonActive" : "buttonNormal"),
				true,
			);
		}

		const toggleTemplate = Interface.getInterface<{
			readonly Tools: {
				readonly Shared: {
					readonly Bottom: {
						readonly Toggle: GuiObject & {
							readonly Data: GuiObject & { readonly TitleLabel: TextLabel };
							readonly Toggle: ToggleControlDefinition;
						};
					};
				};
			};
		}>().Tools.Shared.Bottom.Toggle;
		const optionRows = [
			[
				["GAP-FILL", tool.gapFill],
				["FLIP NORMAL", tool.flipNormal],
			],
			[
				["PRECISION", tool.precisionMode],
				["SNAP TO FACE", tool.snapToFace],
			],
		] as const;
		for (const row of optionRows) {
			const optionsLayer = this.parentGui(mainScreen.top.push());
			for (const [text, value] of row) {
				const gui = toggleTemplate.Clone();
				gui.Data.TitleLabel.Text = text;
				gui.Data.TitleLabel.Position = new UDim2(0, 5, 0.5, 0);
				gui.Data.TitleLabel.Size = new UDim2(1, -60, 0, 30);
				gui.Data.TitleLabel.TextXAlignment = Enum.TextXAlignment.Left;
				gui.Size = UDim2.fromOffset(170, 40);
				gui.Visible = true;

				const control = new Control(gui);
				const toggle = control.parent(new ToggleControl(gui.Toggle));
				value.connect(toggle.value);
				optionsLayer.parentGui(control);
			}
		}

		const alignmentLayer = this.parentGui(mainScreen.bottom.push());
		for (const alignment of ["top", "center", "bottom"] as const) {
			const button = alignmentLayer.addButton(`ALIGN ${alignment}`);
			button.addButtonAction(() => tool.alignment.set(alignment));
			this.event.subscribeObservable(
				tool.alignment,
				(current) => button.themeButton(theme, current === alignment ? "buttonActive" : "buttonNormal"),
				true,
			);
		}

		this.parentGui(mainScreen.right.push("UNDO POINT")).addButtonAction(() => tool.undoPoint());
		this.parentGui(mainScreen.right.push("CANCEL")).addButtonAction(() => tool.cancelPending());
		this.parentGui(mainScreen.right.push("CONFIRM")).addButtonAction(() => tool.confirmShape());
	}
}

@injectable
export class PolygonTool extends ToolBase {
	readonly geometryMode = new ObservableValue<PolygonMode>("triangle");
	readonly alignment = new ObservableValue<PointAlignment>("center");
	readonly gapFill = new ObservableValue(false);
	readonly flipNormal = new ObservableValue(false);
	readonly precisionMode = new ObservableValue(false);
	readonly snapToFace = new ObservableValue(false);
	readonly selectedBlock: ObservableValue<Block | undefined>;
	readonly selectedMaterial = new ObservableValue<MaterialSelection>(defaultMaterial);
	readonly selectedColor = new ObservableValue<Color4>(defaultColor);
	private readonly points = new ObservableValue<readonly PolygonGeometryPoint[]>([]);
	private readonly previewParent = new Instance("Model");
	private readonly cursorSphere: Part;
	private readonly previewModels: { readonly model: BlockModel; blockId: string }[] = [];
	private readonly pointSpheres: Part[] = [];
	private readonly pointEditor = this.parent(new ComponentChild<BlockEditor>(true));
	private precisionMarkers: readonly BlockModel[] = [];
	private precisionOriginalPoints: readonly PolygonGeometryPoint[] = [];
	private precisionPointIndex = 0;
	private precisionAutoConfirm = false;
	private lastPreviewUpdate = 0;

	constructor(
		@inject readonly mode: BuildingMode,
		@inject private readonly blockList: BlockList,
		@inject private readonly building: ClientBuilding,
		@inject private readonly playerData: PlayerDataStorage,
		@inject mainScreen: MainScreenLayout,
		@inject theme: Theme,
		@inject private readonly di: DIContainer,
	) {
		super(mode);

		this.selectedBlock = new ObservableValue(blockList.blocks["wedge1x1"]);
		this.previewParent.Name = "PolygonToolPreview";
		this.previewParent.Parent = Workspace;
		this.cursorSphere = createSphere("PolygonCursorPoint", this.previewParent);
		this.cursorSphere.Transparency = 1;
		this.onDestroy(() => this.previewParent.Destroy());

		this.parent(new PolygonToolScene(this, mainScreen, blockList, di, theme));

		this.event.subscribeObservable(this.geometryMode, () => this.cancelPending());
		this.event.subscribeObservable(this.points, () => this.updatePreview(), true);
		this.event.subscribeObservable(this.selectedBlock, () => this.updatePreview());
		this.event.subscribeObservable(this.selectedColor, () => this.updatePreview());
		this.event.subscribeObservable(this.selectedMaterial, () => this.updatePreview());
		this.event.subscribeObservable(this.mode.polygonThickness, () => this.updatePreview());
		this.event.subscribeObservable(this.gapFill, () => this.updatePreview());
		this.event.subscribeObservable(this.flipNormal, () => this.updatePreview());
		this.event.subscribeObservable(this.snapToFace, () => this.updatePreview());
		this.event.subscribeObservable(this.alignment, () => this.updatePreview());
		this.event.subscribeObservable(this.playerData.config, () => this.updatePreview());
		this.subscribeToCurrentPlot(() => this.updatePreview());
		this.event.subscribe(RunService.Heartbeat, () => {
			if (this.pointEditor.get()) {
				if (time() - this.lastPreviewUpdate < 0.05) return;
				this.lastPreviewUpdate = time();
				this.syncPrecisionPoints();
				return;
			}
			if (time() - this.lastPreviewUpdate < 0.05) return;
			this.lastPreviewUpdate = time();
			this.updatePreview();
		});
		this.event.onPrepare((inputType, eventHandler, inputHandler) => {
			if (inputType === "Desktop") {
				inputHandler.onMouse1Up(() => this.addPoint(), false);
			} else if (inputType === "Touch") {
				inputHandler.onTouchTap(() => this.addPoint(), false);
				inputHandler.onInputChanged((input) => {
					if (input.UserInputType === Enum.UserInputType.Touch) this.updatePreview();
				});
			} else {
				inputHandler.onKeyDown("ButtonX", () => this.addPoint());
			}
			eventHandler.subscribe(this.mouse.Move, () => this.updatePreview());
		});
		this.onDisable(() => {
			this.pointEditor.get()?.cancelAndFinish();
			this.cancelPending();
			this.cursorSphere.Transparency = 1;
		});
		this.event.subscribeObservable(this.precisionMode, (enabled) => {
			if (enabled && this.points.get().size() > 0 && !this.pointEditor.get()) {
				this.startPrecisionEdit(false);
			} else if (!enabled) {
				this.pointEditor.get()?.finish();
			}
		});
	}

	supportsMirror() {
		return false;
	}

	getDisplayName(): string {
		return "Polygon";
	}

	getImageID(): string {
		return "rbxassetid://97357849655539";
	}

	private getCursorSize() {
		return math.clamp(this.playerData.config.get().polygonPointSize, 0.005, 1);
	}

	private getPointerPoint(): PolygonGeometryPoint | undefined {
		const ray = this.mouse.UnitRay;
		const params = new RaycastParams();
		params.FilterType = Enum.RaycastFilterType.Exclude;
		params.FilterDescendantsInstances = [
			this.previewParent,
			...(Players.LocalPlayer.Character ? [Players.LocalPlayer.Character] : []),
		];

		const hit = Workspace.Raycast(ray.Origin, ray.Direction.mul(1000), params);
		const floor = this.targetPlot.get().instance.BuildingArea;
		const floorPoint = () => {
			const floorNormal = floor.CFrame.UpVector;
			const denominator = ray.Direction.Dot(floorNormal);
			if (math.abs(denominator) < 1e-6) return;
			const floorTop = floor.Position.add(floorNormal.mul(floor.Size.Y / 2));
			const distance = floorTop.sub(ray.Origin).Dot(floorNormal) / denominator;
			if (distance < 0 || distance > 1000) return;
			return {
				position: ray.Origin.add(ray.Direction.mul(distance)),
				normal: floorNormal,
			};
		};
		let position: Vector3;
		let normal: Vector3;
		let target: Instance | undefined;

		if (hit) {
			position = hit.Position;
			normal = hit.Normal;
			target = hit.Instance;
		} else {
			const fallback = floorPoint();
			if (!fallback) return;
			position = fallback.position;
			normal = fallback.normal;
			target = floor;
		}

		let floorLocal = floor.CFrame.PointToObjectSpace(position);
		if (math.abs(floorLocal.X) > floor.Size.X / 2 || math.abs(floorLocal.Z) > floor.Size.Z / 2) {
			const fallback = floorPoint();
			if (!fallback) return;
			floorLocal = floor.CFrame.PointToObjectSpace(fallback.position);
			floorLocal = new Vector3(
				math.clamp(floorLocal.X, -floor.Size.X / 2, floor.Size.X / 2),
				floor.Size.Y / 2,
				math.clamp(floorLocal.Z, -floor.Size.Z / 2, floor.Size.Z / 2),
			);
			position = floor.CFrame.PointToWorldSpace(floorLocal);
			normal = fallback.normal;
			target = floor;
		}

		if (this.snapToFace.get() && target?.IsA("BasePart")) {
			const localNormal = target.CFrame.VectorToObjectSpace(normal);
			const axis = localNormal.Abs();
			const faceNormal =
				axis.X >= axis.Y && axis.X >= axis.Z
					? new Vector3(math.sign(localNormal.X), 0, 0)
					: axis.Y >= axis.Z
						? new Vector3(0, math.sign(localNormal.Y), 0)
						: new Vector3(0, 0, math.sign(localNormal.Z));
			const faceOffset = faceNormal.mul(target.Size.div(2).Dot(faceNormal.Abs()));
			position = target.CFrame.PointToWorldSpace(faceOffset);
			normal = target.CFrame.VectorToWorldSpace(faceNormal);
		}

		const offset = this.getCursorSize() / 2;
		if (this.alignment.get() === "top") position = position.add(normal.mul(offset));
		else if (this.alignment.get() === "bottom") position = position.sub(normal.mul(offset));

		return { position, normal };
	}

	private getPreviewPoints(): readonly PolygonGeometryPoint[] {
		if (this.pointEditor.get()) return this.points.get();
		const points = this.points.get();
		const cursor = this.getPointerPoint();
		if (!cursor || points.size() >= PolygonGeometry.maximumPoints) return points;
		if (points.size() > 0 && cursor.position.sub(points[points.size() - 1]!.position).Magnitude < 0.001) {
			return points;
		}
		if (this.geometryMode.get() === "shape" && points.size() < 2) return points;
		if (this.geometryMode.get() !== "shape" && points.size() >= (this.geometryMode.get() === "line" ? 2 : 3)) {
			return points;
		}
		return [...points, cursor];
	}

	private updatePointSpheres(points: readonly PolygonGeometryPoint[]) {
		while (this.pointSpheres.size() < points.size()) {
			this.pointSpheres.push(createSphere(`PolygonPoint${this.pointSpheres.size() + 1}`, this.previewParent));
		}
		while (this.pointSpheres.size() > points.size()) {
			this.pointSpheres.pop()!.Destroy();
		}

		const diameter = this.getCursorSize();
		for (let i = 0; i < points.size(); i++) {
			const sphere = this.pointSpheres[i]!;
			sphere.Size = Vector3.one.mul(diameter);
			sphere.Position = points[i]!.position;
			sphere.Transparency = 0.35;
		}
	}

	private updatePreview() {
		if (!this.isEnabled()) return;
		const size = this.getCursorSize();
		this.cursorSphere.Size = Vector3.one.mul(size);

		const cursor = this.pointEditor.get() ? undefined : this.getPointerPoint();
		this.cursorSphere.Transparency = cursor ? 0.35 : 1;
		if (cursor) this.cursorSphere.Position = cursor.position;
		this.updatePointSpheres(this.points.get());

		const selectedBlock = this.selectedBlock.get();
		const candidatePoints = this.getPreviewPoints();
		const needed = this.geometryMode.get() === "line" ? 2 : 3;
		if (!selectedBlock || candidatePoints.size() < needed) {
			this.updateGhosts([], false);
			return;
		}

		const result = PolygonGeometry.create(
			this.geometryMode.get(),
			candidatePoints,
			selectedBlock,
			this.blockList.blocks["wedge1x1"],
			this.mode.polygonThickness.get(),
			this.gapFill.get(),
			this.flipNormal.get(),
		);
		if (!result.success) {
			this.updateGhosts([], false);
			return;
		}

		const plot = this.targetPlot.get();
		const canPlace = result.placements.every((placement) =>
			BuildingManager.blockCanBePlacedAt(plot, placement.block, placement.location, placement.scale),
		);
		this.updateGhosts(result.placements, canPlace);
	}

	private updateGhosts(placements: readonly PolygonPlacement[], valid: boolean) {
		while (this.previewModels.size() > placements.size()) {
			this.previewModels.pop()!.model.Destroy();
		}

		for (let i = 0; i < placements.size(); i++) {
			const placement = placements[i]!;
			let ghost = this.previewModels[i];
			if (!ghost || ghost.blockId !== placement.block.id) {
				ghost?.model.Destroy();
				const model = placement.block.model.Clone() as BlockModel;
				model.Name = `PolygonPreview_${i + 1}`;
				this.previewModels[i] = { model, blockId: placement.block.id };
				ghost = this.previewModels[i];
				for (const child of model.GetDescendants()) {
					if (!child.IsA("BasePart")) continue;
					child.Anchored = true;
					child.CanCollide = false;
					child.CanQuery = false;
					child.CanTouch = false;
				}
				model.Parent = this.previewParent;
			}

			ghost.model.PivotTo(placement.location);
			SharedBuilding.scale(ghost.model, placement.block.model, placement.scale);
			SharedBuilding.paint(
				[ghost.model],
				valid ? this.selectedColor.get() : { color: Colors.red, alpha: 1 },
				this.selectedMaterial.get(),
			);
			for (const child of ghost.model.GetDescendants()) {
				if (child.IsA("BasePart")) child.LocalTransparencyModifier = 0.45;
			}
		}
	}

	private addPoint() {
		if (this.pointEditor.get() || Interface.isCursorOnVisibleGui()) return;
		const points = this.points.get();
		if (points.size() >= PolygonGeometry.maximumPoints) {
			LogControl.instance.addLine(pointLimitMessage, Colors.red);
			return;
		}
		const point = this.getPointerPoint();
		if (!point) {
			LogControl.instance.addLine("Point must be placed on a surface inside the plot.", Colors.red);
			return;
		}

		const updatedPoints = [...points, point];
		this.points.set(updatedPoints);
		const mode = this.geometryMode.get();
		const requiredPoints = mode === "line" ? 2 : mode === "triangle" ? 3 : undefined;
		if (requiredPoints !== undefined && updatedPoints.size() === requiredPoints) {
			if (this.precisionMode.get()) this.startPrecisionEdit(true, updatedPoints.size() - 1);
			else this.commitGeometry(updatedPoints);
		} else if (this.precisionMode.get()) {
			this.startPrecisionEdit(false, updatedPoints.size() - 1);
		}
	}

	undoPoint() {
		if (this.pointEditor.get()) {
			LogControl.instance.addLine("Finish or cancel point adjustment before undoing a point.", Colors.red);
			return;
		}
		const points = this.points.get();
		if (points.size() > 0) this.points.set(points.filter((_, index) => index < points.size() - 1));
	}

	cancelPending() {
		if (this.pointEditor.get()) {
			this.pointEditor.get()!.cancelAndFinish();
		}
		this.points.set([]);
		this.updateGhosts([], false);
	}

	confirmShape() {
		if (this.geometryMode.get() !== "shape") {
			LogControl.instance.addLine(
				"Triangle and line automatically finish after their required points.",
				Colors.white,
			);
			return;
		}
		if (this.pointEditor.get()) {
			LogControl.instance.addLine("Finish or cancel point adjustment before confirming the shape.", Colors.red);
			return;
		}
		this.commitGeometry(this.points.get());
	}

	private commitGeometry(points: readonly PolygonGeometryPoint[]) {
		const fail = (message: string) => {
			LogControl.instance.addLine(message, Colors.red);
			this.cancelPending();
		};

		if (this.geometryMode.get() !== "line" && !this.blockList.blocks["wedge1x1"]) {
			fail("The Wedge 1x1 block is unavailable.");
			return;
		}

		const selectedBlock = this.selectedBlock.get();
		if (!selectedBlock) {
			fail("Select a block before placing geometry.");
			return;
		}

		const result = PolygonGeometry.create(
			this.geometryMode.get(),
			points,
			selectedBlock,
			this.blockList.blocks["wedge1x1"],
			this.mode.polygonThickness.get(),
			this.gapFill.get(),
			this.flipNormal.get(),
		);
		if (!result.success) {
			fail(
				this.geometryMode.get() === "shape"
					? "This shape is invalid, too large, or exceeds the placement limit."
					: "These points do not form valid geometry.",
			);
			return;
		}

		const plot = this.targetPlot.get();
		if (!plot.isBuildingAllowed(Players.LocalPlayer.UserId)) {
			fail("You do not have permission to build on this plot.");
			return;
		}
		if (
			!result.placements.every((placement) =>
				BuildingManager.blockCanBePlacedAt(plot, placement.block, placement.location, placement.scale),
			)
		) {
			fail("The geometry must remain within the plot bounds.");
			return;
		}

		const color = this.selectedColor.get();
		const material = this.selectedMaterial.get();
		const blocks: PlaceBlockRequest[] = result.placements.map((placement) => ({
			id: placement.block.id,
			color,
			material: material.baseMaterial,
			materialVariant: material.variantName,
			scale: placement.scale,
			location: placement.location,
			uuid: undefined,
			config: undefined,
		}));
		const response = this.building.placeOperation.execute({ plot, blocks });
		if (!response.success) {
			fail(response.message);
			return;
		}

		this.cancelPending();
	}

	private startPrecisionEdit(autoConfirm: boolean, pointIndex = this.points.get().size() - 1) {
		if (this.pointEditor.get()) return;
		const points = this.points.get();
		const point = points[pointIndex];
		if (!point) {
			LogControl.instance.addLine("Place at least one point before adjusting precision.", Colors.red);
			return;
		}

		const markerBlock = this.blockList.blocks["block"];
		if (!markerBlock) {
			LogControl.instance.addLine(
				"Point adjustment is unavailable because the Block model is missing.",
				Colors.red,
			);
			return;
		}

		this.precisionOriginalPoints = [...points];
		this.precisionPointIndex = pointIndex;
		this.precisionAutoConfirm = autoConfirm;
		const marker = markerBlock.model.Clone() as BlockModel;
		marker.Name = `PolygonPointHandle${pointIndex + 1}`;
		BlockManager.manager.id.set(marker, markerBlock.id);
		marker.PivotTo(new CFrame(point.position));
		SharedBuilding.scale(marker, markerBlock.model, Vector3.one.mul(0.01));
		for (const child of marker.GetDescendants()) {
			if (!child.IsA("BasePart")) continue;
			child.Anchored = true;
			child.CanCollide = false;
			child.CanQuery = false;
			child.CanTouch = false;
			child.LocalTransparencyModifier = 1;
		}
		marker.Parent = Workspace;
		this.precisionMarkers = [marker];

		const editor = this.di.resolveForeignClass(BlockEditor, [
			this.precisionMarkers,
			"move",
			this.targetPlot.get().bounds,
			this.mode.editMode.get(),
			InputController.inputType.get() === "Touch",
			"rect",
			undefined,
		]);
		editor.initializeGrids({
			moveGrid: this.mode.moveGrid,
			rotateGrid: this.mode.rotateGrid,
			scaleGrid: this.mode.moveGrid,
		});
		editor.completed.Connect((state) => {
			const currentMarker = this.precisionMarkers[0];
			const autoPlace = this.precisionAutoConfirm && state === "completed";
			if (state === "completed") {
				if (currentMarker) {
					this.points.set(
						this.precisionOriginalPoints.map((currentPoint, index) =>
							index === this.precisionPointIndex
								? { ...currentPoint, position: currentMarker.GetPivot().Position }
								: currentPoint,
						),
					);
				}
			} else {
				this.points.set(this.precisionOriginalPoints);
			}
			this.destroyPrecisionMarkers();
			this.pointEditor.set(undefined);
			this.precisionAutoConfirm = false;
			this.updatePreview();
			if (autoPlace) this.commitGeometry(this.points.get());
		});
		this.pointEditor.set(editor);
	}

	private syncPrecisionPoints() {
		const marker = this.precisionMarkers[0];
		if (!marker || !this.precisionOriginalPoints[this.precisionPointIndex]) return;
		this.points.set(
			this.precisionOriginalPoints.map((point, index) =>
				index === this.precisionPointIndex ? { ...point, position: marker.GetPivot().Position } : point,
			),
		);
	}

	private destroyPrecisionMarkers() {
		for (const marker of this.precisionMarkers) marker.Destroy();
		this.precisionMarkers = [];
		this.precisionOriginalPoints = [];
		this.precisionPointIndex = 0;
	}
}
