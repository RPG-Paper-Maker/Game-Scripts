/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { Manager } from '../index';
import { CustomGeometry } from './CustomGeometry';
import type { MapPortion } from './MapPortion';

type FloorsChunk = {
	parts: Map<MapPortion, CustomGeometry>;
	material: THREE.Material;
	castShadow: boolean;
	mesh: THREE.Mesh | null;
	dirty: boolean;
};

/** @class
 *  Floors of the map portions merged by chunks of CHUNK_SIZE × CHUNK_SIZE portions, so that they are drawn with one
 *  draw call per chunk instead of one per portion. Floors that cast shadows and floors that don't are kept apart.
 *  @param {THREE.Scene} scene - The scene of the map
 */
class FloorsChunks {
	public static CHUNK_SIZE = 4;
	public scene: THREE.Scene;
	private chunks = new Map<string, FloorsChunk>();
	private portionKeys = new Map<MapPortion, string>();
	private dirty = false;

	constructor(scene: THREE.Scene) {
		this.scene = scene;
	}

	/**
	 *  Add the floors geometry of a map portion.
	 *  @param {MapPortion} mapPortion - The map portion
	 *  @param {CustomGeometry} geometry - The floors geometry of the portion
	 *  @param {THREE.Material} material - The floors material
	 *  @param {boolean} castShadow - Indicate if the floors cast shadows
	 */
	add(mapPortion: MapPortion, geometry: CustomGeometry, material: THREE.Material, castShadow: boolean) {
		this.remove(mapPortion);
		const portion = mapPortion.portion;
		const key = [
			Math.floor(portion.x / FloorsChunks.CHUNK_SIZE),
			portion.y,
			Math.floor(portion.z / FloorsChunks.CHUNK_SIZE),
			castShadow ? 1 : 0,
			material.id,
		].join('_');
		let chunk = this.chunks.get(key);
		if (!chunk) {
			chunk = { parts: new Map(), material, castShadow, mesh: null, dirty: false };
			this.chunks.set(key, chunk);
		}
		chunk.parts.set(mapPortion, geometry);
		chunk.dirty = true;
		this.dirty = true;
		this.portionKeys.set(mapPortion, key);
	}

	/**
	 *  Remove the floors geometry of a map portion.
	 *  @param {MapPortion} mapPortion - The map portion
	 */
	remove(mapPortion: MapPortion) {
		const key = this.portionKeys.get(mapPortion);
		if (key === undefined) {
			return;
		}
		this.portionKeys.delete(mapPortion);
		const chunk = this.chunks.get(key);
		if (chunk && chunk.parts.delete(mapPortion)) {
			chunk.dirty = true;
			this.dirty = true;
		}
	}

	/**
	 *  Rebuild the meshes of the chunks that changed since the last update.
	 */
	update() {
		if (!this.dirty) {
			return;
		}
		this.dirty = false;
		for (const [key, chunk] of this.chunks) {
			if (!chunk.dirty) {
				continue;
			}
			chunk.dirty = false;
			if (chunk.mesh) {
				this.scene.remove(chunk.mesh);
				chunk.mesh.geometry.dispose();
				chunk.mesh = null;
			}
			if (chunk.parts.size === 0) {
				this.chunks.delete(key);
				continue;
			}
			const mesh = new THREE.Mesh(FloorsChunks.merge(chunk.parts.values()), chunk.material);
			mesh.renderOrder = -1;
			mesh.receiveShadow = true;
			mesh.castShadow = chunk.castShadow;
			Manager.GL.applyShadowMaterials(mesh, chunk.material);
			mesh.updateMatrix();
			mesh.matrixAutoUpdate = false;
			this.scene.add(mesh);
			chunk.mesh = mesh;
		}
	}

	/**
	 *  Update the layers depth offset of the merged geometries.
	 *  @param {number} offset - The layer depth offset
	 */
	setLayerDepth(offset: number) {
		for (const chunk of this.chunks.values()) {
			if (chunk.mesh) {
				(chunk.mesh.geometry as CustomGeometry).setLayerDepth(offset);
			}
		}
	}

	/**
	 *  Get the meshes of all the chunks currently built.
	 *  @returns {THREE.Mesh[]}
	 */
	getMeshes(): THREE.Mesh[] {
		const meshes: THREE.Mesh[] = [];
		for (const chunk of this.chunks.values()) {
			if (chunk.mesh) {
				meshes.push(chunk.mesh);
			}
		}
		return meshes;
	}

	/**
	 *  Merge geometries into a new one, keeping the layer directions.
	 *  @param {Iterable<CustomGeometry>} geometries - The geometries to merge
	 *  @returns {CustomGeometry}
	 */
	static merge(geometries: Iterable<CustomGeometry>): CustomGeometry {
		const list = [...geometries];
		let vertexCount = 0;
		let indexCount = 0;
		let hasLayers = false;
		let layerDepth = 0;
		for (const geometry of list) {
			vertexCount += geometry.getAttribute('position').count;
			indexCount += geometry.index.count;
			if (geometry.layerDirs) {
				hasLayers = true;
				layerDepth = geometry.layerDepth;
			}
		}
		const positions = new Float32Array(vertexCount * 3);
		const normals = new Float32Array(vertexCount * 3);
		const uvs = new Float32Array(vertexCount * 2);
		const layerDirs = hasLayers ? new Float32Array(vertexCount * 3) : null;
		const indices = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
		let vertexOffset = 0;
		let indexOffset = 0;
		for (const geometry of list) {
			const position = geometry.getAttribute('position');
			positions.set(position.array as Float32Array, vertexOffset * 3);
			normals.set(geometry.getAttribute('normal').array as Float32Array, vertexOffset * 3);
			uvs.set(geometry.getAttribute('uv').array as Float32Array, vertexOffset * 2);
			if (geometry.layerDirs) {
				layerDirs.set(geometry.layerDirs.subarray(0, position.count * 3), vertexOffset * 3);
			}
			const index = geometry.index.array;
			for (let i = 0, l = index.length; i < l; i++) {
				indices[indexOffset + i] = index[i] + vertexOffset;
			}
			vertexOffset += position.count;
			indexOffset += index.length;
		}
		const merged = new CustomGeometry();
		merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
		merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
		merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
		merged.setIndex(new THREE.BufferAttribute(indices, 1));
		merged.layerDirs = layerDirs;
		merged.layerDepth = layerDepth;
		merged.computeBoundingSphere();
		return merged;
	}
}

export { FloorsChunks };
