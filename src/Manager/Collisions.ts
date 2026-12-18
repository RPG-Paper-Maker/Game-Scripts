/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { Constants, CUSTOM_SHAPE_KIND, Mathf, ORIENTATION } from '../Common';
import {
	CollisionSquare,
	CustomGeometry,
	Game,
	MapObject,
	MapPortion,
	Mountain,
	Portion,
	Position,
	StructMapElementCollision,
} from '../Core';
import { Data, Manager, Model, Scene } from '../index';

/** A static map element collision box, transformed once. */
type CachedCollisionBox = {
	box: THREE.Box3;
	vertices: Float32Array;
	normals: Float32Array;
};

/** @class
 *  The collisions manager.
 *  @static
 */
class Collisions {
	public static SPATIAL_HASH_CELL_SIZE = 8;
	public static BB_MATERIAL = new THREE.MeshBasicMaterial();
	public static BB_MATERIAL_DETECTION = new THREE.MeshBasicMaterial();
	public static BB_MATERIAL_TRIGGER = new THREE.MeshBasicMaterial();
	public static BB_EMPTY_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
	public static BB_BOX = Collisions.createBox();
	public static BB_ORIENTED_BOX = Collisions.createOrientedBox();
	private static BB_BOX_DETECTION = Collisions.createBox(true);
	public static BB_BOX_DEFAULT_DETECTION = Collisions.createBox(true);
	public static currentCustomObject3D: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]> = null;
	private static _scratchVertex = new THREE.Vector3();
	private static _scratchNormal = new THREE.Vector3();
	private static _raycaster = new THREE.Raycaster();
	private static _scratchCustomCenter = new THREE.Vector3();
	private static _scratchCustomMatrix = new THREE.Matrix4();
	private static _scratchCheckPortion: Portion = null;
	private static _scratchCheckPosition: Position = null;
	private static _scratchMtnPoint = new THREE.Vector2();
	private static _scratchMtnPtA = new THREE.Vector2();
	private static _scratchMtnPtB = new THREE.Vector2();
	private static _scratchMtnPtC = new THREE.Vector2();
	private static _scratchMtnPA = new THREE.Vector3();
	private static _scratchMtnPB = new THREE.Vector3();
	private static _scratchMtnPC = new THREE.Vector3();
	private static _scratchMtnPlane = new THREE.Plane();
	private static _scratchMtnRay = new THREE.Ray();
	private static _scratchMtnNewPosition = new THREE.Vector3();
	private static _scratchMtnJPosition: Position = null;
	private static _scratchDirection = new THREE.Vector3();
	private static _scratchJPositionBefore: Position = null;
	private static _scratchJPositionAfter: Position = null;
	private static _scratchPositionBeforePlus = new THREE.Vector3();
	private static _scratchPositionAfterPlus = new THREE.Vector3();
	private static _scratchPositionBottom = new THREE.Vector3();
	private static _scratchPositionBottomAfter = new THREE.Vector3();
	private static _scratchEuler = new THREE.Euler();
	private static _scratchEulerCenter = new THREE.Vector3();
	private static _scratchCollisionList: StructMapElementCollision[] = [];
	private static _scratchPortion: Portion = null;
	private static _pendingBBFlash: Array<{ scene: THREE.Scene; box: THREE.Mesh }> = [];
	private static _unitBoxVertices: Float32Array = null;
	private static _unitBoxNormals: Float32Array = null;
	private static _collisionBoxCache = new WeakMap<number[], CachedCollisionBox>();

	constructor() {
		throw new Error('This is a static class');
	}

	/**
	 *  Initialize necessary collisions.
	 *  @static
	 */
	static initialize() {
		this.BB_BOX_DETECTION.geometry.boundingBox = new THREE.Box3();
		this._scratchCheckPortion = new Portion(0, 0, 0);
		this._scratchCheckPosition = new Position(0, 0, 0);
		this._scratchMtnJPosition = new Position(0, 0, 0);
		this._scratchJPositionBefore = new Position(0, 0, 0);
		this._scratchJPositionAfter = new Position(0, 0, 0);
		this._scratchPortion = new Portion(0, 0, 0);
	}

	/**
	 *  Create a box for bounding box.
	 *  @static
	 *  @returns {THREE.Mesh}
	 */
	static createBox(detection: boolean = false): THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]> {
		const box = new THREE.Mesh(
			CustomGeometry.createBox(1, 1, 1),
			detection ? this.BB_MATERIAL_DETECTION : this.BB_MATERIAL,
		);
		box['previousTranslate'] = [0, 0, 0];
		box['previousRotate'] = [0, 0, 0];
		box['previousScale'] = [1, 1, 1];
		box['previousIsFix'] = false;
		box['previousCenter'] = [0, 0, 0];
		return box;
	}

	/**
	 *  Create an oriented box for bounding box.
	 *  @static
	 *  @returns {THREE.Mesh}
	 */
	static createOrientedBox(): THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]> {
		const box = new THREE.Mesh(CustomGeometry.createBox(1, 1, 1), this.BB_MATERIAL);
		box['previousTranslate'] = [0, 0, 0];
		box['previousRotate'] = [0, 0, 0];
		box['previousScale'] = [1, 1, 1];
		box['previousCenter'] = [0, 0, 0];
		box.geometry.rotateY(Math.PI / 4);
		return box;
	}

	/**
	 * Reset reusable collision probe meshes after unloading a map. This avoids
	 * carrying zero-scale or disposed geometry state into the next map.
	 */
	static resetBBBoxes() {
		this.flushBBFlash();
		this.BB_BOX.geometry?.dispose();
		this.BB_ORIENTED_BOX.geometry?.dispose();
		this.BB_BOX_DETECTION.geometry?.dispose();
		this.BB_BOX_DEFAULT_DETECTION.geometry?.dispose();
		this.BB_BOX = Collisions.createBox();
		this.BB_ORIENTED_BOX = Collisions.createOrientedBox();
		this.BB_BOX_DETECTION = Collisions.createBox(true);
		this.BB_BOX_DETECTION.geometry.boundingBox = new THREE.Box3();
		this.BB_BOX_DEFAULT_DETECTION = Collisions.createBox(true);
	}

	/**
	 * Restore a reusable probe to its unit-box vertices before applying a new
	 * transform. This avoids relying on the previous inverse transform.
	 */
	private static resetBoxGeometry(box: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>) {
		if (!this._unitBoxVertices) {
			const geometry = CustomGeometry.createBox(1, 1, 1);
			this._unitBoxVertices = new Float32Array(geometry.getVertices());
			this._unitBoxNormals = new Float32Array(geometry.getNormals());
			geometry.dispose();
		}
		const position = box.geometry.getAttribute('position') as THREE.BufferAttribute;
		position.copyArray(this._unitBoxVertices);
		position.needsUpdate = true;
		const normal = box.geometry.getAttribute('normal') as THREE.BufferAttribute;
		normal.copyArray(this._unitBoxNormals);
		normal.needsUpdate = true;
	}

	/**
	 * Replace any non-finite (NaN / Infinity) entry of a bounding box parameter
	 * list with 0 so a corrupted tile cannot poison the shared probe geometry
	 * with NaN vertices (which spams "Computed min/max have NaN values").
	 */
	private static sanitizeBoundingBox(boundingBox: number[]) {
		for (let i = 0, l = boundingBox.length; i < l; i++) {
			if (!Number.isFinite(boundingBox[i])) {
				boundingBox[i] = 0;
			}
		}
	}

	/**
	 *  Apply transform for lands bounding box.
	 *  @static
	 *  @param {THREE.Mesh} box - The mesh bounding box
	 *  @param {number[]} boundingBox - The bounding box list parameters
	 */
	static applyBoxLandTransforms(box: THREE.Mesh, boundingBox: number[]) {
		this.sanitizeBoundingBox(boundingBox);
		this.resetBoxGeometry(box as THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>);
		// Update to the new ones
		box.geometry.scale(boundingBox[3], boundingBox[5] ?? 1, boundingBox[4]);
		box.geometry.translate(boundingBox[0], boundingBox[1], boundingBox[2]);
		// Register previous transforms to current
		box['previousTranslate'] = [boundingBox[0], boundingBox[1], boundingBox[2]];
		box['previousRotate'] = [0, 0, 0];
		box['previousScale'] = [boundingBox[3], boundingBox[5] ?? 1, boundingBox[4]];
		box['previousCenter'] = [0, 0, 0];
		// Update geometry now
		box.updateMatrixWorld();
		// Compute bounding box
		box.geometry.computeBoundingBox();
	}

	/**
	 *  Apply transform for sprite bounding box.
	 *  @static
	 *  @param {THREE.Mesh} box - The mesh bounding box
	 *  @param {number[]} boundingBox - The bounding box list parameters
	 */
	static applyBoxSpriteTransforms(
		box: THREE.Mesh,
		boundingBox: number[],
		isFixSprite: boolean = false,
		center = [0, 0, 0],
	) {
		// Avoid NaN values if scale values are 0
		this.sanitizeBoundingBox(boundingBox);
		boundingBox[3] = Mathf.nearZeroValue(boundingBox[3]);
		boundingBox[4] = Mathf.nearZeroValue(boundingBox[4]);
		boundingBox[5] = Mathf.nearZeroValue(boundingBox[5]);

		this.resetBoxGeometry(box as THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>);
		const geometry = <CustomGeometry>box.geometry;
		// Update to the new ones
		box.geometry.scale(boundingBox[3], boundingBox[4], boundingBox[5]);
		const sc = Collisions._scratchEulerCenter;
		sc.set(center[0], center[1], center[2]);
		const se = Collisions._scratchEuler;
		se.set(
			(boundingBox[7] * Math.PI) / 180.0,
			(boundingBox[6] * Math.PI) / 180.0,
			(boundingBox[8] * Math.PI) / 180.0,
			'XYZ',
		);
		geometry.rotateFromEuler(se, sc);
		box.geometry.translate(boundingBox[0] - center[0], boundingBox[1] - center[1], boundingBox[2] - center[2]);

		// Register previous transforms to current
		box['previousTranslate'][0] = boundingBox[0];
		box['previousTranslate'][1] = boundingBox[1];
		box['previousTranslate'][2] = boundingBox[2];
		box['previousRotate'][0] = boundingBox[6];
		box['previousRotate'][1] = boundingBox[7];
		box['previousRotate'][2] = boundingBox[8];
		box['previousScale'][0] = boundingBox[3];
		box['previousScale'][1] = boundingBox[4];
		box['previousScale'][2] = boundingBox[5];
		box['previousIsFix'] = isFixSprite;
		box['previousCenter'] = center;

		// Update geometry now
		box.updateMatrixWorld();

		// Compute bounding box
		box.geometry.computeBoundingBox();
	}

	/**
	 *  Apply transform for oriented bounding box.
	 *  @static
	 *  @param {THREE.Mesh} box - The mesh bounding box
	 *  @param {number[]} boundingBox - The bounding box list parameters
	 */
	static applyOrientedBoxTransforms(box: THREE.Mesh, boundingBox: number[], center = [0, 0, 0]) {
		this.sanitizeBoundingBox(boundingBox);
		let size = boundingBox[3] / Math.sqrt(2);

		// Avoid NaN values if scale values are 0
		size = Mathf.nearZeroValue(size);
		boundingBox[4] = Mathf.nearZeroValue(boundingBox[4]);

		this.resetBoxGeometry(box as THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>);
		const geometry = <CustomGeometry>box.geometry;
		// Update to the new ones
		box.geometry.scale(size, boundingBox[4], size);
		box.geometry.rotateY(Math.PI / 4);
		const sc = Collisions._scratchEulerCenter;
		sc.set(center[0], center[1], center[2]);
		const se = Collisions._scratchEuler;
		se.set(
			(boundingBox[7] * Math.PI) / 180.0,
			(boundingBox[6] * Math.PI) / 180.0,
			(boundingBox[8] * Math.PI) / 180.0,
			'XYZ',
		);
		geometry.rotateFromEuler(se, sc);
		box.geometry.translate(boundingBox[0], boundingBox[1], boundingBox[2]);

		// Register previous transforms to current
		box['previousTranslate'][0] = boundingBox[0];
		box['previousTranslate'][1] = boundingBox[1];
		box['previousTranslate'][2] = boundingBox[2];
		box['previousRotate'][0] = boundingBox[6];
		box['previousRotate'][1] = boundingBox[7];
		box['previousRotate'][2] = boundingBox[8];
		box['previousScale'][0] = size;
		box['previousScale'][1] = boundingBox[4];
		box['previousScale'][2] = size;
		box['previousCenter'] = center;

		// Update geometry now
		box.updateMatrixWorld();

		// Compute bounding box
		box.geometry.computeBoundingBox();
	}

	/**
	 *  Get a bounding box mesh. When showBB is true, create a temporary visible
	 *  copy that flashes in the scene.
	 *  @static
	 *  @returns {THREE.Mesh}
	 */
	static getBBBox(): THREE.Mesh {
		if (Data.Systems.showBB) {
			const box = Collisions.createBox();
			this.BB_BOX = box;
			const scene = Scene.Map.current.scene;
			scene.add(box);
			this._pendingBBFlash.push({ scene, box });
		}
		return this.BB_BOX;
	}

	/**
	 *  Get an oriented bounding box mesh. When showBB is true, create a
	 *  temporary visible copy that flashes in the scene.
	 *  @static
	 *  @returns {THREE.Mesh}
	 */
	static getBBOrientedBox(): THREE.Mesh {
		if (Data.Systems.showBB) {
			const box = Collisions.createOrientedBox();
			this.BB_ORIENTED_BOX = box;
			const scene = Scene.Map.current.scene;
			scene.add(box);
			this._pendingBBFlash.push({ scene, box });
		}
		return this.BB_ORIENTED_BOX;
	}

	/**
	 *  Get a bounding box mesh for detection. Keep the same existing one or
	 *  force creating a new one for cases you need several.
	 *  @static
	 *  @param {number} [force=false]
	 *  @returns {THREE.Mesh}
	 */
	static getBBBoxDetection(force: boolean = false): THREE.Mesh {
		if (Data.Systems.showBB && !force) {
			const box = Collisions.createBox(true);
			this.BB_BOX_DETECTION = box;
			box.geometry.boundingBox = new THREE.Box3();
			const scene = Scene.Map.current.scene;
			scene.add(box);
			this._pendingBBFlash.push({ scene, box });
		}
		return this.BB_BOX_DETECTION;
	}

	/**
	 *  Remove all BB flash meshes queued from the previous frame. Call once
	 *  per frame before any collision checks begin.
	 */
	static flushBBFlash() {
		for (const { scene, box } of this._pendingBBFlash) {
			scene.remove(box);
			box.geometry.dispose();
		}
		this._pendingBBFlash = [];
	}

	/**
	 *  Indicate if min and max are overlapping.
	 *  @static
	 *  @param {number} minA
	 *  @param {number} maxA
	 *  @param {number} minB
	 *  @param {number} maxB
	 *  @returns {boolean}
	 */
	static isOverlapping(minA: number, maxA: number, minB: number, maxB: number): boolean {
		return minA <= maxB && minB <= maxA;
	}

	/**
	 *  Check collision between two OBB.
	 *  @static
	 *  @param {Core.CustomGeometry} shapeA - First shape
	 *  @param {Core.CustomGeometry} shapeB - Second shape
	 *  @param {boolean} deepCheck - if false, only check bounding box
	 *  @returns {boolean}
	 */
	static obbVSobb(shapeA: CustomGeometry, shapeB: CustomGeometry, deepCheck = true): boolean {
		const bbIntersect = shapeA.boundingBox.intersectsBox(shapeB.boundingBox);
		if (!deepCheck && bbIntersect) {
			return true;
		}
		if (!bbIntersect) {
			return false;
		}
		const facesA = shapeA.getNormals();
		const facesB = shapeB.getNormals();
		const verticesA = shapeA.getVertices();
		const verticesB = shapeB.getVertices();
		const lA = verticesA.length;
		const lB = verticesB.length;
		if (!this.checkNormals(facesA, verticesA, verticesB, lA, lB)) {
			return false;
		}
		if (!this.checkNormals(facesB, verticesA, verticesB, lA, lB)) {
			return false;
		}
		return true;
	}

	/**
	 *  Check collision between an OBB and a cached static collision box.
	 *  @static
	 *  @param {Core.CustomGeometry} shapeA - The moving shape
	 *  @param {CachedCollisionBox} shapeB - The static box
	 *  @returns {boolean}
	 */
	static obbVSCachedBox(shapeA: CustomGeometry, shapeB: CachedCollisionBox): boolean {
		if (!shapeA.boundingBox.intersectsBox(shapeB.box)) {
			return false;
		}
		const verticesA = shapeA.getVertices();
		const verticesB = shapeB.vertices;
		const lA = verticesA.length;
		const lB = verticesB.length;
		return (
			this.checkNormals(shapeA.getNormals(), verticesA, verticesB, lA, lB) &&
			this.checkNormals(shapeB.normals, verticesA, verticesB, lA, lB)
		);
	}

	/**
	 *  Get the transformed box of a static sprite or object 3D collision, computed once.
	 *  @static
	 *  @param {number[]} boundingBox - The bounding box values
	 *  @param {boolean} fix - Indicate if the sprite is fix or not
	 *  @param {number[]} [center]
	 *  @returns {CachedCollisionBox}
	 */
	static getCachedCollisionBox(boundingBox: number[], fix: boolean, center?: number[]): CachedCollisionBox {
		let cached = this._collisionBoxCache.get(boundingBox);
		if (cached === undefined) {
			const box = fix ? this.BB_BOX : this.BB_ORIENTED_BOX;
			if (fix) {
				this.applyBoxSpriteTransforms(box, boundingBox, true, center);
			} else {
				this.applyOrientedBoxTransforms(box, boundingBox, center);
			}
			const geometry = box.geometry as CustomGeometry;
			cached = {
				box: geometry.boundingBox.clone(),
				vertices: this.uniqueVectors(geometry.getVertices(), false),
				normals: this.uniqueVectors(geometry.getNormals(), true),
			};
			this._collisionBoxCache.set(boundingBox, cached);
		}
		return cached;
	}

	/**
	 *  Remove the duplicated vectors of a flat xyz list.
	 *  @static
	 *  @param {ArrayLike<number>} values - The xyz values
	 *  @param {boolean} axis - Also remove the opposite vectors
	 *  @returns {Float32Array}
	 */
	private static uniqueVectors(values: ArrayLike<number>, axis: boolean): Float32Array {
		const result: number[] = [];
		for (let i = 0, l = values.length; i < l; i += 3) {
			const x = values[i];
			const y = values[i + 1];
			const z = values[i + 2];
			let found = false;
			for (let j = 0, m = result.length; j < m && !found; j += 3) {
				found =
					(result[j] === x && result[j + 1] === y && result[j + 2] === z) ||
					(axis && result[j] === -x && result[j + 1] === -y && result[j + 2] === -z);
			}
			if (!found) {
				result.push(x, y, z);
			}
		}
		return new Float32Array(result);
	}

	/**
	 *  Check the fnormals for OBB collision.
	 *  @static
	 *  @param {ArrayLike<number>} normals - The normals to check
	 *  @param {THREE.Vector3[]} verticesA - First vertices to check
	 *  @param {THREE.Vector3[]} verticesB - Second vertices to check
	 *  @param {number} lA - The first vertices length
	 *  @param {number} lB - The second vertices length
	 *  @returns {boolean}
	 */
	static checkNormals(
		normals: ArrayLike<number>,
		verticesA: ArrayLike<number>,
		verticesB: ArrayLike<number>,
		lA: number,
		lB: number,
	): boolean {
		const sn = Collisions._scratchNormal;
		for (let i = 0, l = normals.length; i < l; i += 3) {
			if (
				i > 0 &&
				normals[i] === normals[i - 3] &&
				normals[i + 1] === normals[i - 2] &&
				normals[i + 2] === normals[i - 1]
			) {
				continue;
			}
			sn.set(normals[i], normals[i + 1], normals[i + 2]);
			if (!this.overlapOnThisNormal(verticesA, verticesB, lA, lB, sn)) {
				return false;
			}
		}
		return true;
	}

	/**
	 *  Check if vertices overlap on one of the faces normal.
	 *  @static
	 *  @param {ArrayLike<number>} verticesA - First vertices to check
	 *  @param {ArrayLike<number>} verticesB - Second vertices to check
	 *  @param {number} lA - The first vertices length
	 *  @param {number} lB - The second vertices length
	 *  @param {Core.THREE.Vector3} normal - The face normal
	 *  @returns {boolean}
	 */
	static overlapOnThisNormal(
		verticesA: ArrayLike<number>,
		verticesB: ArrayLike<number>,
		lA: number,
		lB: number,
		normal: THREE.Vector3,
	): boolean {
		const nl = normal.length();
		const nx = normal.x / nl;
		const ny = normal.y / nl;
		const nz = normal.z / nl;

		// We test each vertex of A
		let minA = Infinity;
		let maxA = -Infinity;
		let i: number, buffer: number;
		for (i = 0; i < lA; i += 3) {
			buffer = verticesA[i] * nx + verticesA[i + 1] * ny + verticesA[i + 2] * nz;
			if (buffer < minA) {
				minA = buffer;
			}
			if (buffer > maxA) {
				maxA = buffer;
			}
		}

		// We test each vertex of B
		let minB = Infinity;
		let maxB = -Infinity;
		for (i = 0; i < lB; i += 3) {
			buffer = verticesB[i] * nx + verticesB[i + 1] * ny + verticesB[i + 2] * nz;
			if (buffer < minB) {
				minB = buffer;
			}
			if (buffer > maxB) {
				maxB = buffer;
			}
		}

		// We test if there is overlaping
		return this.isOverlapping(minA, maxA, minB, maxB);
	}

	/**
	 *  Check collision ray.
	 *  @static
	 *  @param {THREE.Vector3} positionBefore - The position before collision
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  @param {MapObject} object - The map object to test collision
	 *  @returns {boolean}
	 */
	static checkRay(
		positionBefore: THREE.Vector3,
		positionAfter: THREE.Vector3,
		object: MapObject,
		bbSettings: number[],
		reverseTestObjects: boolean = false,
	): [boolean, number, ORIENTATION] {
		const direction = Collisions._scratchDirection.subVectors(positionAfter, positionBefore).normalize();
		const jpositionBefore = Collisions._scratchJPositionBefore;
		jpositionBefore.x = Math.floor(positionBefore.x);
		jpositionBefore.y = Math.floor(positionBefore.y);
		jpositionBefore.z = Math.floor(positionBefore.z);
		const jpositionAfter = Collisions._scratchJPositionAfter;
		jpositionAfter.x = Math.floor(positionAfter.x);
		jpositionAfter.y = Math.floor(positionAfter.y);
		jpositionAfter.z = Math.floor(positionAfter.z);
		const positionBeforePlus = Collisions._scratchPositionBeforePlus;
		const positionAfterPlus = Collisions._scratchPositionAfterPlus;
		const checkedSprites = new Set<StructMapElementCollision>();
		const checkedObjects3D = new Set<StructMapElementCollision>();
		let yMountain = null;
		const mountainCollisionHeight = (Data.Systems.mountainCollisionHeight.getValue() as number) / Data.Systems.SQUARE_SIZE;
		const pixel = 1 / Data.Systems.SQUARE_SIZE;

		// Squares to inspect according to the direction of the object
		let [startI, endI, startJ, endJ, startK, endK] = object.getSquaresBB();
		const bounds = object.currentBoundingBox?.geometry.boundingBox;
		if (bounds) {
			const tileX = Math.floor(positionAfter.x);
			const tileZ = Math.floor(positionAfter.z);
			startI = Math.max(startI, Math.floor(bounds.min.x) - tileX - 1);
			endI = Math.min(endI, Math.floor(bounds.max.x) - tileX + 1);
			startK = Math.max(startK, Math.floor(bounds.min.z) - tileZ - 1);
			endK = Math.min(endK, Math.floor(bounds.max.z) - tileZ + 1);
		}

		// Test objects
		if (reverseTestObjects) {
			const result = this.checkObjectsRay(positionAfter, object);
			if (result !== null) {
				return result;
			}
		}

		// Check collision outside
		let block = false;
		let i: number,
			j: number,
			k: number,
			i2: number,
			j2: number,
			k2: number,
			mapPortion: MapPortion,
			result: [boolean, number, ORIENTATION];
		const chunkSize = Constants.PORTION_SIZE;
		const cp = Scene.Map.current.currentPortion;
		const lp = Collisions._scratchCheckPortion;
		const jp = Collisions._scratchCheckPosition;
		for (i = startI; i <= endI; i++) {
			for (j = startJ; j <= endJ; j++) {
				for (k = startK; k <= endK; k++) {
					positionAfterPlus.set(
						positionAfter.x + i,
						positionAfter.y + j,
						positionAfter.z + k,
					);
					lp.x = Math.floor(positionAfterPlus.x / chunkSize) - cp.x;
					lp.y = Math.floor(positionAfterPlus.y / chunkSize) - cp.y;
					lp.z = Math.floor(positionAfterPlus.z / chunkSize) - cp.z;
					mapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y, lp.z);
					if (mapPortion) {
						jp.x = jpositionAfter.x + i;
						jp.y = jpositionAfter.y + j;
						jp.z = jpositionAfter.z + k;
						result = this.check(
							mapPortion,
							jpositionBefore,
							jp,
							positionAfter,
							object,
							direction,
							checkedSprites,
							checkedObjects3D,
						);
						if (result[0] === null) {
							// If not already climbing, be sure that the before position can colide with climbling sprite
							if (!object.isClimbing) {
								object.updateMeshBBPosition(object.currentBoundingBox, bbSettings, positionBefore);
								for (i2 = startI; i2 <= endI; i2++) {
									for (j2 = startJ; j2 <= endJ; j2++) {
										for (k2 = startK; k2 <= endK; k2++) {
											positionBeforePlus.set(
												positionBefore.x + i2,
												positionBefore.y + j2,
												positionBefore.z + k2,
											);
											lp.x = Math.floor(positionBeforePlus.x / chunkSize) - cp.x;
											lp.y = Math.floor(positionBeforePlus.y / chunkSize) - cp.y;
											lp.z = Math.floor(positionBeforePlus.z / chunkSize) - cp.z;
											mapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y, lp.z);
											if (mapPortion) {
												jp.x = jpositionBefore.x + i2;
												jp.y = jpositionBefore.y + j2;
												jp.z = jpositionBefore.z + k2;
												const [b, y] = this.checkSprites(mapPortion, jp, object);
												// If before and after collides, get up!
												if (b === null) {
													object.updateMeshBBPosition(
														object.currentBoundingBox,
														bbSettings,
														positionAfter,
													);
													return [null, y, result[2]];
												}
											}
										}
									}
								}
								object.updateMeshBBPosition(object.currentBoundingBox, bbSettings, positionAfter);
								return [false, null, ORIENTATION.NONE];
							}
							return [result[0], result[1], result[2]];
						}
						if (result[0]) {
							block = true;
						}
						if (result[1] !== null) {
							if (yMountain === null || yMountain < result[1]) {
								yMountain = result[1];
							}
						}
					}
				}
			}
		}
		if (block && yMountain === null) {
			return [true, null, ORIENTATION.NONE];
		}

		// Test objects
		if (!reverseTestObjects) {
			const result = this.checkObjectsRay(positionAfter, object);
			if (result !== null) {
				return result;
			}
		}

		if (object.ignoreFloor) {
			return [false, yMountain, ORIENTATION.NONE];
		}

		// Check empty square or square mountain height possible down
		lp.x = Math.floor(positionAfter.x / chunkSize) - cp.x;
		lp.y = Math.floor(positionAfter.y / chunkSize) - cp.y;
		lp.z = Math.floor(positionAfter.z / chunkSize) - cp.z;
		mapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y, lp.z);
		let floors: number[];
		if (mapPortion) {
			floors =
				mapPortion.squareNonEmpty[jpositionAfter.x % Constants.PORTION_SIZE][
					jpositionAfter.z % Constants.PORTION_SIZE
				];
			const otherMapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y + 1, lp.z);
			if (otherMapPortion) {
				floors = floors.concat(
					otherMapPortion.squareNonEmpty[jpositionAfter.x % Constants.PORTION_SIZE][
						jpositionAfter.z % Constants.PORTION_SIZE
					],
				);
			}
			if (yMountain === null && floors.indexOf(positionAfter.y) === -1) {
				const l = floors.length;
				if (l === 0) {
					return [true, null, ORIENTATION.NONE];
				} else {
					let maxY = null;
					const limitY =
						object.currentBoundingBox === null ? -Infinity : positionAfter.y - mountainCollisionHeight;
					let temp: number;
					for (i = 0; i < l; i++) {
						temp = floors[i];
						if (temp <= positionAfter.y + mountainCollisionHeight && temp >= limitY) {
							if (maxY === null) {
								maxY = temp;
							} else {
								if (maxY < temp) {
									maxY = temp;
								}
							}
						}
					}
					if (maxY === null) {
						// redo with before pos for going down two following height angled
						lp.x = Math.floor(positionBefore.x / chunkSize) - cp.x;
						lp.y = Math.floor(positionBefore.y / chunkSize) - cp.y;
						lp.z = Math.floor(positionBefore.z / chunkSize) - cp.z;
						mapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y, lp.z);
						if (mapPortion) {
							floors =
								mapPortion.squareNonEmpty[jpositionBefore.x % Constants.PORTION_SIZE][
									jpositionBefore.z % Constants.PORTION_SIZE
								];
							const otherMapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y + 1, lp.z);
							if (otherMapPortion) {
								floors = floors.concat(
									otherMapPortion.squareNonEmpty[jpositionBefore.x % Constants.PORTION_SIZE][
										jpositionBefore.z % Constants.PORTION_SIZE
									],
								);
							}
							if (yMountain === null && floors.indexOf(positionBefore.y) === -1) {
								const l = floors.length;
								if (l === 0) {
									return [null, null, ORIENTATION.NONE];
								} else {
									let maxY = null;
									const limitY = positionBefore.y - mountainCollisionHeight;
									let temp: number;
									for (i = 0; i < l; i++) {
										temp = floors[i];
										if (temp <= positionBefore.y + mountainCollisionHeight && temp >= limitY) {
											if (maxY === null) {
												maxY = temp;
											} else {
												if (maxY < temp) {
													maxY = temp;
												}
											}
										}
									}
									if (maxY === null) {
										if (object.orientation === object.previousOrientation) {
											// If non empty square on front of object, then force move front
											const positionFront = positionBefore.clone();
											switch (object.orientationEye) {
												case ORIENTATION.NORTH:
													positionFront.setZ(positionFront.z - 0.5);
													break;
												case ORIENTATION.SOUTH:
													positionFront.setZ(positionFront.z + 0.5);
													break;
												case ORIENTATION.WEST:
													positionFront.setX(positionFront.x - 0.5);
													break;
												case ORIENTATION.EAST:
													positionFront.setX(positionFront.x + 0.5);
													break;
											}
											lp.x = Math.floor(positionFront.x / chunkSize) - cp.x;
											lp.y = Math.floor(positionFront.y / chunkSize) - cp.y;
											lp.z = Math.floor(positionFront.z / chunkSize) - cp.z;
											mapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y, lp.z);
											if (mapPortion) {
												floors =
													mapPortion.squareNonEmpty[
														Math.floor(positionFront.x) %
															Constants.PORTION_SIZE
													][
														Math.floor(positionFront.z) %
															Constants.PORTION_SIZE
													];
												if (floors.length > 0) {
													for (const y of floors) {
														if (y === positionFront.y) {
															return [false, null, ORIENTATION.NONE];
														}
													}
												}
											}
										}
										// Check if climbing stuff in 1 px bottom
										const positionBottom = Collisions._scratchPositionBottom.set(
											positionBefore.x,
											positionBefore.y - pixel,
											positionBefore.z,
										);
										for (i = startI; i <= endI; i++) {
											for (j = startJ; j <= endJ; j++) {
												for (k = startK; k <= endK; k++) {
													positionBeforePlus.set(
														positionBefore.x + i,
														positionBefore.y + j - pixel,
														positionBefore.z + k,
													);
													lp.x = Math.floor(positionBeforePlus.x / chunkSize) - cp.x;
													lp.y = Math.floor(positionBeforePlus.y / chunkSize) - cp.y;
													lp.z = Math.floor(positionBeforePlus.z / chunkSize) - cp.z;
													mapPortion = Scene.Map.current.getMapPortion(lp.x, lp.y, lp.z);
													if (mapPortion) {
														jp.x = Math.floor(positionBeforePlus.x);
														jp.y = Math.floor(positionBeforePlus.y);
														jp.z = Math.floor(positionBeforePlus.z);
														const climbingUp = object.isClimbingUp;
														object.isClimbingUp = false;
														object.updateMeshBBPosition(
															object.currentBoundingBox,
															bbSettings,
															positionBottom,
														);
														let [b, y, o] = this.checkSprites(mapPortion, jp, object);
														if (b === null) {
															// Check if after moving the collision still occurs. If not, go down
															const positionBottomAfter =
																Collisions._scratchPositionBottomAfter.set(
																	positionAfter.x,
																	positionAfter.y - pixel,
																	positionAfter.z,
																);
															for (i2 = startI; i2 <= endI; i2++) {
																for (j2 = startJ; j2 <= endJ; j2++) {
																	for (k2 = startK; k2 <= endK; k2++) {
																		positionAfterPlus.set(
																			positionAfter.x + i2,
																			positionAfter.y + j2 - pixel,
																			positionAfter.z + k2,
																		);
																		lp.x =
																			Math.floor(
																				positionAfterPlus.x / chunkSize,
																			) - cp.x;
																		lp.y =
																			Math.floor(
																				positionAfterPlus.y / chunkSize,
																			) - cp.y;
																		lp.z =
																			Math.floor(
																				positionAfterPlus.z / chunkSize,
																			) - cp.z;
																		mapPortion = Scene.Map.current.getMapPortion(
																			lp.x,
																			lp.y,
																			lp.z,
																		);
																		if (mapPortion) {
																			jp.x = Math.floor(
																				positionAfterPlus.x,
																			);
																			jp.y = Math.floor(
																				positionAfterPlus.y,
																			);
																			jp.z = Math.floor(
																				positionAfterPlus.z,
																			);
																			object.updateMeshBBPosition(
																				object.currentBoundingBox,
																				bbSettings,
																				positionBottomAfter,
																			);
																			b = this.checkSprites(
																				mapPortion,
																				jp,
																				object,
																			)[0];
																			if (b === null) {
																				object.updateMeshBBPosition(
																					object.currentBoundingBox,
																					bbSettings,
																					positionAfter,
																				);
																				object.isClimbingUp = climbingUp;
																				return [null, null, ORIENTATION.NONE];
																			}
																		}
																	}
																}
															}
															object.updateMeshBBPosition(
																object.currentBoundingBox,
																bbSettings,
																positionAfter,
															);
															object.isClimbingUp = climbingUp;
															return [null, y, o];
														}
														object.updateMeshBBPosition(
															object.currentBoundingBox,
															bbSettings,
															positionAfter,
														);
														object.isClimbingUp = climbingUp;
													}
												}
											}
										}
										return [true, null, ORIENTATION.NONE];
									} else {
										yMountain = maxY;
									}
								}
							}
						}
					} else {
						yMountain = maxY;
					}
				}
			}

			return [false, yMountain, ORIENTATION.NONE];
		}
		return [true, null, ORIENTATION.NONE];
	}

	static checkObjectsRay(positionAfter: THREE.Vector3, object: MapObject): [boolean, number, ORIENTATION] {
		// Check collision inside & with other objects
		if (object !== Game.current.hero && object.checkCollisionObject(Game.current.hero)) {
			return [true, null, ORIENTATION.NONE];
		}

		// Check objects collisions using the map spatial hash (broad phase)
		const hash = Scene.Map.current.objectsSpatialHash;
		const cellSize = Collisions.SPATIAL_HASH_CELL_SIZE;
		const cx = Math.floor(positionAfter.x / cellSize);
		const cz = Math.floor(positionAfter.z / cellSize);
		let i: number, j: number, cell: MapObject[];
		for (i = -1; i <= 1; i++) {
			for (j = -1; j <= 1; j++) {
				cell = hash.get(Collisions.spatialHashKey(cx + i, cz + j));
				if (cell !== undefined && this.checkObjectsList(cell, object)) {
					return [true, null, ORIENTATION.NONE];
				}
			}
		}
		return null;
	}

	/**
	 *  Build the spatial hash key for a x/z cell of the objects broad phase.
	 *  @static
	 *  @param {number} cellX - The cell x coordinate
	 *  @param {number} cellZ - The cell z coordinate
	 *  @returns {number}
	 */
	static spatialHashKey(cellX: number, cellZ: number): number {
		return cellX * 65536 + cellZ;
	}

	/**
	 *  Check if there is a collision at this position.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionBefore - The json position before collision
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  @param {MapObject} object - The map object collision test
	 *  @param {THREE.Vector3} direction - The direction collision
	 *  collisions that were already tested
	 *  @returns {boolean}
	 */
	static check(
		mapPortion: MapPortion,
		jpositionBefore: Position,
		jpositionAfter: Position,
		positionAfter: THREE.Vector3,
		object: MapObject,
		direction: THREE.Vector3,
		checkedSprites?: Set<StructMapElementCollision>,
		checkedObjects3D?: Set<StructMapElementCollision>,
	): [boolean, number, ORIENTATION] {
		// Check sprites and climbing
		let [isCollision, yMountain, o] = this.checkSprites(mapPortion, jpositionAfter, object, checkedSprites);
		// Climbing
		if (isCollision || yMountain !== null) {
			return [isCollision, yMountain, o];
		}

		// Check mountain collision first for elevation
		[isCollision, yMountain] = this.checkMountains(mapPortion, jpositionAfter, positionAfter, object);
		if (isCollision) {
			return [isCollision, yMountain, ORIENTATION.NONE];
		}

		// Check other tests
		return [
			this.checkLands(mapPortion, jpositionAfter, object) ||
				this.checkObjects3D(mapPortion, jpositionAfter, positionAfter, object, checkedObjects3D),
			yMountain,
			ORIENTATION.NONE,
		];
	}

	/**
	 *  Check if there is a collision with lands at this position.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {boolean}
	 */
	static checkLands(mapPortion: MapPortion, jpositionAfter: Position, object: MapObject): boolean {
		const lands = mapPortion.boundingBoxesLands[jpositionAfter.toIndex()];
		if (lands !== null) {
			for (let i = 0, l = lands.length; i < l; i++) {
				const boxes = lands[i]?.bs;
				if (boxes) {
					for (let j = 0, m = boxes.length; j < m; j++) {
						if (this.checkIntersectionLand(boxes[j], object)) {
							return true;
						}
					}
				}
			}
		}
		return this.checkLandObjects(jpositionAfter, object);
	}

	/** Check floor and autotile graphics used by map objects as land collisions. */
	static checkLandObjects(jpositionAfter: Position, object: MapObject): boolean {
		const hash = Scene.Map.current.landObjectsSpatialHash;
		const cellSize = Collisions.SPATIAL_HASH_CELL_SIZE;
		const cx = Math.floor(jpositionAfter.x / cellSize);
		const cz = Math.floor(jpositionAfter.z / cellSize);
		const lands = hash.get(Collisions.spatialHashKey(cx, cz));
		if (lands) {
			for (const { object: landObject, collision } of lands) {
				if (landObject === object || !collision.bs) continue;
				const y =
					landObject.position.y +
					(landObject.positionLayer + (landObject.currentStateInstance.layer.getValue() as number)) *
						Scene.Map.current.camera.getLayerDepthOffset();
				for (const b of collision.bs) {
					const boundingBox = [
						landObject.position.x + b[0],
						y + b[1],
						landObject.position.z + b[2],
						b[3],
						b[4],
						b[5],
						b[6],
					];
					if (this.checkIntersectionLand(boundingBox, object)) {
						return true;
					}
				}
			}
		}
		return false;
	}

	/**
	 *  Check intersection between a land blocking box and an object.
	 *  @static
	 *  @param {number[]} boundingBox - The bounding box values
	 *  @param {MapObject} object - The map object to check
	 *  @returns {boolean}
	 */
	static checkIntersectionLand(boundingBox: number[], object: MapObject): boolean {
		if (object.currentBoundingBox === null) {
			return false;
		}
		const box = this.getBBBox();
		this.applyBoxLandTransforms(box, boundingBox);
		return this.obbVSobb(<CustomGeometry>object.currentBoundingBox.geometry, <CustomGeometry>box.geometry);
	}

	/**
	 *  Check if there is a collision with sprites at this position.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  collisions that were already tested
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {boolean}
	 */
	static checkSprites(
		mapPortion: MapPortion,
		jpositionAfter: Position,
		object: MapObject,
		checkedSprites?: Set<StructMapElementCollision>,
	): [boolean, number, ORIENTATION] {
		const sprites = this.getCollisionsWithOverflows(
			mapPortion,
			'boundingBoxesSprites',
			jpositionAfter,
			Scene.Map.current.overflowSprites,
		);

		let tested = false;
		if (sprites !== null) {
			let objCollision: StructMapElementCollision;
			for (let i = 0, l = sprites.length; i < l; i++) {
				objCollision = sprites[i];
				if (checkedSprites) {
					if (checkedSprites.has(objCollision)) continue;
					checkedSprites.add(objCollision);
				}
				if (this.checkIntersectionSprite(objCollision.b, objCollision.k, object, objCollision.cr)) {
					if (objCollision.cl) {
						const speed =
							(object.speed.getValue() as number) *
							MapObject.SPEED_NORMAL *
							Manager.Stack.averageElapsedTime *
							(Data.Systems.climbingSpeed.getValue() as number);
						const squareSize = Data.Systems.SQUARE_SIZE;
						const limitTop = objCollision.b[1] + Math.ceil((objCollision.b[4] * squareSize) / 2) / squareSize;
						const limitBot = objCollision.b[1] - Math.ceil((objCollision.b[4] * squareSize) / 2) / squareSize;
						const y = object.isClimbingUp
							? Math.min(object.position.y + speed, limitTop)
							: Math.max(object.position.y - speed, limitBot);
						if (y === object.position.y) {
							continue;
						}
						const angle = objCollision.b[6];
						let force = false,
							front = false;
						if (angle === 0 || angle === 180) {
							force = true;
							front = true;
						} else if (angle === 90 || angle === 270) {
							force = true;
						}
						return [null, y, object.getOrientationBetweenPosition(objCollision.l, force, front)];
					}
					if (!object.isClimbing) {
						tested = true;
					}
				}
			}
		}
		return [tested, null, ORIENTATION.NONE];
	}

	/**
	 *  Check intersection between ray and an object.
	 *  @static
	 *  @param {number[]} boundingBox - The bounding box values
	 *  @param {boolean} fix - Indicate if the sprite is fix or not
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {boolean}
	 */
	static checkIntersectionSprite(
		boundingBox: number[],
		fix: boolean,
		object: MapObject,
		center?: [number, number, number],
	): boolean {
		if (boundingBox === null || object.currentBoundingBox === null) {
			return false;
		}
		if (!Data.Systems.showBB) {
			return this.obbVSCachedBox(
				<CustomGeometry>object.currentBoundingBox.geometry,
				this.getCachedCollisionBox(boundingBox, fix, center),
			);
		}
		if (fix) {
			const box = this.getBBBox();
			this.applyBoxSpriteTransforms(box, boundingBox, true, center);
			return this.obbVSobb(<CustomGeometry>object.currentBoundingBox.geometry, <CustomGeometry>box.geometry);
		} else {
			const box = this.getBBOrientedBox();
			this.applyOrientedBoxTransforms(box, boundingBox, center);
			return this.obbVSobb(<CustomGeometry>object.currentBoundingBox.geometry, <CustomGeometry>box.geometry);
		}
	}

	static getCollisionsWithOverflows(
		mapPortion: MapPortion,
		boundingBoxPropertyName: string,
		jpositionAfter: Position,
		overflow: Map<string, Set<string>>,
	): StructMapElementCollision[] {
		const base: StructMapElementCollision[] = mapPortion[boundingBoxPropertyName][jpositionAfter.toIndex()] ?? [];
		const portionKey = jpositionAfter.getGlobalPortionKey();
		const overflowPortions = overflow.get(portionKey);
		if (!overflowPortions || overflowPortions.size === 0) {
			return base;
		}
		const list = Collisions._scratchCollisionList;
		list.length = 0;
		for (let i = 0, l = base.length; i < l; i++) list.push(base[i]);
		const ocp = Scene.Map.current.currentPortion;
		const osp = Collisions._scratchCheckPortion;
		for (const key of overflowPortions) {
			// Inline Portion.fromKey + getLocalPortion to avoid two Portion allocations per entry
			const s1 = key.indexOf('_');
			const s2 = key.indexOf('_', s1 + 1);
			osp.x = +key.slice(0, s1) - ocp.x;
			osp.y = +key.slice(s1 + 1, s2) - ocp.y;
			osp.z = +key.slice(s2 + 1) - ocp.z;
			const overflowMapPortion = Scene.Map.current.getMapPortion(osp.x, osp.y, osp.z);
			if (overflowMapPortion) {
				const extra =
					overflowMapPortion.overflowBoundingBoxes[boundingBoxPropertyName].get(portionKey)?.[
						jpositionAfter.toIndex()
					];
				if (extra) for (let i = 0, l = extra.length; i < l; i++) list.push(extra[i]);
			}
		}
		return list;
	}

	/**
	 *  Check if there is a collision with sprites at this position.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  collisions that were already tested
	 *  @param {MapObject} object - The map object collision test
	 *  @param {Set<StructMapElementCollision>} [checkedObjects3D] - The objects
	 *  3D collisions already tested for this move
	 *  @returns {boolean}
	 */
	static checkObjects3D(
		mapPortion: MapPortion,
		jpositionAfter: Position,
		positionAfter: THREE.Vector3,
		object: MapObject,
		checkedObjects3D?: Set<StructMapElementCollision>,
	): boolean {
		const objects3D = this.getCollisionsWithOverflows(
			mapPortion,
			'boundingBoxesObjects3D',
			jpositionAfter,
			Scene.Map.current.overflowObjects3D,
		);
		if (objects3D !== null) {
			let objCollision: StructMapElementCollision;
			for (let i = 0, l = objects3D.length; i < l; i++) {
				objCollision = objects3D[i];
				if (checkedObjects3D) {
					if (checkedObjects3D.has(objCollision)) {
						continue;
					}
					checkedObjects3D.add(objCollision);
				}
				if (objCollision.id) {
					if (this.checkCustomObject3D(objCollision, object, positionAfter)) {
						return true;
					}
				} else {
					if (this.checkIntersectionSprite(objCollision.b, objCollision.k, object, objCollision.cr)) {
						return true;
					}
				}
			}
		}
		return false;
	}

	/**
	 *  Check if there is a collision with custom object 3D collision.
	 *  @static
	 *  @param {StructMapElementCollision} objCollision - The object colision
	 *  info to test
	 *  @param {MapObject} object - The map object collision test
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  @returns {boolean}
	 */
	static checkCustomObject3D(
		objCollision: StructMapElementCollision,
		object: MapObject,
		positionAfter: THREE.Vector3,
	): boolean {
		const bounds = object.currentBoundingBox?.geometry.boundingBox;
		if (bounds && objCollision.b && objCollision.l) {
			const center = Collisions._scratchCustomCenter.set(objCollision.b[0], objCollision.b[1], objCollision.b[2]);
			const radius =
				center.distanceTo(objCollision.l) +
				0.5 * Math.hypot(objCollision.b[3], objCollision.b[4], objCollision.b[5]);
			if (bounds.distanceToPoint(objCollision.l) > radius) {
				return false;
			}
		}

		// Remove previous
		const mesh = Data.Shapes.get(CUSTOM_SHAPE_KIND.COLLISIONS, objCollision.id)?.mesh;
		if (mesh !== this.currentCustomObject3D) {
			Scene.Map.current.scene.remove(this.currentCustomObject3D);
			this.currentCustomObject3D = mesh;
		}
		if (this.currentCustomObject3D) {
			this.currentCustomObject3D.position.set(objCollision.l.x, objCollision.l.y, objCollision.l.z);
			this.currentCustomObject3D.rotation.set(
				(objCollision.b[7] * Math.PI) / 180.0,
				(objCollision.b[6] * Math.PI) / 180.0,
				(objCollision.b[8] * Math.PI) / 180.0,
				'XYZ',
			);
			if (objCollision.s) {
				this.currentCustomObject3D.scale.copy(objCollision.s);
			} else {
				this.currentCustomObject3D.scale.set(1, 1, 1);
			}
			this.currentCustomObject3D.updateMatrixWorld(true);
			const geometry = this.currentCustomObject3D.geometry;
			if (!geometry.boundsTree) {
				geometry.boundsTree = new MeshBVH(geometry);
			}
			this.currentCustomObject3D.raycast = acceleratedRaycast;
			Scene.Map.current.scene.add(this.currentCustomObject3D);
			if (Data.Systems.showBB) {
				this.currentCustomObject3D.material = this.BB_MATERIAL;
			} else {
				this.currentCustomObject3D.material = this.BB_EMPTY_MATERIAL;
			}
			const box = object.currentBoundingBox;
			const boxToMesh = Collisions._scratchCustomMatrix
				.copy(this.currentCustomObject3D.matrixWorld)
				.invert()
				.multiply(box.matrixWorld);
			if ((geometry.boundsTree as MeshBVH).intersectsGeometry(box.geometry, boxToMesh)) {
				return true;
			}
			const direction = positionAfter.clone().sub(object.position).normalize();
			if (this.checkIntersectionMeshes(object.currentBoundingBox, this.currentCustomObject3D, direction)) {
				return true;
			}
		}
		return false;
	}

	/**
	 *  Check intersection between two complex meshes.
	 *  @static
	 *  @param {THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>} meshA - The first mesh
	 *  @param {THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>} meshB - The second mesh
	 *  @param {THREE.Vector3} direction - The meshA direction to mesh B
	 *  @returns {boolean}
	 */
	static checkIntersectionMeshes(
		meshA: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>,
		meshB: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>,
		direction: THREE.Vector3,
	): boolean {
		const vertices = meshA.geometry.getVerticesVectors();
		const raycaster = Collisions._raycaster;
		raycaster.firstHitOnly = true;
		const directionNegate = direction.clone().negate();
		let collisionResults: THREE.Intersection[];
		for (const vertex of vertices) {
			raycaster.set(vertex, direction);
			collisionResults = raycaster.intersectObject(meshB);
			if (collisionResults.length === 0) {
				raycaster.set(vertex, directionNegate);
				collisionResults = raycaster.intersectObject(meshB);
			}
			if (collisionResults.length > 0) {
				raycaster.set(collisionResults[0].point, new THREE.Vector3(1, 1, 1));
				const intersects = raycaster.intersectObject(meshA);
				if (intersects.length > 0) {
					// Points is in objet
					return true;
				}
			}
		}
		return false;
	}

	/**
	 *  Check if there is a collision with mountains at this position.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  already tested
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {boolean}
	 */
	static checkMountains(
		mapPortion: MapPortion,
		jpositionAfter: Position,
		positionAfter: THREE.Vector3,
		object: MapObject,
	): [boolean, number] {
		let yMountain = null;
		const mountains = this.getCollisionsWithOverflows(
			mapPortion,
			'boundingBoxesMountains',
			jpositionAfter,
			Scene.Map.current.overflowMountains,
		);
		const isCenterSquare =
			jpositionAfter.x === Math.floor(positionAfter.x) &&
			jpositionAfter.y === Math.floor(positionAfter.y) &&
			jpositionAfter.z === Math.floor(positionAfter.z);
		let block = false;
		for (const mountain of mountains) {
			if (mountain.rw > 0 && !isCenterSquare) {
				continue;
			}
			const result = this.checkMountain(
				mapPortion,
				jpositionAfter,
				positionAfter,
				object,
				mountain,
				yMountain,
				block,
			);
			if (result[0]) {
				return [result[1], result[2]];
			} else {
				block = result[1];
				yMountain = result[2];
			}
		}
		return [block && yMountain === null, yMountain];
	}

	/**
	 *  Check if there is a collision with mountains at this position.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  @param {MapObject} object - The map object collision test
	 *  @param {StructMapElementCollision} objCollision - The object collision
	 *  @param {number} yMountain - The y mountain collision
	 *  @param {boolean} block - The block mountain collision
	 *  @returns {[boolean, boolean, number]}
	 */
	static checkMountain(
		mapPortion: MapPortion,
		jpositionAfter: Position,
		positionAfter: THREE.Vector3,
		object: MapObject,
		objCollision: StructMapElementCollision,
		yMountain: number,
		block: boolean,
	): [boolean, boolean, number] {
		const result = this.checkIntersectionMountain(mapPortion, jpositionAfter, positionAfter, objCollision, object);
		if (result[0]) {
			if (result[1] === null) {
				return [true, result[0], result[1]];
			} else {
				block = true;
			}
		} else if (result[1] !== null) {
			if (yMountain === null || yMountain < result[1]) {
				yMountain = result[1];
			}
		}
		//}
		return [false, block, yMountain];
	}

	/**
	 *  Check intersection with a mountain.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {Position} jpositionAfter - The json position after collision
	 *  @param {THREE.Vector3} positionAfter - The position after collision
	 *  @param {StructMapElementCollision} objCollision - The object collision
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {[boolean, number]}
	 */
	static checkIntersectionMountain(
		mapPortion: MapPortion,
		jpositionAfter: Position,
		positionAfter: THREE.Vector3,
		objCollision: StructMapElementCollision,
		object: MapObject,
	): [boolean, number] {
		const x = objCollision.l.x;
		const y = objCollision.l.y;
		const z = objCollision.l.z;
		const w = objCollision.rw;
		const h = objCollision.rh;
		const mtnCollisionHeight = (Data.Systems.mountainCollisionHeight.getValue() as number) / Data.Systems.SQUARE_SIZE;

		// Fast Y-bounds reject: skip full geometric test if player is clearly out of this mountain's vertical range
		if (positionAfter.y > y + h + mtnCollisionHeight || positionAfter.y < y - mtnCollisionHeight) {
			return [false, null];
		}

		const mountain = <Mountain>objCollision.t;
		const system = <Model.Mountain>mountain.getSystem();
		const forceAlways = system.forceAlways();
		const forceNever = system.forceNever();
		const noCollision = object.currentBoundingBox === null;
		const point = Collisions._scratchMtnPoint.set(positionAfter.x, positionAfter.z);
		const mtnCollisionAngle = Data.Systems.mountainCollisionAngle.getValue() as number;

		// if w = 0, check height
		if (w === 0) {
			const pass = forceNever || -(!forceAlways && y + h <= positionAfter.y + mtnCollisionHeight);
			if (Mathf.isPointOnRectangle(point, x, x + 1, z, z + 1)) {
				return pass ? [false, positionAfter.y >= y + h ? null : y + h] : [!noCollision, null];
			} else {
				if (!pass && object.currentBoundingBox !== null) {
					// Collide with BB (avoiding use of checkIntersectionSprite here for perfs issues)
					const vertices = object.currentBoundingBox.geometry.getVertices();
					let vy = 0;
					for (let i = 0, l = vertices.length; i < l; i += 3) {
						vy = vertices[i + 1];
						if (vy >= y && vy <= y + h) {
							point.set(vertices[i], vertices[i + 2]);
							if (
								Mathf.isPointOnRectangle(
									point,
									x,
									x + 1,
									z,
									z + 1,
								)
							) {
								return [true, null];
							}
						}
					}
				}
			}
		} else {
			// if w > 0, go like a slope
			// Fast XZ bounding-box reject: skip if player is outside the maximum slope footprint
			if (
				positionAfter.x < x - w ||
				positionAfter.x > x + 1 + w ||
				positionAfter.z < z - w ||
				positionAfter.z > z + 1 + w
			) {
				return [false, null];
			}

			const rwBot = objCollision.rwBot ?? objCollision.rw;
			const rwTop = objCollision.rwTop ?? objCollision.rw;
			const rwLeft = objCollision.rwLeft ?? objCollision.rw;
			const rwRight = objCollision.rwRight ?? objCollision.rw;

			// Determine which side the player is on and its slope width
			let sideW: number;
			if (objCollision.left && !mountain.left) {
				sideW = rwLeft;
			} else if (objCollision.right && !mountain.right) {
				sideW = rwRight;
			} else if (objCollision.top && !mountain.top) {
				sideW = rwTop;
			} else if (objCollision.bot && !mountain.bot) {
				sideW = rwBot;
			} else {
				if (
					noCollision &&
					positionAfter.y > y + mtnCollisionHeight &&
					positionAfter.y < y + h &&
					Mathf.isPointOnRectangle(point, x, x + 1, z, z + 1)
				) {
					return [false, y + h];
				}
				return [false, null];
			}

			// If this side has no slope (width = 0), fall back to box collision for the vertical wall
			if (sideW === 0) {
				const pass = forceNever || -(!forceAlways && y + h <= positionAfter.y + mtnCollisionHeight);
				if (Mathf.isPointOnRectangle(point, x, x + 1, z, z + 1)) {
					return pass ? [false, positionAfter.y >= y + h ? null : y + h] : [!noCollision, null];
				} else if (!pass && object.currentBoundingBox !== null) {
					const vertices = object.currentBoundingBox.geometry.getVertices();
					for (let i = 0, l = vertices.length; i < l; i += 3) {
						const vy = vertices[i + 1];
						if (vy >= y && vy <= y + h) {
							point.set(vertices[i], vertices[i + 2]);
							if (
								Mathf.isPointOnRectangle(
									point,
									x,
									x + 1,
									z,
									z + 1,
								)
							) {
								return [true, null];
							}
						}
					}
				}
				return [false, null];
			}

			// Slope geometry: find the coplanar points for the intersection plane, using per-side widths
			const ptA = Collisions._scratchMtnPtA;
			const ptB = Collisions._scratchMtnPtB;
			const ptC = Collisions._scratchMtnPtC;
			const pA = Collisions._scratchMtnPA;
			const pB = Collisions._scratchMtnPB;
			const pC = Collisions._scratchMtnPC;
			if (objCollision.left && !mountain.left) {
				if (objCollision.top && !mountain.top) {
					ptA.set(x - rwLeft, z);
					ptB.set(x, z);
					ptC.set(x, z - rwTop);
					if (Mathf.isPointOnTriangle(point, ptA, ptB, ptC)) {
						pA.set(ptA.x, y, ptA.y);
						pB.set(ptB.x, y + h, ptB.y);
						pC.set(ptC.x, y, ptC.y);
					} else {
						return [false, null];
					}
				} else if (objCollision.bot && !mountain.bot) {
					ptA.set(x - rwLeft, z + 1);
					ptB.set(x, z + 1);
					ptC.set(x, z + 1 + rwBot);
					if (Mathf.isPointOnTriangle(point, ptA, ptB, ptC)) {
						pA.set(ptA.x, y, ptA.y);
						pB.set(ptB.x, y + h, ptB.y);
						pC.set(ptC.x, y, ptC.y);
					} else {
						return [false, null];
					}
				} else {
					if (Mathf.isPointOnRectangle(point, x - rwLeft, x, z, z + 1)) {
						pA.set(x - rwLeft, y, z);
						pB.set(x, y + h, z);
						pC.set(x, y + h, z + 1);
					} else {
						return [false, null];
					}
				}
			} else if (objCollision.right && !mountain.right) {
				if (objCollision.top && !mountain.top) {
					ptA.set(x + 1, z - rwTop);
					ptB.set(x + 1, z);
					ptC.set(x + 1 + rwRight, z);
					if (Mathf.isPointOnTriangle(point, ptA, ptB, ptC)) {
						pA.set(ptA.x, y, ptA.y);
						pB.set(ptB.x, y + h, ptB.y);
						pC.set(ptC.x, y, ptC.y);
					} else {
						return [false, null];
					}
				} else if (objCollision.bot && !mountain.bot) {
					ptA.set(x + 1, z + 1 + rwBot);
					ptB.set(x + 1, z + 1);
					ptC.set(x + 1 + rwRight, z + 1);
					if (Mathf.isPointOnTriangle(point, ptA, ptB, ptC)) {
						pA.set(ptA.x, y, ptA.y);
						pB.set(ptB.x, y + h, ptB.y);
						pC.set(ptC.x, y, ptC.y);
					} else {
						return [false, null];
					}
				} else {
					if (
						Mathf.isPointOnRectangle(
							point,
							x + 1,
							x + 1 + rwRight,
							z,
							z + 1,
						)
					) {
						pA.set(x + 1, y + h, z + 1);
						pB.set(x + 1, y + h, z);
						pC.set(x + 1 + rwRight, y, z);
					} else {
						return [false, null];
					}
				}
			} else {
				if (objCollision.top && !mountain.top) {
					if (Mathf.isPointOnRectangle(point, x, x + 1, z - rwTop, z)) {
						pA.set(x, y + h, z);
						pB.set(x, y, z - rwTop);
						pC.set(x + 1, y, z - rwTop);
					} else {
						return [false, null];
					}
				} else if (objCollision.bot && !mountain.bot) {
					if (
						Mathf.isPointOnRectangle(
							point,
							x,
							x + 1,
							z + 1,
							z + 1 + rwBot,
						)
					) {
						pA.set(x + 1, y, z + 1 + rwBot);
						pB.set(x, y, z + 1 + rwBot);
						pC.set(x, y + h, z + 1);
					} else {
						return [false, null];
					}
				} else {
					return [false, null];
				}
			}
			// Get the intersection point for updating mountain y
			const plane = Collisions._scratchMtnPlane;
			const ray = Collisions._scratchMtnRay;
			ray.origin.set(positionAfter.x, y, positionAfter.z);
			ray.direction.set(0, 1, 0);
			const newPosition = Collisions._scratchMtnNewPosition;
			plane.setFromCoplanarPoints(pA, pB, pC);
			ray.intersectPlane(plane, newPosition);

			// If going down, check if there's a blocking floor
			let jposition: Position;
			if (newPosition.y - positionAfter.y < 0) {
				jposition = Collisions._scratchMtnJPosition;
				jposition.x = Math.floor(positionAfter.x);
				jposition.y = Math.ceil(positionAfter.y);
				jposition.z = Math.floor(positionAfter.z);
			} else {
				jposition = jpositionAfter;
			}
			const cp = Scene.Map.current.currentPortion;
			mapPortion = Scene.Map.current.getMapPortion(
				Math.floor(jposition.x / Constants.PORTION_SIZE) - cp.x,
				Math.floor(jposition.y / Constants.PORTION_SIZE) - cp.y,
				Math.floor(jposition.z / Constants.PORTION_SIZE) - cp.z,
			);
			const floorPortionX = Math.floor(positionAfter.x / Constants.PORTION_SIZE) - cp.x;
			const floorPortionZ = Math.floor(positionAfter.z / Constants.PORTION_SIZE) - cp.z;
			const floorPortionMinY = Math.floor((positionAfter.y - mtnCollisionHeight) / Constants.PORTION_SIZE) - cp.y;
			const floorPortionMaxY = Math.floor((positionAfter.y + mtnCollisionHeight) / Constants.PORTION_SIZE) - cp.y;
			let isFloor = false;
			for (let py = floorPortionMinY; py <= floorPortionMaxY && !isFloor; py++) {
				const floorPortion = Scene.Map.current.getMapPortion(floorPortionX, py, floorPortionZ);
				isFloor = floorPortion
					? floorPortion.squareNonEmpty[jposition.x % Constants.PORTION_SIZE][
							jposition.z % Constants.PORTION_SIZE
						].some(
							(floorY) =>
								floorY > newPosition.y &&
								Math.abs(floorY - positionAfter.y) <= mtnCollisionHeight,
						)
					: false;
			}
			if (isFloor && newPosition.y - positionAfter.y < 0) {
				return [false, null];
			}

			// If angle limit, block — compute per-side angle from actual side width
			const sideAngle = sideW === 0 ? 90 : (Math.atan(h / sideW) * 180) / Math.PI;
			if (forceAlways || (!forceNever && sideAngle > mtnCollisionAngle)) {
				if (noCollision) {
					return [false, null];
				}
				// Check if floor existing on top of the mountain angle
				isFloor =
					jposition.y === jpositionAfter.y || !mapPortion
						? false
						: mapPortion.boundingBoxesLands[jpositionAfter.toIndex()].length > 0;
				return [!isFloor, null];
			}
			return [
				!noCollision && !forceNever && Math.abs(newPosition.y - positionAfter.y) > mtnCollisionHeight,
				newPosition.y,
			];
		}
		return [false, null];
	}

	/**
	 *  Check collision with objects.
	 *  @static
	 *  @param {MapPortion} mapPortion - The map portion to check
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {boolean}
	 */
	static checkObjects(mapPortion: MapPortion, object: MapObject): boolean {
		const datas = Scene.Map.current.getObjectsAtPortion(mapPortion.portion);
		return (
			this.checkObjectsList(mapPortion.objectsList, object) ||
			this.checkObjectsList(datas.min, object) ||
			this.checkObjectsList(datas.mout, object)
		);
	}

	/**
	 *  Check collision with objects.
	 *  @static
	 *  @param {MapObject[]} list - The map objects list to test
	 *  @param {MapObject} object - The map object collision test
	 *  @returns {boolean}
	 */
	static checkObjectsList(list: MapObject[], object: MapObject): boolean {
		let obj: MapObject;
		for (let i = 0, l = list.length; i < l; i++) {
			obj = list[i];
			if (obj !== object) {
				if (object.checkCollisionObject(obj)) {
					return true;
				}
			}
		}
		return false;
	}
}

export { Collisions };
