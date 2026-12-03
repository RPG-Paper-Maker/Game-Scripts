/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { CustomGeometry } from './CustomGeometry';

/**
 *  The geometry used to apply vertices + indices + uvs.
 *
 *  @class CustomGeometry
 *  @extends THREE.BufferGeometry
 */
export class CustomGeometryFace extends CustomGeometry {
	public b_size: number[] = [];
	public b_center: number[] = [];
	public centerPoints: number[] = [];
	public currentAngle: number = 0;
	private static _scratchFaceRotation = new THREE.Matrix4();

	constructor() {
		super();
	}

	/**
	 *  Push vertices for quad geometries.
	 *  @param {THREE.Vector3} vecA
	 *  @param {THREE.Vector3} vecB
	 *  @param {THREE.Vector3} vecC
	 *  @param {THREE.Vector3} vecD
	 *  @param {THREE.Vector3} size
	 *  @param {THREE.Vector3} center
	 */
	pushQuadVerticesFace(
		vecA: THREE.Vector3,
		vecB: THREE.Vector3,
		vecC: THREE.Vector3,
		vecD: THREE.Vector3,
		center: THREE.Vector3,
	) {
		this.b_vertices.push(vecA.x, vecA.y, vecA.z);
		this.b_vertices.push(vecB.x, vecB.y, vecB.z);
		this.b_vertices.push(vecC.x, vecC.y, vecC.z);
		this.b_vertices.push(vecD.x, vecD.y, vecD.z);
		this.b_center.push(center.x, center.y, center.z);
	}

	/**
	 *  Rotate all the vertices around a specified center Y.
	 *  @param {number} angle
	 *  @param {THREE.Vector3} axis
	 *  @param {THREE.Vector3} center
	 */
	rotate(angle: number, axis: THREE.Vector3) {
		const a = angle - this.currentAngle;
		if (a === 0) {
			return;
		}
		this.currentAngle = angle;
		const position = this.getAttribute('position') as THREE.BufferAttribute;
		if (!position) {
			return;
		}
		const e = CustomGeometryFace._scratchFaceRotation.makeRotationAxis(axis, a).elements;
		const vertices = position.array;
		const centers = this.centerPoints;
		for (let i = 0, l = vertices.length; i < l; i += 3) {
			const ic = Math.floor(i / 12) * 3;
			const cx = centers[ic];
			const cy = centers[ic + 1];
			const cz = centers[ic + 2];
			const x = vertices[i] - cx;
			const y = vertices[i + 1] - cy;
			const z = vertices[i + 2] - cz;
			vertices[i] = e[0] * x + e[4] * y + e[8] * z + cx;
			vertices[i + 1] = e[1] * x + e[5] * y + e[9] * z + cy;
			vertices[i + 2] = e[2] * x + e[6] * y + e[10] * z + cz;
		}
		position.needsUpdate = true;
		this.boundingSphere = null;
		this.boundingBox = null;
		const normal = this.getAttribute('normal') as THREE.BufferAttribute;
		if (normal) {
			CustomGeometryFace.rotateDirections(normal.array, e);
			normal.needsUpdate = true;
		}
		if (this.layerDirs) {
			CustomGeometryFace.rotateDirections(this.layerDirs, e);
		}
	}

	private static rotateDirections(array: THREE.TypedArray, e: number[]) {
		for (let i = 0, l = array.length; i < l; i += 3) {
			const x = array[i];
			const y = array[i + 1];
			const z = array[i + 2];
			array[i] = e[0] * x + e[4] * y + e[8] * z;
			array[i + 1] = e[1] * x + e[5] * y + e[9] * z;
			array[i + 2] = e[2] * x + e[6] * y + e[10] * z;
		}
	}

	/**
	 *  Update vertices, indices, and uvs buffer geometry attributes.
	 */
	updateAttributes() {
		this.flushLayerDirs();
		this.setAttribute('position', new THREE.Float32BufferAttribute(this.b_vertices, 3));
		this.b_vertices = [];
		this.setIndex(this.b_indices);
		this.b_indices = [];
		this.centerPoints = this.b_center;
		this.b_center = [];
		this.updateUVs();
		this.computeVertexNormals();
	}
}
