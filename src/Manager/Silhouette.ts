/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import { ELEMENT_MAP_KIND } from '../Common';
import type { MapObject } from '../Core';
import { Core, Data, Scene } from '../index';
import { GL } from './GL';

type SilhouetteUniforms = {
	silOffset: { value: THREE.Vector2 };
	silRepeat: { value: number };
	silFlip: { value: boolean };
	silCutoff: { value: number };
};

/** @class
 *  Draws the hero (and followers) as a flat colored silhouette wherever a wall, 3D object, sprite or optionally a
 *  mountain is in front of them.
 *  @static
 */
class Silhouette {
	/** Private render layers, only used during the two extra passes. */
	public static readonly OCCLUDER_LAYER = 29;
	public static readonly SILHOUETTE_LAYER = 30;
	/** Floors only cover a character when they are at least this far above their feet (in squares). */
	public static readonly FLOOR_HEIGHT_MARGIN = 0.2;
	public static readonly OCCLUDER_KINDS = new Set<ELEMENT_MAP_KIND>([
		ELEMENT_MAP_KIND.SPRITES_FACE,
		ELEMENT_MAP_KIND.SPRITES_FIX,
		ELEMENT_MAP_KIND.SPRITES_DOUBLE,
		ELEMENT_MAP_KIND.SPRITES_QUADRA,
		ELEMENT_MAP_KIND.SPRITES_WALL,
		ELEMENT_MAP_KIND.OBJECT_3D,
	]);

	private static silhouettes = new WeakMap<THREE.Material, THREE.MeshBasicMaterial>();
	private static raisedFloors = new WeakMap<THREE.Material, THREE.ShaderMaterial>();
	private static floorMinHeight = { value: 0 };
	private static color = new THREE.Color();
	private static opacity = 1;
	private static failed = false;

	constructor() {
		throw new Error('This is a static class!');
	}

	/**
	 *  Draw the silhouettes of the map over the already rendered scene.
	 *  @param {Scene.Map} map - The map
	 */
	static render(map: Scene.Map) {
		if (this.failed) {
			return;
		}
		try {
			this.draw(map);
		} catch (e) {
			this.failed = true;
			console.error(e);
		}
	}

	private static draw(map: Scene.Map) {
		const game = Core.Game.current;
		if (!game || !game.hero || !map.camera) {
			return;
		}
		this.opacity = Math.max(0, Math.min(1, Number(Data.Systems.silhouetteOpacity.getValue()) || 0));
		const color = Data.Systems.getColor(Data.Systems.silhouetteColorID.getValue() as number);
		if (color) {
			this.color.copy(color.color);
			this.opacity *= color.alpha ?? 1;
		} else {
			this.color.setRGB(0, 0, 0);
		}
		if (this.opacity <= 0) {
			return;
		}
		const characters = this.getCharacters();
		const targets = this.collectTargets(map, characters);
		if (targets.length === 0) {
			return;
		}
		const floors = this.collectRaisedFloors(map);
		const occluders = this.collectOccluders(map, targets).concat(floors);
		if (occluders.length === 0) {
			return;
		}
		const renderer = GL.renderer;
		const camera = map.camera.getThreeCamera();
		const scene = map.scene;
		const cameraMask = camera.layers.mask;
		const background = scene.background;
		const autoClear = renderer.autoClear;
		const shadowsAutoUpdate = renderer.shadowMap.autoUpdate;
		const shadowsNeedsUpdate = renderer.shadowMap.needsUpdate;
		const colorWrites = new Map<THREE.Material, boolean>();
		const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();

		scene.traverse((object) => {
			if ((object as THREE.Light).isLight) {
				object.layers.enable(this.OCCLUDER_LAYER);
				object.layers.enable(this.SILHOUETTE_LAYER);
			}
		});

		try {
			scene.background = null;
			renderer.autoClear = false;
			renderer.shadowMap.autoUpdate = false;
			renderer.shadowMap.needsUpdate = false;

			renderer.clearDepth();
			this.floorMinHeight.value = this.getLowestFeet(characters) + this.FLOOR_HEIGHT_MARGIN;
			for (const mesh of floors) {
				originalMaterials.set(mesh, mesh.material);
				mesh.material = this.getRaisedFloorMaterial(mesh.material as THREE.Material);
			}
			for (const mesh of occluders) {
				mesh.layers.enable(this.OCCLUDER_LAYER);
				for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
					if (!colorWrites.has(material)) {
						colorWrites.set(material, material.colorWrite);
						material.colorWrite = false;
					}
				}
			}
			camera.layers.set(this.OCCLUDER_LAYER);
			renderer.render(scene, camera);
			colorWrites.forEach((value, material) => (material.colorWrite = value));

			for (const mesh of targets) {
				originalMaterials.set(mesh, mesh.material);
				mesh.material = Array.isArray(mesh.material)
					? mesh.material.map((material) => this.getSilhouetteMaterial(material))
					: this.getSilhouetteMaterial(mesh.material);
				mesh.layers.enable(this.SILHOUETTE_LAYER);
			}
			camera.layers.set(this.SILHOUETTE_LAYER);
			renderer.render(scene, camera);
		} finally {
			colorWrites.forEach((value, material) => (material.colorWrite = value));
			originalMaterials.forEach((material, mesh) => (mesh.material = material));
			for (const mesh of occluders) {
				mesh.layers.disable(this.OCCLUDER_LAYER);
			}
			for (const mesh of targets) {
				mesh.layers.disable(this.SILHOUETTE_LAYER);
			}
			camera.layers.mask = cameraMask;
			scene.background = background;
			renderer.autoClear = autoClear;
			renderer.shadowMap.autoUpdate = shadowsAutoUpdate;
			renderer.shadowMap.needsUpdate = shadowsNeedsUpdate;
		}
	}

	private static getCharacters(): MapObject[] {
		const game = Core.Game.current;
		const characters = [game.hero];
		if (Data.Systems.silhouetteFollowers && game.caterpillarFollowers) {
			characters.push(...game.caterpillarFollowers);
		}
		return characters.filter((character) => !!character);
	}

	private static getLowestFeet(characters: MapObject[]): number {
		return Math.min(...characters.filter((c) => c.position).map((c) => c.position.y));
	}

	private static addMeshes(root: THREE.Object3D, scene: THREE.Scene, list: THREE.Mesh[]) {
		if (!root || !root.visible || !root.parent) {
			return;
		}
		let top = root;
		while (top.parent) {
			top = top.parent;
		}
		if (top !== scene) {
			return;
		}
		root.traverseVisible((child) => {
			if ((child as THREE.Mesh).isMesh) {
				list.push(child as THREE.Mesh);
			}
		});
	}

	private static collectTargets(map: Scene.Map, characters: MapObject[]): THREE.Mesh[] {
		const meshes: THREE.Mesh[] = [];
		for (const character of characters) {
			this.addMeshes(character.mesh, map.scene, meshes);
			this.addMeshes(character.gltfGroup, map.scene, meshes);
		}
		return meshes;
	}

	private static collectOccluders(map: Scene.Map, targets: THREE.Mesh[]): THREE.Mesh[] {
		const meshes: THREE.Mesh[] = [];
		const add = (root: THREE.Object3D) => this.addMeshes(root, map.scene, meshes);
		const addObject = (object: MapObject) => {
			const state = object && object.currentStateInstance;
			if (
				!object.isHero &&
				!object.isCaterpillarFollower &&
				state &&
				this.OCCLUDER_KINDS.has(state.graphicKind)
			) {
				add(object.mesh);
				add(object.gltfGroup);
			}
		};
		for (const portion of map.mapPortions || []) {
			if (!portion) {
				continue;
			}
			add(portion.staticSpritesMesh);
			add(portion.faceSpritesMesh);
			(portion.staticWallsList || []).forEach(add);
			(portion.staticObjects3DList || []).forEach(add);
			if (Data.Systems.silhouetteMountains && portion.staticMountainsList) {
				portion.staticMountainsList.forEach((mountains) => add(mountains.mesh));
			}
			if (!Data.Systems.silhouetteMapObjects) {
				continue;
			}
			(portion.objectsList || []).forEach(addObject);
			if (portion.portion) {
				const moved = Core.Game.current.getPortionData(map.id, portion.portion);
				if (moved) {
					(moved.min || []).forEach(addObject);
					(moved.mout || []).forEach(addObject);
				}
			}
		}
		return meshes.filter((mesh) => !targets.includes(mesh));
	}

	private static collectRaisedFloors(map: Scene.Map): THREE.Mesh[] {
		const meshes: THREE.Mesh[] = [];
		if (!Data.Systems.silhouetteMountains) {
			return meshes;
		}
		for (const mesh of map.floorsChunks.getMeshes()) {
			this.addMeshes(mesh, map.scene, meshes);
		}
		for (const portion of map.mapPortions || []) {
			if (!portion) {
				continue;
			}
			for (const list of portion.staticAutotilesList || []) {
				for (const autotiles of list || []) {
					if (autotiles) {
						this.addMeshes(autotiles.mesh, map.scene, meshes);
					}
				}
			}
		}
		return meshes.filter((mesh) => mesh.material && (mesh.material as THREE.MeshBasicMaterial).map);
	}

	private static getSilhouetteMaterial(source: THREE.Material): THREE.MeshBasicMaterial {
		const sourceMap = (source as THREE.MeshBasicMaterial).map || null;
		let material = this.silhouettes.get(source);
		if (!material || !!material.map !== !!sourceMap) {
			const uniforms: SilhouetteUniforms = {
				silOffset: { value: new THREE.Vector2() },
				silRepeat: { value: 1 },
				silFlip: { value: false },
				silCutoff: { value: 0 },
			};
			material = new THREE.MeshBasicMaterial({
				map: sourceMap,
				side: source.side,
				transparent: true,
				depthWrite: false,
				depthFunc: THREE.GreaterDepth,
				fog: false,
				toneMapped: false,
			});
			material.onBeforeCompile = (shader) => {
				Object.assign(shader.uniforms, uniforms);
				shader.fragmentShader =
					'uniform vec2 silOffset;\nuniform float silRepeat;\nuniform bool silFlip;\nuniform float silCutoff;\n' +
					shader.fragmentShader.replace(
						'#include <map_fragment>',
						`#ifdef USE_MAP
	vec2 silCoords = vMapUv * silRepeat + silOffset;
	if (silFlip) silCoords.x = 1.0 - silCoords.x;
	if (texture2D(map, silCoords).a < silCutoff) discard;
#endif`,
					);
			};
			material.customProgramCacheKey = () => 'silhouette';
			material.userData.silhouette = uniforms;
			this.silhouettes.set(source, material);
		}
		const uniforms = material.userData.silhouette as SilhouetteUniforms;
		const live = source.userData.uniforms || {};
		if (live.offset && live.offset.value) {
			uniforms.silOffset.value.copy(live.offset.value);
		}
		uniforms.silRepeat.value = (live.repeat && live.repeat.value) || 1;
		uniforms.silFlip.value = !!(live.reverseH && live.reverseH.value);
		uniforms.silCutoff.value = source.transparent || source.alphaTest > 0 ? 0.5 : 0;
		material.map = sourceMap;
		material.color.copy(this.color);
		material.opacity = this.opacity * Math.min(1, source.opacity);
		return material;
	}

	private static getRaisedFloorMaterial(source: THREE.Material): THREE.ShaderMaterial {
		let material = this.raisedFloors.get(source);
		if (!material) {
			material = new THREE.ShaderMaterial({
				uniforms: {
					map: { value: null },
					silOffset: { value: new THREE.Vector2() },
					silRepeat: { value: 1 },
					minHeight: this.floorMinHeight,
				},
				vertexShader: `varying vec2 vTexCoords;
varying float vHeight;
void main() {
	vTexCoords = uv;
	vHeight = (modelMatrix * vec4(position, 1.0)).y;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
				fragmentShader: `uniform sampler2D map;
uniform vec2 silOffset;
uniform float silRepeat;
uniform float minHeight;
varying vec2 vTexCoords;
varying float vHeight;
void main() {
	if (vHeight < minHeight || texture2D(map, vTexCoords * silRepeat + silOffset).a < 0.5) discard;
	gl_FragColor = vec4(0.0);
}`,
				side: THREE.DoubleSide,
			});
			this.raisedFloors.set(source, material);
		}
		const live = source.userData.uniforms || {};
		material.uniforms.map.value = (source as THREE.MeshBasicMaterial).map;
		if (live.offset && live.offset.value) {
			material.uniforms.silOffset.value.copy(live.offset.value);
		}
		material.uniforms.silRepeat.value = (live.repeat && live.repeat.value) || 1;
		return material;
	}
}

export { Silhouette };
