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
import {
	CUSTOM_SHAPE_KIND,
	ELEMENT_MAP_KIND,
	Mathf,
	OBJECT_MOVING_KIND,
	ORIENTATION,
	Paths,
	PICTURE_KIND,
	Platform,
	SHAPE_KIND,
	Utils,
} from '../Common';
import { Core, Data, EventCommand, Manager, Model, Scene } from '../index';
import { DynamicValue, StateInstance, StateLight } from '../Model';
import { Autotile } from './Autotile';
import { CollisionSquare } from './CollisionSquare';
import { CustomGeometry } from './CustomGeometry';
import { Floor } from './Floor';
import { Frame } from './Frame';
import { Game } from './Game';
import { MapElement, StructMapElementCollision } from './MapElement';
import { MapPortion } from './MapPortion';
import { Object3DBox } from './Object3DBox';
import { Object3DCustom } from './Object3DCustom';
import { Object3DProcedural } from './Object3DProcedural';
import { Portion } from './Portion';
import { Position } from './Position';
import { Rectangle } from './Rectangle';
import { Sprite } from './Sprite';
import { TextureBundle } from './TextureBundle';

interface StructSearchResult {
	object: MapObject;
	id: number;
	datas: Record<string, any>;
	kind?: number;
	index?: number;
	list?: MapObject[];
}

/**
 * Object in local map that can move.
 *
 * @class MapObject
 */
class MapObject {
	public static SPEED_NORMAL = 0.004666;
	public static MAX_MOVE_SUBSTEPS = 4;
	public static MOVE_BLOCKED_RETRIES = 2;
	public static MAX_MOVE_UPDATE_DISTANCE = 32;
	private static EMPTY_PARAMETERS: Map<number, Model.DynamicValue> = new Map();
	private static SHADOW_LIGHT_POSITION = new THREE.Vector3();
	private static SHADOW_PLANE_POSITION = new THREE.Vector3();
	private static SHADOW_PLANE_NORMAL = new THREE.Vector3();

	public id: number;
	public modelID: number = null;
	public isPersistent: boolean = false;
	public system: Model.MapObject;
	public position: THREE.Vector3;
	public positionLayer: number = 0;
	public isHero: boolean;
	public movingState: Record<string, any>;
	public previousPosition: THREE.Vector3;
	public mesh: THREE.Mesh<CustomGeometry, THREE.MeshPhongMaterial>;
	public meshBoundingBox: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>[];
	public meshTriggerBoundingBox: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>[] = [];
	public currentBoundingBox: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>;
	public boundingBoxSettings: Record<string, any>;
	public landCollision: StructMapElementCollision;
	public landCollisions: StructMapElementCollision[];
	public frame: Frame;
	public orientationEye: ORIENTATION;
	public orientation: ORIENTATION;
	public width: number;
	public height: number;
	public contentWidth: number;
	public moving: boolean = false;
	public isFreeAngleMove: boolean = false;
	public isClimbing: boolean = false;
	public isClimbingUp: boolean = true;
	/** Skip the floor check when moving (air movement), can be set by plugins. */
	public ignoreFloor: boolean = false;
	public climbOrientationEye = ORIENTATION.NONE;
	public climbOrientation = ORIENTATION.NONE;
	public moveFrequencyTick: number;
	public isStartup: boolean;
	public isInScene: boolean;
	public receivedOneEvent: boolean;
	public previousOrientation: ORIENTATION;
	public lastMoveOrientation: ORIENTATION = null;
	public otherMoveCommand: EventCommand.MoveObject;
	public previousMoveCommand: EventCommand.MoveObject;
	public yMountain: number;
	public speed: Model.DynamicValue;
	public animationSpeed: Model.DynamicValue;
	public frequency: Model.DynamicValue;
	public properties: any[];
	public states: number[];
	public statesInstance: StateInstance[];
	public timeEventsEllapsed: [Model.Event, number][];
	public currentState: Model.State;
	public currentStateInstance: StateInstance;
	public removed: boolean;
	public isCaterpillarFollower: boolean = false;
	public upPosition: THREE.Vector3;
	public halfPosition: THREE.Vector3;
	public currentOrientationStop: boolean;
	public isOrientationStopWalk: boolean = false;
	public currentOrientationClimbing: boolean;
	public terrain: number;
	public terrainPicture: Model.Picture | null = null;
	public currentCenterOffset: THREE.Vector3 = new THREE.Vector3();
	/** Last position offsets set by Update Transformations: X, Y squares, Y pixels, Z. */
	public transformationOffset: [number, number, number, number] = [0, 0, 0, 0];
	public currentAngle: THREE.Vector3 = new THREE.Vector3();
	public currentScale: THREE.Vector3 = new THREE.Vector3();
	public gltfGroup: THREE.Group | null = null;
	public objectLightsGroup: THREE.Group | null = null;
	public objectLights: {
		light: THREE.Light;
		settings: StateLight;
		target?: THREE.Object3D;
		parent?: THREE.Object3D;
	}[] = [];
	public objectLightsElapsedTime = 0;
	public animationMixer: THREE.AnimationMixer | null = null;
	public _currentGltfAnimIndex: number = -2;
	private objectAutotileBundle: TextureBundle | null = null;

	constructor(system: Model.MapObject, position?: THREE.Vector3, isHero: boolean = false) {
		this.system = system;
		this.id = system.id;
		this.position = position;
		this.isHero = isHero;
		this.previousPosition = position;
		this.mesh = null;
		this.meshBoundingBox = [];
		this.currentBoundingBox = null;
		this.boundingBoxSettings = null;
		this.landCollision = null;
		this.landCollisions = [];
		this.frame = new Frame(0);
		this.orientationEye = ORIENTATION.SOUTH;
		this.orientation = this.orientationEye;
		this.width = 1;
		this.height = 1;
		this.contentWidth = 1;
		this.moveFrequencyTick = 0;
		this.isStartup = position === undefined;
		this.isInScene = false;
		this.receivedOneEvent = false;
		this.movingState = null;
		this.previousOrientation = null;
		this.otherMoveCommand = null;
		this.yMountain = null;
		this.currentOrientationStop = false;
		this.currentOrientationClimbing = false;
		if (!this.isHero) {
			this.initializeProperties();
		}
	}

	private static getLoadedMapObjects(): Set<MapObject> {
		const objects = new Set<MapObject>();
		const map = Scene.Map.current;
		if (!map?.mapPortions) return objects;
		for (const portion of map.mapPortions) {
			if (!portion) continue;
			for (const object of portion.objectsList) objects.add(object);
			const data = Game.current.getPortionData(map.id, portion.portion);
			for (const object of data.min) objects.add(object);
			for (const object of data.mout) objects.add(object);
		}
		return objects;
	}

	static async refreshTextures() {
		for (const object of MapObject.getLoadedMapObjects()) {
			const state = object.currentStateInstance;
			if (
				!object.removed &&
				object.isInScene &&
				state &&
				(state.graphicKind === ELEMENT_MAP_KIND.AUTOTILES ||
					state.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D ||
					(state.graphicID === 0 && state.graphicKind !== ELEMENT_MAP_KIND.NONE))
			) {
				if (state.graphicKind === ELEMENT_MAP_KIND.AUTOTILES) {
					const autotile = Data.SpecialElements.getAutotile(state.graphicID);
					if (!autotile) continue;
					const pictureID = Game.current.textures.autotiles[state.graphicID] ?? autotile.pictureID;
					const bundles = await Data.SpecialElements.loadAutotileTexture(state.graphicID);
					if (!bundles.some((bundle) => bundle.isInTexture(pictureID, state.rectTileset))) continue;
				}
				await object.changeState(false, true);
			}
		}
	}

	private getObjectAutotileTileID(position: Position): number {
		const state = this.currentStateInstance;
		const objects = MapObject.getLoadedMapObjects();
		const sameAutotileAt = (x: number, z: number) => {
			for (const object of objects) {
				const other = object.currentStateInstance;
				if (
					object !== this &&
					!object.removed &&
					other?.graphicKind === ELEMENT_MAP_KIND.AUTOTILES &&
					other.graphicID === state.graphicID &&
					object.positionLayer + (other.layer.getValue() as number) ===
						this.positionLayer + (state.layer.getValue() as number) &&
					other.rectTileset?.x === state.rectTileset?.x &&
					other.rectTileset?.y === state.rectTileset?.y &&
					other.rectTileset?.width === state.rectTileset?.width &&
					other.rectTileset?.height === state.rectTileset?.height &&
					Math.floor(object.position.x) === x &&
					Math.floor(object.position.z) === z &&
					Math.floor(object.position.y) === Math.floor(this.position.y)
				) {
					return true;
				}
			}
			return false;
		};
		const left = sameAutotileAt(position.x - 1, position.z);
		const right = sameAutotileAt(position.x + 1, position.z);
		const top = sameAutotileAt(position.x, position.z - 1);
		const bottom = sameAutotileAt(position.x, position.z + 1);
		const topLeft = sameAutotileAt(position.x - 1, position.z - 1);
		const topRight = sameAutotileAt(position.x + 1, position.z - 1);
		const bottomLeft = sameAutotileAt(position.x - 1, position.z + 1);
		const bottomRight = sameAutotileAt(position.x + 1, position.z + 1);
		const corner = (horizontal: boolean, vertical: boolean, diagonal: boolean) =>
			!horizontal && !vertical ? 1 : !vertical ? 3 : !horizontal ? 4 : diagonal ? 2 : 0;
		return (
			corner(left, top, topLeft) * 128 +
			corner(right, top, topRight) * 25 +
			corner(left, bottom, bottomLeft) * 5 +
			corner(right, bottom, bottomRight)
		);
	}

	static refreshAutotilesAround(position: THREE.Vector3) {
		for (const object of MapObject.getLoadedMapObjects()) {
			const state = object.currentStateInstance;
			if (
				!object.removed &&
				state?.graphicKind === ELEMENT_MAP_KIND.AUTOTILES &&
				Math.abs(Math.floor(object.position.x) - Math.floor(position.x)) <= 1 &&
				Math.abs(Math.floor(object.position.z) - Math.floor(position.z)) <= 1 &&
				Math.floor(object.position.y) === Math.floor(position.y)
			) {
				object.refreshAutotile();
			}
		}
	}

	private refreshAutotile() {
		if (this.mesh === null || this.objectAutotileBundle === null) return;
		const state = this.currentStateInstance;
		const autotile = Data.SpecialElements.getAutotile(state.graphicID);
		if (!autotile) return;
		const pictureID = Game.current.textures.autotiles[state.graphicID] ?? autotile.pictureID;
		const { width, height } = Manager.GL.getMaterialTextureSize(this.objectAutotileBundle.material);
		if (width === 0 || height === 0) return;
		const tileID = this.getObjectAutotileTileID(Position.createFromVector3(this.position));
		const x = (tileID % 64) * Data.Systems.SQUARE_SIZE;
		const y =
			(Math.floor(tileID / 64) + 10 * this.objectAutotileBundle.getOffset(pictureID, state.rectTileset)) *
			Data.Systems.SQUARE_SIZE;
		const coef = MapElement.COEF_TEX;
		const uvs = (this.mesh.geometry as CustomGeometry).getAttribute('uv');
		const values = [
			(x + coef) / width,
			(y + coef) / height,
			(x + Data.Systems.SQUARE_SIZE - coef) / width,
			(y + coef) / height,
			(x + Data.Systems.SQUARE_SIZE - coef) / width,
			(y + Data.Systems.SQUARE_SIZE - coef) / height,
			(x + coef) / width,
			(y + Data.Systems.SQUARE_SIZE - coef) / height,
		];
		uvs.array.set(values);
		uvs.needsUpdate = true;
	}

	private getFloorLandCollisions(): StructMapElementCollision[] {
		const isTileset = this.currentStateInstance.graphicID === 0;
		const texture = isTileset
			? this.currentStateInstance.rectTileset
			: new Rectangle(
					this.currentStateInstance.indexX * this.width,
					this.currentStateInstance.indexY * this.height,
					this.width,
					this.height,
				);
		const picture = isTileset
			? Scene.Map.current.mapProperties.tileset.picture
			: Data.Pictures.get(PICTURE_KIND.CHARACTERS, this.currentStateInstance.graphicID);
		const collisions: StructMapElementCollision[] = [];
		if (!picture || !texture) return collisions;
		const pixelDepth = 1 / Data.Systems.SQUARE_SIZE;
		for (let z = 0; z < texture.height; z++) {
			for (let x = 0; x < texture.width; x++) {
				const collision = picture.getCollisionAtPos(texture.x + x, texture.y + z);
				const b = [x, pixelDepth / 2, z, 1, 1, pixelDepth, 0];
				if (!collision) {
					collisions.push({ b, bs: [b], cs: null });
					continue;
				}
				collisions.push({
					b,
					bs: collision
						.getLandBoxes()
						.map((box) => [x + box[0], pixelDepth / 2, z + box[1], box[2], box[3], pixelDepth, 0]),
					cs: collision,
				});
			}
		}
		return collisions;
	}

	/**
	 *  Search an object in the map.
	 *  @static
	 *  @param {number} objectID - The object ID searched
	 */
	static search(objectID: number, callback: Function, thisObject?: MapObject) {
		let result = this.searchInMap(objectID, thisObject);
		if (result === null) {
			(async () => {
				// If this object is out of the map for some reasons
				if (objectID === -1 && thisObject) {
					objectID = thisObject.system.id;
				}
				result = await this.searchOutMap(objectID);
				callback.call(null, result);
			})();
		} else {
			callback.call(null, result);
		}
	}

	/**
	 *  Search an object that is already loaded. Return null if not found.
	 *  @static
	 *  @param {number} objectID - The object ID searched
	 *  @param {MapObject} object - This object
	 *  @returns {Promise<StructSearchResult>}
	 */
	static searchInMap(objectID: number, thisObject?: MapObject): StructSearchResult {
		let object = null;
		switch (objectID) {
			case -1: // This object
				if (thisObject) {
					objectID = thisObject.system.id;
					if (thisObject.isInScene) {
						object = thisObject;
					}
					if (thisObject.isHero || thisObject.isStartup) {
						return {
							object: thisObject,
							id: objectID,
							datas: null,
						};
					}
				} else {
					return null;
				}
				break;
			case 0: // Hero
				return {
					object: Game.current.hero,
					id: Game.current.hero.system.id,
					datas: null,
				};
			default:
				break;
		}

		// Check if direct
		const position = Scene.Map.current.mapProperties.allObjects.get(objectID);
		if (!position && Scene.Map.current.isBattleMap && Scene.Map.current.id === Game.current.currentMapID) {
			// Ignore if is in battle and same map
			return null;
		}
		if (!position) {
			// If cannot find, inform that the object doesn't exist in the map
			Platform.showErrorMessage(
				"Can't find object with ID" +
					objectID +
					' in map ' +
					Scene.Map.current.mapProperties.name() +
					'. Please check where ' +
					'this ID is used and remove it.',
			);
			return null;
		}
		const globalPortion = position.getGlobalPortion();
		const mapsData = Game.current.getPortionData(Scene.Map.current.id, globalPortion);
		if (object !== null) {
			return {
				object: object,
				id: objectID,
				datas: mapsData,
			};
		}

		// First search in the moved objects
		const movedObjects = mapsData.m;
		let moved = null;
		let i: number, l: number;
		for (i = 0, l = movedObjects.length; i < l; i++) {
			if (movedObjects[i].system.id === objectID) {
				moved = movedObjects[i];
				break;
			}
		}
		if (moved !== null) {
			return {
				object: moved,
				id: objectID,
				kind: 0,
				index: i,
				list: null,
				datas: mapsData,
			};
		}

		// If not moving, search directly in portion
		const localPortion = Scene.Map.current.getLocalPortion(globalPortion);
		if (Scene.Map.current.isInPortion(localPortion)) {
			const mapPortion = Scene.Map.current.getMapPortionFromPortion(localPortion);
			if (!mapPortion) {
				return null;
			}
			const objects = mapPortion.objectsList;
			for (i = 0, l = objects.length; i < l; i++) {
				if (objects[i].system.id === objectID) {
					moved = objects[i];
					break;
				}
			}
			if (moved === null) {
				return null;
			} else {
				return {
					object: moved,
					id: objectID,
					kind: 1,
					index: i,
					list: objects,
					datas: mapsData,
				};
			}
		} else {
			// Load the file if not already in temp
			return null;
		}
	}

	/**
	 *  Search an object that is not loaded yet.
	 *  @static
	 *  @param {number} objectID - The object ID searched
	 *  @returns {Promise<StructSearchResult>}
	 */
	static async searchOutMap(objectID: number): Promise<StructSearchResult> {
		const position = Scene.Map.current.mapProperties.allObjects.get(objectID);
		if (!position && Scene.Map.current.isBattleMap && Scene.Map.current.id === Game.current.currentMapID) {
			// Ignore if is in battle and same map
			return null;
		}
		if (!position) {
			Platform.showErrorMessage(
				'Trying to access an object ID ' + objectID + " that doesn't exists. Please check your commands.",
			);
			return null;
		}
		const globalPortion = position.getGlobalPortion();
		const mapsData = Game.current.getPortionData(Scene.Map.current.id, globalPortion);
		if (mapsData.r?.indexOf(objectID) !== -1) {
			return null;
		}
		const json = await Platform.parseFileJSON(
			Paths.FILE_MAPS + Scene.Map.current.mapFilename + '/' + globalPortion.getFileName(),
		);
		const mapPortion = new MapPortion(globalPortion);
		const moved = mapPortion.getObjFromID(json, objectID);
		if (moved === null) {
			return null;
		} else {
			return {
				object: moved,
				id: objectID,
				kind: 2,
				index: -1,
				list: null,
				datas: mapsData,
			};
		}
	}

	/**
	 *  Read the JSON associated to the object.
	 *  @param {Record<string, any>} json - Json object describing the object
	 */
	read(json: Record<string, any>) {
		const position = Position.createFromArray(json.k);
		this.position = position.toVector3();
		this.transformationOffset = [0, 0, 0, 0];
		this.positionLayer = position.layer;
		this.system = new Model.MapObject(json.v);
	}

	/**
	 *  Initialize objet properties.
	 */
	initializeProperties() {
		let mapProp: number[], mapStatesOpts: Record<string, any>[];
		if (this.isHero) {
			mapProp = Game.current.heroProperties;
			mapStatesOpts = Game.current.heroStatesOptions;
		} else if (this.isStartup) {
			mapProp = Game.current.startupProperties[Scene.Map.current.id];
			mapStatesOpts = [];
			if (mapProp === undefined) {
				mapProp = [];
			}
		} else {
			const obj = Scene.Map.current.mapProperties.allObjects.get(this.system.id);
			if (obj === undefined) {
				Platform.showErrorMessage('Object linking issue ' + Scene.Map.current.mapProperties.id);
			}
			const portion = obj.getGlobalPortion();
			const portionData = Game.current.getPortionData(Scene.Map.current.id, portion);
			let indexProp = -1;
			if (portionData.pi) {
				indexProp = portionData.pi.indexOf(this.system.id);
			}
			mapProp = indexProp === -1 ? [] : portionData.p[indexProp];
			indexProp = -1;
			if (portionData.soi) {
				indexProp = portionData.soi.indexOf(this.system.id);
			}
			mapStatesOpts = indexProp === -1 ? [] : portionData.so[indexProp];
		}

		// Properties
		this.properties = [];
		let i: number, l: number, prop: Model.Property, propValue: any;
		for (i = 0, l = this.system.properties.length; i < l; i++) {
			prop = this.system.properties[i];
			propValue = mapProp[prop.id - 1];
			this.properties[prop.id] = Utils.valueOrDefault(
				propValue ?? undefined,
				prop.initialValue.getValue() as number,
			);
		}

		// States
		this.statesInstance = [];
		let stateSystem: Model.State, stateValue: any, state: any;
		for (i = 0, l = this.system.states.length; i < l; i++) {
			stateSystem = this.system.states[i];
			stateValue = mapStatesOpts[stateSystem.id - 1];
			state = stateSystem.copyInstance();
			this.statesInstance[i] = state;
			if (stateValue) {
				state.graphicID = Utils.valueOrDefault(stateValue.gid, stateSystem.graphicID);
				state.graphicKind = Utils.valueOrDefault(stateValue.gk, stateSystem.graphicKind);
				state.rectTileset = stateValue.gt
					? Array.isArray(stateValue.gt)
						? Rectangle.createFromArray(stateValue.gt)
						: new Rectangle(stateValue.gt.x, stateValue.gt.y, stateValue.gt.width, stateValue.gt.height)
					: (stateSystem.rectTileset?.clone() ?? null);
				state.indexX = Utils.valueOrDefault(stateValue.gix, stateSystem.indexX);
				state.indexY = Utils.valueOrDefault(stateValue.giy, stateSystem.indexY);
				state.speedID = Utils.valueOrDefault(stateValue.sid, stateSystem.speedID);
				state.animationSpeedID = Utils.valueOrDefault(stateValue.asid, stateSystem.animationSpeedID);
				state.frequencyID = Utils.valueOrDefault(stateValue.fid, stateSystem.frequencyID);
				state.moveAnimation = Utils.valueOrDefault(stateValue.ma, stateSystem.moveAnimation);
				state.stopAnimation = Utils.valueOrDefault(stateValue.sa, stateSystem.stopAnimation);
				state.climbAnimation = Utils.valueOrDefault(stateValue.ca, stateSystem.climbAnimation);
				state.directionFix = Utils.valueOrDefault(stateValue.df, stateSystem.directionFix);
				state.through = Utils.valueOrDefault(stateValue.t, stateSystem.through);
				state.setWithCamera = Utils.valueOrDefault(stateValue.swc, stateSystem.setWithCamera);
				state.pixelOffset = Utils.valueOrDefault(stateValue.po, stateSystem.pixelOffset);
				state.keepPosition = Utils.valueOrDefault(stateValue.kp, stateSystem.keepPosition);
				state.centerX = stateValue.cx
					? Model.DynamicValue.readFromJSON(stateValue.cx)
					: stateSystem.centerX.createCopy();
				state.centerZ = stateValue.cz
					? Model.DynamicValue.readFromJSON(stateValue.cz)
					: stateSystem.centerZ.createCopy();
				state.angleX = stateValue.ax
					? Model.DynamicValue.readFromJSON(stateValue.ax)
					: stateSystem.angleX.createCopy();
				state.angleY = stateValue.ay
					? Model.DynamicValue.readFromJSON(stateValue.ay)
					: stateSystem.angleY.createCopy();
				state.angleZ = stateValue.az
					? Model.DynamicValue.readFromJSON(stateValue.az)
					: stateSystem.angleZ.createCopy();
				state.scaleX = stateValue.sx
					? Model.DynamicValue.readFromJSON(stateValue.sx)
					: stateSystem.scaleX.createCopy();
				state.scaleY = stateValue.sy
					? Model.DynamicValue.readFromJSON(stateValue.sy)
					: stateSystem.scaleY.createCopy();
				state.scaleZ = stateValue.sz
					? Model.DynamicValue.readFromJSON(stateValue.sz)
					: stateSystem.scaleZ.createCopy();
				state.opacity = stateValue.o
					? Model.DynamicValue.readFromJSON(stateValue.o)
					: stateSystem.opacity.createCopy();
			}
		}
	}

	/**
	 *  Initialize time events (reactions to event time).
	 */
	initializeTimeEvents() {
		const l = this.system.timeEvents.length;
		this.timeEventsEllapsed = new Array(l);
		for (let i = 0; i < l; i++) {
			this.timeEventsEllapsed[i] = [this.system.timeEvents[i], new Date().getTime()];
		}
	}

	/**
	 *  Restart the chrono of the repeated time events.
	 */
	resetRepeatTimeEvents() {
		const now = new Date().getTime();
		for (const events of this.timeEventsEllapsed) {
			if (events[0].parameters.get(2).value.getValue()) {
				events[1] = now;
			}
		}
	}

	/**
	 *  Update time events.
	 */
	updateTimeEvents() {
		if (!this.timeEventsEllapsed) {
			return;
		}

		// First run detection state
		if (this.currentState && this.currentState.detection !== null) {
			this.currentState.detection.update(null, this, null);
		}

		// Run other time events
		const removeList = [];
		const now = Date.now();
		let i: number,
			l: number,
			events: [Model.Event, number],
			event: Model.Event,
			timeEllapsed: number,
			interval: Model.DynamicValue,
			repeat: Model.DynamicValue;
		for (i = 0, l = this.timeEventsEllapsed.length; i < l; i++) {
			events = this.timeEventsEllapsed[i];
			event = events[0];
			timeEllapsed = events[1];
			interval = event.parameters.get(1).value;
			if (now - timeEllapsed >= (interval.getValue() as number) * 1000) {
				repeat = event.parameters.get(2).value;
				const parameters = Utils.arrayToMap([interval, repeat]);
				const reactions = this.states.flatMap((state) =>
					this.system.getReactions(true, 1, state, parameters),
				);
				if (reactions.length > 0 && reactions.every((reaction) => reaction.getFirstCommand() === null)) {
					events[1] = now;
					if (!repeat.getValue()) {
						removeList.push(i);
					}
					continue;
				}
				if (this.receiveEvent(this, true, 1, parameters, this.states, events)) {
					if (!repeat.getValue()) {
						removeList.push(i);
					}
				} else if (this.removed || (this.system.isEventFrame && this.receivedOneEvent)) {
					break;
				} else if (!repeat.getValue()) {
					removeList.push(i);
				}
			}
		}

		// Remove useless no repeat events
		for (i = removeList.length - 1; i >= 0; i--) {
			this.timeEventsEllapsed.splice(removeList[i], 1);
		}
	}

	stopInactiveStateReactions() {
		const map = Scene.Map.current;
		if (!map) {
			return;
		}
		const executing = Core.ReactionInterpreter.currentReaction;
		const executingReaction = executing ? executing.currentReaction : null;
		const routes = new Set(this.system.states.map((state) => state.route));
		const activeRoute = this.currentState ? this.currentState.route : null;
		for (const interpreter of [...map.reactionInterpreters, ...map.parallelCommands]) {
			if (
				interpreter.currentMapObject !== this ||
				interpreter === executing ||
				(executingReaction !== null && interpreter.currentReaction === executingReaction)
			) {
				continue;
			}
			if (routes.has(interpreter.currentReaction)) {
				if (interpreter.currentReaction !== activeRoute) {
					interpreter.stopRequested = true;
				}
			} else if (interpreter.currentTimeState && this.states.indexOf(interpreter.currentState) === -1) {
				interpreter.stopRequested = true;
			}
		}
	}

	/**
	 *  Update the current state (graphics to display), also update the mesh.
	 */
	async changeState(dontChangeOrientation = false, preserveCurrentStates = false) {
		const angle = this.mesh ? this.mesh.rotation.y : 0;
		const previousMesh = this.mesh;
		const previousGltfGroup = this.gltfGroup;
		const previousLightsGroup = this.objectLightsGroup;
		const previousLights = this.objectLights;
		const previousLightsElapsedTime = this.objectLightsElapsedTime;

		// Updating the current state
		if (preserveCurrentStates) {
			if (!this.states) {
				return;
			}
		} else if (this.isHero) {
			this.states = Game.current.heroStates;
		} else if (this.isStartup) {
			if (!Game.current.startupStates.hasOwnProperty(Scene.Map.current.id)) {
				Game.current.startupStates[Scene.Map.current.id] = [1];
			}
			this.states = Game.current.startupStates[Scene.Map.current.id];
		} else {
			const pos = Scene.Map.current.mapProperties.allObjects.get(this.system.id);
			if (pos === undefined) {
				Platform.showErrorMessage('Object linking issue ' + Scene.Map.current.mapProperties.id);
				return;
			}
			const portion = pos.getGlobalPortion();
			const portionData = Game.current.getPortionData(Scene.Map.current.id, portion);
			let indexState = -1;
			if (portionData.si) {
				indexState = portionData.si.indexOf(this.system.id);
			}
			this.states =
				indexState === -1
					? [this.system.states.length > 0 ? this.system.states[0].id : 1]
					: portionData.s[indexState];
		}
		const previousStateInstance = this.currentStateInstance;
		this.currentState = null;
		this.currentStateInstance = null;
		this.currentOrientationStop = false;
		this.currentOrientationClimbing = false;
		this.isOrientationStopWalk = false;
		let state: Model.State;
		for (let i = this.system.states.length - 1; i >= 0; i--) {
			state = this.system.states[i];
			if (this.states.indexOf(state.id) !== -1) {
				this.currentState = state;
				this.currentStateInstance = this.statesInstance[i];
				break;
			}
		}

		// Reinitialize time events chrono
		if (previousStateInstance !== this.currentStateInstance) {
			if (this.timeEventsEllapsed) {
				this.resetRepeatTimeEvents();
			} else {
				this.initializeTimeEvents();
			}
			this.stopInactiveStateReactions();
		}

		// Keep unchanged lights in the scene while asynchronous geometry is rebuilt.
		const keepLights = previousStateInstance === this.currentStateInstance && previousLightsGroup !== null;
		this.removeFromScene(keepLights);
		previousMesh?.geometry.dispose();
		if (previousMesh?.material?.userData.rpmObjectOpacityMaterial) {
			previousMesh.customDepthMaterial?.dispose();
			previousMesh.customDistanceMaterial?.dispose();
			previousMesh.material.dispose();
		}
		const disposedGltfMaterials = new Set<THREE.Material>();
		previousGltfGroup?.traverse((child) => {
			if (!(child instanceof THREE.Mesh)) return;
			const materials = Array.isArray(child.material) ? child.material : [child.material];
			for (const material of materials) {
				if (material.userData.rpmObjectOpacityMaterial && !disposedGltfMaterials.has(material)) {
					material.dispose();
					disposedGltfMaterials.add(material);
				}
			}
		});
		this.mesh = null;
		this.gltfGroup = null;
		this.objectLightsGroup = keepLights ? previousLightsGroup : null;
		this.objectLights = keepLights ? previousLights : [];
		this.objectLightsElapsedTime = keepLights ? previousLightsElapsedTime : 0;
		if (this.animationMixer) {
			this.animationMixer.stopAllAction();
			this.animationMixer = null;
		}
		this._currentGltfAnimIndex = -2;

		// Update mesh
		if (this.isStartup || !Scene.Map.current.textureTileset) {
			return;
		}
		let material = null;
		let objectData: Model.Object3D;
		if (this.currentStateInstance !== null) {
			if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D) {
				objectData = Data.SpecialElements.getObject3D(this.currentStateInstance.graphicID);
				if (objectData) {
					material = await Data.SpecialElements.loadObject3DTexture(objectData.id);
				}
			} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.AUTOTILES) {
				const autotileData = Data.SpecialElements.getAutotile(this.currentStateInstance.graphicID);
				const pictureID =
					Game.current.textures.autotiles[this.currentStateInstance.graphicID] ?? autotileData?.pictureID;
				const bundles = autotileData
					? await Data.SpecialElements.loadAutotileTexture(this.currentStateInstance.graphicID)
					: null;
				this.objectAutotileBundle =
					bundles?.find((bundle) => bundle.isInTexture(pictureID, this.currentStateInstance.rectTileset)) ??
					null;
				material = this.objectAutotileBundle?.material ?? null;
			} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS) {
				material =
					this.currentStateInstance.graphicID === 0
						? Scene.Map.current.textureTileset
						: Data.Pictures.texturesCharacters.get(this.currentStateInstance.graphicID);
			} else {
				material =
					this.currentStateInstance.graphicID === 0
						? Scene.Map.current.textureTileset
						: Data.Pictures.texturesCharacters.get(this.currentStateInstance.graphicID);
			}
		}
		const opacity = (this.currentStateInstance?.opacity.getValue() as number | undefined) ?? 1;
		if (material && (this.isHero || opacity < 1) && Manager.GL.getMaterialTexture(material)) {
			// Opacity must not change a tileset / character material shared by other map objects.
			const sourceMaterial = material;
			material = Manager.GL.cloneMaterial(material);
			material.userData.rpmObjectOpacityMaterial = true;
			material.userData.rpmOriginalTransparent = sourceMaterial.transparent;
			material.userData.rpmOriginalDepthWrite = sourceMaterial.depthWrite;
			material.opacity = opacity;
			material.transparent = opacity < 1 || sourceMaterial.transparent;
			material.depthWrite = opacity >= 1;
		}
		this.meshBoundingBox = [];
		this.landCollision = null;
		this.landCollisions = [];
		Scene.Map.current.landObjectsSpatialHashDirty = true;
		const texture = Manager.GL.getMaterialTexture(material);
		let isGltfNoTexture = false;
		if (!texture && this.currentStateInstance?.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D) {
			const gltfCheckData = Data.SpecialElements.getObject3D(this.currentStateInstance.graphicID);
			isGltfNoTexture = gltfCheckData?.shapeKind === SHAPE_KIND.CUSTOM && gltfCheckData?.gltfID !== -1;
		}
		this.position.set(
			this.position.x - this.currentCenterOffset.x,
			this.position.y,
			this.position.z - this.currentCenterOffset.z,
		);
		this.currentCenterOffset.set(0, 0, 0);
		this.currentAngle.set(0, 0, 0);
		this.currentScale.set(1, 1, 1);
		if (this.currentState !== null && !this.isNone() && (texture || isGltfNoTexture)) {
			this.speed = Data.Systems.getSpeed(this.currentStateInstance.speedID);
			this.animationSpeed = this.getAnimationSpeed();
			this.frequency = Data.Systems.getFrequency(this.currentStateInstance.frequencyID);
			this.frame.frames = this.getFrames();
			this.frame.value =
				this.currentStateInstance.indexX >= this.frame.frames
					? this.frame.frames - 1
					: this.currentStateInstance.indexX;
			if (!dontChangeOrientation) {
				this.orientationEye = this.currentStateInstance.setWithCamera
					? this.currentStateInstance.indexY
					: Mathf.mod(Scene.Map.current.camera.getMapOrientation() + this.currentStateInstance.indexY - 2, 4);
			}
			this.updateOrientation();
			let result: [CustomGeometry, [number, StructMapElementCollision[]]];
			const positionTranformation = Position.createFromVector3(this.position);
			Core.ReactionInterpreter.currentObject = this;
			const state = this.currentStateInstance;
			positionTranformation.centerX = Mathf.finiteOr(state.centerX.getValue(), 50);
			positionTranformation.centerZ = Mathf.finiteOr(state.centerZ.getValue(), 50);
			positionTranformation.angleX = Mathf.finiteOr(state.angleX.getValue(), 0);
			positionTranformation.angleY = Mathf.finiteOr(state.angleY.getValue(), 0);
			positionTranformation.angleZ = Mathf.finiteOr(state.angleZ.getValue(), 0);
			positionTranformation.scaleX = Mathf.finiteOr(state.scaleX.getValue(), 1);
			positionTranformation.scaleY = Mathf.finiteOr(state.scaleY.getValue(), 1);
			positionTranformation.scaleZ = Mathf.finiteOr(state.scaleZ.getValue(), 1);
			positionTranformation.layer = this.positionLayer + Mathf.finiteOr(state.layer.getValue(), 0);
			if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D) {
				positionTranformation.x = -1 / 2;
				positionTranformation.y = 0;
				positionTranformation.yPixels = 0;
				positionTranformation.z = -1 / 2;
				const objectData = Data.SpecialElements.getObject3D(this.currentStateInstance.graphicID);
				let object3D: Object3DBox | Object3DProcedural | Object3DCustom;
				switch (objectData.shapeKind) {
					case SHAPE_KIND.BOX:
						object3D = Object3DBox.create(objectData);
						result = object3D.createGeometry(positionTranformation);
						break;
					case SHAPE_KIND.SPHERE:
					case SHAPE_KIND.CYLINDER:
					case SHAPE_KIND.CONE:
					case SHAPE_KIND.CAPSULE:
						object3D = Object3DProcedural.create(objectData);
						result = object3D.createGeometry(positionTranformation);
						break;
					case SHAPE_KIND.CUSTOM:
						object3D = Object3DCustom.create(objectData);
						result = object3D.createGeometry(positionTranformation);
						if (objectData.gltfID !== -1 && isGltfNoTexture) {
							const gltfShape = Data.Shapes.get(CUSTOM_SHAPE_KIND.GLTF, objectData.gltfID);
							if (gltfShape?.gltfScene) {
								this.gltfGroup = SkeletonUtils.clone(gltfShape.gltfScene) as THREE.Group;
								const s = objectData.scale;
								this.gltfGroup.scale.set(
									s * positionTranformation.scaleX,
									s * positionTranformation.scaleY,
									s * positionTranformation.scaleZ,
								);
								let initOrientAngle = 0;
								switch (this.orientationEye) {
									case ORIENTATION.EAST:
										initOrientAngle = 90;
										break;
									case ORIENTATION.NORTH:
										initOrientAngle = 180;
										break;
									case ORIENTATION.WEST:
										initOrientAngle = 270;
										break;
								}
								this.gltfGroup.rotation.set(
									(positionTranformation.angleX * Math.PI) / 180,
									(initOrientAngle + positionTranformation.angleY) * (Math.PI / 180),
									(positionTranformation.angleZ * Math.PI) / 180,
								);
								this.gltfGroup.renderOrder = 1;
								this.gltfGroup.traverse((child) => {
									if (child instanceof THREE.Mesh) {
										if (!this.isHero) {
											child.layers.enable(1);
										}
										const materials = Array.isArray(child.material)
											? child.material
											: [child.material];
										const objectMaterials = materials.map((source) => {
											const material = opacity < 1 ? source.clone() : source;
											if (opacity < 1) {
												material.userData.rpmObjectOpacityMaterial = true;
												material.userData.rpmOriginalTransparent = source.transparent;
												material.userData.rpmOriginalDepthWrite = source.depthWrite;
												material.opacity = opacity;
												material.transparent = true;
												material.depthWrite = false;
											}
											Manager.GL.applyScreenTone(material);
											return material;
										});
										child.material = Array.isArray(child.material)
											? objectMaterials
											: objectMaterials[0];
										const first = (Array.isArray(child.material) ? child.material[0] : child.material) as
											| THREE.MeshPhongMaterial
											| undefined;
										if (first) {
											const shadows = Manager.GL.createShadowMaterials(
												first.map,
												first.opacity,
												first.alphaMap,
											);
											child.customDepthMaterial = shadows.depth;
											child.customDistanceMaterial = shadows.distance;
										}
										child.receiveShadow = true;
										child.castShadow = true;
									}
								});
								this.animationMixer = new THREE.AnimationMixer(this.gltfGroup);
							}
						}
						break;
				}
				// Correct position offset (left / top)
				if (
					!previousStateInstance ||
					previousStateInstance.graphicKind !== ELEMENT_MAP_KIND.OBJECT_3D ||
					(this.currentStateInstance.previousGraphicKind !== undefined &&
						this.currentStateInstance.previousGraphicKind !== ELEMENT_MAP_KIND.OBJECT_3D)
				) {
				}
			} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS) {
				positionTranformation.layer = 0;
				positionTranformation.x = 0;
				positionTranformation.y = 0;
				positionTranformation.yPixels = 0;
				positionTranformation.z = 0;
				positionTranformation.centerX -= 50;
				positionTranformation.centerZ -= 50;
				const { width, height } = Manager.GL.getMaterialTextureSize(material);
				const isTileset = this.currentStateInstance.graphicID === 0;
				const picture = isTileset
					? Scene.Map.current.mapProperties.tileset.picture
					: Data.Pictures.get(PICTURE_KIND.CHARACTERS, this.currentStateInstance.graphicID);
				this.width = isTileset
					? this.currentStateInstance.rectTileset.width
					: width / Data.Systems.SQUARE_SIZE / picture.getFrames();
				this.height = isTileset
					? this.currentStateInstance.rectTileset.height
					: height / Data.Systems.SQUARE_SIZE / picture.getRows();
				const textureX = isTileset
					? this.currentStateInstance.rectTileset.x
					: this.currentStateInstance.indexX * this.width;
				const textureY = isTileset
					? this.currentStateInstance.rectTileset.y
					: this.currentStateInstance.indexY * this.height;
				const floor = new Floor({
					t: [textureX, textureY, this.width, this.height],
				});
				const floorGeometry = new CustomGeometry();
				const collision = floor.updateGeometry(floorGeometry, positionTranformation, width, height, 0, picture);
				result = [floorGeometry, [0, collision ? [collision] : []]];
				floorGeometry.updateAttributes();
			} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.AUTOTILES) {
				const autotileData = Data.SpecialElements.getAutotile(this.currentStateInstance.graphicID);
				const bundle = this.objectAutotileBundle;
				if (!autotileData || !bundle) {
					return;
				}
				const pictureID =
					Game.current.textures.autotiles[this.currentStateInstance.graphicID] ?? autotileData.pictureID;
				const autotile = new Autotile();
				autotile.autotileID = this.currentStateInstance.graphicID;
				autotile.texture = this.currentStateInstance.rectTileset?.clone() ?? new Rectangle();
				autotile.tileID = this.getObjectAutotileTileID(positionTranformation);
				positionTranformation.layer = 0;
				positionTranformation.x = 0;
				positionTranformation.y = 0;
				positionTranformation.yPixels = 0;
				positionTranformation.z = 0;
				positionTranformation.centerX -= 50;
				positionTranformation.centerZ -= 50;
				result = [new CustomGeometry(), [0, []]];
				const { width, height } = Manager.GL.getMaterialTextureSize(bundle.material);
				const collision = autotile.updateGeometryAutotile(
					result[0],
					bundle,
					positionTranformation,
					width,
					height,
					pictureID,
					0,
				);
				result[1][1] = collision ? [collision] : [];
				result[0].updateAttributes();
			} else {
				let x: number, y: number;
				if (this.currentStateInstance.graphicID === 0) {
					x = this.currentStateInstance.rectTileset.x;
					y = this.currentStateInstance.rectTileset.y;
					this.width = this.currentStateInstance.rectTileset.width;
					this.height = this.currentStateInstance.rectTileset.height;
					this.contentWidth = this.width;
				} else {
					x = 0;
					y = 0;
					const { width, height } = Manager.GL.getMaterialTextureSize(material);
					const picture = Data.Pictures.get(PICTURE_KIND.CHARACTERS, this.currentStateInstance.graphicID);
					this.width = width / Data.Systems.SQUARE_SIZE / picture.getFrames();
					this.height = height / Data.Systems.SQUARE_SIZE / picture.getRows();
					this.contentWidth = picture.getLimit(this.width, this.height).width;
					this.currentOrientationStop =
						this.currentStateInstance.indexY >= 4 && this.currentStateInstance.indexY <= 7;
					this.currentOrientationClimbing = this.currentStateInstance.indexY >= 8;
					this.isOrientationStopWalk = !picture.isStopAnimation;
				}

				const sprite = Sprite.create(
					this.currentStateInstance.graphicKind,
					new Rectangle(x, y, this.width, this.height),
				);
				result = sprite.createGeometry(
					this.width,
					this.height,
					this.currentStateInstance.graphicID === 0,
					positionTranformation,
				);
				this.currentCenterOffset.set(
					positionTranformation.getPixelsCenterX() - 0.5,
					0,
					positionTranformation.getPixelsCenterZ() - 0.5,
				);
			}
			const geometry = result[0];
			const objCollision = result[1];
			this.mesh = new THREE.Mesh(geometry, material);
			this.mesh.userData.mapObjectID = this.id;
			this.mesh.userData.isCaterpillarFollower = this.isCaterpillarFollower;
			this.mesh.userData.isHero = this.isHero;
			if (isGltfNoTexture) {
				this.mesh = null;
			}
			this.currentAngle.set(
				positionTranformation.angleX,
				positionTranformation.angleY,
				positionTranformation.angleZ,
			);
			this.currentScale.set(
				positionTranformation.scaleX,
				positionTranformation.scaleY,
				positionTranformation.scaleZ,
			);
			this.position.set(
				this.position.x + this.currentCenterOffset.x,
				this.position.y,
				this.position.z + this.currentCenterOffset.z,
			);
			if (this.mesh !== null) {
				this.mesh.receiveShadow = true;
				this.mesh.castShadow = true;
				if (
					this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX ||
					this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE
				) {
					this.mesh.onBeforeShadow = (_renderer, _object, _camera, shadowCamera, geometry) => {
						if (this.isOwnLightInSpritePlane(shadowCamera)) {
							geometry.drawRange.count = 0;
						}
					};
					this.mesh.onAfterShadow = (_renderer, _object, _camera, _shadowCamera, geometry) => {
						geometry.drawRange.count = Infinity;
					};
				}
				if (
					!this.isHero &&
					(this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D ||
						this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS ||
						this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.AUTOTILES)
				) {
					this.mesh.layers.enable(1);
				}
				Manager.GL.applyShadowMaterials(this.mesh, material);
				this.mesh.position.set(
					this.position.x,
					this.position.y + this.getMapObjectLayerDepthOffset(),
					this.position.z,
				);
				this.mesh.renderOrder =
					this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS ||
					this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.AUTOTILES
						? 4
						: 1;
			}
			this.boundingBoxSettings = objCollision[1][0];
			this.landCollision =
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS ||
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.AUTOTILES
					? this.boundingBoxSettings
					: null;
			this.landCollisions =
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS
					? this.getFloorLandCollisions()
					: this.landCollision
						? [this.landCollision]
						: [];
			if (this.boundingBoxSettings) {
				if (this.currentStateInstance.graphicID === 0) {
					const picture = Scene.Map.current.mapProperties.tileset.picture;
					this.boundingBoxSettings.squares = picture
						? picture.getSquaresForTexture(this.currentStateInstance.rectTileset)
						: [];
				}
				if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D) {
					this.boundingBoxSettings.b = [this.boundingBoxSettings.b];
				}
				this.updateBB(this.position);
			} else {
				this.boundingBoxSettings = null;
			}
			this.updateUVs();
			this.updateAngle(angle);
		} else {
			this.mesh = null;
			this.boundingBoxSettings =
				this.currentState !== null && this.isNone() ? { b: [[0, 0.5, 0, 1, 1, 1, 0, 0, 0]], squares: [] } : null;
			this.landCollision = null;
			this.landCollisions = [];
			this.speed =
				this.currentState === null
					? Model.DynamicValue.createNumberDouble(1)
					: Data.Systems.getSpeed(this.currentStateInstance.speedID);
			this.animationSpeed = this.currentState === null ? this.speed : this.getAnimationSpeed();
			this.frequency =
				this.currentState === null
					? Model.DynamicValue.createNumberDouble(0)
					: Data.Systems.getFrequency(this.currentStateInstance.frequencyID);
			this.width = 0;
			this.height = 0;
			if (this.boundingBoxSettings) {
				this.updateBB(this.position);
			}
		}
		this.updateTriggerBB(this.position);

		this.updateTerrain();
		if (!keepLights) {
			this.createObjectLights();
		} else {
			this.updateObjectLights();
		}

		// Add to the scene
		this.addToScene();
	}

	/**
	 *  Simulate moving object position.
	 *  @param {Orientation} orientation - The orientation to move
	 *  @param {number} distance - The distance
	 *  @param {number} angle - The angle
	 *  @returns {Vector3}
	 */
	getFuturPosition(orientation: ORIENTATION, distance: number, angle: number): [THREE.Vector3, boolean, ORIENTATION] {
		let position = new THREE.Vector3(this.previousPosition.x, this.previousPosition.y, this.previousPosition.z);

		// The speed depends on the time elapsed since the last update
		const w = Scene.Map.current.mapProperties.length;
		const h = Scene.Map.current.mapProperties.width;

		// Compute bounding box half-extents so the BB edge stops at the map border, not the sprite center
		let halfBBX = 0;
		let halfBBZ = 0;
		const bb = this.boundingBoxSettings?.b;
		if (bb) {
			const isFace = this.currentStateInstance?.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE;
			for (const b of bb) {
				const ex = b[3] / 2 + Math.abs(b[0]);
				const ez = (isFace ? b[3] : b[5]) / 2 + Math.abs(b[2]);
				if (ex > halfBBX) halfBBX = ex;
				if (ez > halfBBZ) halfBBZ = ez;
			}
		}
		const canMoveTowardMap = (current: number, next: number, halfBB: number, size: number): boolean => {
			const max = size - halfBB;
			return (
				(next >= halfBB && next < max) ||
				(current < halfBB && next > current && next < max) ||
				(current >= max && next < current && next >= halfBB)
			);
		};

		let xPlus: number, zPlus: number, res: number;
		if (orientation === ORIENTATION.SOUTH || this.previousOrientation === ORIENTATION.SOUTH) {
			xPlus = distance * Mathf.cos((angle * Math.PI) / 180.0);
			zPlus = distance * Mathf.sin((angle * Math.PI) / 180.0);
			res = position.z - zPlus;
			if (canMoveTowardMap(position.z, res, halfBBZ, h)) {
				position.setZ(res);
			}
			res = position.x - xPlus;
			if (canMoveTowardMap(position.x, res, halfBBX, w)) {
				position.setX(res);
			}
		}
		if (orientation === ORIENTATION.WEST || this.previousOrientation === ORIENTATION.WEST) {
			xPlus = distance * Mathf.cos(((angle - 90.0) * Math.PI) / 180.0);
			zPlus = distance * Mathf.sin(((angle - 90.0) * Math.PI) / 180.0);
			res = position.x + xPlus;
			if (canMoveTowardMap(position.x, res, halfBBX, w)) {
				position.setX(res);
			}
			res = position.z + zPlus;
			if (canMoveTowardMap(position.z, res, halfBBZ, h)) {
				position.setZ(res);
			}
		}
		if (orientation === ORIENTATION.NORTH || this.previousOrientation === ORIENTATION.NORTH) {
			xPlus = distance * Mathf.cos((angle * Math.PI) / 180.0);
			zPlus = distance * Mathf.sin((angle * Math.PI) / 180.0);
			res = position.z + zPlus;
			if (canMoveTowardMap(position.z, res, halfBBZ, h)) {
				position.setZ(res);
			}
			res = position.x + xPlus;
			if (canMoveTowardMap(position.x, res, halfBBX, w)) {
				position.setX(res);
			}
		}
		if (orientation === ORIENTATION.EAST || this.previousOrientation === ORIENTATION.EAST) {
			xPlus = distance * Mathf.cos(((angle - 90.0) * Math.PI) / 180.0);
			zPlus = distance * Mathf.sin(((angle - 90.0) * Math.PI) / 180.0);
			res = position.x - xPlus;
			if (canMoveTowardMap(position.x, res, halfBBX, w)) {
				position.setX(res);
			}
			res = position.z - zPlus;
			if (canMoveTowardMap(position.z, res, halfBBZ, h)) {
				position.setZ(res);
			}
		}

		// Collision
		this.updateBBPosition(position);
		let yMountain = null;
		let blocked = false;
		let o = ORIENTATION.NONE;
		let i: number, result: [boolean, number, ORIENTATION];
		const l = this.meshBoundingBox?.length ?? 0;
		for (i = 0; i < l; i++) {
			this.currentBoundingBox = this.meshBoundingBox[i];
			result = Manager.Collisions.checkRay(this.position, position, this, this.boundingBoxSettings.b[i]);
			if (result[1] !== null) {
				yMountain = result[1];
			}
			if (result[0] || result[0] === null) {
				blocked = result[0];
				if (blocked === null) {
					o = result[2];
					continue;
				}
			}
		}
		// No collision box: still detect terrain height without blocking
		if (l === 0) {
			this.currentBoundingBox = null;
			result = Manager.Collisions.checkRay(this.position, position, this, []);
			if (result[1] !== null) {
				yMountain = result[1];
			}
		}
		if (blocked || (blocked === null && yMountain !== null)) {
			position = this.position.clone();
		}
		/* If not blocked and possible Y up/down, check if there is no collision
        on top */
		if (!blocked && yMountain !== null) {
			const yDelta = yMountain - this.position.y;
			position.setY(
				l === 0 ? yMountain : this.position.y + Math.sign(yDelta) * Math.min(Math.abs(yDelta), distance),
			);
			this.updateBBPosition(position);
			for (i = 0; i < l; i++) {
				this.currentBoundingBox = this.meshBoundingBox[i];
				result = Manager.Collisions.checkRay(
					this.position,
					position,
					this,
					this.boundingBoxSettings.b[i],
					true,
				);

				if (result[0]) {
					position = this.position;
					break;
				}
			}
		}
		this.updateBBPosition(this.position);
		return [position, blocked === null && yMountain !== null, o];
	}

	/**
	 *  Check collision with another object.
	 *  @param {MapObject} object - The other map object
	 *  @returns {boolean}
	 */
	checkCollisionObject(object: MapObject): boolean {
		let i: number, j: number, l: number, m: number;
		for (i = 0, l = this.meshBoundingBox.length; i < l; i++) {
			for (j = 0, m = object.meshBoundingBox.length; j < m; j++) {
				if (
					this.meshBoundingBox[i].geometry.boundingBox.intersectsBox(
						object.meshBoundingBox[j].geometry.boundingBox,
					)
				) {
					if (
						Manager.Collisions.obbVSobb(
							<CustomGeometry>this.meshBoundingBox[i].geometry,
							<CustomGeometry>object.meshBoundingBox[j].geometry,
						)
					) {
						return true;
					}
				}
			}
		}
		return false;
	}

	/**
	 *  Check the collision detection.
	 *  @returns {Vector3}
	 */
	checkCollisionDetection(): boolean {
		const l = this.meshBoundingBox?.length ?? 0;
		for (let i = 0; i < l; i++) {
			if (
				Manager.Collisions.obbVSobb(
					<CustomGeometry>this.meshBoundingBox[i].geometry,
					<CustomGeometry>Manager.Collisions.getBBBoxDetection(true).geometry,
				)
			) {
				return true;
			}
		}
		if (l === 0) {
			const settings = this.getTriggerBBSettings();
			const box = Manager.Collisions.BB_BOX_DEFAULT_DETECTION;
			for (const bb of settings ?? [null]) {
				this.updateTriggerMeshBBPosition(box, bb, this.position);
				if (
					Manager.Collisions.obbVSobb(
						<CustomGeometry>box.geometry,
						<CustomGeometry>Manager.Collisions.getBBBoxDetection(true).geometry,
						settings !== null,
					)
				) {
					return true;
				}
			}
		}
		return false;
	}

	/**
	 *  Get the bounding boxes settings used only for detection (through
	 *  option), or null if the default one square box should be used.
	 *  @returns {number[][]}
	 */
	getTriggerBBSettings(): number[][] {
		const kind = this.currentStateInstance?.graphicKind;
		if (
			this.currentStateInstance?.through &&
			this.boundingBoxSettings?.b?.length > 0 &&
			(kind === ELEMENT_MAP_KIND.SPRITES_FIX ||
				kind === ELEMENT_MAP_KIND.SPRITES_FACE ||
				kind === ELEMENT_MAP_KIND.OBJECT_3D)
		) {
			return this.boundingBoxSettings.b;
		}
		return null;
	}

	/**
	 *  Update a detection only bounding box mesh position.
	 *  @param {THREE.Mesh} mesh - The mesh to update
	 *  @param {number[]} bbSettings - The bounding box settings, or null for
	 *  the default one square box
	 *  @param {Vector3} position - Position to update
	 */
	updateTriggerMeshBBPosition(mesh: THREE.Mesh, bbSettings: number[], position: THREE.Vector3) {
		if (bbSettings) {
			this.updateMeshBBPosition(mesh, bbSettings, position);
		} else {
			Manager.Collisions.applyBoxSpriteTransforms(mesh, [
				position.x,
				position.y + 0.5,
				position.z,
				1,
				1,
				1,
				0,
				0,
				0,
			]);
		}
	}

	/**
	 *  Update the detection only bounding boxes meshes displayed with the
	 *  show BB debug option.
	 *  @param {Vector3} position - Position to update
	 */
	updateTriggerBB(position: THREE.Vector3) {
		this.removeTriggerBBFromScene();
		if (!Data.Systems.showBB || this.currentState === null || this.meshBoundingBox.length > 0) {
			return;
		}
		const settings = this.getTriggerBBSettings();
		for (const bb of settings ?? [null]) {
			const box = Manager.Collisions.createBox();
			box.material = Manager.Collisions.BB_MATERIAL_TRIGGER;
			this.updateTriggerMeshBBPosition(box, bb, position);
			this.meshTriggerBoundingBox.push(box);
			Scene.Map.current.scene.add(box);
		}
	}

	/**
	 *  Remove the detection only bounding boxes meshes from scene.
	 */
	removeTriggerBBFromScene() {
		for (const box of this.meshTriggerBoundingBox) {
			Scene.Map.current?.scene.remove(box);
			box.geometry.dispose();
		}
		this.meshTriggerBoundingBox = [];
	}

	/**
	 *  Only updates the bounding box mesh position.
	 *  @param {Vector3} position - Position to update
	 */
	updateBB(position: THREE.Vector3) {
		if (this.boundingBoxSettings === null) {
			this.removeBBFromScene();
			this.updateTriggerBB(position);
			return;
		}
		const isNone = this.isNone();
		if (
			!isNone &&
			this.currentStateInstance.graphicKind !== ELEMENT_MAP_KIND.OBJECT_3D &&
			this.currentStateInstance.graphicID !== 0
		) {
			this.boundingBoxSettings.squares =
				Scene.Map.current.collisions[PICTURE_KIND.CHARACTERS][this.currentStateInstance.graphicID]?.[
					this.getStateIndex()
				] ?? [];
		}
		this.removeBBFromScene();
		const isSprite =
			!isNone &&
			(this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX ||
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE);
		if (isSprite) {
			this.boundingBoxSettings.b = [];
			for (let i = 0, l = this.boundingBoxSettings.squares.length; i < l; i++) {
				this.boundingBoxSettings.b.push(
					CollisionSquare.getBB(this.boundingBoxSettings.squares[i], this.width, this.height),
				);
			}
		}
		// If state option through, ignore BB
		if (this.currentStateInstance.through) {
			this.updateTriggerBB(position);
			return;
		}
		let box: THREE.Mesh<CustomGeometry, THREE.Material | THREE.Material[]>;
		if (isNone) {
			box = Manager.Collisions.createBox();
			this.updateMeshBBPosition(box, this.boundingBoxSettings.b[0], position);
			this.meshBoundingBox.push(box);
			this.addBBToScene();
			this.updateTriggerBB(position);
			return;
		}
		switch (this.currentStateInstance.graphicKind) {
			case ELEMENT_MAP_KIND.SPRITES_FIX:
			case ELEMENT_MAP_KIND.SPRITES_FACE: {
				for (let i = 0, l = this.boundingBoxSettings.b.length; i < l; i++) {
					box =
						this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX
							? Manager.Collisions.createBox()
							: Manager.Collisions.createOrientedBox();
					this.updateMeshBBPosition(box, this.boundingBoxSettings.b[i], position);
					this.meshBoundingBox.push(box);
				}
				break;
			}
			case ELEMENT_MAP_KIND.OBJECT_3D:
				box = Manager.Collisions.createBox();
				Manager.Collisions.applyBoxSpriteTransforms(
					box,
					[
						position.x + this.boundingBoxSettings.b[0][0],
						position.y + this.boundingBoxSettings.b[0][1],
						position.z + this.boundingBoxSettings.b[0][2],
						this.boundingBoxSettings.b[0][3],
						this.boundingBoxSettings.b[0][4],
						this.boundingBoxSettings.b[0][5],
						this.boundingBoxSettings.b[0][6],
						this.boundingBoxSettings.b[0][7],
						this.boundingBoxSettings.b[0][8],
					],
					false,
					this.boundingBoxSettings.cr,
				);
				this.meshBoundingBox.push(box);
				break;
		}
		this.addBBToScene();
		this.updateTriggerBB(position);
	}

	/**
	 *  Only updates the bounding box mesh position.
	 *  @param {Vector3} position - Position to update
	 */
	updateBBPosition(position: THREE.Vector3) {
		if (this.meshBoundingBox) {
			for (let i = 0, l = this.meshBoundingBox.length; i < l; i++) {
				this.updateMeshBBPosition(this.meshBoundingBox[i], this.boundingBoxSettings.b[i], position);
			}
		}
		if (this.meshTriggerBoundingBox.length > 0) {
			const settings = this.getTriggerBBSettings();
			for (let i = 0, l = this.meshTriggerBoundingBox.length; i < l; i++) {
				this.updateTriggerMeshBBPosition(this.meshTriggerBoundingBox[i], settings?.[i] ?? null, position);
			}
		}
	}

	/**
	 *  Only updates the current bounding box mesh position.
	 *  @param {Vector3} position - Position to update
	 */
	updateMeshBBPosition(mesh: THREE.Mesh, bbSettings: number[], position: THREE.Vector3) {
		if (!mesh) {
			return;
		}
		if (this.isNone()) {
			Manager.Collisions.applyBoxSpriteTransforms(mesh, [
				position.x + bbSettings[0],
				position.y + bbSettings[1],
				position.z + bbSettings[2],
				bbSettings[3],
				bbSettings[4],
				bbSettings[5],
				0,
				0,
				0,
			]);
		} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX) {
			const offsetX = this.currentScale.x * bbSettings[0];
			const offsetY = this.currentScale.y * bbSettings[1];
			const offsetZ = this.currentScale.z * bbSettings[2];
			Manager.Collisions.applyBoxSpriteTransforms(
				mesh,
				[
					position.x,
					position.y,
					position.z,
					this.currentScale.x * bbSettings[3],
					this.currentScale.y * bbSettings[4],
					this.currentScale.z * bbSettings[5],
					this.currentAngle.y,
					this.currentAngle.x,
					this.currentAngle.z,
				],
				true,
				[-offsetX, -offsetY, -offsetZ],
			);
		} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D) {
			Manager.Collisions.applyBoxSpriteTransforms(
				mesh,
				[
					position.x + this.currentScale.x * bbSettings[0],
					position.y + this.currentScale.y * bbSettings[1],
					position.z + this.currentScale.z * bbSettings[2],
					this.currentScale.x * bbSettings[3],
					this.currentScale.y * bbSettings[4],
					this.currentScale.z * bbSettings[5],
					this.currentAngle.y,
					this.currentAngle.x,
					this.currentAngle.z,
				],
				false,
				this.boundingBoxSettings.cr,
			);
		} else if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE) {
			Manager.Collisions.applyOrientedBoxTransforms(mesh, [
				position.x + this.currentScale.x * bbSettings[0],
				position.y + this.currentScale.y * bbSettings[1],
				position.z + this.currentScale.x * bbSettings[2],
				this.currentScale.x * bbSettings[3],
				this.currentScale.y * bbSettings[4],
				1,
				0,
				0,
				0,
			]);
		}
	}

	/**
	 *  Move the object (one step).
	 *  @param {Orientation} orientation - Orientation to move
	 *  @param {number} limit - Max distance to go
	 *  @param {number} angle - The angle
	 *  @param {boolean} isCameraOrientation - Indicate if this should take
	 *  account of camera orientation
	 *  @returns {number[]}
	 */
	move(orientation: ORIENTATION, limit: number, angle: number, isCameraOrientation: boolean): number[] {
		if (this.removed || !this.speed) {
			return [0, 0];
		}

		// Set position
		let speed = (this.speed.getValue() as number) * MapObject.SPEED_NORMAL * Manager.Stack.averageElapsedTime;
		if (
			this.previousOrientation !== null &&
			this.lastMoveOrientation !== null &&
			this.previousOrientation !== this.lastMoveOrientation
		) {
			// If already climbing, ignore
			if (this.isClimbing && this.moving && this.previousOrientation % 2 !== this.lastMoveOrientation % 2) {
				return [0, 0];
			}
			speed *= Math.SQRT1_2;
		}

		// Remove from move
		this.removeMoveTemp();

		const normalDistance = Math.min(limit, speed);
		const referenceStep = (this.speed.getValue() as number) * MapObject.SPEED_NORMAL * (1000 / 60);
		const stepCount =
			referenceStep > 0
				? Math.min(MapObject.MAX_MOVE_SUBSTEPS, Math.max(1, Math.ceil(normalDistance / referenceStep)))
				: 1;
		const stepDistance = normalDistance / stepCount;
		let distance = 0;
		let isClimbing = this.isClimbing;
		let o = ORIENTATION.NONE;
		for (let step = 0; step < stepCount; step++) {
			let tryDistance = stepDistance;
			let [position, stepClimbing, stepO] = this.getFuturPosition(orientation, tryDistance, angle);
			for (let retry = 0; retry < MapObject.MOVE_BLOCKED_RETRIES && position.equals(this.position); retry++) {
				tryDistance /= 2;
				[position, stepClimbing, stepO] = this.getFuturPosition(orientation, tryDistance, angle);
			}
			isClimbing = stepClimbing;
			if (stepO !== ORIENTATION.NONE) {
				o = stepO;
			}
			if (position.equals(this.position)) {
				break;
			}
			this.position.set(position.x, position.y, position.z);
			distance += tryDistance;
			if (tryDistance < stepDistance) {
				break;
			}
		}
		this.updateBBPosition(this.position);
		if (this.previousOrientation !== null) {
			orientation = this.previousOrientation;
		}
		this.lastMoveOrientation = orientation;
		if (isCameraOrientation) {
			orientation = Mathf.mod(orientation + Scene.Map.current.camera.getMapOrientation() - 2, 4);
		}

		// Update orientation
		const climbOrientationEye = this.climbOrientationEye;
		if (o !== ORIENTATION.NONE) {
			this.climbOrientationEye = o;
		}
		if (this.currentStateInstance) {
			if (!this.currentStateInstance.directionFix) {
				this.orientationEye = orientation;
			}
			orientation = this.orientation;
			if (this.currentStateInstance.setWithCamera) {
				this.updateOrientation();
			}
			if (this.orientation !== orientation || this.climbOrientationEye !== climbOrientationEye) {
				this.updateUVs();
			}
		}

		this.moving = true;
		this.isClimbing = isClimbing;

		// Add to moving objects
		this.addMoveTemp();
		if (distance > 0 && this.landCollisions.length > 0) {
			Scene.Map.current.landObjectsSpatialHashDirty = true;
		}

		// Add to game steps infos
		if (this.isHero && distance > 0) {
			Game.current.steps++;
		}

		// Update terrrain
		this.updateTerrain();

		return [distance, normalDistance];
	}

	/**
	 *  Teleport the object.
	 *  @param {Vector3} position - Position to teleport
	 */
	teleport(position: THREE.Vector3) {
		if (this.removed) {
			return;
		}

		// Remove from move
		this.removeMoveTemp();

		// Set position
		this.position.set(position.x, position.y, position.z);
		this.previousPosition.set(position.x, position.y, position.z);
		this.transformationOffset = [0, 0, 0, 0];
		if (this.movingState && this.movingState.position) {
			this.movingState.position.set(position.x, position.y, position.z);
		}
		this.updateBBPosition(position);
		this.moving = true;

		// Add to moving objects
		this.addMoveTemp();

		// Update terrrain
		this.updateTerrain();
	}

	/**
	 *  Jump the object (one step).
	 *  @param {Vector3} start - The start position of the jump
	 *  @param {Vector3} end - The end position of the jump
	 *  @param {number} peak - The y peak
	 *  @param {number} currentTime - The current time for jump animation
	 *  @param {number} finalTime - The total final time for complete jump animation
	 *  @returns {number}
	 */
	jump(start: THREE.Vector3, end: THREE.Vector3, peak: number, currentTime: number, finalTime: number): number {
		if (this.removed) {
			return finalTime;
		}

		// Remove from move
		this.removeMoveTemp();

		// Set position
		peak = Math.max(peak, start.y + 1 / Data.Systems.SQUARE_SIZE, end.y);
		const a = -(peak - start.y) / ((finalTime / 2) * (finalTime / 2));
		let coef = 1;
		if (start.y !== end.y) {
			const tEnd = Math.sqrt((end.y - peak) / a);
			const reduce = finalTime / 2 - tEnd;
			coef = (finalTime - reduce) / finalTime;
		}
		currentTime = Math.min(currentTime + Manager.Stack.elapsedTime, finalTime);
		const t = currentTime * coef - finalTime / 2;
		const y = a * (t * t) + peak;
		let x = (currentTime / finalTime) * (end.x - start.x) + start.x;
		let z = (currentTime / finalTime) * (end.z - start.z) + start.z;
		this.position.set(x, y, z);
		this.updateBBPosition(this.position);

		// Update orientation
		if (this.currentStateInstance) {
			let orientation = this.orientationEye;
			if (!this.currentStateInstance.directionFix) {
				x = end.x - start.x;
				z = end.z - start.z;
				if (x !== 0) {
					orientation = x > 0 ? ORIENTATION.EAST : ORIENTATION.WEST;
				} else if (z !== 0) {
					orientation = z > 0 ? ORIENTATION.SOUTH : ORIENTATION.NORTH;
				}
				this.orientationEye = orientation;
			}
			orientation = this.orientation;
			if (this.currentStateInstance.setWithCamera) {
				this.updateOrientation();
			}
			if (this.orientation !== orientation) {
				this.updateUVs();
			}
		}

		// Add to moving objects
		this.addMoveTemp();

		// Update terrrain
		this.updateTerrain();

		return currentTime;
	}

	/**
	 *  Look a direction.
	 *  @param {Vector3} orientation - The direction to look at.
	 */
	lookAt(oriention: ORIENTATION) {
		if (this.removed) {
			return;
		}
		this.orientationEye = oriention;
		oriention = this.orientation;
		if (this.currentStateInstance && this.currentStateInstance.setWithCamera) {
			this.updateOrientation();
		}
		if (this.orientation !== oriention) {
			this.updateUVs();
		}
	}

	/**
	 *  Remove datas move temp
	 */
	removeMoveTemp() {
		if (!this.isHero) {
			const previousPortion = Position.createFromVector3(this.position).getGlobalPortion();
			let objects = Game.current.getPortionData(Scene.Map.current.id, previousPortion);

			// Remove from the moved objects in or out of the portion
			let movedObjects = objects.mout;
			let index: number;
			if (movedObjects) {
				index = movedObjects.indexOf(this);
				if (index !== -1) {
					movedObjects.splice(index, 1);
				}
			}
			movedObjects = objects.min;
			if (movedObjects) {
				index = movedObjects.indexOf(this);
				if (index !== -1) {
					movedObjects.splice(index, 1);
				}
			}
			// Add to moved objects of the original portion if not done yet
			const originalPortion = Scene.Map.current.mapProperties.allObjects.get(this.system.id).getGlobalPortion();
			objects = Game.current.getPortionData(Scene.Map.current.id, originalPortion);
			movedObjects = objects.m;
			if (movedObjects && movedObjects.indexOf(this) === -1) {
				movedObjects.push(this);
				const originalMapPortion = Scene.Map.current.getMapPortionFromPortion(
					Scene.Map.current.getLocalPortion(originalPortion),
				);
				if (originalMapPortion) {
					movedObjects = originalMapPortion.objectsList;
					index = movedObjects.indexOf(this);
					if (index !== -1) {
						movedObjects.splice(index, 1);
					}
				}
			}
		}
	}

	/**
	 *  Add to datas move temp
	 */
	addMoveTemp() {
		if (!this.isHero) {
			const afterPortion = Position.createFromVector3(this.position).getGlobalPortion();
			const objects = Game.current.getPortionData(Scene.Map.current.id, afterPortion);
			const originalPortion = Scene.Map.current.mapProperties.allObjects.get(this.system.id).getGlobalPortion();
			if (!originalPortion.equals(afterPortion)) {
				objects.mout.push(this);
			} else {
				objects.min.push(this);
			}

			// Add or remove from scene
			if (Scene.Map.current.isInPortion(Scene.Map.current.getLocalPortion(afterPortion))) {
				this.addToScene();
			} else {
				this.removeFromScene();
			}
		}
	}

	/**
	 *  Add object mesh to scene
	 */
	addToScene() {
		if (!this.isInScene && (this.mesh !== null || this.gltfGroup !== null || this.objectLightsGroup !== null)) {
			if (this.mesh !== null) {
				Scene.Map.current.scene.add(this.mesh);
			}
			if (this.gltfGroup !== null) {
				Scene.Map.current.scene.add(this.gltfGroup);
			}
			if (this.objectLightsGroup !== null && this.objectLightsGroup.parent === null) {
				Scene.Map.current.scene.add(this.objectLightsGroup);
			}
			this.isInScene = true;
		}
	}

	/**
	 *  Add bounding boxes mesh to scene
	 */
	addBBToScene() {
		if (Data.Systems.showBB) {
			for (let i = 0, l = this.meshBoundingBox.length; i < l; i++) {
				Scene.Map.current.scene.add(this.meshBoundingBox[i]);
			}
		}
	}

	/**
	 *  remove object mesh from scene
	 */
	removeFromScene(keepObjectLights = false) {
		if (this.mesh !== null) {
			Scene.Map.current.scene.remove(this.mesh);
		}
		if (this.gltfGroup !== null) {
			Scene.Map.current.scene.remove(this.gltfGroup);
		}
		if (
			!keepObjectLights &&
			this.objectLightsGroup !== null &&
			this.objectLightsGroup.parent === Scene.Map.current.scene
		) {
			Scene.Map.current.scene.remove(this.objectLightsGroup);
		}
		this.removeBBFromScene();
		this.isInScene = false;
	}

	/**
	 *  Remove bounding boxes mesh from scene
	 */
	removeBBFromScene() {
		if (Data.Systems.showBB) {
			for (let i = 0, l = this.meshBoundingBox.length; i < l; i++) {
				Scene.Map.current.scene.remove(this.meshBoundingBox[i]);
			}
		}
		this.meshBoundingBox = [];
		this.removeTriggerBBFromScene();
	}

	/**
	 *  Receive an event.
	 *  @param {MapObject} sender - The sender of this event
	 *  @param {boolean} isSystem - Indicate if it is an event System
	 *  @param {number} eventID - The event ID
	 *  @param {Parameter[]} parameters - List of all the parameters
	 *  @param {number[]} states - List of all the current states of the object
	 *  @param {number[]} events - The time events list
	 *  @returns {boolean}
	 */
	receiveEvent(
		sender: MapObject,
		isSystem: boolean,
		eventID: number,
		parameters: Map<number, DynamicValue>,
		states: number[],
		events?: [Model.Event, number],
	): boolean {
		// Option only one event per frame
		if ((this.system.isEventFrame && this.receivedOneEvent) || this.removed) {
			return false;
		}

		let test = false;
		let i: number, j: number, l: number, m: number, state: number, reactions: Model.Reaction[];
		for (i = 0, l = states.length; i < l; i++) {
			state = states[i];
			reactions = this.system.getReactions(isSystem, eventID, states[i], parameters);
			for (j = 0, m = reactions.length; j < m; j++) {
				Manager.Stack.top.addReaction(sender, reactions[j], this, state, parameters, events);
				// If sender is in this map and no fix, look at the object
				if (sender && sender.position && sender !== this && !this.currentStateInstance.directionFix) {
					this.orientationEye = this.getOrientationBetween(sender);
				}
				this.receivedOneEvent = true;
				test = true;
				if (this.system.isEventFrame) {
					return true;
				}
			}
		}
		return test;
	}

	/**
	 *  Check if this object would react to an event.
	 *  @param {boolean} isSystem - Boolean indicating if it is an event System
	 *  @param {number} eventID - The event ID
	 *  @param {Map<number, DynamicValue>} parameters - List of all the parameters
	 *  @param {number[]} states - The states to check
	 *  @returns {boolean}
	 */
	canReceiveEvent(
		isSystem: boolean,
		eventID: number,
		parameters: Map<number, DynamicValue>,
		states: number[],
	): boolean {
		if ((this.system.isEventFrame && this.receivedOneEvent) || this.removed) {
			return false;
		}
		for (const state of states) {
			if (this.system.getReactions(isSystem, eventID, state, parameters).length > 0) {
				return true;
			}
		}
		return false;
	}

	/**
	 *  Get the animation speed of the current state (same as move speed if not set).
	 *  @returns {Model.DynamicValue}
	 */
	getAnimationSpeed(): Model.DynamicValue {
		const id = this.currentStateInstance.animationSpeedID;
		return id === undefined || id === -1 ? this.speed : Data.Systems.getSpeed(id);
	}

	/**
	 *  Update according to camera angle.
	 *  @param {number} angle - The camera angle
	 */
	update(angle: number = 0) {
		if (this.removed) {
			return;
		}
		const culled = this.isFarFromHero();
		if (this.moveFrequencyTick > 0) {
			this.moveFrequencyTick -= Manager.Stack.elapsedTime;
		}

		// Graphic updates
		if (this.mesh !== null) {
			let frame = false;
			const orientation = this.orientation;
			if (this.moving) {
				// If moving, update frame
				if (this.currentStateInstance.moveAnimation) {
					frame = this.frame.update(
						(Data.Systems.mapFrameDuration.getValue() as number) /
							(this.animationSpeed.getValue() as number),
					);
				}

				// Update mesh position
				const offset =
					this.currentStateInstance.pixelOffset && this.frame.value % 2 !== 0
						? 1 / Data.Systems.SQUARE_SIZE
						: 0;
				this.mesh.position.set(
					this.position.x,
					this.position.y + offset + this.getMapObjectLayerDepthOffset(),
					this.position.z,
				);
			} else {
				if (this.currentStateInstance.stopAnimation && !this.isClimbing) {
					frame = this.frame.update(
						(Data.Systems.mapFrameDuration.getValue() as number) /
							(this.animationSpeed.getValue() as number),
					);
				} else {
					frame = this.frame.value !== this.currentStateInstance.indexX;
					this.frame.value = this.currentStateInstance.indexX;
				}
				// Update mesh position
				const offset =
					this.currentStateInstance.stopAnimation &&
					this.isOrientationStopWalk &&
					this.currentStateInstance.pixelOffset &&
					this.frame.value % 2 !== 0
						? 1 / Data.Systems.SQUARE_SIZE
						: 0;
				this.mesh.position.set(
					this.position.x,
					this.position.y + offset + this.getMapObjectLayerDepthOffset(),
					this.position.z,
				);

				// Update angle
				if (this.currentStateInstance && this.currentStateInstance.setWithCamera) {
					this.updateOrientation();
				}
			}
			this.updateAngle(angle);

			const previousTerrain = this.terrain;
			if (this.isHero && this.moving && !Scene.Map.current.isBattleMap) {
				this.updateTerrain();
				if (this.terrain !== previousTerrain || (frame && this.frame.value % 2 === 1)) {
					const tilesetPicture = Scene.Map.current.mapProperties.tileset.picture;
					const picture = this.terrainPicture ?? tilesetPicture;
					if (!picture.playFootstep(this.terrain) && picture !== tilesetPicture) {
						tilesetPicture.playFootstep(this.terrain);
					}
				}
			}
			// Update mesh
			if (frame || orientation !== this.orientation) {
				this.updateUVs();
			}
		}

		// GLTF group update
		if (this.gltfGroup !== null) {
			this.gltfGroup.position.set(this.position.x, this.position.y, this.position.z);
			if (this.currentStateInstance) {
				Core.ReactionInterpreter.currentObject = this;
				const userAngleY = (this.currentStateInstance.angleY.getValue() as number) * (Math.PI / 180);
				const prevX: number = this.gltfGroup.userData.prevX ?? this.position.x;
				const prevZ: number = this.gltfGroup.userData.prevZ ?? this.position.z;
				this.gltfGroup.userData.prevX = this.position.x;
				this.gltfGroup.userData.prevZ = this.position.z;
				const dx = this.position.x - prevX;
				const dz = this.position.z - prevZ;
				if (dx !== 0 || dz !== 0) {
					this.gltfGroup.userData.gltfTargetAngle = Math.atan2(dx, dz) + userAngleY;
				} else if (this.gltfGroup.userData.gltfTargetAngle === undefined) {
					let initAngle = 0;
					switch (this.orientationEye) {
						case ORIENTATION.EAST:
							initAngle = Math.PI / 2;
							break;
						case ORIENTATION.NORTH:
							initAngle = Math.PI;
							break;
						case ORIENTATION.WEST:
							initAngle = (3 * Math.PI) / 2;
							break;
					}
					this.gltfGroup.userData.gltfTargetAngle = initAngle + userAngleY;
					this.gltfGroup.rotation.y = this.gltfGroup.userData.gltfTargetAngle;
				}
				if (this.gltfGroup.userData.gltfTargetAngle !== undefined) {
					const target: number = this.gltfGroup.userData.gltfTargetAngle;
					const current = this.gltfGroup.rotation.y;
					const diff =
						((((target - current + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
					const t = Math.min(1, (Manager.Stack.elapsedTime / 1000) * 15);
					this.gltfGroup.rotation.y = current + diff * t;
				}
			}
			if (this.animationMixer && !culled) {
				this.updateGltfAnimation();
				this.animationMixer.update(Manager.Stack.elapsedTime / 1000);
			}
		}

		this.updateObjectLights();

		// Moving
		if (!this.isCaterpillarFollower && !culled) {
			this.updateMovingState();
		}

		// Time events
		this.receivedOneEvent = false;
		if (!this.isCaterpillarFollower) {
			this.updateTimeEvents();
		}

		// Positions
		if (this.position) {
			this.previousPosition = this.position;
			if (this.upPosition === undefined) {
				this.upPosition = new THREE.Vector3();
				this.halfPosition = new THREE.Vector3();
			}
			this.upPosition.set(this.position.x, this.position.y + this.height, this.position.z);
			this.halfPosition.set(this.position.x, this.position.y + this.height / 2, this.position.z);
		}

		// Climbing up
		if (!this.moving) {
			this.isClimbingUp = true;
			this.previousOrientation = null;
		}

		this.moving = false;
	}

	/**
	 *  Indicate if the object is too far from the hero to justify running its
	 *  per-frame movement and skeletal animation updates.
	 *  @returns {boolean}
	 */
	isFarFromHero(): boolean {
		if (this.isHero || this.isStartup || this.isCaterpillarFollower) {
			return false;
		}
		const max = MapObject.MAX_MOVE_UPDATE_DISTANCE;
		if (max <= 0) {
			return false;
		}
		const hero = Game.current?.hero;
		if (!hero || !hero.position || !this.position) {
			return false;
		}
		if (this.position.distanceToSquared(hero.position) <= max * max) {
			return false;
		}
		const map = Scene.Map.current;
		return !map || !map.isInObjectsView(this.position);
	}

	/**
	 *  Update moving state.
	 */
	updateMovingState() {
		if (!this.removed && this.currentState && this.currentState.objectMovingKind !== OBJECT_MOVING_KIND.FIX) {
			const interpreter = Scene.Map.current.addReaction(
				null,
				this.currentState.route,
				this,
				this.currentState.id,
				MapObject.EMPTY_PARAMETERS,
				null,
				true,
			);
			if (interpreter !== null) {
				this.movingState = interpreter.currentCommandState;
			}
		}
	}

	/**
	 *  Update GLTF animation based on moving state.
	 */
	updateGltfAnimation() {
		if (!this.animationMixer || !this.gltfGroup || !this.currentStateInstance) return;
		const objectData = Data.SpecialElements.getObject3D(this.currentStateInstance.graphicID);
		if (!objectData) return;
		const shape = Data.Shapes.get(CUSTOM_SHAPE_KIND.GLTF, objectData.gltfID);
		if (!shape?.gltfAnimations?.length) return;
		const animIndex = this.moving ? objectData.moveAnimationIndex : objectData.stopAnimationIndex;
		if (animIndex === this._currentGltfAnimIndex) return;
		this._currentGltfAnimIndex = animIndex;
		this.animationMixer.stopAllAction();
		if (animIndex >= 0 && animIndex < shape.gltfAnimations.length) {
			const action = this.animationMixer.clipAction(shape.gltfAnimations[animIndex]);
			action.setLoop(THREE.LoopRepeat, Infinity);
			action.play();
		}
	}

	/** Create the lights defined by the active map-object state. */
	createObjectLights() {
		// Caterpillar followers reuse the hero's model state, but they must not duplicate its lights.
		if (this.isCaterpillarFollower || !this.position || !this.currentStateInstance?.lights.length) {
			return;
		}
		const group = new THREE.Group();
		group.position.copy(this.position);
		group.scale.set(
			this.currentStateInstance.scaleX.getValue() as number,
			this.currentStateInstance.scaleY.getValue() as number,
			this.currentStateInstance.scaleZ.getValue() as number,
		);
		this.objectLightsGroup = group;
		for (const settings of this.currentStateInstance.lights) {
			const light = this.createObjectLight(settings, group);
			(light.parent ?? group).add(light.light);
			this.objectLights.push(light);
		}
		this.updateObjectLights();
	}

	/** Rebuild the lights after a command changes the active state. */
	refreshObjectLights() {
		if (this.objectLightsGroup?.parent) {
			this.objectLightsGroup.parent.remove(this.objectLightsGroup);
		}
		this.objectLightsGroup = null;
		this.objectLights = [];
		this.objectLightsElapsedTime = 0;
		this.createObjectLights();
		if (this.isInScene && this.objectLightsGroup !== null) {
			Scene.Map.current.scene.add(this.objectLightsGroup);
		}
	}

	private createObjectLight(settings: StateLight, group: THREE.Group) {
		const kind = settings.kind.getValue() as number;
		const color = settings.color.getValue() as string;
		const intensity = settings.intensity.getValue() as number;
		let light: THREE.Light;
		let target: THREE.Object3D | undefined;
		let parent: THREE.Object3D | undefined;
		switch (kind) {
			case 0: {
				if ((settings.followOrientation.getValue() as number) === 1) {
					parent = new THREE.Group();
					parent.rotation.set(
						THREE.MathUtils.degToRad(this.currentStateInstance.angleX.getValue() as number),
						this.getLightsAngleY(true),
						THREE.MathUtils.degToRad(this.currentStateInstance.angleZ.getValue() as number),
					);
					group.add(parent);
				}
				light = new THREE.PointLight(
					color,
					intensity,
					settings.distance.getValue() as number,
					settings.decay.getValue() as number,
				);
				break;
			}
			case 1: {
				parent = new THREE.Group();
				parent.rotation.set(
					THREE.MathUtils.degToRad(this.currentStateInstance.angleX.getValue() as number),
					this.getLightsAngleY((settings.followOrientation.getValue() as number) === 1),
					THREE.MathUtils.degToRad(this.currentStateInstance.angleZ.getValue() as number),
				);
				group.add(parent);
				const spot = new THREE.SpotLight(
					color,
					intensity,
					settings.distance.getValue() as number,
					THREE.MathUtils.degToRad(settings.angle.getValue() as number),
					settings.penumbra.getValue() as number,
					settings.decay.getValue() as number,
				);
				target = spot.target;
				parent.add(target);
				light = spot;
				break;
			}
			case 2: {
				const directional = new THREE.DirectionalLight(color, intensity);
				target = directional.target;
				group.add(target);
				light = directional;
				break;
			}
			case 3:
				light = new THREE.HemisphereLight(color, settings.groundColor.getValue() as string, intensity);
				break;
			default:
				light = new THREE.PointLight(
					color,
					intensity,
					settings.distance.getValue() as number,
					settings.decay.getValue() as number,
				);
				break;
		}
		if (
			light instanceof THREE.PointLight ||
			light instanceof THREE.SpotLight ||
			light instanceof THREE.DirectionalLight
		) {
			light.userData.isObjectLight = true;
			light.userData.castShadow = (settings.castShadow.getValue() as number) === 1;
			light.castShadow = Scene.Map.current.mapProperties.objectLightsShadows && light.userData.castShadow;
			if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) {
				// Same values as the editor
				const shadowMapSize = Manager.ShadowTint.getLightShadowMapSize(light);
				light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
				light.shadow.camera.near = 0.01;
				light.shadow.camera.updateProjectionMatrix();
				// No depth bias: for point lights it is a fraction of the light's far distance and opens a gap
				// between objects and their shadows. A small normal offset prevents acne instead.
				light.shadow.bias = 0;
				light.shadow.normalBias = 0.1;
			}
		}
		return { light, settings, target, parent };
	}

	/** Keep dynamic light values and the local object transform current. */
	updateObjectLights() {
		if (this.objectLightsGroup === null || !this.currentStateInstance) {
			return;
		}
		Core.ReactionInterpreter.currentObject = this;
		this.objectLightsElapsedTime += Manager.Stack.elapsedTime;
		this.objectLightsGroup.position.copy(this.position);
		this.objectLightsGroup.scale.set(
			this.currentStateInstance.scaleX.getValue() as number,
			this.currentStateInstance.scaleY.getValue() as number,
			this.currentStateInstance.scaleZ.getValue() as number,
		);
		for (const { light, settings, target, parent } of this.objectLights) {
			const intensityTime = settings.intensityTime.getValue() as number;
			const intensityOffset = settings.intensityOffset.getValue() as number;
			const intensity = settings.intensity.getValue() as number;
			const factor =
				intensityTime > 0 && intensityOffset !== 0
					? (1 - Math.cos((Math.PI * this.objectLightsElapsedTime) / intensityTime)) / 2
					: 0;
			light.intensity = Math.max(0, intensity * (1 + (intensityOffset / 100) * factor));
			light.color.set(settings.color.getValue() as string);
			light.position.set(
				(settings.x.getValue() as number) / Data.Systems.SQUARE_SIZE,
				(settings.y.getValue() as number) / Data.Systems.SQUARE_SIZE,
				(settings.z.getValue() as number) / Data.Systems.SQUARE_SIZE,
			);
			if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) {
				light.distance = settings.distance.getValue() as number;
				light.decay = settings.decay.getValue() as number;
			}
			if (
				light instanceof THREE.SpotLight ||
				(light instanceof THREE.PointLight && (settings.followOrientation.getValue() as number) === 1)
			) {
				parent?.rotation.set(
					THREE.MathUtils.degToRad(this.currentStateInstance.angleX.getValue() as number),
					this.getLightsAngleY((settings.followOrientation.getValue() as number) === 1),
					THREE.MathUtils.degToRad(this.currentStateInstance.angleZ.getValue() as number),
				);
			}
			if (light instanceof THREE.SpotLight) {
				light.angle = THREE.MathUtils.degToRad(settings.angle.getValue() as number);
				light.penumbra = settings.penumbra.getValue() as number;
			}
			if (light instanceof THREE.HemisphereLight) {
				light.groundColor.set(settings.groundColor.getValue() as string);
			}
			if (target) {
				target.position.set(
					(settings.targetX.getValue() as number) / Data.Systems.SQUARE_SIZE,
					(settings.targetY.getValue() as number) / Data.Systems.SQUARE_SIZE,
					(settings.targetZ.getValue() as number) / Data.Systems.SQUARE_SIZE,
				);
				target.updateMatrixWorld();
			}
		}
	}

	/** Apply animated opacity without rebuilding geometry or replacing lights. */
	updateTransformationOpacity(opacity: number) {
		if (this.mesh) {
			let material = this.mesh.material;
			if (!material.userData.rpmObjectOpacityMaterial) {
				const sourceMaterial = material;
				material = Manager.GL.cloneMaterial(material);
				material.userData.rpmObjectOpacityMaterial = true;
				material.userData.rpmOriginalTransparent = sourceMaterial.transparent;
				material.userData.rpmOriginalDepthWrite = sourceMaterial.depthWrite;
				this.mesh.material = material;
				Manager.GL.applyShadowMaterials(this.mesh, material);
			}
			material.opacity = opacity;
			const transparent = opacity < 1 || material.userData.rpmOriginalTransparent;
			if (material.transparent !== transparent) {
				material.transparent = transparent;
				material.needsUpdate = true;
			}
			material.depthWrite = opacity >= 1 && material.userData.rpmOriginalDepthWrite;
		}
		this.gltfGroup?.traverse((child) => {
			if (!(child instanceof THREE.Mesh)) return;
			const materials = Array.isArray(child.material) ? child.material : [child.material];
			const updated = materials.map((source: THREE.Material) => {
				const material = source.userData.rpmObjectOpacityMaterial ? source : source.clone();
				if (!source.userData.rpmObjectOpacityMaterial) {
					material.userData.rpmObjectOpacityMaterial = true;
					material.userData.rpmOriginalTransparent = source.transparent;
					material.userData.rpmOriginalDepthWrite = source.depthWrite;
				}
				material.opacity = opacity;
				const transparent = opacity < 1 || material.userData.rpmOriginalTransparent;
				if (material.transparent !== transparent) {
					material.transparent = transparent;
					material.needsUpdate = true;
				}
				material.depthWrite = opacity >= 1 && material.userData.rpmOriginalDepthWrite;
				return material;
			});
			child.material = Array.isArray(child.material) ? updated : updated[0];
		});
	}

	/** Get the point/spotlight Y rotation from the state transform and cardinal object facing. */
	private getLightsAngleY(followOrientation: boolean) {
		let orientationAngle = 0;
		switch (this.orientationEye) {
			case ORIENTATION.EAST:
				orientationAngle = 90;
				break;
			case ORIENTATION.NORTH:
				orientationAngle = 180;
				break;
			case ORIENTATION.WEST:
				orientationAngle = 270;
				break;
		}
		return THREE.MathUtils.degToRad(
			(this.currentStateInstance.angleY.getValue() as number) + (followOrientation ? orientationAngle : 0),
		);
	}

	private getMapObjectLayerDepthOffset(): number {
		const kind = this.currentStateInstance?.graphicKind;
		if (kind !== ELEMENT_MAP_KIND.FLOORS && kind !== ELEMENT_MAP_KIND.AUTOTILES) {
			return 0;
		}
		return (
			(this.positionLayer + (this.currentStateInstance.layer.getValue() as number)) *
			Scene.Map.current.camera.getLayerDepthOffset()
		);
	}

	/**
	 *  Update sprite faces angles.
	 *  @param {number} angle - The camera angle
	 */
	updateAngle(angle: number) {
		if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE) {
			this.mesh.rotation.y = angle;
		}
	}

	/**
	 *  Check if the shadow camera belongs to one of this object's point lights placed in its sprite plane.
	 *  @param {THREE.Camera} shadowCamera - The shadow camera being rendered
	 *  @returns {boolean}
	 */
	isOwnLightInSpritePlane(shadowCamera: THREE.Camera): boolean {
		for (const { light } of this.objectLights) {
			if (light instanceof THREE.PointLight && light.shadow.camera === shadowCamera) {
				const matrix = this.mesh.matrixWorld;
				const offset = MapObject.SHADOW_LIGHT_POSITION.setFromMatrixPosition(light.matrixWorld).sub(
					MapObject.SHADOW_PLANE_POSITION.setFromMatrixPosition(matrix),
				);
				const normal = MapObject.SHADOW_PLANE_NORMAL.setFromMatrixColumn(matrix, 2).normalize();
				return Math.abs(offset.dot(normal)) < 1 / Data.Systems.SQUARE_SIZE;
			}
		}
		return false;
	}

	/**
	 *  Update the orientation according to the camera position
	 */
	updateOrientation() {
		const mapOrientation = Scene.Map.current.camera.getMapOrientation();
		this.orientation = Mathf.mod((mapOrientation - 2) * 3 + this.orientationEye, 4);
		this.climbOrientation = Mathf.mod((mapOrientation - 2) * 3 + this.climbOrientationEye, 4);
		if (this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.OBJECT_3D) {
			let angle = 0;
			switch (this.orientationEye) {
				case ORIENTATION.SOUTH:
					angle = 0;
					break;
				case ORIENTATION.EAST:
					angle = 90;
					break;
				case ORIENTATION.NORTH:
					angle = 180;
					break;
				case ORIENTATION.WEST:
					angle = 270;
					break;
			}
			if (this.mesh) {
				this.mesh.rotation.y = (angle * Math.PI) / 180.0;
			}
		}
	}

	/**
	 *  Update the UVs coordinates according to frame and orientation
	 */
	updateUVs() {
		if (
			this.mesh !== null &&
			!this.isNone() &&
			(this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE ||
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX ||
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS)
		) {
			const { width, height } = Manager.GL.getMaterialTextureSize(this.mesh.material as THREE.MeshPhongMaterial);
			let w: number, h: number, x: number, y: number;
			if (this.currentStateInstance.graphicID === 0) {
				w = (this.width * Data.Systems.SQUARE_SIZE) / width;
				h = (this.height * Data.Systems.SQUARE_SIZE) / height;
				x = (this.currentStateInstance.rectTileset.x * Data.Systems.SQUARE_SIZE) / width;
				y = (this.currentStateInstance.rectTileset.y * Data.Systems.SQUARE_SIZE) / height;
			} else {
				w = (this.width * Data.Systems.SQUARE_SIZE) / width;
				h = (this.height * Data.Systems.SQUARE_SIZE) / height;
				x = Math.min(this.frame.value, this.frame.frames - 1) * w;
				y = this.isClimbing ? this.climbOrientation : this.orientation;
				const p = Data.Pictures.get(PICTURE_KIND.CHARACTERS, this.currentStateInstance.graphicID);
				if (this.currentOrientationClimbing || (this.currentStateInstance.climbAnimation && this.isClimbing)) {
					if (p.isClimbAnimation) {
						if (p.isStopAnimation) {
							y += 8;
						} else {
							y += 4;
						}
					}
				} else if (this.currentOrientationStop || (this.currentStateInstance.stopAnimation && !this.moving)) {
					if (p.isStopAnimation) {
						y += 4;
					}
				}
				y *= h;
			}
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

			// Update geometry
			(<CustomGeometry>this.mesh.geometry).pushQuadUVs(texA, texB, texC, texD);
			(<CustomGeometry>this.mesh.geometry).updateUVs();
		}
	}

	/**
	 *  Update the material
	 */
	updateMaterial() {
		if (
			!this.isNone() &&
			(this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE ||
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX ||
				this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.FLOORS)
		) {
			const material =
				this.currentStateInstance.graphicID === 0
					? Scene.Map.current.textureTileset
					: Data.Pictures.texturesCharacters.get(this.currentStateInstance.graphicID);
			const opacity = (this.currentStateInstance.opacity.getValue() as number | undefined) ?? 1;
			if (material && opacity < 1 && Manager.GL.getMaterialTexture(material)) {
				const clone = Manager.GL.cloneMaterial(material);
				clone.opacity = opacity;
				clone.transparent = true;
				clone.depthWrite = false;
				this.mesh.material = clone;
				Manager.GL.applyShadowMaterials(this.mesh, clone);
			} else {
				this.mesh.material = material;
				Manager.GL.applyShadowMaterials(this.mesh, material);
			}
		} else if (this.isNone()) {
			this.mesh = null;
		}
	}

	getFrames(): number {
		const state = this.currentStateInstance;
		if (
			state &&
			state.graphicID > 0 &&
			(state.graphicKind === ELEMENT_MAP_KIND.SPRITES_FACE ||
				state.graphicKind === ELEMENT_MAP_KIND.SPRITES_FIX ||
				state.graphicKind === ELEMENT_MAP_KIND.FLOORS)
		) {
			const picture = Data.Pictures.get(PICTURE_KIND.CHARACTERS, state.graphicID);
			if (picture) {
				return picture.getFrames();
			}
		}
		return Data.Systems.FRAMES;
	}

	/**
	 *  Get the state index.
	 *  @returns {number}
	 */
	getStateIndex(): number {
		return this.frame.value + this.orientation * this.frame.frames;
	}

	/**
	 *  Check if graphics is none.
	 *  @returns {boolean}
	 */
	isNone(): boolean {
		return (
			this.currentStateInstance.graphicKind === ELEMENT_MAP_KIND.NONE ||
			this.currentStateInstance.graphicID === -1
		);
	}

	/**
	 *  Get the orientation between two objects.
	 *  @param {Core.MapObject} object
	 *  @returns {Orientation}
	 */
	getOrientationBetween(object: MapObject): ORIENTATION {
		return this.getOrientationBetweenPosition(object.position);
	}

	/**
	 *  Get the orientation between an object and a position.
	 *  @param {Vector3} position
	 *  @returns {Orientation}
	 */
	getOrientationBetweenPosition(
		position: THREE.Vector3,
		force: boolean = false,
		front: boolean = false,
	): ORIENTATION {
		const x = Math.abs(position.x - this.position.x);
		const z = Math.abs(position.z - this.position.z);
		let orientation = this.orientationEye;
		if ((!force && x >= z) || (force && !front)) {
			if (position.x >= this.position.x) {
				orientation = ORIENTATION.EAST;
			} else if (position.x < this.position.x) {
				orientation = ORIENTATION.WEST;
			}
		} else {
			if (position.z >= this.position.z) {
				orientation = ORIENTATION.SOUTH;
			} else if (position.z < this.position.z) {
				orientation = ORIENTATION.NORTH;
			}
		}
		return orientation;
	}

	private static getMapObjectLandCollision(
		position: THREE.Vector3,
	): { collision: StructMapElementCollision; layer: number; y: number } | null {
		const cellSize = Manager.Collisions.SPATIAL_HASH_CELL_SIZE;
		const lands = Scene.Map.current.landObjectsSpatialHash.get(
			Manager.Collisions.spatialHashKey(Math.floor(position.x / cellSize), Math.floor(position.z / cellSize)),
		);
		if (!lands) return null;
		let result: { collision: StructMapElementCollision; layer: number; y: number } | null = null;
		for (const { object, collision } of lands) {
			const b = collision.b;
			if (!b) continue;
			const x = object.position.x + b[0];
			const y = object.position.y + b[1];
			const z = object.position.z + b[2];
			if (
				y <= position.y + 0.001 &&
				Math.abs(position.x - x) <= b[3] / 2 &&
				Math.abs(position.z - z) <= b[4] / 2
			) {
				const layer = object.positionLayer + ((object.currentStateInstance?.layer.getValue() as number) ?? 0);
				if (result === null || y > result.y || (y === result.y && layer >= result.layer)) {
					result = { collision, layer, y };
				}
			}
		}
		return result;
	}

	private static isPositionOnLand(position: THREE.Vector3, land: StructMapElementCollision): boolean {
		const landPosition = land.p.toVector3();
		const width = land.b?.[3] ?? 1;
		const height = land.b?.[4] ?? 1;
		return (
			position.x >= landPosition.x - 0.5 &&
			position.x <= landPosition.x - 0.5 + width &&
			position.z >= landPosition.z - 0.5 &&
			position.z <= landPosition.z - 0.5 + height
		);
	}

	/** Get the terrain at a map position, including map-object floors and autotiles. */
	static getTerrainAt(position: THREE.Vector3): number {
		if (Scene.Map.current.loading) return -1;
		const squarePosition = Position.createFromVector3(position);
		let mapObjectCollision = MapObject.getMapObjectLandCollision(position);
		if (mapObjectCollision && Math.floor(mapObjectCollision.y) !== squarePosition.y) {
			mapObjectCollision = null;
		}
		let terrainLand: StructMapElementCollision | null = null;
		const mapPortion = Scene.Map.current.getMapPortionFromPortion(
			Scene.Map.current.getLocalPortion(Portion.createFromVector3(position)),
		);
		if (mapPortion) {
			const lands = mapPortion.terrainFloors[squarePosition.toIndex()].concat(
				mapPortion.terrainAutotiles[squarePosition.toIndex()],
			);
			for (const land of lands) {
				if (
					MapObject.isPositionOnLand(position, land) &&
					land.p.getTotalY() <= position.y + 0.001 &&
					(terrainLand === null ||
						land.p.getTotalY() > terrainLand.p.getTotalY() ||
						(land.p.getTotalY() === terrainLand.p.getTotalY() && land.p.layer >= terrainLand.p.layer))
				) {
					terrainLand = land;
				}
			}
		}
		if (!mapPortion) return mapObjectCollision?.collision.cs?.terrain ?? -1;
		const boundingBoxes = mapPortion.boundingBoxesLands[squarePosition.toIndex()];
		const mountainBoxes = Manager.Collisions.getCollisionsWithOverflows(
			mapPortion,
			'boundingBoxesMountains',
			squarePosition,
			Scene.Map.current.overflowMountains,
		);
		const mountainCollision = mountainBoxes?.at(-1);
		const staticCollision = boundingBoxes.reduce(
			(top, collision) => (!top || (collision.p?.layer ?? 0) >= (top.p?.layer ?? 0) ? collision : top),
			null as StructMapElementCollision | null,
		);
		if (
			mountainCollision?.mountainPictureID !== undefined &&
			(position.y - Math.floor(position.y) > 0.001 || (staticCollision === null && mapObjectCollision === null))
		) {
			return mountainCollision.mountainTerrain ?? 0;
		}
		if (
			mapObjectCollision !== null &&
			(terrainLand === null ||
				mapObjectCollision.y > terrainLand.p.getTotalY() ||
				(mapObjectCollision.y === terrainLand.p.getTotalY() && mapObjectCollision.layer >= terrainLand.p.layer))
		) {
			return mapObjectCollision.collision.cs?.terrain ?? 0;
		}
		return terrainLand === null ? -1 : (terrainLand.cs?.terrain ?? 0);
	}

	static getIDAt(position: THREE.Vector3): number {
		for (const object of MapObject.getLoadedMapObjects()) {
			if (!object.removed && object.position.distanceToSquared(position) < 0.000001) {
				return object.system.id;
			}
		}
		return -1;
	}

	/**
	 *  Update the terrain the object is currently on.
	 */
	updateTerrain() {
		this.terrain = 0;
		this.terrainPicture = null;
		if (!Scene.Map.current.loading && this.position) {
			const mapPortion = Scene.Map.current.getMapPortionFromPortion(
				Scene.Map.current.getLocalPortion(Portion.createFromVector3(this.position)),
			);
			if (mapPortion) {
				const position = Position.createFromVector3(this.position);
				const mountainBoxes = Manager.Collisions.getCollisionsWithOverflows(
					mapPortion,
					'boundingBoxesMountains',
					position,
					Scene.Map.current.overflowMountains,
				);
				const mtnCollision = mountainBoxes?.length > 0 ? mountainBoxes[mountainBoxes.length - 1] : null;
				const heroFractionalY = this.position.y - Math.floor(this.position.y);
				const onMountainSlope =
					mtnCollision?.mountainPictureID !== undefined &&
					heroFractionalY > 0.001 &&
					this.position.y > (mtnCollision.p?.y ?? 0);
				const boundingBoxes = mapPortion.boundingBoxesLands[position.toIndex()];
				const terrainAutotile = mapPortion.terrainAutotiles[position.toIndex()].at(-1);
				const mapObjectCollision = MapObject.getMapObjectLandCollision(this.position);
				if (
					onMountainSlope ||
					(mtnCollision?.mountainPictureID !== undefined &&
						boundingBoxes.length === 0 &&
						mapObjectCollision === null)
				) {
					this.terrainPicture = Data.Pictures.get(PICTURE_KIND.MOUNTAINS, mtnCollision.mountainPictureID);
					this.terrain = mtnCollision.mountainTerrain ?? 0;
				} else if (mapObjectCollision !== null) {
					this.terrain = mapObjectCollision.collision.cs?.terrain ?? 0;
					if (mapObjectCollision.collision.autotilePictureID !== undefined) {
						this.terrainPicture = Data.Pictures.get(
							PICTURE_KIND.AUTOTILES,
							mapObjectCollision.collision.autotilePictureID,
						);
					}
				} else if (terrainAutotile) {
					this.terrain = terrainAutotile.cs?.terrain ?? 0;
					this.terrainPicture = Data.Pictures.get(PICTURE_KIND.AUTOTILES, terrainAutotile.autotilePictureID);
				} else if (boundingBoxes.length > 0) {
					const collision = boundingBoxes[boundingBoxes.length - 1];
					this.terrain = collision && collision.cs ? collision.cs.terrain : 0;
					if (collision?.autotilePictureID !== undefined) {
						this.terrainPicture = Data.Pictures.get(PICTURE_KIND.AUTOTILES, collision.autotilePictureID);
					}
				}
			}
		}
	}

	/**
	 *  Get all the squares positions where you need to check collision.
	 */
	getSquaresBB(direction: THREE.Vector3 = new THREE.Vector3()): [number, number, number, number, number, number] {
		const bbW = this.boundingBoxSettings?.w ?? 0;
		const bbK = this.boundingBoxSettings?.k ?? false;
		let startI: number, endI: number, startJ: number, endJ: number, startK: number, endK: number;
		if (direction.x > 0) {
			startI = 0;
			endI = bbW + 1;
		} else if (direction.x < 0) {
			startI = -bbW - 1;
			endI = 0;
		} else {
			startI = -bbW - 1;
			endI = bbW + 1;
		}
		if (bbK) {
			startK = 0;
			endK = 0;
		} else if (direction.z > 0) {
			startK = 0;
			endK = bbW + 1;
		} else if (direction.z < 0) {
			startK = -bbW - 1;
			endK = 0;
		} else {
			startK = -bbW - 1;
			endK = bbW + 1;
		}
		startJ = 0;
		endJ = 0;
		return [startI, endI, startJ, endJ, startK, endK];
	}
}

export { MapObject };
export type { StructSearchResult };
