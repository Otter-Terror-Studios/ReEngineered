import { NumberTextBoxControl } from "client/gui/controls/NumberTextBoxControl";
import { ButtonControl } from "engine/client/gui/Button";
import { Control } from "engine/client/gui/Control";
import { MathUtils } from "engine/shared/fixes/MathUtils";
import type { EditMode, RotationStyle } from "client/modes/build/BuildingMode";
import type { ObservableValue } from "engine/shared/event/ObservableValue";

type NumberControlDefinition = GuiObject & {
	readonly SubButton: GuiButton;
	readonly AddButton: GuiButton;
	readonly ValueTextBox: TextBox;
};
class NumberControl extends Control<NumberControlDefinition> {
	constructor(
		gui: NumberControlDefinition,
		value: ObservableValue<number>,
		range?: { readonly min: number; readonly max: number; readonly step: number },
	) {
		super(gui);

		const setValue = (updatedValue: number) => {
			value.set(range ? MathUtils.clamp(updatedValue, range.min, range.max, range.step) : updatedValue);
		};
		this.add(new ButtonControl(gui.AddButton, () => setValue(value.get() * 2)));
		this.add(new ButtonControl(gui.SubButton, () => setValue(value.get() / 2)));
		this.add(new NumberTextBoxControl(gui.ValueTextBox, value));
		if (range) {
			this.event.subscribeObservable(value, (current) => {
				const clamped = MathUtils.clamp(current, range.min, range.max, range.step);
				if (current !== clamped) value.set(clamped);
			});
		}
	}
}

type DoubleSwitchDefinition = GuiObject & {
	readonly Frame: GuiObject;
	readonly LocalButton: TextButton;
	readonly GlobalButton: TextButton;
};
class DoubleSwitch extends Control<DoubleSwitchDefinition> {
	constructor(gui: DoubleSwitchDefinition, mode: ObservableValue<EditMode>) {
		super(gui);

		this.event.subscribeObservable(
			mode,
			(mode) => {
				gui.Frame.AnchorPoint = new Vector2(mode === "local" ? 0 : 1, 0);
				gui.Frame.Position = new UDim2(mode === "local" ? 0 : 1, 0, 0, 0);
			},
			true,
		);

		this.add(new ButtonControl(gui.LocalButton, () => mode.set("local")));
		this.add(new ButtonControl(gui.GlobalButton, () => mode.set("global")));
	}
}

export type GridEditorControlDefinition = GuiObject & {
	readonly Move: GuiObject & {
		readonly Control: NumberControlDefinition;
	};
	readonly Rotate: GuiObject & {
		readonly Control: NumberControlDefinition;
	};
	readonly RelativeSwitch: DoubleSwitchDefinition;
};

class RotationStyleSwitch extends Control<DoubleSwitchDefinition> {
	constructor(gui: DoubleSwitchDefinition, style: ObservableValue<RotationStyle>) {
		super(gui);

		const buttons = [
			{ value: "rect" as const, text: "RECT", button: gui.LocalButton },
			{ value: "sphere" as const, text: "SPHERE", button: gui.GlobalButton },
			{ value: "custom" as const, text: "CUSTOM", button: gui.GlobalButton.Clone() },
		] as const;

		buttons[2].button.Name = "CustomButton";
		buttons[2].button.Parent = gui;
		for (const [index, { value, text, button }] of pairs(buttons)) {
			const positionIndex = index - 1;
			button.Name = `${text}Button`;
			button.Text = text;
			button.AnchorPoint = new Vector2(0, 0);
			button.Position = new UDim2(positionIndex / 3, 0, 0, 0);
			button.Size = new UDim2(1 / 3, 0, 1, 0);
			this.add(new ButtonControl(button, () => style.set(value)));
		}

		gui.Frame.Size = new UDim2(1 / 3, 0, 1, 0);
		this.event.subscribeObservable(
			style,
			(style) => {
				const index = style === "rect" ? 0 : style === "sphere" ? 1 : 2;
				gui.Frame.AnchorPoint = new Vector2(index === 0 ? 0 : 1, 0);
				gui.Frame.Position = new UDim2(index === 0 ? 0 : (index + 1) / 3, 0, 0, 0);
			},
			true,
		);
	}
}

export class GridEditorControl extends Control<GridEditorControlDefinition> {
	constructor(
		gui: GridEditorControlDefinition,
		moveStep: ObservableValue<number>,
		rotateStep: ObservableValue<number>,
		rotationStyle: ObservableValue<RotationStyle>,
		polygonThickness: ObservableValue<number>,
		polygonActive: ObservableValue<boolean>,
		mode?: ObservableValue<EditMode>,
	) {
		super(gui);

		gui.RelativeSwitch.Visible = mode !== undefined;
		if (mode) {
			this.add(new DoubleSwitch(gui.RelativeSwitch, mode));
		}

		this.add(new NumberControl(gui.Move.Control, moveStep));
		this.add(new NumberControl(gui.Rotate.Control, rotateStep));

		const rotationStyleSwitch = gui.RelativeSwitch.Clone() as DoubleSwitchDefinition;
		rotationStyleSwitch.Name = "RotationStyleSwitch";
		let nextLayoutOrder = 0;
		for (const child of gui.GetChildren()) {
			if (child.IsA("GuiObject")) nextLayoutOrder = math.max(nextLayoutOrder, child.LayoutOrder);
		}
		rotationStyleSwitch.LayoutOrder = nextLayoutOrder + 1;
		rotationStyleSwitch.Parent = gui;
		this.add(new RotationStyleSwitch(rotationStyleSwitch, rotationStyle));

		const thicknessRow = gui.Move.Clone();
		thicknessRow.Name = "Thickness";
		thicknessRow.LayoutOrder = nextLayoutOrder + 2;
		thicknessRow.Parent = gui;
		thicknessRow.Visible = polygonActive.get();
		this.event.subscribeObservable(polygonActive, (active) => (thicknessRow.Visible = active));
		thicknessRow.FindFirstChildWhichIsA("ImageLabel")?.Destroy();
		thicknessRow.Control.Size = new UDim2(1, -75, 1, 0);
		const label = new Instance("TextLabel");
		label.Name = "ThicknessLabel";
		label.BackgroundTransparency = 1;
		label.Font = Enum.Font.GothamBold;
		label.Text = "THICKNESS";
		label.TextColor3 = Color3.fromRGB(255, 255, 255);
		label.TextSize = 11;
		label.TextXAlignment = Enum.TextXAlignment.Left;
		label.Size = new UDim2(0, 70, 1, 0);
		label.Position = UDim2.fromOffset(3, 0);
		label.Parent = thicknessRow;
		this.add(
			new NumberControl(thicknessRow.Control, polygonThickness, {
				min: 0.005,
				max: 10,
				step: 0.005,
			}),
		);
	}
}
