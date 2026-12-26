import { BB } from "engine/shared/fixes/BB";

export type PolygonGeometryPoint = {
	readonly position: Vector3;
	readonly normal: Vector3;
};

export type PolygonPlacement = {
	readonly block: Block;
	readonly location: CFrame;
	readonly scale: Vector3;
};

export type PolygonGeometryResult =
	| { readonly success: true; readonly placements: readonly PolygonPlacement[] }
	| { readonly success: false };

type Point2 = { readonly x: number; readonly y: number };
type Triangle = readonly [Vector3, Vector3, Vector3];
type Triangle2 = readonly [Point2, Point2, Point2];
type PolygonPlane = {
	readonly origin: Vector3;
	readonly normal: Vector3;
	readonly axisU: Vector3;
	readonly axisV: Vector3;
	readonly projected: readonly Point2[];
};

const epsilon = 1e-5;
const maximumGridCells = 4096;
const maximumTriangleCellChecks = 100000;
const maximumPlacements = 3000;

const orient2 = (a: Point2, b: Point2, c: Point2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const onSegment = (a: Point2, b: Point2, p: Point2) =>
	math.abs(orient2(a, b, p)) <= epsilon &&
	p.x >= math.min(a.x, b.x) - epsilon &&
	p.x <= math.max(a.x, b.x) + epsilon &&
	p.y >= math.min(a.y, b.y) - epsilon &&
	p.y <= math.max(a.y, b.y) + epsilon;

const segmentsIntersect = (a: Point2, b: Point2, c: Point2, d: Point2) => {
	const abC = orient2(a, b, c);
	const abD = orient2(a, b, d);
	const cdA = orient2(c, d, a);
	const cdB = orient2(c, d, b);

	if (
		((abC > epsilon && abD < -epsilon) || (abC < -epsilon && abD > epsilon)) &&
		((cdA > epsilon && cdB < -epsilon) || (cdA < -epsilon && cdB > epsilon))
	) {
		return true;
	}

	return (
		(math.abs(abC) <= epsilon && onSegment(a, b, c)) ||
		(math.abs(abD) <= epsilon && onSegment(a, b, d)) ||
		(math.abs(cdA) <= epsilon && onSegment(c, d, a)) ||
		(math.abs(cdB) <= epsilon && onSegment(c, d, b))
	);
};

const pointInTriangle = (point: Point2, a: Point2, b: Point2, c: Point2, direction: number) => {
	const ab = orient2(a, b, point) * direction;
	const bc = orient2(b, c, point) * direction;
	const ca = orient2(c, a, point) * direction;
	return ab >= -epsilon && bc >= -epsilon && ca >= -epsilon;
};

const removeDuplicatePoints = (points: readonly Vector3[]) => {
	const cleaned: Vector3[] = [];
	for (const point of points) {
		if (cleaned.size() === 0 || point.sub(cleaned[cleaned.size() - 1]!).Magnitude > epsilon) {
			cleaned.push(point);
		}
	}
	if (cleaned.size() > 1 && cleaned[0]!.sub(cleaned[cleaned.size() - 1]!).Magnitude <= epsilon) {
		cleaned.pop();
	}
	return cleaned;
};

const findPlaneNormal = (points: readonly Vector3[]) => {
	const origin = points[0];
	if (!origin) return;

	for (let i = 1; i < points.size() - 1; i++) {
		for (let j = i + 1; j < points.size(); j++) {
			const cross = points[i]!.sub(origin).Cross(points[j]!.sub(origin));
			if (cross.Magnitude > epsilon) return cross.Unit;
		}
	}
};

const createPolygonPlane = (input: readonly Vector3[]): PolygonPlane | undefined => {
	const points = removeDuplicatePoints(input);
	if (points.size() < 3) return;

	const normal = findPlaneNormal(points);
	if (!normal) return;
	const origin = points[0]!;
	if (points.some((point) => math.abs(point.sub(origin).Dot(normal)) > 0.01)) return;

	const firstEdge = points[1]!.sub(origin);
	if (firstEdge.Magnitude <= epsilon) return;
	const axisU = firstEdge.Unit;
	const axisV = normal.Cross(axisU);
	const projected = points.map((point): Point2 => {
		const relative = point.sub(origin);
		return { x: relative.Dot(axisU), y: relative.Dot(axisV) };
	});

	return { origin, normal, axisU, axisV, projected };
};

const triangulatePolygon = (projected: readonly Point2[]): readonly Triangle2[] | undefined => {
	if (projected.size() < 3) return;
	for (let i = 0; i < projected.size(); i++) {
		const nextI = (i + 1) % projected.size();
		for (let j = i + 1; j < projected.size(); j++) {
			const nextJ = (j + 1) % projected.size();
			if (i === j || nextI === j || nextJ === i) continue;
			if (segmentsIntersect(projected[i]!, projected[nextI]!, projected[j]!, projected[nextJ]!)) return;
		}
	}

	let area = 0;
	for (let i = 0; i < projected.size(); i++) {
		const current = projected[i]!;
		const following = projected[(i + 1) % projected.size()]!;
		area += current.x * following.y - following.x * current.y;
	}
	if (math.abs(area) <= epsilon) return;
	const direction = area > 0 ? 1 : -1;
	const remaining = projected.map((_, index) => index);
	const triangles: Triangle2[] = [];
	let iterations = 0;

	while (remaining.size() > 3 && iterations < projected.size() * projected.size()) {
		iterations++;
		let clipped = false;

		for (let i = 0; i < remaining.size(); i++) {
			const previous = remaining[(i + remaining.size() - 1) % remaining.size()]!;
			const current = remaining[i]!;
			const following = remaining[(i + 1) % remaining.size()]!;
			const a = projected[previous]!;
			const b = projected[current]!;
			const c = projected[following]!;
			if (orient2(a, b, c) * direction <= epsilon) continue;

			let containsVertex = false;
			for (const index of remaining) {
				if (index === previous || index === current || index === following) continue;
				if (pointInTriangle(projected[index]!, a, b, c, direction)) {
					containsVertex = true;
					break;
				}
			}
			if (containsVertex) continue;

			triangles.push([a, b, c]);
			remaining.remove(i);
			clipped = true;
			break;
		}

		if (!clipped) return;
	}

	if (remaining.size() !== 3) return;
	triangles.push([projected[remaining[0]!]!, projected[remaining[1]!]!, projected[remaining[2]!]!]);
	return triangles;
};

const polygonArea = (points: readonly Point2[]) => {
	if (points.size() < 3) return 0;
	let twiceArea = 0;
	for (let index = 0; index < points.size(); index++) {
		const current = points[index]!;
		const following = points[(index + 1) % points.size()]!;
		twiceArea += current.x * following.y - following.x * current.y;
	}
	return math.abs(twiceArea) / 2;
};

const clipPolygon = (
	input: readonly Point2[],
	inside: (point: Point2) => boolean,
	intersection: (first: Point2, second: Point2) => Point2,
) => {
	if (input.size() === 0) return [];
	const output: Point2[] = [];
	let previous = input[input.size() - 1]!;
	let previousInside = inside(previous);

	for (const current of input) {
		const currentInside = inside(current);
		if (currentInside) {
			if (!previousInside) output.push(intersection(previous, current));
			output.push(current);
		} else if (previousInside) {
			output.push(intersection(previous, current));
		}
		previous = current;
		previousInside = currentInside;
	}

	const cleaned: Point2[] = [];
	for (const point of output) {
		const last = cleaned[cleaned.size() - 1];
		if (!last || math.abs(last.x - point.x) > epsilon || math.abs(last.y - point.y) > epsilon) {
			cleaned.push(point);
		}
	}
	if (
		cleaned.size() > 1 &&
		math.abs(cleaned[0]!.x - cleaned[cleaned.size() - 1]!.x) <= epsilon &&
		math.abs(cleaned[0]!.y - cleaned[cleaned.size() - 1]!.y) <= epsilon
	) {
		cleaned.pop();
	}
	return cleaned;
};

const clipPolygonToCell = (polygon: readonly Point2[], minX: number, minY: number, maxX: number, maxY: number) => {
	let clipped = [...polygon];
	clipped = clipPolygon(
		clipped,
		(point) => point.x >= minX - epsilon,
		(first, second) => {
			const amount = (minX - first.x) / (second.x - first.x);
			return { x: minX, y: first.y + (second.y - first.y) * amount };
		},
	);
	clipped = clipPolygon(
		clipped,
		(point) => point.x <= maxX + epsilon,
		(first, second) => {
			const amount = (maxX - first.x) / (second.x - first.x);
			return { x: maxX, y: first.y + (second.y - first.y) * amount };
		},
	);
	clipped = clipPolygon(
		clipped,
		(point) => point.y >= minY - epsilon,
		(first, second) => {
			const amount = (minY - first.y) / (second.y - first.y);
			return { x: first.x + (second.x - first.x) * amount, y: minY };
		},
	);
	return clipPolygon(
		clipped,
		(point) => point.y <= maxY + epsilon,
		(first, second) => {
			const amount = (maxY - first.y) / (second.y - first.y);
			return { x: first.x + (second.x - first.x) * amount, y: maxY };
		},
	);
};

const triangulateConvexPolygon = (points: readonly Point2[]): Triangle2[] => {
	const triangles: Triangle2[] = [];
	for (let index = 1; index < points.size() - 1; index++) {
		const triangle: Triangle2 = [points[0]!, points[index]!, points[index + 1]!];
		if (math.abs(orient2(triangle[0], triangle[1], triangle[2])) > epsilon) triangles.push(triangle);
	}
	return triangles;
};

const liftPoint = (plane: PolygonPlane, point: Point2) =>
	plane.origin.add(plane.axisU.mul(point.x)).add(plane.axisV.mul(point.y));

const createPlacement = (block: Block, center: CFrame, size: Vector3): PolygonPlacement | undefined => {
	const bounds = BB.fromModel(block.model);
	const originalSize = bounds.originalSize;
	if (originalSize.X <= epsilon || originalSize.Y <= epsilon || originalSize.Z <= epsilon) return;

	const scale = size.div(originalSize);
	const modelPivot = block.model.GetPivot();
	const pivotToBoundsCenter = modelPivot.PointToObjectSpace(bounds.center.Position).mul(scale);
	const pivotPosition = center.Position.sub(center.Rotation.VectorToWorldSpace(pivotToBoundsCenter));
	return {
		block,
		location: center.Rotation.add(pivotPosition),
		scale,
	};
};

const createRightTrianglePlacements = (
	wedge: Block,
	right: Vector3,
	firstLegPoint: Vector3,
	secondLegPoint: Vector3,
	planeNormal: Vector3,
	thickness: number,
	overlap: number,
): PolygonPlacement[] | undefined => {
	let legX = firstLegPoint.sub(right);
	let legY = secondLegPoint.sub(right);
	let width = legX.Magnitude;
	let height = legY.Magnitude;
	if (width <= epsilon || height <= epsilon) return [];

	legX = legX.Unit;
	legY = legY.Unit;
	if (math.abs(legX.Dot(legY)) > 0.001) return;
	if (overlap > 0) {
		width += overlap;
		height += overlap;
	}

	const normal = legX.Cross(legY);
	if (normal.Magnitude <= epsilon) return;
	const center = right
		.add(legX.mul(width / 2))
		.add(legY.mul(height / 2))
		.add(planeNormal.mul(thickness / 2));
	// WedgePart extrudes along local X, so its Y/Z profile stays in the shape plane.
	const frame = CFrame.fromMatrix(center, normal.Unit, legY, legX.mul(-1));
	const placement = createPlacement(wedge, frame, new Vector3(thickness, height, width));
	return placement ? [placement] : undefined;
};

const splitTriangle = (triangle: Triangle): readonly (readonly [Vector3, Vector3, Vector3])[] | undefined => {
	const [a, b, c] = triangle;
	const edges = [
		{ start: a, end: b, opposite: c },
		{ start: b, end: c, opposite: a },
		{ start: c, end: a, opposite: b },
	];
	const longest = edges.reduce((best, edge) =>
		edge.end.sub(edge.start).Magnitude > best.end.sub(best.start).Magnitude ? edge : best,
	);
	const base = longest.end.sub(longest.start);
	const baseLengthSquared = base.Dot(base);
	if (baseLengthSquared <= epsilon * epsilon) return;

	const rawProjection = longest.opposite.sub(longest.start).Dot(base) / baseLengthSquared;
	if (rawProjection < -0.001 || rawProjection > 1.001) return;
	const foot = longest.start.add(base.mul(math.clamp(rawProjection, 0, 1)));
	const first = [longest.start, foot, longest.opposite] as const;
	const second = [foot, longest.end, longest.opposite] as const;
	return [first, second];
};

const growTriangle = (triangle: Triangle, overlap: number): Triangle => {
	if (overlap <= 0) return triangle;
	const center = triangle[0].add(triangle[1]).add(triangle[2]).div(3);
	const grow = (point: Vector3) => {
		const delta = point.sub(center);
		if (delta.Magnitude <= epsilon) return point;
		return point.add(delta.Unit.mul(overlap));
	};
	return [grow(triangle[0]), grow(triangle[1]), grow(triangle[2])];
};

const trianglePlacements = (
	wedge: Block,
	triangle: Triangle,
	normal: Vector3,
	thickness: number,
	overlap: number,
): readonly PolygonPlacement[] | undefined => {
	const expanded = growTriangle(triangle, overlap);
	const rightTriangles = splitTriangle(expanded);
	if (!rightTriangles) return;

	const placements: PolygonPlacement[] = [];
	for (const [a, b, c] of rightTriangles) {
		const ab = b.sub(a);
		const ac = c.sub(a);
		const bc = c.sub(b);
		const largest = math.max(ab.Magnitude, ac.Magnitude, bc.Magnitude);
		if (largest <= epsilon) continue;
		if (ab.Cross(ac).Magnitude <= epsilon) continue;

		const candidates = [
			{ right: a, first: b, second: c },
			{ right: b, first: a, second: c },
			{ right: c, first: a, second: b },
		];
		const right = candidates.find((candidate) => {
			const firstLeg = candidate.first.sub(candidate.right);
			const secondLeg = candidate.second.sub(candidate.right);
			return (
				firstLeg.Magnitude > epsilon &&
				secondLeg.Magnitude > epsilon &&
				math.abs(firstLeg.Unit.Dot(secondLeg.Unit)) < 0.001
			);
		});
		if (!right) return;

		const part = createRightTrianglePlacements(
			wedge,
			right.right,
			right.first,
			right.second,
			normal,
			thickness,
			overlap,
		);
		if (!part) return;
		for (const placement of part) placements.push(placement);
	}
	return placements.size() > 0 ? placements : undefined;
};

const createShapePlacements = (
	plane: PolygonPlane,
	triangles: readonly Triangle2[],
	selectedBlock: Block,
	wedge: Block,
	normal: Vector3,
	thickness: number,
	overlap: number,
): readonly PolygonPlacement[] | undefined => {
	const tileSize = BB.fromModel(selectedBlock.model).originalSize;
	const tileWidth = tileSize.X;
	const tileDepth = tileSize.Z;
	if (tileWidth <= epsilon || tileDepth <= epsilon) return;

	const minX = math.min(...plane.projected.map((point) => point.x));
	const maxX = math.max(...plane.projected.map((point) => point.x));
	const minY = math.min(...plane.projected.map((point) => point.y));
	const maxY = math.max(...plane.projected.map((point) => point.y));
	const firstCellX = math.floor(minX / tileWidth);
	const lastCellX = math.ceil(maxX / tileWidth) - 1;
	const firstCellY = math.floor(minY / tileDepth);
	const lastCellY = math.ceil(maxY / tileDepth) - 1;
	const cellCount = (lastCellX - firstCellX + 1) * (lastCellY - firstCellY + 1);
	if (cellCount <= 0 || cellCount > maximumGridCells) return;

	const placements: PolygonPlacement[] = [];
	const fullCellArea = tileWidth * tileDepth;
	const triangleRegions = triangles.map((triangle) => ({
		triangle,
		minX: math.min(triangle[0].x, triangle[1].x, triangle[2].x),
		maxX: math.max(triangle[0].x, triangle[1].x, triangle[2].x),
		minY: math.min(triangle[0].y, triangle[1].y, triangle[2].y),
		maxY: math.max(triangle[0].y, triangle[1].y, triangle[2].y),
	}));
	let triangleCellChecks = 0;
	for (let cellX = firstCellX; cellX <= lastCellX; cellX++) {
		for (let cellY = firstCellY; cellY <= lastCellY; cellY++) {
			const cellMinX = cellX * tileWidth;
			const cellMinY = cellY * tileDepth;
			const cellMaxX = cellMinX + tileWidth;
			const cellMaxY = cellMinY + tileDepth;
			const fragments: Point2[][] = [];
			let coveredArea = 0;
			for (const region of triangleRegions) {
				triangleCellChecks++;
				if (triangleCellChecks > maximumTriangleCellChecks) return;
				if (
					region.maxX <= cellMinX + epsilon ||
					region.minX >= cellMaxX - epsilon ||
					region.maxY <= cellMinY + epsilon ||
					region.minY >= cellMaxY - epsilon
				) {
					continue;
				}
				const clipped = clipPolygonToCell(region.triangle, cellMinX, cellMinY, cellMaxX, cellMaxY);
				const area = polygonArea(clipped);
				if (area <= epsilon) continue;
				fragments.push(clipped);
				coveredArea += area;
			}
			if (coveredArea <= epsilon) continue;

			if (coveredArea >= fullCellArea - math.max(0.0001, fullCellArea * 0.00001)) {
				const center = plane.origin
					.add(plane.axisU.mul((cellMinX + cellMaxX) / 2))
					.add(plane.axisV.mul((cellMinY + cellMaxY) / 2))
					.add(normal.mul(thickness / 2));
				const frame = CFrame.fromMatrix(center, plane.axisU, normal, plane.axisU.Cross(normal));
				const placement = createPlacement(selectedBlock, frame, new Vector3(tileWidth, thickness, tileDepth));
				if (!placement) return;
				placements.push(placement);
			} else {
				for (const fragment of fragments) {
					for (const triangle2 of triangulateConvexPolygon(fragment)) {
						const triangle: Triangle = [
							liftPoint(plane, triangle2[0]),
							liftPoint(plane, triangle2[1]),
							liftPoint(plane, triangle2[2]),
						];
						const triangleResult = trianglePlacements(wedge, triangle, normal, thickness, overlap);
						if (!triangleResult) return;
						for (const placement of triangleResult) {
							placements.push(placement);
							if (placements.size() > maximumPlacements) return;
						}
					}
				}
			}
			if (placements.size() > maximumPlacements) return;
		}
	}

	return placements.size() > 0 ? placements : undefined;
};

const linePlacement = (
	block: Block,
	first: PolygonGeometryPoint,
	second: PolygonGeometryPoint,
	thickness: number,
	flipNormal: boolean,
): PolygonPlacement | undefined => {
	const delta = second.position.sub(first.position);
	const length = delta.Magnitude;
	if (length <= epsilon) return;

	const originalSize = BB.fromModel(block.model).originalSize;
	const sizes = [originalSize.X, originalSize.Y, originalSize.Z];
	const longAxis = sizes.indexOf(math.max(sizes[0]!, sizes[1]!, sizes[2]!));
	if (longAxis < 0) return;

	const direction = delta.Unit;
	let normal = first.normal.add(second.normal);
	if (normal.Magnitude <= epsilon) normal = Vector3.yAxis;
	normal = normal.Unit;
	if (flipNormal) normal = normal.mul(-1);
	normal = normal.sub(direction.mul(normal.Dot(direction)));
	if (normal.Magnitude <= epsilon) {
		const fallback = math.abs(direction.Y) < 0.9 ? Vector3.yAxis : Vector3.xAxis;
		normal = fallback.sub(direction.mul(fallback.Dot(direction)));
	}
	normal = normal.Unit;

	const axes = [Vector3.zero, Vector3.zero, Vector3.zero];
	axes[longAxis] = direction;
	if (longAxis === 0) {
		axes[1] = normal;
		axes[2] = direction.Cross(normal).Unit;
	} else if (longAxis === 1) {
		axes[2] = normal;
		axes[0] = direction.Cross(normal).Unit;
	} else {
		axes[1] = normal;
		axes[0] = normal.Cross(direction).Unit;
	}

	const center = first.position.add(second.position).div(2);
	const frame = CFrame.fromMatrix(center, axes[0]!, axes[1]!, axes[2]!);
	const targetSize = new Vector3(
		longAxis === 0 ? length : thickness,
		longAxis === 1 ? length : thickness,
		longAxis === 2 ? length : thickness,
	);
	return createPlacement(block, frame, targetSize);
};

export namespace PolygonGeometry {
	export const maximumPoints = 64;

	export function create(
		mode: "line" | "triangle" | "shape",
		points: readonly PolygonGeometryPoint[],
		selectedBlock: Block,
		wedgeBlock: Block | undefined,
		thickness: number,
		gapFill: boolean,
		flipNormal: boolean,
	): PolygonGeometryResult {
		if (
			thickness !== thickness ||
			math.abs(thickness) === math.huge ||
			thickness <= 0 ||
			points.size() < 2 ||
			points.size() > maximumPoints
		) {
			return { success: false };
		}

		if (mode === "line") {
			if (points.size() !== 2) return { success: false };
			const placement = linePlacement(selectedBlock, points[0]!, points[1]!, thickness, flipNormal);
			return placement ? { success: true, placements: [placement] } : { success: false };
		}

		if (!wedgeBlock) return { success: false };
		if (mode === "triangle" && points.size() !== 3) return { success: false };
		if (mode === "shape" && points.size() < 3) return { success: false };
		const plane = createPolygonPlane(points.map((point) => point.position));
		if (!plane) return { success: false };
		const triangles2 = triangulatePolygon(plane.projected);
		if (!triangles2) return { success: false };
		const normal = flipNormal ? plane.normal.mul(-1) : plane.normal;
		const overlap = gapFill ? math.min(0.002, math.max(0.0001, thickness * 0.01)) : 0;

		if (mode === "shape") {
			const placements = createShapePlacements(
				plane,
				triangles2,
				selectedBlock,
				wedgeBlock,
				normal,
				thickness,
				overlap,
			);
			return placements ? { success: true, placements } : { success: false };
		}

		const triangle: Triangle = [
			liftPoint(plane, triangles2[0]![0]),
			liftPoint(plane, triangles2[0]![1]),
			liftPoint(plane, triangles2[0]![2]),
		];
		const placements = trianglePlacements(wedgeBlock, triangle, normal, thickness, overlap);
		return placements && placements.size() > 0 ? { success: true, placements } : { success: false };
	}
}
