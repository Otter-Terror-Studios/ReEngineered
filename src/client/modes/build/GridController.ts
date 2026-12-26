import { FloatingWindow } from "client/gui/FloatingWindow";
import { GridEditorControl } from "client/gui/GridEditor";
import { ButtonControl } from "engine/client/gui/Button";
import { Interface } from "engine/client/gui/Interface";
import { Component } from "engine/shared/component/Component";
import { ObservableValue } from "engine/shared/event/ObservableValue";
import type { FloatingWindowDefinition } from "client/gui/FloatingWindow";
import type { GridEditorControlDefinition } from "client/gui/GridEditor";
import type { MainScreenLayout } from "client/gui/MainScreenLayout";
import type { EditMode, RotationStyle } from "client/modes/build/BuildingMode";
import type { PolygonTool } from "client/tools/PolygonTool";
import type { ToolController } from "client/tools/ToolController";

@injectable
export class GridController extends Component {
	constructor(
		moveGrid: ObservableValue<number>,
		rotateGrid: ObservableValue<number>,
		editMode: ObservableValue<EditMode>,
		rotationStyle: ObservableValue<RotationStyle>,
		polygonThickness: ObservableValue<number>,
		@inject toolController: ToolController,
		@inject polygonTool: PolygonTool,
		@inject mainScreen: MainScreenLayout,
	) {
		super();
		const polygonActive = new ObservableValue(false);
		this.event.subscribeObservable(
			toolController.selectedTool,
			(tool) => polygonActive.set(tool === polygonTool),
			true,
		);

		const gridButton = this.parentGui(mainScreen.registerTopRightButton("Grid"));
		this.parent(
			new ButtonControl(gridButton.instance, () =>
				floatingScreen.setVisibleAndEnabled(!floatingScreen.isInstanceVisible()),
			),
		);

		const fg = Interface.getInterface<{
			Floating: { Grid: FloatingWindowDefinition & { Content: GridEditorControlDefinition } };
		}>().Floating.Grid;
		const floatingGui = fg.Clone();
		floatingGui.Parent = fg.Parent;

		const floatingScreen = this.parent(FloatingWindow.create(floatingGui));
		floatingScreen.add(
			new GridEditorControl(
				floatingGui.Content,
				moveGrid,
				rotateGrid,
				rotationStyle,
				polygonThickness,
				polygonActive,
				editMode,
			),
		);
	}
}
