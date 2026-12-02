/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { Mathf } from '../Common';

/**
 *  The geometry used to apply vertices + indices + uvs.
 *
 *  @class CustomGeometry
 *  @extends THREE.BufferGeometry
 */
export class CustomGeometry extends THREE.BufferGeometry {
	private static _scratchRotation = new THREE.Matrix4();
	public b_vertices: number[] = [];
	public b_indices: number[] = [];
	public b_uvs: number[] = [];
	public b_layerDirs: number[] = [];
	public layerDirs: Float32Array = null;
	public layerDepth = 0;

	constructor() {
		super();
	}

	/**
	 *  Create a BoxGeometry kind CustomGeometry.
	 *  @static
	 *  @param {number} width
	 *  @param {number} height
	 *  @param {number} depth
	 */
	static createBox(width: number, height: number, depth: number) {
		const geometry = new CustomGeometry();
		const w = width / 2;
		const h = height / 2;
		const d = depth / 2;
		const vecA = new THREE.Vector3(-w, -h, -d);
		const vecB = new THREE.Vector3(w, -h, -d);
		const vecC = new THREE.Vector3(w, -h, d);
		const vecD = new THREE.Vector3(-w, -h, d);
		const vecE = new THREE.Vector3(-w, h, -d);
		const vecF = new THREE.Vector3(w, h, -d);
		const vecG = new THREE.Vector3(w, h, d);
		const vecH = new THREE.Vector3(-w, h, d);
		geometry.pushQuadVertices(vecA, vecB, vecC, vecD);
		geometry.pushQuadVertices(vecE, vecF, vecG, vecH);
		geometry.pushQuadVertices(vecE, vecH, vecD, vecA);
		geometry.pushQuadVertices(vecF, vecG, vecC, vecB);
		geometry.pushQuadVertices(vecE, vecF, vecB, vecA);
		geometry.pushQuadVertices(vecH, vecG, vecC, vecD);
		geometry.pushQuadIndices(0);
		geometry.pushQuadIndices(4);
		geometry.pushQuadIndices(8);
		geometry.pushQuadIndices(12);
		geometry.pushQuadIndices(16);
		geometry.pushQuadIndices(20);
		geometry.updateAttributes();
		return geometry;
	}

	/**
	 *  Set UVs tex for a classic quad according to x y w h values.
	 *  @static
	 *  @param {number} x
	 *  @param {number} y
	 *  @param {number} w
	 *  @param {number} h
	 */
	static uvsQuadToTex(
		texA: THREE.Vector2,
		texB: THREE.Vector2,
		texC: THREE.Vector2,
		texD: THREE.Vector2,
		x: number,
		y: number,
		w: number,
		h: number,
	) {
		texA.set(x, y);
		texB.set(x + w, y);
		texC.set(x + w, y + h);
		texD.set(x, y + h);
	}

	/**
	 *  Check if geometry is empty (no vertices).
	 *  @returns {boolean}
	 */
	isEmpty(): boolean {
		return this.b_vertices.length === 0;
	}

	/**
	 *  Get the points vertices.
	 *  @returns {ArrayLike<number>}
	 */
	getVerticesVectors(): THREE.Vector3[] {
		const vertices = [];
		const array = this.getVertices();
		for (let i = 0, l = array.length; i < l; i += 3) {
			vertices.push(new THREE.Vector3(array[i], array[i + 1], array[i + 2]));
		}
		return vertices;
	}

	/**
	 *  Get the vertices numbers array.
	 *  @returns {ArrayLike<number>}
	 */
	getVertices(): ArrayLike<number> {
		return this.getAttribute('position').array;
	}

	/**
	 *  Get the indices numbers array.
	 *  @returns {ArrayLike<number>}
	 */
	getIndices(): ArrayLike<number> {
		return this.getIndex().array;
	}

	/**
	 *  Get the uvs numbers array.
	 *  @returns {ArrayLike<number>}
	 */
	getUVs(): ArrayLike<number> {
		return this.getAttribute('uv').array;
	}

	/**
	 *  Get the normals numbers array.
	 *  @returns {ArrayLike<number>}
	 */
	getNormals(): ArrayLike<number> {
		return this.getAttribute('normal').array;
	}

	/**
	 *  Rotate all the vertices around a specified center Y.
	 *  @param {number} angle
	 *  @param {THREE.Vector3} axis
	 *  @param {THREE.Vector3} center
	 */
	rotate(angle: number, axis: THREE.Vector3, center: THREE.Vector3) {
		const vertices = this.getVertices();
		const vertex = new THREE.Vector3();
		for (let i = 0, l = vertices.length; i < l; i += 3) {
			vertex.set(vertices[i], vertices[i + 1], vertices[i + 2]);
			Mathf.rotateVertex(vertex, center, angle, axis);
			this.b_vertices.push(vertex.x, vertex.y, vertex.z);
		}
		this.setAttribute('position', new THREE.Float32BufferAttribute(this.b_vertices, 3));
		this.b_vertices = [];
	}

	/**
	 *  Rotate all the vertices around a specified center Y.
	 *  @param {number} angle
	 *  @param {THREE.Vector3} axis
	 *  @param {THREE.Vector3} center
	 */
	rotateFromEuler(euler: THREE.Euler, center: THREE.Vector3) {
		if (euler.x === 0 && euler.y === 0 && euler.z === 0) {
			return;
		}
		const e = CustomGeometry._scratchRotation.makeRotationFromEuler(euler).elements;
		const position = this.getAttribute('position') as THREE.BufferAttribute;
		const normal = this.getAttribute('normal') as THREE.BufferAttribute;
		const vertices = position.array;
		const normals = normal.array;
		const cx = center.x;
		const cy = center.y;
		const cz = center.z;
		let x: number, y: number, z: number;
		for (let i = 0, l = vertices.length; i < l; i += 3) {
			x = vertices[i] - cx;
			y = vertices[i + 1] - cy;
			z = vertices[i + 2] - cz;
			vertices[i] = e[0] * x + e[4] * y + e[8] * z + cx;
			vertices[i + 1] = e[1] * x + e[5] * y + e[9] * z + cy;
			vertices[i + 2] = e[2] * x + e[6] * y + e[10] * z + cz;
			x = normals[i];
			y = normals[i + 1];
			z = normals[i + 2];
			normals[i] = e[0] * x + e[4] * y + e[8] * z;
			normals[i + 1] = e[1] * x + e[5] * y + e[9] * z;
			normals[i + 2] = e[2] * x + e[6] * y + e[10] * z;
		}
		position.needsUpdate = true;
		normal.needsUpdate = true;
	}

	/**
	 *  Push vertices for triangle geometries.
	 *  @param {THREE.Vector3} vecA
	 *  @param {THREE.Vector3} vecB
	 *  @param {THREE.Vector3} vecC
	 */
	pushTriangleVertices(vecA: THREE.Vector3, vecB: THREE.Vector3, vecC: THREE.Vector3) {
		this.b_vertices.push(vecA.x, vecA.y, vecA.z);
		this.b_vertices.push(vecB.x, vecB.y, vecB.z);
		this.b_vertices.push(vecC.x, vecC.y, vecC.z);
	}

	/**
	 *  Push indices for triangle geometries.
	 *  @param {number} count
	 */
	pushTriangleIndices(count: number) {
		this.b_indices.push(count, count + 1, count + 2);
	}

	/**
	 *  Push UVs for triangle geometries.
	 *  @param {Core.Vector2} texA
	 *  @param {Core.Vector2} texB
	 *  @param {Core.Vector2} texC
	 *  @param {Core.Vector2} texD
	 */
	pushTriangleUVs(texA: THREE.Vector2, texB: THREE.Vector2, texC: THREE.Vector2) {
		this.b_uvs.push(texA.x, texA.y);
		this.b_uvs.push(texB.x, texB.y);
		this.b_uvs.push(texC.x, texC.y);
	}

	/**
	 *  Push vertices for quad geometries.
	 *  @param {THREE.Vector3} vecA
	 *  @param {THREE.Vector3} vecB
	 *  @param {THREE.Vector3} vecC
	 *  @param {THREE.Vector3} vecD
	 */
	pushQuadVertices(vecA: THREE.Vector3, vecB: THREE.Vector3, vecC: THREE.Vector3, vecD: THREE.Vector3) {
		this.b_vertices.push(vecA.x, vecA.y, vecA.z);
		this.b_vertices.push(vecB.x, vecB.y, vecB.z);
		this.b_vertices.push(vecC.x, vecC.y, vecC.z);
		this.b_vertices.push(vecD.x, vecD.y, vecD.z);
	}

	/**
	 *  Push indices for quad geometries.
	 *  @param {number} count
	 */
	pushQuadIndices(count: number) {
		this.b_indices.push(count, count + 1, count + 2);
		this.b_indices.push(count, count + 2, count + 3);
	}

	/**
	 *  Push UVs for quad geometries.
	 *  @param {Core.Vector2} texA
	 *  @param {Core.Vector2} texB
	 *  @param {Core.Vector2} texC
	 *  @param {Core.Vector2} texD
	 */
	pushQuadUVs(texA: THREE.Vector2, texB: THREE.Vector2, texC: THREE.Vector2, texD: THREE.Vector2) {
		this.b_uvs.push(texA.x, texA.y);
		this.b_uvs.push(texB.x, texB.y);
		this.b_uvs.push(texC.x, texC.y);
		this.b_uvs.push(texD.x, texD.y);
	}

	/**
	 *  Update uvs buffer geometry attribute.
	 */
	pushLayerDir(dir: THREE.Vector3, vertexCount: number, depth: number) {
		const start = this.b_vertices.length - vertexCount * 3;
		for (let i = this.b_layerDirs.length; i < start; i++) {
			this.b_layerDirs.push(0);
		}
		for (let i = 0; i < vertexCount; i++) {
			this.b_layerDirs.push(dir.x, dir.y, dir.z);
		}
		this.layerDepth = depth;
	}

	flushLayerDirs() {
		if (this.b_layerDirs.length > 0) {
			for (let i = this.b_layerDirs.length, l = this.b_vertices.length; i < l; i++) {
				this.b_layerDirs.push(0);
			}
			this.layerDirs = new Float32Array(this.b_layerDirs);
		} else {
			this.layerDirs = null;
		}
		this.b_layerDirs = [];
	}

	setLayerDepth(depth: number): boolean {
		const delta = depth - this.layerDepth;
		this.layerDepth = depth;
		const dirs = this.layerDirs;
		const attribute = this.getAttribute('position') as THREE.BufferAttribute;
		if (delta === 0 || !dirs || !attribute) {
			return false;
		}
		const array = attribute.array;
		for (let i = 0, l = Math.min(array.length, dirs.length); i < l; i++) {
			array[i] += delta * dirs[i];
		}
		attribute.needsUpdate = true;
		this.boundingBox = null;
		this.computeBoundingSphere();
		return true;
	}

	updateUVs() {
		this.setAttribute('uv', new THREE.Float32BufferAttribute(this.b_uvs, 2));
		this.b_uvs = [];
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
		this.updateUVs();
		this.computeVertexNormals();
	}
}
