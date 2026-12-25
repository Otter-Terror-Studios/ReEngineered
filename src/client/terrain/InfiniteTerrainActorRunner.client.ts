import type { InfiniteTerrainActor } from "client/terrain/InfiniteTerrainActor";

const actor = script.GetActor();
if (actor) {
	const readyInstance = actor.FindFirstChild("Ready");
	if (!readyInstance || !readyInstance.IsA("BindableEvent")) {
		throw "Terrain actor is missing its Ready BindableEvent";
	}
	const readyEvent = readyInstance as BindableEvent<(success: boolean, errorMessage?: string) => void>;

	try {
		const moduleInstance = actor.FindFirstChild("InfiniteTerrainActor");
		if (!moduleInstance || !moduleInstance.IsA("ModuleScript")) {
			throw "Terrain actor is missing the InfiniteTerrainActor ModuleScript";
		}

		const chunkSize = actor.GetAttribute("ChunkSize");
		if (!typeIs(chunkSize, "number")) {
			throw "Terrain actor has an invalid ChunkSize attribute";
		}

		const worker = require(moduleInstance) as { default: InfiniteTerrainActor };
		worker.default.initialize(chunkSize, actor.GetAttribute("SnowOnly") === true);
		readyEvent.Fire(true);
	} catch (error) {
		const errorMessage = tostring(error);
		readyEvent.Fire(false, errorMessage);
		throw error;
	}
}
