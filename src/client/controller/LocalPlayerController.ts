import { ContextActionService, Players, RunService } from "@rbxts/services";
import { InputController } from "engine/client/InputController";
import { LocalPlayer } from "engine/client/LocalPlayer";
import { HostedService } from "engine/shared/di/HostedService";
import { GameDefinitions } from "shared/data/GameDefinitions";
import { Physics } from "shared/Physics";
import { SharedRagdoll } from "shared/SharedRagdoll";
import { PartUtils } from "shared/utils/PartUtils";
import type { PlayerDataStorage } from "client/PlayerDataStorage";
import type { ReadonlyObservableValue } from "engine/shared/event/ObservableValue";
import type { GameHostBuilder } from "engine/shared/GameHostBuilder";
import type { LocalHeight } from "shared/Physics";

class SprintLogic extends HostedService {
	constructor(sprintSpeed: ReadonlyObservableValue<number>, jumpPower: ReadonlyObservableValue<number>) {
		super();

		const walkSpeed = 20;
		const sprintAcceleration = 80;
		const sprintDeceleration = 120;
		let isSprinting = false;
		let currentSpeed = walkSpeed;
		let sprintActionBound = false;
		let ragdollConnection: RBXScriptConnection | undefined;

		const applyJumpPower = (humanoid: Humanoid | undefined) => {
			if (!humanoid) return;

			humanoid.UseJumpPower = true;
			humanoid.JumpPower = jumpPower.get();
		};

		const setSprinting = (sprinting: boolean) => {
			if (isSprinting === sprinting) return;

			isSprinting = sprinting;
			if (sprintActionBound) {
				ContextActionService.SetTitle("Sprint", isSprinting ? "On" : "");
			}
		};

		this.event.subscribeObservable(
			LocalPlayer.humanoid,
			(humanoid) => {
				ragdollConnection?.Disconnect();
				ragdollConnection = undefined;
				setSprinting(false);
				currentSpeed = walkSpeed;

				if (!humanoid) return;

				applyJumpPower(humanoid);
				humanoid.WalkSpeed = walkSpeed;
				ragdollConnection = SharedRagdoll.subscribeToPlayerRagdollChange(humanoid, () => {
					if (!SharedRagdoll.isPlayerRagdolling(humanoid)) return;

					setSprinting(false);
					currentSpeed = walkSpeed;
					humanoid.WalkSpeed = walkSpeed;
				});
			},
			true,
		);

		this.event.subscribeObservable(jumpPower, () => applyJumpPower(LocalPlayer.humanoid.get()), true);

		this.event.subscribe(RunService.Heartbeat, (deltaTime) => {
			const humanoid = LocalPlayer.humanoid.get();
			if (!humanoid) return;

			const ragdolling = SharedRagdoll.isPlayerRagdolling(humanoid);
			if (ragdolling || humanoid.Health <= 0) {
				setSprinting(false);
			}

			const targetSpeed = isSprinting && !ragdolling && humanoid.Health > 0 ? sprintSpeed.get() : walkSpeed;
			const difference = targetSpeed - currentSpeed;
			const speedChange = (difference > 0 ? sprintAcceleration : sprintDeceleration) * math.min(deltaTime, 0.1);
			if (math.abs(difference) <= speedChange) {
				currentSpeed = targetSpeed;
			} else {
				currentSpeed += math.sign(difference) * speedChange;
			}

			if (math.abs(humanoid.WalkSpeed - currentSpeed) > 0.01) {
				humanoid.WalkSpeed = currentSpeed;
			}
		});

		this.event.subscribeObservable(
			InputController.inputType,
			(inputType) => {
				// Remove old action (if exists)
				ContextActionService.UnbindAction("Sprint");
				sprintActionBound = false;

				// Bind new action
				ContextActionService.BindAction(
					"Sprint",
					(name, inputState) => {
						const humanoid = LocalPlayer.humanoid.get();
						const cannotSprint =
							humanoid !== undefined &&
							(humanoid.Health <= 0 || SharedRagdoll.isPlayerRagdolling(humanoid));

						if (inputType === "Touch") {
							if (inputState !== Enum.UserInputState.Begin) return;
							if (cannotSprint) return Enum.ContextActionResult.Pass;

							setSprinting(!isSprinting);
						} else {
							if (inputState === Enum.UserInputState.Begin && cannotSprint) {
								return Enum.ContextActionResult.Pass;
							}
							setSprinting(inputState === Enum.UserInputState.Begin);
						}

						return Enum.ContextActionResult.Pass;
					},
					inputType === "Touch",
					Enum.KeyCode.LeftShift,
					Enum.KeyCode.ButtonY,
				);
				sprintActionBound = true;
				ContextActionService.SetTitle("Sprint", isSprinting ? "On" : "");
				ContextActionService.SetDescription("Sprint", "Allows you to move more quickly");
				ContextActionService.SetImage("Sprint", "rbxassetid://9555118706");
				ContextActionService.SetPosition("Sprint", new UDim2(0, 60, 0, 100));
			},
			true,
		);

		this.onDestroy(() => {
			ragdollConnection?.Disconnect();
			ContextActionService.UnbindAction("Sprint");
			sprintActionBound = false;
		});
	}
}

/** By default, character has `EnableFluidForces`, but because of the huge `Workspace.AirDensity`, it just flies like a feather */
class DisableFluidForces extends HostedService {
	constructor() {
		super();

		this.event.subscribeObservable(
			LocalPlayer.character,
			(char) => {
				if (!char) return;

				PartUtils.applyToAllDescendantsOfType("BasePart", char, (part) => (part.EnableFluidForces = false));
				char.DescendantAdded.Connect((child) => {
					if (child.IsA("BasePart")) {
						child.EnableFluidForces = false;
					}
				});
			},
			true,
		);
	}
}

class SetCameraMaxZoomDistance extends HostedService {
	constructor(distance: number) {
		super();

		const defaultDistance = Players.LocalPlayer.CameraMaxZoomDistance;
		this.onEnable(() => (Players.LocalPlayer.CameraMaxZoomDistance = distance));
		this.onDestroy(() => (Players.LocalPlayer.CameraMaxZoomDistance = defaultDistance));
	}
}

export namespace LocalPlayerController {
	export function initializeDisablingFluidForces(host: GameHostBuilder): void {
		host.services.registerService(DisableFluidForces);
	}
	export function initializeSprintLogic(host: GameHostBuilder): void {
		host.services.registerService(SprintLogic).withArgs((di) => {
			const config = di.resolve<PlayerDataStorage>().config;
			const sprintSpeed = config.createBased((c) => c.sprintSpeed);
			const jumpPower = config.createBased((c) => c.jumpPower);
			return [sprintSpeed, jumpPower];
		});
	}
	export function initializeCameraMaxZoomDistance(host: GameHostBuilder, distance: number): void {
		host.services.registerService(SetCameraMaxZoomDistance).withArgs([distance]);
	}

	/** Current player height in studs */
	export function getPlayerRelativeHeight(): LocalHeight {
		return Physics.LocalHeight.fromGlobal(LocalPlayer.rootPart.get()?.Position?.Y ?? GameDefinitions.HEIGHT_OFFSET);
	}
}
