import { Workspace } from "@rbxts/services";
import { BB } from "engine/shared/fixes/BB";
import { GameDefinitions } from "shared/data/GameDefinitions";
import { TerrainDataInfo } from "shared/TerrainDataInfo";
import type { ChunkGenerator } from "client/terrain/ChunkLoader";

const terrainData = TerrainDataInfo.data;
const terrainCellSize = 4;

const getBaseplateBounds = () => {
	const obstacles = Workspace.WaitForChild("Obstacles");
	const baseplate = obstacles.WaitForChild("Baseplate");
	if (!baseplate.IsA("BasePart")) {
		throw "Obstacles.Baseplate must be a BasePart";
	}

	const bounds = BB.fromPart(baseplate).toAxisAligned();
	const halfSize = bounds.originalSize.div(2);
	return {
		minimum: bounds.center.Position.sub(halfSize),
		maximum: bounds.center.Position.add(halfSize),
	};
};

const getMapBounds = () => {
	const map = Workspace.FindFirstChild("Map");
	if (!map) {
		warn("Workspace.Map is missing; using Obstacles.Baseplate for terrain bounds.");
		return getBaseplateBounds();
	}

	let minimum = new Vector3(math.huge, math.huge, math.huge);
	let maximum = new Vector3(-math.huge, -math.huge, -math.huge);
	let hasBounds = false;
	const minimumTerrainY = GameDefinitions.HEIGHT_OFFSET + terrainData.minimumHeight - terrainData.thickness;
	const maximumTerrainY = GameDefinitions.HEIGHT_OFFSET + terrainData.maximumHeight;

	for (const descendant of map.GetDescendants()) {
		if (!descendant.IsA("BasePart")) {
			continue;
		}

		const bounds = BB.fromPart(descendant).toAxisAligned();
		const halfSize = bounds.originalSize.div(2);
		const partMinimum = bounds.center.Position.sub(halfSize);
		const partMaximum = bounds.center.Position.add(halfSize);
		if (partMaximum.Y < minimumTerrainY || partMinimum.Y > maximumTerrainY) {
			continue;
		}

		minimum = minimum.min(partMinimum);
		maximum = maximum.max(partMaximum);
		hasBounds = true;
	}

	if (!hasBounds) {
		warn("Workspace.Map has no terrain-level BaseParts; using Obstacles.Baseplate for terrain bounds.");
		return getBaseplateBounds();
	}

	return { minimum, maximum };
};

const mapBounds = getMapBounds();
const offset = new Vector3(
	(mapBounds.minimum.X + mapBounds.maximum.X) / (2 * terrainCellSize),
	0,
	(mapBounds.minimum.Z + mapBounds.maximum.Z) / (2 * terrainCellSize),
);
const halfSize = new Vector3(
	(mapBounds.maximum.X - mapBounds.minimum.X) / (2 * terrainCellSize),
	0,
	(mapBounds.maximum.Z - mapBounds.minimum.Z) / (2 * terrainCellSize),
);
const edgeClearanceInCells = 1;
const mapClearanceHeight =
	math.floor((mapBounds.minimum.Y - GameDefinitions.HEIGHT_OFFSET - terrainCellSize * 4) / terrainCellSize) *
	terrainCellSize;
const mapClearanceDepth = terrainData.shift - mapClearanceHeight;

const slopefunc = (x: number, w: number) => math.max(-math.pow(x / w, -16) + 1, 0);

const heightData: Record<number, Record<number, number>> = {};

export const DefaultChunkGenerator: ChunkGenerator = {
	getHeight(x: number, z: number): number {
		// if (heightData[x]?.[z] !== undefined) {
		// 	return heightData[x][z];
		// }

		let height = 0;
		for (const data of terrainData.noises) {
			const noise = math.noise(x * data[3], data[1], z * data[3]);
			height += math.clamp(noise, data[4], data[5]) * data[2];
		}

		const edgeFactor = math.max(
			slopefunc(x - offset.X, halfSize.X + edgeClearanceInCells),
			slopefunc(z - offset.Z, halfSize.Z + edgeClearanceInCells),
		);

		height *= edgeFactor;
		height += terrainData.shift;
		height -= mapClearanceDepth * (1 - edgeFactor);
		height = math.clamp(height, terrainData.minimumHeight, terrainData.maximumHeight);

		return height;
	},
};
