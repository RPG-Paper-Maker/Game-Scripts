/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { CUSTOM_SHAPE_KIND, Mathf, OBJECT_COLLISION_KIND } from '../Common';
import { Data, Model } from '../index';
import { CustomGeometry } from './CustomGeometry';
import { StructMapElementCollision } from './MapElement';
import { Object3D } from './Object3D';
import { Position } from './Position';

/** @class
 *  A 3D object custom in the map.
 *  @extends Object3D
 *  @param {Record<string, any>} json - Json object describing the object 3D custom
 *  @param {System.Object3D} datas - The System object 3D
 */
class Object3DCustom extends Object3D {
	public id: number;
	public datas: Model.Object3D;

	constructor(json?: Record<string, any>, datas?: Model.Object3D) {
		super();

		this.datas = datas;
		if (json) {
			this.read(json);
		}
	}

	/**
	 *  Create a new 3D object box.
	 *  @static
	 *  @param {System.Object3D} datas - The object datas
	 *  @returns {Core.Object3DBox}
	 */
	static create(datas: Model.Object3D): Object3DCustom {
		const object = new Object3DCustom(undefined, datas);
		object.id = datas.id;
		return object;
	}

	/**
	 *  Read the JSON associated to the object 3D custom.
	 *  @param {Record<string, any>} json - Json object describing the object 3D
	 *  custom
	 */
	read(json: Record<string, any>) {
		super.read(json);

		this.id = this.datas.id;
	}

	/**
	 *  Get the center vector.
	 *  @returns {Vector3}
	 */
	getShapeKindAndID(): [CUSTOM_SHAPE_KIND, number] {
		if (this.datas.gltfID !== -1) {
			return [CUSTOM_SHAPE_KIND.GLTF, this.datas.gltfID];
		}
		return [CUSTOM_SHAPE_KIND.OBJ, this.datas.objID];
	}

	getCenterVector(): THREE.Vector3 {
		const [kind, id] = this.getShapeKindAndID();
		return Data.Shapes.get(kind, id)?.geometry.center.clone() ?? new THREE.Vector3();
	}

	/**
	 *  Get the bounds of a scaled shape rotated around a pivot: the rotated
	 *  center, the unrotated size, and the half extents of the rotated box.
	 *  @static
	 *  @param {ParsedGeometry} obj - The shape geometry
	 *  @param {THREE.Vector3} scale - The scale vector
	 *  @param {THREE.Vector3} pivot - The rotation pivot
	 *  @param {THREE.Euler} euler - The rotation
	 *  @returns {{ center: THREE.Vector3; size: THREE.Vector3; extents: THREE.Vector3 }}
	 */
	static getRotatedBounds(
		obj: { minVertex: THREE.Vector3; w: number; h: number; d: number },
		scale: THREE.Vector3,
		pivot: THREE.Vector3,
		euler: THREE.Euler,
	): { center: THREE.Vector3; size: THREE.Vector3; extents: THREE.Vector3 } {
		const size = new THREE.Vector3(obj.w, obj.h, obj.d).multiply(scale);
		const center = obj.minVertex.clone().multiply(scale).addScaledVector(size, 0.5);
		Mathf.rotateVertexEuler(center, pivot, euler);
		const m = new THREE.Matrix4().makeRotationFromEuler(euler).elements;
		const hx = size.x / 2;
		const hy = size.y / 2;
		const hz = size.z / 2;
		const extents = new THREE.Vector3(
			Math.abs(m[0]) * hx + Math.abs(m[4]) * hy + Math.abs(m[8]) * hz,
			Math.abs(m[1]) * hx + Math.abs(m[5]) * hy + Math.abs(m[9]) * hz,
			Math.abs(m[2]) * hx + Math.abs(m[6]) * hy + Math.abs(m[10]) * hz,
		);
		return { center, size, extents };
	}

	/**
	 *  Update the geometry of a group of objects 3D cutom with the same
	 *  material.
	 *  @param {Core.CustomGeometry} geometry - Geometry of the object 3D custom
	 *  @param {Position} position - The position of the object 3D custom
	 *  @param {number} count - The faces count
	 *  @param {boolean} [rotateAroundOrigin=false] - Indicate if the model rotates
	 *  around its origin (GLTF scene) instead of its center
	 *  @return {any[]}
	 */
	updateGeometry(
		geometry: CustomGeometry,
		position: Position,
		count: number,
		rotateAroundOrigin: boolean = false,
	): [number, StructMapElementCollision[]] {
		const localPosition = position.toVector3();
		const [kind, shapeID] = this.getShapeKindAndID();
		const modelGeometry = Data.Shapes.get(kind, shapeID)?.geometry;
		if (!modelGeometry) {
			return [count, []];
		}
		const vertices = modelGeometry.vertices;
		const uvs = modelGeometry.uvs;
		const scale = this.datas.scale;
		const scaleVec = new THREE.Vector3(scale * position.scaleX, scale * position.scaleY, scale * position.scaleZ);
		const center = modelGeometry.center.clone();
		center.multiply(scaleVec);
		let vecA: THREE.Vector3, vecB: THREE.Vector3, vecC: THREE.Vector3;
		for (let i = 0, l = modelGeometry.vertices.length; i < l; i += 3) {
			vecA = vertices[i].clone();
			vecB = vertices[i + 1].clone();
			vecC = vertices[i + 2].clone();
			vecA.multiply(scaleVec);
			vecB.multiply(scaleVec);
			vecC.multiply(scaleVec);
			Mathf.rotateVertexEuler(vecA, center, position.toRotationEuler());
			Mathf.rotateVertexEuler(vecB, center, position.toRotationEuler());
			Mathf.rotateVertexEuler(vecC, center, position.toRotationEuler());
			vecA.add(localPosition);
			vecB.add(localPosition);
			vecC.add(localPosition);
			geometry.pushTriangleVertices(vecA, vecB, vecC);
			geometry.pushTriangleIndices(count);
			geometry.pushTriangleUVs(uvs[i].clone(), uvs[i + 1].clone(), uvs[i + 2].clone());
			count += 3;
		}

		// Collisions
		const objCollision: StructMapElementCollision[] = [];
		const pivot = rotateAroundOrigin ? new THREE.Vector3() : center;
		const euler = position.toRotationEuler();
		if (this.datas.collisionKind === OBJECT_COLLISION_KIND.SIMPLIFIED) {
			const obj = this.datas.getObj().geometry;
			const bounds = Object3DCustom.getRotatedBounds(obj, scaleVec, pivot, euler);
			objCollision.push({
				p: position,
				l: localPosition,
				b: [
					localPosition.x + bounds.center.x,
					localPosition.y + bounds.center.y,
					localPosition.z + bounds.center.z,
					bounds.size.x,
					bounds.size.y,
					bounds.size.z,
					position.angleY,
					position.angleX,
					position.angleZ,
				],
				c: bounds.center,
				w: Math.ceil(bounds.extents.x),
				h: Math.ceil(bounds.extents.y),
				d: Math.ceil(bounds.extents.z),
				m: Math.max(Math.ceil(bounds.extents.x), Math.ceil(bounds.extents.y), Math.ceil(bounds.extents.z)),
				k: true,
			});
		} else if (this.datas.collisionKind === OBJECT_COLLISION_KIND.CUSTOM) {
			const obj = Data.Shapes.get(CUSTOM_SHAPE_KIND.COLLISIONS, this.datas.collisionCustomID)?.geometry;
			if (!obj) {
				return [count, objCollision];
			}
			const bounds = Object3DCustom.getRotatedBounds(obj, scaleVec, pivot, euler);
			const meshOrigin = pivot.clone().sub(pivot.clone().applyEuler(euler)).add(localPosition);
			objCollision.push({
				id: this.datas.collisionCustomID,
				p: position,
				l: meshOrigin,
				s: scaleVec,
				b: [
					localPosition.x + bounds.center.x,
					localPosition.y + bounds.center.y,
					localPosition.z + bounds.center.z,
					bounds.size.x,
					bounds.size.y,
					bounds.size.z,
					position.angleY,
					position.angleX,
					position.angleZ,
				],
				c: bounds.center,
				w: Math.ceil(bounds.extents.x),
				h: Math.ceil(bounds.extents.y),
				rw: bounds.size.x,
				rh: bounds.size.y,
				d: Math.ceil(bounds.extents.z),
				m: Math.max(Math.ceil(bounds.extents.x), Math.ceil(bounds.extents.y), Math.ceil(bounds.extents.z)),
				k: true,
			});
		}
		return [count, objCollision];
	}

	/**
	 *  Create a new geometry.
	 *  @param {Position} position - The position of object 3D
	 *  @return {[Core.CustomGeometry, [number, StructMapElementCollision[]]]}
	 */
	createGeometry(position: Position): [CustomGeometry, [number, StructMapElementCollision[]]] {
		const geometry = new CustomGeometry();
		const collisions = this.updateGeometry(geometry, position, 0);
		geometry.updateAttributes();
		return [geometry, collisions];
	}
}

export { Object3DCustom };
