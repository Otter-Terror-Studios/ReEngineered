import { Debris } from "@rbxts/services";
import { HostedService } from "engine/shared/di/HostedService";
import { PlayerWatcher } from "engine/shared/PlayerWatcher";
import { ReplicatedAssets } from "shared/ReplicatedAssets";
import { SharedRagdoll } from "shared/SharedRagdoll";

namespace RagdollModule {
	type ConstraintConfig = {
		readonly UpperAngle: number;
		readonly TwistLowerAngle: number;
		readonly TwistUpperAngle: number;
	};
	type ConstraintsConfig = { readonly [k in string]: ConstraintConfig };

	const r6ConstraintsConfig: ConstraintsConfig = {
		Hip: {
			UpperAngle: 60,
			TwistLowerAngle: -45,
			TwistUpperAngle: 45,
		},
		Shoulder: {
			UpperAngle: 80,
			TwistLowerAngle: -60,
			TwistUpperAngle: 20,
		},
		Neck: {
			UpperAngle: 30,
			TwistLowerAngle: -50,
			TwistUpperAngle: 50,
		},
	};
	const r15ConstraintsConfig: ConstraintsConfig = {
		Ankle: {
			UpperAngle: 15,
			TwistLowerAngle: -20,
			TwistUpperAngle: 20,
		},
		Elbow: {
			UpperAngle: 15,
			TwistLowerAngle: 5,
			TwistUpperAngle: 110,
		},

		Hip: {
			UpperAngle: 35,
			TwistLowerAngle: -85,
			TwistUpperAngle: 85,
		},
		Knee: {
			UpperAngle: 15,
			TwistLowerAngle: -110,
			TwistUpperAngle: -5,
		},
		Neck: {
			UpperAngle: 35,
			TwistLowerAngle: -50,
			TwistUpperAngle: 50,
		},
		Shoulder: {
			UpperAngle: 70,
			TwistLowerAngle: -90,
			TwistUpperAngle: 90,
		},
		Waist: {
			UpperAngle: 25,
			TwistLowerAngle: -40,
			TwistUpperAngle: 40,
		},
		Wrist: {
			UpperAngle: 20,
			TwistLowerAngle: -30,
			TwistUpperAngle: 30,
		},
	};

	const createRootConstraint = (joint: Motor6D, constraintsFolder: Folder) => {
		const rootSocket = new Instance("BallSocketConstraint");
		rootSocket.Name = "Root Socket";
		rootSocket.Enabled = true;
		rootSocket.LimitsEnabled = true;
		rootSocket.UpperAngle = 35;
		rootSocket.TwistLimitsEnabled = true;
		rootSocket.TwistLowerAngle = -30;
		rootSocket.TwistUpperAngle = 30;

		const att0 = new Instance("Attachment", joint.Part0!);
		att0.Name = "RootAttachment0";
		att0.CFrame = joint.C0;

		const att1 = new Instance("Attachment", joint.Part1!);
		att1.Name = "RootAttachment1";
		att1.CFrame = joint.C1;

		rootSocket.Attachment0 = att0;
		rootSocket.Attachment1 = att1;
		rootSocket.Parent = constraintsFolder;
	};

	export function createJoints(character: Model) {
		const constraintsFolder = new Instance("Folder", character);
		constraintsFolder.Name = "ConstraintsFolder";

		const humanoid = character.WaitForChild("Humanoid") as Humanoid;
		humanoid.BreakJointsOnDeath = false;

		if (humanoid.RigType === Enum.HumanoidRigType.R6) {
			for (const [, joint] of pairs(character.GetDescendants())) {
				if (!joint.IsA("Motor6D")) continue;
				assert(joint.Part0);
				assert(joint.Part1);

				if (joint.Name === "RootJoint") {
					createRootConstraint(joint, constraintsFolder);
				} else {
					const ballSocket = new Instance("BallSocketConstraint");
					ballSocket.Name = joint.Name + " Socket";
					ballSocket.Enabled = true;
					ballSocket.LimitsEnabled = true;
					ballSocket.TwistLimitsEnabled = true;

					let jointName: string;
					if (string.find(joint.Name, "Right ")[0]) {
						jointName = string.split(joint.Name, "Right ")[1];
					} else if (string.find(joint.Name, "Left ")[0]) {
						jointName = string.split(joint.Name, "Left ")[1];
					} else {
						jointName = joint.Name;
					}

					const jointConfig = r6ConstraintsConfig[jointName];
					ballSocket.UpperAngle = jointConfig.UpperAngle;
					ballSocket.TwistLowerAngle = jointConfig.TwistLowerAngle;
					ballSocket.TwistUpperAngle = jointConfig.TwistUpperAngle;

					const att0 = new Instance("Attachment", joint.Part0);
					att0.Name = joint.Part1.Name + " Attachment0";
					att0.CFrame = joint.C0;

					const att1 = new Instance("Attachment", joint.Part1);
					att1.Name = joint.Part1.Name + " Attachment1";
					att1.CFrame = joint.C1;

					ballSocket.Attachment0 = att0;
					ballSocket.Attachment1 = att1;

					ballSocket.Parent = constraintsFolder;
				}
			}
		} else if (humanoid.RigType === Enum.HumanoidRigType.R15) {
			delay(0.25, () => {
				// small delay for attachments fix

				for (const [, joint] of pairs(character.GetDescendants())) {
					if (!joint.IsA("Motor6D")) continue;
					assert(joint.Part0);
					assert(joint.Part1);

					if (joint.Name === "Root") {
						createRootConstraint(joint, constraintsFolder);
					} else {
						const ballSocket = new Instance("BallSocketConstraint", constraintsFolder);
						ballSocket.Name = joint.Name + " Socket";
						ballSocket.Enabled = true;
						ballSocket.LimitsEnabled = true;
						ballSocket.TwistLimitsEnabled = true;

						let jointName;
						if (string.find(joint.Name, "Right")[0]) {
							jointName = string.split(joint.Name, "Right")[1];
						} else if (string.find(joint.Name, "Left")[0]) {
							jointName = string.split(joint.Name, "Left")[1];
						} else {
							jointName = joint.Name;
						}

						const jointConfig = r15ConstraintsConfig[jointName];
						ballSocket.UpperAngle = jointConfig.UpperAngle;
						ballSocket.TwistLowerAngle = jointConfig.TwistLowerAngle;
						ballSocket.TwistUpperAngle = jointConfig.TwistUpperAngle;

						const att0 = new Instance("Attachment", joint.Part0);
						att0.Name = joint.Part1.Name + " Attachment0";
						att0.CFrame = joint.C0;

						const att1 = new Instance("Attachment", joint.Part1);
						att1.Name = joint.Part1.Name + " Attachment1";
						att1.CFrame = joint.C1;

						ballSocket.Attachment0 = att0;
						ballSocket.Attachment1 = att1;
					}
				}

				humanoid.RootPart!.CanCollide = false;
				(character.WaitForChild("Head") as BasePart).CanCollide = true;
			});
		}
	}

	export function toggleJoints(character: Model, toggle: boolean) {
		const rootPartInstance = character.FindFirstChild("HumanoidRootPart");
		const rootVelocity =
			!toggle && rootPartInstance?.IsA("BasePart") ? rootPartInstance.AssemblyLinearVelocity : undefined;

		for (const [, joint] of pairs(character.GetDescendants())) {
			if (!joint.IsA("Motor6D")) continue;
			joint.Enabled = toggle;
		}

		if (!rootVelocity) return;

		const updatedAssemblies = new Set<BasePart>();
		for (const [, descendant] of pairs(character.GetDescendants())) {
			if (!descendant.IsA("BasePart")) continue;

			const assemblyRoot = descendant.AssemblyRootPart ?? descendant;
			if (updatedAssemblies.has(assemblyRoot)) continue;

			updatedAssemblies.add(assemblyRoot);
			assemblyRoot.AssemblyLinearVelocity = rootVelocity;
		}
	}
}

const { isPlayerRagdolling, setPlayerRagdoll } = SharedRagdoll;

function initSounds(): RBXScriptConnection {
	const impacts = ReplicatedAssets.waitForAsset("Effects", "RagdollImpact");

	function init(humanoid: Humanoid, character: Model) {
		function canHit(part: BasePart, hit: BasePart) {
			if (!part?.Parent || !hit?.Parent) return false;
			if (!hit.CanCollide) return false;
			if (hit.IsDescendantOf(character)) return false;
			if (hit.Parent?.FindFirstChildOfClass("Humanoid")) return false;

			return true;
		}

		let debounce = true;
		const debounceTime = 0.25;
		for (const part of character.GetChildren()) {
			if (!part.IsA("BasePart")) continue;

			part.Touched.Connect((hit) => {
				if (!debounce) return;
				if (!isPlayerRagdolling(humanoid)) return;
				if (part.AssemblyLinearVelocity.Magnitude < 5) return;
				if (!canHit(part, hit)) return;

				debounce = false;

				const volume = math.min(part.AssemblyLinearVelocity.Magnitude / 50, 5);
				const impact = impacts.GetChildren()[math.random(0, impacts.GetChildren().size() - 1)].Clone() as Sound;
				impact.Parent = part;
				impact.Volume = volume;
				impact.Play();

				Debris.AddItem(impact, 5);
				task.delay(debounceTime, () => (debounce = true));
			});
		}
	}

	return PlayerWatcher.onHumanoidAdded(init);
}
function initRagdollMain(): RBXScriptConnection {
	return PlayerWatcher.onHumanoidAdded((humanoid, character, player) => {
		humanoid.BreakJointsOnDeath = false;

		RagdollModule.createJoints(character);
		setPlayerRagdoll(humanoid, false);

		SharedRagdoll.subscribeToPlayerRagdollChange(humanoid, () =>
			RagdollModule.toggleJoints(character, !isPlayerRagdolling(humanoid)),
		);

		humanoid.Seated.Connect((active) => {
			if (!active) return;
			setPlayerRagdoll(humanoid, false);
		});
		humanoid.Ragdoll.Connect((active) => {
			if (!active) return;
			setPlayerRagdoll(humanoid, true);
		});
		humanoid.Died.Connect(() => {
			humanoid.AutoRotate = false;
			setPlayerRagdoll(humanoid, true);
			humanoid.UnequipTools();
		});
	});
}

export class RagdollController extends HostedService {
	constructor() {
		super();

		this.event.subscribeRegistration(initSounds);
		this.event.subscribe(SharedRagdoll.event.invoked, (player, ragdoll) => {
			const humanoid = player.Character?.FindFirstChild("Humanoid") as Humanoid | undefined;
			if (!humanoid || humanoid.Sit) return;

			setPlayerRagdoll(humanoid, ragdoll);
		});

		this.event.subscribeRegistration(initRagdollMain);
	}
}
