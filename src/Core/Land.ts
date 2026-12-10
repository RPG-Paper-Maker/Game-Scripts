/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { Mathf, Utils } from '../Common';
import { Data, Scene } from '../index';
import { CollisionSquare } from './CollisionSquare';
import { CustomGeometry } from './CustomGeometry';
import { MapElement, StructMapElementCollision } from './MapElement';
import { Position } from './Position';
import { Rectangle } from './Rectangle';

/**
 * JSON structure describing a Land element.
 */
export type LandJSON = {
	xOff?: number;
	yOff?: number;
	zOff?: number;
	up?: boolean;
	t: number[];
};

/**
 * A land element placed on the map grid.
 */
export class Land extends MapElement {
	public up: boolean;
	public texture: Rectangle;

	/**
	 * Compute the index of this land’s texture rectangle in a texture atlas.
	 */
	getIndex(width: number): number {
		return this.texture.x + this.texture.y * width;
	}

	/**
	 * Update the geometry for this land tile and optionally generate collision data.
	 *
	 * @param geometry - The custom geometry instance to update with vertices, indices and UVs.
	 * @param collision - The collision square definition for this tile.
	 * @param position - The tile’s position in the map grid.
	 * @param x - The X texture coordinate (in pixels).
	 * @param y - The Y texture coordinate (in pixels).
	 * @param w - The texture width (in pixels).
	 * @param h - The texture height (in pixels).
	 * @param count - The current face count used for indexing.
	 * @returns A {@link StructMapElementCollision} describing collision data, or `null` if no collision should be applied.
	 */
	updateGeometryLand(
		geometry: CustomGeometry,
		collision: CollisionSquare,
		position: Position,
		width: number,
		height: number,
		x: number,
		y: number,
		w: number,
		h: number,
		count: number,
		squareWidth = 1,
		squareHeight = 1,
	): StructMapElementCollision {
		const localPosition = position.toVector3();
		const a = localPosition.x;
		let yLayerOffset = position.layer * Scene.Map.current.camera.getLayerDepthOffset();
		if (!this.up) {
			yLayerOffset *= -1;
		}
		const b = localPosition.y + yLayerOffset;
		const c = localPosition.z;

		// Vertices
		const left = a - 0.5;
		const top = c - 0.5;
		const right = left + squareWidth;
		const bottom = top + squareHeight;
		const vecA = new THREE.Vector3(left, b, top);
		const vecB = new THREE.Vector3(right, b, top);
		const vecC = new THREE.Vector3(right, b, bottom);
		const vecD = new THREE.Vector3(left, b, bottom);
		const center = new THREE.Vector3(a, b, c);
		if (position.angleX !== 0 || position.angleY !== 0 || position.angleZ !== 0) {
			Mathf.rotateQuadEuler(vecA, vecB, vecC, vecD, center, position.toRotationEuler());
		}
		geometry.pushQuadVertices(vecA, vecB, vecC, vecD);
		if (position.layer !== 0) {
			geometry.pushLayerDir(
				new THREE.Vector3(0, this.up ? position.layer : -position.layer, 0),
				4,
				Scene.Map.current.camera.getLayerDepthOffset(),
			);
		}

		// Indices
		geometry.pushQuadIndices(count * 4);

		// UVs
		const coefX = MapElement.COEF_TEX / width;
		const coefY = MapElement.COEF_TEX / height;
		x += coefX;
		y += coefY;
		w -= coefX * 2;
		h -= coefY * 2;
		const texA = new THREE.Vector2();
		const texB = new THREE.Vector2();
		const texC = new THREE.Vector2();
		const texD = new THREE.Vector2();
		CustomGeometry.uvsQuadToTex(texA, texB, texC, texD, x, y, w, h);
		geometry.pushQuadUVs(texA, texB, texC, texD);

		// Collision
		let objCollision: StructMapElementCollision | null = null;
		if (collision != null) {
			const boxes = collision.getLandBoxes();
			if (boxes.length > 0 || collision.terrain > 0) {
				const pixelDepth = 1 / Data.Systems.SQUARE_SIZE;
				const y = b + pixelDepth / 2;
				objCollision = {
					p: position,
					l: localPosition,
					b: [a, y, c, 1, 1, pixelDepth, 0],
					bs: boxes.map((box) => [a + box[0], y, c + box[1], box[2], box[3], pixelDepth, 0]),
					cs: collision,
				};
			}
		}
		return objCollision;
	}

	/**
	 * Read and initialize this land tile from JSON data.
	 */
	read(json: LandJSON): void {
		super.read(json);
		this.up = Utils.valueOrDefault(json.up, true);
		this.texture = Rectangle.createFromArray(json.t);
	}
}
