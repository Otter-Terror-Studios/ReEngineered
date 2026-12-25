import { ReplicatedFirst, Workspace } from "@rbxts/services";
import { ServiceIntegrityChecker } from "client/integrity/ServiceIntegrityChecker";
import type { ChunkRenderer } from "client/terrain/ChunkLoader";
import type { InfiniteTerrainActor } from "client/terrain/InfiniteTerrainActor";

type config = {
	readonly snowOnly: boolean;
};
type TerrainActorEvents = Pick<InfiniteTerrainActor, "Load" | "Loaded" | "Unload">;

export const TerrainChunkRenderer = (foliage: boolean, config?: config): ChunkRenderer<true> => {
	const chunkSize = 16;
	const actorAmount = 8;

	const folder = new Instance("Folder", ReplicatedFirst);
	folder.Name = "TerrainActors";
	ServiceIntegrityChecker.whitelistInstance(folder);
	const actors: TerrainActorEvents[] = [];
	let selectedActor = 0;

	const clearActors = () => {
		for (const actor of folder.GetChildren()) {
			if (actor.IsA("Actor")) {
				actor.Destroy();
			}
		}
		actors.clear();
		selectedActor = 0;
	};
	const recreateActors = () => {
		clearActors();

		for (let i = 0; i < actorAmount; i++) {
			const actor = new Instance("Actor");

			actor.SetAttribute("ChunkSize", chunkSize);
			actor.SetAttribute("SnowOnly", config?.snowOnly ?? false);

			const loadEvent = new Instance("BindableEvent") as InfiniteTerrainActor["Load"];
			loadEvent.Name = "Load";
			loadEvent.Parent = actor;

			const loadedEvent = new Instance("BindableEvent") as InfiniteTerrainActor["Loaded"];
			loadedEvent.Name = "Loaded";
			loadedEvent.Parent = actor;

			const unloadEvent = new Instance("BindableEvent") as InfiniteTerrainActor["Unload"];
			unloadEvent.Name = "Unload";
			unloadEvent.Parent = actor;

			const readyEvent = new Instance("BindableEvent") as BindableEvent<
				(success: boolean, errorMessage?: string) => void
			>;
			readyEvent.Name = "Ready";
			readyEvent.Parent = actor;

			const actorScriptTemplate = script.Parent!.WaitForChild("InfiniteTerrainActor");
			if (!actorScriptTemplate.IsA("ModuleScript")) {
				throw "InfiniteTerrainActor must be a ModuleScript";
			}
			actorScriptTemplate.Clone().Parent = actor;

			const generatorScriptTemplate = script.Parent!.WaitForChild("DefaultChunkGenerator");
			if (!generatorScriptTemplate.IsA("ModuleScript")) {
				throw "DefaultChunkGenerator must be a ModuleScript";
			}
			generatorScriptTemplate.Clone().Parent = actor;

			const actorRunnerTemplate = script.Parent!.WaitForChild("InfiniteTerrainActorRunner");
			if (!actorRunnerTemplate.IsA("LocalScript")) {
				throw "InfiniteTerrainActorRunner must be a LocalScript";
			}
			const actorRunner = actorRunnerTemplate.Clone();

			let setupComplete = false;
			let setupError: string | undefined;
			const readyConnection = readyEvent.Event.Connect((success, errorMessage) => {
				setupComplete = true;
				if (!success) {
					setupError = errorMessage ?? "Unknown worker initialization error";
				}
			});

			actorRunner.Parent = actor;
			actor.Parent = folder;

			const startupDeadline = os.clock() + 10;
			while (!setupComplete && os.clock() < startupDeadline) {
				task.wait();
			}

			readyConnection.Disconnect();
			readyEvent.Destroy();

			if (!setupComplete || setupError !== undefined) {
				folder.Destroy();
				throw setupError ?? "Timed out waiting for a terrain actor to initialize";
			}

			actors.push({ Load: loadEvent, Loaded: loadedEvent, Unload: unloadEvent });
		}
	};
	recreateActors();

	const createSemaphore = (maxCount: number) => {
		const queue: Callback[] = [];
		let currentCount = maxCount;

		const q = {
			wait: () => {
				if (currentCount > 0) {
					currentCount--;
					return;
				}

				let completed = false;
				const resolver = () => (completed = true);
				queue.push(resolver);

				while (!completed) {
					task.wait();
				}
			},
			release: () => {
				if (queue.size() === 0) {
					if (currentCount > maxCount) throw "Trying to release beyond the maximum.";
					currentCount++;
					return;
				}

				queue.remove(0)?.();
			},
		};

		return q;
	};

	const actorSemaphore = createSemaphore(actors.size());
	for (const actor of actors) {
		actor.Loaded.Event.Connect(() => actorSemaphore.release());
	}

	const findAvailableActor = () => {
		const actorCount = actors.size();
		if (actorCount === 0) {
			throw "The terrain actor pool is empty";
		}

		const actor = actors[selectedActor];
		if (!actor) {
			throw `No terrain actor exists at pool index ${selectedActor}`;
		}

		selectedActor = (selectedActor + 1) % actorCount;
		return actor;
	};

	return {
		chunkSize: chunkSize * 4,

		renderChunk(chunkX: number, chunkZ: number): true {
			actorSemaphore.wait();
			findAvailableActor().Load.Fire(chunkX, chunkZ, foliage);

			return true;
		},
		destroyChunk(chunkX: number, chunkZ: number): void {
			findAvailableActor().Unload.Fire(chunkX, chunkZ);
		},
		unloadAll(chunks) {
			clearActors();
			Workspace.Terrain.Clear();
			Workspace.Terrain.ClearAllChildren();
		},
		destroy() {
			clearActors();
			folder.Destroy();
		},
	};
};
