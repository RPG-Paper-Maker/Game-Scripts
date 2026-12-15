/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Constants, CUSTOM_SHAPE_KIND, ELEMENT_MAP_KIND, PICTURE_KIND, SHAPE_KIND } from '../Common';
import { Data, Manager, Model, Scene } from '../index';
import { Autotile } from './Autotile';
import { Autotiles } from './Autotiles';
import { CustomGeometry } from './CustomGeometry';
import { CustomGeometryFace } from './CustomGeometryFace';
import { Floor } from './Floor';
import { Game } from './Game';
import { StructMapElementCollision } from './MapElement';
import { MapObject } from './MapObject';
import { Mountain } from './Mountain';
import { Mountains } from './Mountains';
import { Object3D } from './Object3D';
import { Object3DBox } from './Object3DBox';
import { Object3DCustom } from './Object3DCustom';
import { Object3DProcedural } from './Object3DProcedural';
import { Portion } from './Portion';
import { Position } from './Position';
import { Sprite } from './Sprite';
import { SpriteWall } from './SpriteWall';
import { TextureBundle } from './TextureBundle';

/** @class
 *  A portion of the map.
 *  @param {Portion} portion
 */
class MapPortion {
	public portion: Portion;
	public staticFloorsGeometry: CustomGeometry;
	public staticSpritesMesh: THREE.Mesh;
	public faceSpritesMesh: THREE.Mesh;
	public staticSmallSpritesMesh: THREE.Mesh;
	public faceSmallSpritesMesh: THREE.Mesh;
	public isInSmallDetailsRay: boolean;
	public squareNonEmpty: number[][][];
	public boundingBoxesLands: StructMapElementCollision[][];
	public terrainFloors: StructMapElementCollision[][];
	public terrainAutotiles: StructMapElementCollision[][];
	public boundingBoxesSprites: StructMapElementCollision[][];
	public boundingBoxesMountains: StructMapElementCollision[][];
	public boundingBoxesObjects3D: StructMapElementCollision[][];
	public overflowBoundingBoxes: Record<string, Map<string, StructMapElementCollision[][]>>;
	public staticAutotilesList: Autotiles[][];
	public staticMountainsList: Map<number, Mountains>;
	public objectsList: MapObject[];
	public staticWallsList: THREE.Mesh[];
	public staticObjects3DList: THREE.Mesh[];

	constructor(portion: Portion) {
		this.portion = portion;
		this.staticFloorsGeometry = null;
		this.staticSpritesMesh = null;
		this.faceSpritesMesh = null;
		this.staticSmallSpritesMesh = null;
		this.faceSmallSpritesMesh = null;
		this.isInSmallDetailsRay = true;
		this.squareNonEmpty = new Array(Constants.PORTION_SIZE * Constants.PORTION_SIZE);
		let i: number, j: number;
		for (i = 0; i < Constants.PORTION_SIZE; i++) {
			this.squareNonEmpty[i] = new Array(Constants.PORTION_SIZE);
			for (j = 0; j < Constants.PORTION_SIZE; j++) {
				this.squareNonEmpty[i][j] = [];
			}
		}
		const l = Constants.PORTION_SIZE * Constants.PORTION_SIZE * Constants.PORTION_SIZE;
		this.boundingBoxesLands = new Array(l);
		this.terrainFloors = new Array(l);
		this.terrainAutotiles = new Array(l);
		this.boundingBoxesSprites = new Array(l);
		this.boundingBoxesMountains = new Array(l);
		this.boundingBoxesObjects3D = new Array(l);
		for (i = 0; i < l; i++) {
			this.boundingBoxesLands[i] = [];
			this.terrainFloors[i] = [];
			this.terrainAutotiles[i] = [];
			this.boundingBoxesSprites[i] = [];
			this.boundingBoxesMountains[i] = [];
			this.boundingBoxesObjects3D[i] = [];
		}
		this.overflowBoundingBoxes = {
			boundingBoxesSprites: new Map(),
			boundingBoxesMountains: new Map(),
			boundingBoxesObjects3D: new Map(),
		};
		this.staticAutotilesList = [];
		this.staticMountainsList = new Map();
		this.objectsList = [];
		this.staticWallsList = [];
		this.staticObjects3DList = [];
	}

	/**
	 *  Read the JSON associated to the map portion.
	 *  @param {Record<string, any>} json - object describing the map portion
	 */
	async read(json: Record<string, any>) {
		await this.readStatic(json);
		await this.readObjects(json.objs);
	}

	/**
	 *  Read the JSON associated to the map portion, but only the static part.
	 *  @param {Record<string, any>} json - object describing the map portion
	 */
	async readStatic(json: Record<string, any>) {
		await this.readLands(json.lands);
		await this.readSprites(json);
		if (json.moun) {
			await this.readMountains(json.moun);
		}
		if (json.objs3d) {
			await this.readObjects3D(json.objs3d);
		}
	}

	/**
	 *  Read the JSON associated to the lands in the portion.
	 *  @param {Record<string, any>} json - object describing the lands
	 */
	async readLands(json: any[]) {
		if (!json) {
			return;
		}
		const material = Scene.Map.current.textureTileset;
		const { width, height } = Manager.GL.getMaterialTextureSize(material);
		const geometry = new CustomGeometry();
		const layers: [Position, Floor][] = [];
		const bottom = -Scene.Map.current.mapProperties.depth;
		let floorsCastShadow = false;
		let autotilesCastShadow = false;
		let count = 0;

		const tilesetPicture = Scene.Map.current.mapProperties.tileset.picture;
		for (const item of json) {
			if (!item || !item.k) continue;
			const v = item.v;
			const keys: number[][] = Array.isArray(item.k[0]) ? item.k : [item.k];
			switch (v.k) {
				case ELEMENT_MAP_KIND.FLOORS: {
					const floor = new Floor(v);
					const floorCollision = tilesetPicture.getCollisionAt(floor.texture);
					for (const k of keys) {
						const position = Position.createFromArray(k);
						const layer = position.layer;
						floorsCastShadow ||= MapPortion.isAboveMapBottom(position, bottom);
						if (layer > 0) {
							let j = 0;
							const m = layers.length;
							for (; j < m; j++) {
								if (layer <= layers[j][0].layer) {
									layers.splice(j, 0, [position, floor]);
									break;
								}
							}
							if (j === m) {
								layers.push([position, floor]);
							}
						} else {
							const indexPos = position.toIndex();
							const objCollision = floor.updateGeometry(geometry, position, width, height, count);
							this.terrainFloors[indexPos].push({
								p: position,
								b: [0, 0, 0, floor.texture.width, floor.texture.height],
								cs: floorCollision,
							});
							this.boundingBoxesLands[indexPos].push(objCollision);
							this.addToNonEmpty(position);
							count++;
						}
					}
					break;
				}
				case ELEMENT_MAP_KIND.AUTOTILES: {
					const autotile = new Autotile(v);
					let pictureID = Game.current.textures.autotiles[autotile.autotileID];
					if (pictureID === undefined) {
						const autotileData = Data.SpecialElements.getAutotile(autotile.autotileID);
						if (!autotileData) {
							for (const k of keys) {
								const position = Position.createFromArray(k);
								autotilesCastShadow ||= MapPortion.isAboveMapBottom(position, bottom);
							}
							break;
						}
						pictureID = autotileData.pictureID;
					}
					let texture = null;
					const texturesAutotile = await Data.SpecialElements.loadAutotileTexture(autotile.autotileID);
					let autotiles: Autotiles;
					if (texturesAutotile) {
						for (let j = 0, m = texturesAutotile.length; j < m; j++) {
							const textureAutotile = texturesAutotile[j];
							if (textureAutotile.isInTexture(pictureID, autotile.texture)) {
								texture = textureAutotile;
								if (!this.staticAutotilesList[autotile.autotileID]) {
									this.staticAutotilesList[autotile.autotileID] = [];
								}
								if (!this.staticAutotilesList[autotile.autotileID][j]) {
									this.staticAutotilesList[autotile.autotileID][j] = new Autotiles(textureAutotile);
								}
								autotiles = this.staticAutotilesList[autotile.autotileID][j];
								break;
							}
						}
					}
					const hasTexture = texture !== null && texture.material !== null;
					const picture = hasTexture ? Data.Pictures.get(PICTURE_KIND.AUTOTILES, pictureID) : null;
					const autotileCollision = picture
						? picture.getCollisionAtIndex(autotile.getIndex(picture.width))
						: null;
					for (const k of keys) {
						const position = Position.createFromArray(k);
						autotilesCastShadow ||= MapPortion.isAboveMapBottom(position, bottom);
						if (hasTexture) {
							const indexPos = position.toIndex();
							const objCollision = autotiles.updateGeometry(position, autotile, pictureID);
							if (objCollision !== null) {
								this.boundingBoxesLands[indexPos].push(objCollision);
							}
							this.terrainAutotiles[indexPos].push({
								p: position,
								b: [0, 0, 0, 1, 1],
								cs: autotileCollision,
								autotilePictureID: pictureID,
							});
						}
						this.addToNonEmpty(position);
					}
					break;
				}
			}
		}

		// Draw layers separatly
		for (let i = 0, l = layers.length; i < l; i++) {
			const position = layers[i][0];
			const floor = layers[i][1];
			const objCollision = floor.updateGeometry(geometry, position, width, height, count);
			const index = position.toIndex();
			if (objCollision !== null) {
				this.boundingBoxesLands[index].push(objCollision);
			}
			this.terrainFloors[index].push({
				p: position,
				b: [0, 0, 0, floor.texture.width, floor.texture.height],
				cs: Scene.Map.current.mapProperties.tileset.picture.getCollisionAt(floor.texture),
			});
			this.addToNonEmpty(position);
			count++;
		}

		// Creating the plane
		if (!geometry.isEmpty()) {
			geometry.updateAttributes();
			this.staticFloorsGeometry = geometry;
			Scene.Map.current.floorsChunks.add(this, geometry, material, floorsCastShadow);
		}

		for (const list of this.staticAutotilesList) {
			if (list) {
				for (const autotiles of list) {
					if (autotiles && autotiles.createMesh()) {
						autotiles.mesh.receiveShadow = true;
						autotiles.mesh.castShadow = autotilesCastShadow;
						Manager.GL.applyShadowMaterials(autotiles.mesh, autotiles.bundle.material);
						MapPortion.freezeTransform(autotiles.mesh);
						Scene.Map.current.scene.add(autotiles.mesh);
					}
				}
			}
		}
	}

	/**
	 *  Check if a land can shade anything: lands lying flat on the lowest level of the map have nothing under them.
	 *  @param {Position} position - The land position
	 *  @param {number} bottom - The lowest Y of the map
	 *  @returns {boolean}
	 */
	static isAboveMapBottom(position: Position, bottom: number): boolean {
		return position.getTotalY() > bottom || position.angleX !== 0 || position.angleZ !== 0;
	}

	/**
	 *  Read the JSON associated to the sprites in the portion.
	 *  @param {Record<string, any>} json - Json object describing the sprites
	 */
	async readSprites(json: Record<string, any>) {
		await this.readSpritesWalls(json.walls);
		this.readSpritesGlobals(json.sprites);
	}

	/** Read the JSON associated to the sprites globals in the portion.
	 *  @param {Record<string, any>} json - Json object describing the sprites globals
	 */
	readSpritesGlobals(json: Record<string, any>) {
		if (!json) {
			return;
		}
		const material = Scene.Map.current.textureTileset;
		const staticGeometry = new CustomGeometry();
		const faceGeometry = new CustomGeometryFace();
		const staticSmallGeometry = new CustomGeometry();
		const faceSmallGeometry = new CustomGeometryFace();
		let staticCount = 0,
			faceCount = 0,
			staticSmallCount = 0,
			faceSmallCount = 0;
		const { width, height } = Manager.GL.getMaterialTextureSize(material);
		if (width > 0 && height > 0) {
			let s: Record<string, any>,
				position: Position,
				sprite: Sprite,
				localPosition: THREE.Vector3,
				collisions: StructMapElementCollision[],
				resultUpdate: [number, StructMapElementCollision[]],
				isSmall: boolean;
			for (let i = 0, l = json.length; i < l; i++) {
				s = json[i];
				if (!s) continue;
				position = Position.createFromArray(s.k);
				sprite = new Sprite(s.v);
				localPosition = position.toVector3();
				isSmall =
					sprite.textureRect.width * position.scaleX <= 1 && sprite.textureRect.height * position.scaleY <= 1;
				if (sprite.kind === ELEMENT_MAP_KIND.SPRITES_FACE) {
					if (isSmall) {
						resultUpdate = sprite.updateGeometry(
							faceSmallGeometry,
							width,
							height,
							position,
							faceSmallCount,
							true,
							localPosition,
						);
						faceSmallCount = resultUpdate[0];
					} else {
						resultUpdate = sprite.updateGeometry(
							faceGeometry,
							width,
							height,
							position,
							faceCount,
							true,
							localPosition,
						);
						faceCount = resultUpdate[0];
					}
				} else if (isSmall) {
					resultUpdate = sprite.updateGeometry(
						staticSmallGeometry,
						width,
						height,
						position,
						staticSmallCount,
						true,
						localPosition,
					);
					staticSmallCount = resultUpdate[0];
				} else {
					resultUpdate = sprite.updateGeometry(
						staticGeometry,
						width,
						height,
						position,
						staticCount,
						true,
						localPosition,
					);
					staticCount = resultUpdate[0];
				}
				collisions = resultUpdate[1];
				position.x += sprite.xOffset;
				position.y += sprite.yOffset;
				position.z += sprite.zOffset;
				this.updateCollisionSprite(collisions, position);
			}
		}
		this.staticSpritesMesh = this.createSpritesMesh(staticGeometry, material);
		this.faceSpritesMesh = this.createSpritesMesh(faceGeometry, material);
		this.staticSmallSpritesMesh = this.createSpritesMesh(staticSmallGeometry, material);
		this.faceSmallSpritesMesh = this.createSpritesMesh(faceSmallGeometry, material);
		this.updateSmallDetailsVisibility();
	}

	/**
	 *  Create the mesh of a sprites geometry and add it to the scene.
	 *  @param {CustomGeometry} geometry - The sprites geometry
	 *  @param {THREE.MeshPhongMaterial} material - The tileset material
	 *  @returns {THREE.Mesh} null if the geometry is empty
	 */
	createSpritesMesh(geometry: CustomGeometry, material: THREE.MeshPhongMaterial): THREE.Mesh {
		if (geometry.isEmpty()) {
			return null;
		}
		geometry.updateAttributes();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.userData.cameraVisualOccluder = true;
		mesh.renderOrder = -1;
		mesh.receiveShadow = true;
		mesh.castShadow = true;
		Manager.GL.applyShadowMaterials(mesh, material);
		MapPortion.freezeTransform(mesh);
		Scene.Map.current.scene.add(mesh);
		return mesh;
	}

	/**
	 *  Show the small sprites (1x1 square max) only if the portion is inside the small details ray.
	 */
	updateSmallDetailsVisibility() {
		this.isInSmallDetailsRay = Scene.Map.current.isInSmallDetailsRay(this.portion);
		if (this.staticSmallSpritesMesh) {
			this.staticSmallSpritesMesh.visible = this.isInSmallDetailsRay;
		}
		if (this.faceSmallSpritesMesh) {
			this.faceSmallSpritesMesh.visible = this.isInSmallDetailsRay;
		}
	}

	/**
	 *  Compute the local matrices of a static object and its children once, three.js then skips them every frame.
	 *  @param {THREE.Object3D} object - The static object
	 */
	static freezeTransform(object: THREE.Object3D) {
		object.traverse((child) => {
			child.updateMatrix();
			child.matrixAutoUpdate = false;
		});
	}

	updateLayerOffsets() {
		const offset = Scene.Map.current.camera.getLayerDepthOffset();
		this.staticFloorsGeometry?.setLayerDepth(offset);
		for (const mesh of [
			this.staticSpritesMesh,
			this.faceSpritesMesh,
			this.staticSmallSpritesMesh,
			this.faceSmallSpritesMesh,
		]) {
			if (mesh) {
				(mesh.geometry as CustomGeometry).setLayerDepth(offset);
			}
		}
		for (const list of this.staticAutotilesList) {
			if (list) {
				for (const autotiles of list) {
					if (autotiles?.mesh) {
						(autotiles.mesh.geometry as CustomGeometry).setLayerDepth(offset);
					}
				}
			}
		}
	}

	/**
	 *  Read the JSON associated to the sprites walls in the portion.
	 *  @param {Record<string, any>} json - Json object describing the sprites
	 *  walls
	 */
	async readSpritesWalls(json: any[]) {
		if (!json) {
			return;
		}
		const hash = new Map<number, any>();
		for (const item of json) {
			if (!item) continue;
			const { k, v } = item;
			const position = Position.createFromArray(k);
			const sprite = new SpriteWall(v);
			let pictureID = Game.current.textures.walls[sprite.id];
			if (pictureID === undefined) {
				const wallData = Data.SpecialElements.getWall(sprite.id);
				if (!wallData) {
					continue;
				}
				pictureID = wallData.pictureID;
			}
			// Constructing the geometry
			let obj = hash.get(sprite.id);
			let material: THREE.MeshPhongMaterial;
			let geometry: CustomGeometry;
			let count: number;
			if (obj) {
				geometry = obj.geometry;
				material = obj.material;
				count = obj.c;
			} else {
				material = await Data.SpecialElements.loadWallTexture(sprite.id);
				if (material) {
					geometry = new CustomGeometry();
					count = 0;
					obj = {
						geometry: geometry,
						material: material,
						c: count,
					};
					hash.set(sprite.id, obj);
				}
			}
			const { width, height } = Manager.GL.getMaterialTextureSize(material);
			if (width > 0 && height > 0) {
				const result = sprite.updateGeometry(geometry, position, width, height, pictureID, count);
				obj.c = result[0];
				this.updateCollisionSprite(result[1], position);
			}
		}
		// Add to scene
		for (const [, obj] of hash) {
			const geometry = obj.geometry;
			if (!geometry.isEmpty()) {
				geometry.updateAttributes();
				const mesh = new THREE.Mesh(geometry, obj.material);
				mesh.receiveShadow = true;
				mesh.castShadow = true;
				Manager.GL.applyShadowMaterials(mesh, obj.material);
				mesh.layers.enable(1);
				mesh.userData.staticCameraBlocker = true;
				mesh.userData.cameraWall = true;
				this.staticWallsList.push(mesh);
				MapPortion.freezeTransform(mesh);
				Scene.Map.current.scene.add(mesh);
			}
		}
	}

	/**
	 *  Read the JSON associated to the mountains in the portion.
	 *  @param {Record<string, any>} json - Json object describing the mountains
	 */
	async readMountains(json: any[]) {
		if (!json) {
			return;
		}
		for (const item of json) {
			if (!item) continue;
			const { k, v } = item;
			const position = Position.createFromArray(k);
			const mountain = new Mountain();
			mountain.read(v);
			const mountainData = Data.SpecialElements.getMountain(mountain.mountainID);
			let pictureID = Game.current.textures.mountains[mountain.mountainID];
			if (pictureID === undefined) {
				if (!mountainData) {
					continue;
				}
				pictureID = mountainData.pictureID;
			}
			const textureMountain = await Data.SpecialElements.loadMountainTexture(mountain.mountainID);
			let mountains: Mountains;
			let texture: TextureBundle | null = null;
			if (textureMountain) {
				if (textureMountain.isInTexture(pictureID)) {
					texture = textureMountain;
					if (!this.staticMountainsList.get(mountain.mountainID)) {
						this.staticMountainsList.set(mountain.mountainID, new Mountains(textureMountain));
					}
					mountains = this.staticMountainsList.get(mountain.mountainID);
				}
			}
			if (texture !== null && texture.material !== null) {
				const objCollision = mountains.updateGeometry(position, mountain, pictureID);
				const mountainTerrain = mountainData?.terrain ?? 0;
				for (const coll of objCollision) {
					coll.mountainTerrain = mountainTerrain;
				}
				this.updateCollision(
					this.boundingBoxesMountains,
					objCollision,
					position,
					true,
					Scene.Map.current.overflowMountains,
					this.overflowBoundingBoxes.boundingBoxesMountains,
				);
			}
		}

		// Update all the geometry uvs and put it in the scene
		for (const [, mountains] of this.staticMountainsList) {
			if (mountains.createMesh()) {
				mountains.mesh.receiveShadow = true;
				mountains.mesh.castShadow = true;
				Manager.GL.applyShadowMaterials(mountains.mesh, mountains.bundle.material);
				mountains.mesh.layers.enable(1);
				mountains.mesh.userData.staticCameraBlocker = true;
				MapPortion.freezeTransform(mountains.mesh);
				Scene.Map.current.scene.add(mountains.mesh);
			}
		}
	}

	/**
	 *  Read the JSON associated to the objects 3D in the portion.
	 *  @param {Record<string, any>} json - Json object describing the objects 3D
	 */
	async readObjects3D(json: any[]) {
		const hash = new Map<number, any>();

		for (const item of json) {
			if (!item) continue;
			const { k, v } = item;
			const position = Position.createFromArray(k);
			const datas = Data.SpecialElements.getObject3D(v.did);
			if (!datas) {
				continue;
			}
			let pictureID = Game.current.textures.objects3D[datas.id];
			if (pictureID === undefined) {
				pictureID = datas.pictureID;
			}
			if (datas) {
				// GLTF with no user texture: use embedded materials directly
				if (datas.shapeKind === SHAPE_KIND.CUSTOM && datas.gltfID !== -1 && pictureID === -1) {
					const shape = Data.Shapes.get(CUSTOM_SHAPE_KIND.GLTF, datas.gltfID);
					if (shape?.gltfScene) {
						const clone = SkeletonUtils.clone(shape.gltfScene);
						const s = datas.scale;
						clone.scale.set(s * position.scaleX, s * position.scaleY, s * position.scaleZ);
						const localPosition = position.toVector3();
						clone.position.copy(localPosition);
						clone.rotation.set(
							(position.angleX * Math.PI) / 180,
							(position.angleY * Math.PI) / 180,
							(position.angleZ * Math.PI) / 180,
						);
						clone.renderOrder = -1;
						clone.traverse((child) => {
							if (child instanceof THREE.Mesh) {
								child.layers.enable(1);
								const materials = Array.isArray(child.material) ? child.material : [child.material];
								for (const material of materials) {
									Manager.GL.applyScreenTone(material);
								}
								const first = (Array.isArray(child.material) ? child.material[0] : child.material) as
									| THREE.MeshPhongMaterial
									| undefined;
								if (first) {
									const shadows = Manager.GL.createShadowMaterials(first.map, first.opacity, first.alphaMap);
									child.customDepthMaterial = shadows.depth;
									child.customDistanceMaterial = shadows.distance;
								}
								child.receiveShadow = true;
								child.castShadow = true;
								if (!(child as THREE.SkinnedMesh).isSkinnedMesh) {
									child.userData.staticCameraBlocker = true;
								}
							}
						});
						clone.layers.enable(1);
						this.staticObjects3DList.push(clone as unknown as THREE.Mesh);
						MapPortion.freezeTransform(clone);
						Scene.Map.current.scene.add(clone);
					}
					// Still register collision even though rendering uses the GLTF scene directly
					const gltfObj3D = new Object3DCustom(v, datas);
					const gltfCollision = gltfObj3D.updateGeometry(new CustomGeometry(), position, 0, true);
					this.updateCollision(
						this.boundingBoxesObjects3D,
						gltfCollision[1],
						position,
						false,
						Scene.Map.current.overflowObjects3D,
						this.overflowBoundingBoxes.boundingBoxesObjects3D,
					);
					continue;
				}

				let obj3D: Object3D;
				switch (datas.shapeKind) {
					case SHAPE_KIND.BOX:
						obj3D = new Object3DBox(v, datas);
						break;
					case SHAPE_KIND.SPHERE:
					case SHAPE_KIND.CYLINDER:
					case SHAPE_KIND.CONE:
					case SHAPE_KIND.CAPSULE:
						obj3D = new Object3DProcedural(v, datas);
						break;
					case SHAPE_KIND.CUSTOM:
						obj3D = new Object3DCustom(v, datas);
						break;
				}

				// Constructing the geometry
				let obj = hash.get(pictureID);
				let material: THREE.MeshPhongMaterial;
				let geometry: CustomGeometry;
				let count: number;
				if (obj) {
					geometry = obj.geometry;
					material = obj.material;
					count = obj.c;
				} else {
					material = await Data.SpecialElements.loadObject3DTexture(datas.id);
					if (material) {
						geometry = new CustomGeometry();
						count = 0;
						obj = {
							geometry: geometry,
							material: material,
							c: count,
						};
						hash.set(pictureID, obj);
					}
				}
				if (Manager.GL.getMaterialTexture(material)) {
					const result = obj3D.updateGeometry(geometry, position, count);
					obj.c = result[0];
					this.updateCollision(
						this.boundingBoxesObjects3D,
						result[1],
						position,
						false,
						Scene.Map.current.overflowObjects3D,
						this.overflowBoundingBoxes.boundingBoxesObjects3D,
					);
				}
			}
		}

		// Add meshes
		for (const [, obj] of hash) {
			const geometry = obj.geometry;
			if (!geometry.isEmpty()) {
				geometry.updateAttributes();
				const mesh = new THREE.Mesh(geometry, obj.material);
				this.staticObjects3DList.push(mesh);
				mesh.renderOrder = -1;
				mesh.receiveShadow = true;
				mesh.castShadow = true;
				Manager.GL.applyShadowMaterials(mesh, obj.material);
				mesh.layers.enable(1);
				mesh.userData.staticCameraBlocker = true;
				MapPortion.freezeTransform(mesh);
				Scene.Map.current.scene.add(mesh);
			}
		}
	}

	/**
	 *  Read the JSON associated to the objects in the portion.
	 *  @param {Record<string, any>} json - Json object describing the objects
	 */
	async readObjects(json: Record<string, any>) {
		if (!json) {
			return;
		}
		const datas = Scene.Map.current.getObjectsAtPortion(this.portion);
		const objectsM = datas.m;
		const objectsR = datas.r;
		const m = objectsM.length;
		const n = objectsR.length;

		// Read
		let i: number,
			j: number,
			l: number,
			jsonObject: Record<string, any>,
			position: Position,
			object: Model.MapObject,
			id: number,
			index: number,
			localPosition: THREE.Vector3,
			mapObject: MapObject;
		for (i = 0, l = json.length; i < l; i++) {
			jsonObject = json[i];
			position = Position.createFromArray(jsonObject.k);
			object = new Model.MapObject(jsonObject.v);
			id = object.id;

			// Check if the object is moving (so no need to add it to the scene)
			index = -1;
			for (j = 0; j < m; j++) {
				if (objectsM[j].system.id === id) {
					index = j;
					break;
				}
			}
			for (j = 0; j < n; j++) {
				if (objectsR[j] === id) {
					index = j;
					break;
				}
			}

			if (index === -1) {
				localPosition = position.toVector3();
				mapObject = new MapObject(object, localPosition);
				mapObject.positionLayer = position.layer;
				await mapObject.changeState();
				this.objectsList.push(mapObject);
			}
		}
		for (const mapObject of this.objectsList) {
			if (mapObject.currentStateInstance?.graphicKind === ELEMENT_MAP_KIND.AUTOTILES) {
				await mapObject.changeState();
			}
		}

		// Add moved objects to the scene
		if (!Scene.Map.current.isBattleMap) {
			// Not in battle to avoid issues if same map as current map
			let objects = datas.min;
			for (i = 0, l = objects.length; i < l; i++) {
				if (objects[i].mesh !== null || objects[i].gltfGroup !== null) {
					// Already initialized: just sync position and re-add without resetting state
					if (objects[i].mesh !== null) {
						objects[i].mesh.position.set(
							objects[i].position.x,
							objects[i].position.y,
							objects[i].position.z,
						);
					}
					if (objects[i].gltfGroup !== null) {
						objects[i].gltfGroup.position.set(
							objects[i].position.x,
							objects[i].position.y,
							objects[i].position.z,
						);
					}
					objects[i].addToScene();
				} else {
					await objects[i].changeState();
					objects[i].addToScene();
				}
			}
			objects = datas.mout;
			for (i = 0, l = objects.length; i < l; i++) {
				if (objects[i].mesh !== null || objects[i].gltfGroup !== null) {
					// Already initialized: just sync position and re-add without resetting state
					if (objects[i].mesh !== null) {
						objects[i].mesh.position.set(
							objects[i].position.x,
							objects[i].position.y,
							objects[i].position.z,
						);
					}
					if (objects[i].gltfGroup !== null) {
						objects[i].gltfGroup.position.set(
							objects[i].position.x,
							objects[i].position.y,
							objects[i].position.z,
						);
					}
					objects[i].addToScene();
				} else {
					await objects[i].changeState();
					objects[i].addToScene();
				}
			}
			for (const object of objectsM) {
				MapObject.refreshAutotilesAround(object.position);
			}
		}
	}

	/**
	 *  Remove all the static stuff from the scene.
	 */
	cleanStatic() {
		if (this.staticFloorsGeometry !== null) {
			Scene.Map.current.floorsChunks.remove(this);
			this.staticFloorsGeometry.dispose();
			this.staticFloorsGeometry = null;
		}
		for (const mesh of [
			this.staticSpritesMesh,
			this.faceSpritesMesh,
			this.staticSmallSpritesMesh,
			this.faceSmallSpritesMesh,
		]) {
			if (mesh) {
				Scene.Map.current.scene.remove(mesh);
				mesh.geometry?.dispose();
			}
		}
		let i: number, l: number;
		for (i = 0, l = this.staticWallsList.length; i < l; i++) {
			Scene.Map.current.scene.remove(this.staticWallsList[i]);
			this.staticWallsList[i]?.geometry?.dispose();
		}
		this.staticWallsList = [];
		for (const list of this.staticAutotilesList) {
			if (list) {
				for (const autotiles of list) {
					Scene.Map.current.scene.remove(autotiles?.mesh);
					autotiles?.geometry?.dispose();
				}
			}
		}
		this.staticAutotilesList = [];
		for (const [, mountains] of this.staticMountainsList) {
			Scene.Map.current.scene.remove(mountains.mesh);
			mountains.geometry?.dispose();
		}
		this.staticMountainsList.clear();
		for (i = 0, l = this.staticObjects3DList.length; i < l; i++) {
			const obj = this.staticObjects3DList[i];
			Scene.Map.current.scene.remove(obj);
			if ((obj as unknown as THREE.Group) instanceof THREE.Group) {
				(obj as unknown as THREE.Group).traverse((child) => {
					if (child instanceof THREE.Mesh) {
						child.geometry?.dispose();
						if (Array.isArray(child.material)) {
							for (const mat of child.material) {
								(mat as THREE.MeshStandardMaterial)?.map?.dispose();
								mat?.dispose();
							}
						} else if (child.material) {
							(child.material as THREE.MeshStandardMaterial).map?.dispose();
							child.material.dispose();
						}
					}
				});
			} else {
				obj?.geometry?.dispose();
			}
		}
		this.staticObjects3DList = [];
		for (let x = 0; x < Constants.PORTION_SIZE; x++) {
			for (let z = 0; z < this.squareNonEmpty[x].length; z++) {
				this.squareNonEmpty[x][z] = [];
			}
		}
		for (let i = 0; i < this.boundingBoxesLands.length; i++) {
			this.boundingBoxesLands[i] = [];
			this.terrainFloors[i] = [];
			this.terrainAutotiles[i] = [];
			this.boundingBoxesSprites[i] = [];
			this.boundingBoxesMountains[i] = [];
			this.boundingBoxesObjects3D[i] = [];
		}
		for (const key in this.overflowBoundingBoxes) {
			this.overflowBoundingBoxes[key].clear();
		}
	}

	/**
	 *  Remove all the objects from the scene.
	 */
	cleanAll() {
		// Static stuff
		this.cleanStatic();

		// Objects
		let i: number, l: number;
		for (i = 0, l = this.objectsList.length; i < l; i++) {
			this.objectsList[i].removeFromScene();
		}

		// Remove moved objects from the scene
		const datas = Game.current.getPortionData(Scene.Map.current.id, this.portion);
		let objects = datas.min;
		for (i = 0, l = objects.length; i < l; i++) {
			objects[i].removeFromScene();
		}
		objects = datas.mout;
		for (i = 0, l = objects.length; i < l; i++) {
			objects[i].removeFromScene();
		}
	}

	/**
	 *  Search for the object with the ID.
	 *  @param {Record<string, any>} json - Json object describing the objects
	 *  @param {number} id - The ID of the object
	 *  @returns {MapObject}
	 */
	getObjFromID(json: Record<string, any>, id: number): MapObject {
		if (json.objs) {
			json = json.objs;
		} else {
			return null;
		}
		let jsonObject: Record<string, any>,
			position: Position,
			jsonObjectValue: Record<string, any>,
			object: Model.MapObject,
			localPosition: THREE.Vector3,
			mapObject: MapObject;
		for (let i = 0, l = json.length; i < l; i++) {
			jsonObject = json[i];
			position = Position.createFromArray(jsonObject.k);
			jsonObjectValue = jsonObject.v;
			object = new Model.MapObject();
			if (jsonObjectValue.id === id) {
				object.read(jsonObjectValue);
				localPosition = position.toVector3();
				mapObject = new MapObject(object, localPosition);
				mapObject.positionLayer = position.layer;
				mapObject.changeState();
				return mapObject;
			}
		}
		return null;
	}

	/**
	 *  Update the face sprites orientation.
	 *  @param {number} angle - The angle on the Y axis
	 */
	updateFaceSprites(angle: number) {
		if (this.isInSmallDetailsRay) {
			for (const mesh of [this.faceSpritesMesh, this.faceSmallSpritesMesh]) {
				if (mesh) {
					(<CustomGeometryFace>mesh.geometry).rotate(angle, Sprite.Y_AXIS);
				}
			}
		}
		for (const object of this.objectsList) {
			object.update(angle);
		}
	}

	/**
	 *  Update the collision sprite.
	 *  @param {StructMapElementCollision[]} collisions - The collisions objects
	 *  @param {Position} position - The json position of the sprite
	 */
	updateCollisionSprite(collisions: StructMapElementCollision[], position: Position) {
		let i: number,
			l: number,
			a: number,
			b: number,
			c: number,
			z: number,
			objCollision: StructMapElementCollision,
			positionPlus: Position;
		for (i = 0, l = collisions.length; i < l; i++) {
			objCollision = collisions[i];
			for (a = -objCollision.w; a <= objCollision.w; a++) {
				for (b = -objCollision.h; b <= objCollision.h; b++) {
					z = objCollision.k ? 0 : objCollision.w;
					for (c = -z; c <= z; c++) {
						positionPlus = new Position(position.x + a, position.y + b, position.z + c);
						if (!Scene.Map.current.isInMap(positionPlus)) {
							positionPlus = new Position(
								Math.max(0, Math.min(Scene.Map.current.mapProperties.length - 1, positionPlus.x)),
								positionPlus.y,
								Math.max(0, Math.min(Scene.Map.current.mapProperties.width - 1, positionPlus.z)),
							);
							if (!Scene.Map.current.isInMap(positionPlus)) {
								continue;
							}
						}
						this.addCollision(
							this.boundingBoxesSprites,
							this.overflowBoundingBoxes.boundingBoxesSprites,
							Scene.Map.current.overflowSprites,
							positionPlus,
							objCollision,
						);
					}
				}
			}
		}
	}

	/** Update the collision sprite
	 *  @param {StructMapElementCollision[][]} boundingBoxes - The bounding boxes list to update
	 *  @param {StructMapElementCollision[]} collisions - The collisions objects
	 *  @param {Position} position - The json position of the sprite
	 *  @param {boolean} side - Indicate if collision side
	 *  @param {Map<string, Set<string>>} overflowMap - The portions overflowing to each portion
	 *  @param {Map<string, StructMapElementCollision[][]>} overflowBoxes - The collisions overflowing to other portions
	 */
	updateCollision(
		boundingBoxes: StructMapElementCollision[][],
		collisions: StructMapElementCollision[],
		position: Position,
		side: boolean,
		overflowMap: Map<string, Set<string>>,
		overflowBoxes: Map<string, StructMapElementCollision[][]>,
	) {
		let i: number,
			l: number,
			objCollision: StructMapElementCollision,
			centeredPosition: Position,
			minW: number,
			maxW: number,
			minH: number,
			maxH: number,
			minD: number,
			maxD: number,
			a: number,
			b: number,
			c: number,
			positionPlus: Position,
			objCollisionPlus: StructMapElementCollision;
		for (i = 0, l = collisions.length; i < l; i++) {
			objCollision = collisions[i];
			centeredPosition = objCollision.c
				? new Position(
						position.x + Math.ceil(objCollision.c.x),
						position.y + Math.ceil(objCollision.c.y),
						position.z + Math.ceil(objCollision.c.z),
					)
				: new Position(position.x, position.y, position.z);
			minW = -(objCollision.w ?? objCollision.m);
			maxW = objCollision.w ?? objCollision.m;
			minH = -(objCollision.h ?? objCollision.m);
			maxH = objCollision.h ?? objCollision.m;
			minD = -(objCollision.d ?? objCollision.m);
			maxD = objCollision.d ?? objCollision.m;
			for (a = minW; a <= maxW; a++) {
				for (b = minH; b <= maxH; b++) {
					for (c = minD; c <= maxD; c++) {
						positionPlus = new Position(
							centeredPosition.x + a,
							centeredPosition.y + b,
							centeredPosition.z + c,
						);
						if (Scene.Map.current.isInMap(positionPlus)) {
							if (side) {
								objCollisionPlus = {};
								objCollisionPlus = Object.assign(objCollisionPlus, objCollision);
								objCollisionPlus.left = a < 0;
								objCollisionPlus.right = a > 0;
								objCollisionPlus.top = c < 0;
								objCollisionPlus.bot = c > 0;
							} else {
								objCollisionPlus = objCollision;
							}
							this.addCollision(
								boundingBoxes,
								overflowBoxes,
								overflowMap,
								positionPlus,
								objCollisionPlus,
							);
						}
					}
				}
			}
		}
	}

	addCollision(
		boundingBoxes: StructMapElementCollision[][],
		overflowBoxes: Map<string, StructMapElementCollision[][]>,
		overflowMap: Map<string, Set<string>>,
		positionPlus: Position,
		objCollision: StructMapElementCollision,
	): void {
		const globalPortion = positionPlus.getGlobalPortion();
		if (globalPortion.equals(this.portion)) {
			boundingBoxes[positionPlus.toIndex()].push(objCollision);
		} else {
			const key = globalPortion.toKey();
			let boxes = overflowBoxes.get(key);
			if (!boxes) {
				boxes = [];
				overflowBoxes.set(key, boxes);
			}
			(boxes[positionPlus.toIndex()] ??= []).push(objCollision);
			let portions = overflowMap.get(key);
			if (!portions) {
				portions = new Set();
				overflowMap.set(key, portions);
			}
			portions.add(this.portion.toKey());
		}
	}

	/**
	 *  Get the object collision according to position.
	 *  @param {Position} positionSource - The source json position
	 *  @param {Position} positionTarget - The target json position
	 *  @param {ELEMENT_MAP_KIND} kind - The element map kind
	 *  @returns {StructMapElementCollision[]}
	 */
	getObjectCollisionAt(
		positionSource: Position,
		positionTarget: Position,
		kind: ELEMENT_MAP_KIND,
	): StructMapElementCollision[] {
		const result: StructMapElementCollision[] = [];
		switch (kind) {
			case ELEMENT_MAP_KIND.MOUNTAINS:
				const a = positionTarget.x - positionSource.x;
				const c = positionTarget.z - positionSource.z;
				const collisions = this.boundingBoxesMountains[positionSource.toIndex()];
				let w: number, objCollision: StructMapElementCollision;
				for (let i = 0, l = collisions.length; i < l; i++) {
					w = collisions[i].w;
					if (a >= -w && a <= w && c >= -w && c <= w) {
						objCollision = {};
						objCollision = Object.assign(objCollision, collisions[i]);
						objCollision.left = a < 0;
						objCollision.right = a > 0;
						objCollision.top = c < 0;
						objCollision.bot = c > 0;
						objCollision.a = a;
						result.push(objCollision);
					}
				}
				break;
			default:
				break;
		}
		return result;
	}

	/**
	 *  Add a position to non empty.
	 *  @param {Position} position - The position to add
	 */
	addToNonEmpty(position: Position) {
		this.squareNonEmpty[position.x % Constants.PORTION_SIZE][position.z % Constants.PORTION_SIZE].push(
			position.getTotalY(),
		);
	}

	/**
	 *  Check if position if in this map portion.
	 *  @param {Position} position - The position to check
	 *  @returns {boolean}
	 */
	isPositionIn(position: Position): boolean {
		return (
			this.portion.x === Math.floor(position.x / Constants.PORTION_SIZE) &&
			this.portion.y === Math.floor(position.y / Constants.PORTION_SIZE) &&
			this.portion.z === Math.floor(position.z / Constants.PORTION_SIZE)
		);
	}
}

export { MapPortion };
