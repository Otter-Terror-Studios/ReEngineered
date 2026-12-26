import { PolygonGeometry } from "client/tools/additional/PolygonGeometry";
import { Assert } from "engine/shared/Assert";
import { BB } from "engine/shared/fixes/BB";
import type { PolygonGeometryPoint, PolygonPlacement } from "client/tools/additional/PolygonGeometry";

const point = (x: number, z: number): PolygonGeometryPoint => ({
	position: new Vector3(x, 0, z),
	normal: Vector3.yAxis,
});

const projectedArea = (placements: readonly PolygonPlacement[]) =>
	placements.reduce((area, placement) => {
		const size = BB.fromModel(placement.block.model).originalSize.mul(placement.scale);
		return area + (placement.block.id === "wedge1x1" ? (size.Y * size.Z) / 2 : size.X * size.Z);
	}, 0);

const getTestBlocks = (di: DIContainer) => {
	const blocks = di.resolve<BlockList>().blocks;
	const block = blocks["block"];
	const wedge = blocks["wedge1x1"];
	Assert.isTrue(block !== undefined, "The standard block must be available for polygon tests.");
	Assert.isTrue(wedge !== undefined, "The wedge block must be available for polygon tests.");
	return { block: block!, wedge: wedge! };
};

export namespace Tests.PolygonGeometryTests {
	export function triangleWedgesStayInPlane(di: DIContainer) {
		const { block, wedge } = getTestBlocks(di);
		const result = PolygonGeometry.create(
			"triangle",
			[point(0, 0), point(4, 0), point(0, 4)],
			block,
			wedge,
			1,
			false,
			false,
		);
		if (!result.success) throw "A valid triangle should produce placements.";

		Assert.isTrue(result.placements.size() > 0);
		Assert.isTrue(
			result.placements.every((placement) => math.abs(placement.location.XVector.Dot(Vector3.yAxis)) > 0.999),
			"Wedge extrusion should be vertical when the triangle is horizontal.",
		);
		Assert.isTrue(math.abs(projectedArea(result.placements) - 8) < 0.001);

		const reversed = PolygonGeometry.create(
			"triangle",
			[point(0, 0), point(0, 4), point(4, 0)],
			block,
			wedge,
			1,
			false,
			false,
		);
		if (!reversed.success) throw "A valid reversed triangle should produce placements.";
		Assert.isTrue(
			reversed.placements.every((placement) => math.abs(placement.location.XVector.Dot(Vector3.yAxis)) > 0.999),
		);
		Assert.isTrue(math.abs(projectedArea(reversed.placements) - 8) < 0.001);
	}

	export function shapeUsesBlockTilesAndWedgeTrims(di: DIContainer) {
		const { block, wedge } = getTestBlocks(di);
		const tileSize = BB.fromModel(block.model).originalSize;
		const result = PolygonGeometry.create(
			"shape",
			[point(0, 0), point(tileSize.X * 2, 0), point(tileSize.X * 1.5, tileSize.Z * 2), point(0, tileSize.Z * 2)],
			block,
			wedge,
			1,
			false,
			false,
		);
		if (!result.success) throw "A valid trapezoid should produce placements.";

		Assert.isTrue(result.placements.some((placement) => placement.block.id === block.id));
		Assert.isTrue(result.placements.some((placement) => placement.block.id === wedge.id));
		Assert.isTrue(
			math.abs(projectedArea(result.placements) - tileSize.X * tileSize.Z * 3.5) < 0.001,
			"Block tiles and wedge trims should cover the trapezoid without changing its projected area.",
		);
	}

	export function concaveShapeFillsOnlyCoveredCells(di: DIContainer) {
		const { block, wedge } = getTestBlocks(di);
		const tileSize = BB.fromModel(block.model).originalSize;
		const result = PolygonGeometry.create(
			"shape",
			[
				point(0, 0),
				point(tileSize.X * 3, 0),
				point(tileSize.X * 3, tileSize.Z),
				point(tileSize.X, tileSize.Z),
				point(tileSize.X, tileSize.Z * 3),
				point(0, tileSize.Z * 3),
			],
			block,
			wedge,
			1,
			false,
			false,
		);
		if (!result.success) throw "A valid concave polygon should produce placements.";

		Assert.equals(result.placements.filter((placement) => placement.block.id === block.id).size(), 5);
		Assert.equals(result.placements.filter((placement) => placement.block.id === wedge.id).size(), 0);
		Assert.isTrue(math.abs(projectedArea(result.placements) - tileSize.X * tileSize.Z * 5) < 0.001);
	}

	export function rejectsSelfIntersectingShape(di: DIContainer) {
		const { block, wedge } = getTestBlocks(di);
		const tileSize = BB.fromModel(block.model).originalSize;
		const result = PolygonGeometry.create(
			"shape",
			[point(0, 0), point(tileSize.X * 2, tileSize.Z * 2), point(0, tileSize.Z * 2), point(tileSize.X * 3, 0)],
			block,
			wedge,
			1,
			false,
			false,
		);
		Assert.isFalse(result.success);
	}
}
