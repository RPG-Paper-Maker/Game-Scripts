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
import {
	CHARACTER_KIND,
	Constants,
	DYNAMIC_VALUE_KIND,
	EFFECT_SPECIAL_ACTION_KIND,
	Inputs,
	Interpreter,
	ORIENTATION,
	Paths,
	PICTURE_KIND,
	Platform,
	TARGET_KIND,
	Utils,
} from '../Common';
import {
	Autotiles,
	Battler,
	Camera,
	FloorsChunks,
	Frame,
	Game,
	MapObject,
	MapPortion,
	Player,
	Portion,
	Position,
	ReactionInterpreter,
	Rectangle,
} from '../Core';
import { Data, Manager, Model, Scene } from '../index';
import { Base } from './Base';

/** @class
 *  A scene for a local map.
 *  @extends Scene.Base
 *  @param {number} id - The map ID
 *  @param {boolean} [isBattleMap=false] - Indicate if this map is a battle one
 *  @param {boolean} [minimal=false] - Indicate if the map should be partialy
 *  loaded (only for getting objects infos)
 */
class Map extends Base {
	public static current: Scene.Map;
	public static allowMainMenu = true;
	public static allowSaves = true;
	public static autotileFrame = new Frame(0);
	public static autotilesOffset: THREE.Vector2 = new THREE.Vector2();
	public static caterpillarNeedsRefresh: boolean = false;

	public id: number;
	public mapFilename: string;
	public user: Battler;
	public isBattleMap: boolean;
	public tempTargets: Battler[];
	public targets: Battler[];
	public battleCommandKind: EFFECT_SPECIAL_ACTION_KIND;
	public mapProperties: Model.MapProperties;
	public scene: THREE.Scene;
	public currentPortion: Portion;
	public previousPortion: Portion;
	public mapPortions: MapPortion[];
	private portionsPrefetched = new globalThis.Map<string, { x: number; y: number; z: number; json: Promise<any> }>();
	public textureTileset: THREE.MeshPhongMaterial;
	public collisions: Rectangle[][][][];
	public previousCameraPosition: THREE.Vector3;
	public portionsObjectsUpdated: boolean;
	public objectsSpatialHash: globalThis.Map<number, MapObject[]> = new globalThis.Map();
	public landObjectsSpatialHash: globalThis.Map<
		number,
		{ object: MapObject; collision: MapObject['landCollisions'][number] }[]
	> = new globalThis.Map();
	public landObjectsSpatialHashDirty: boolean = true;
	public heroOrientation: ORIENTATION;
	public previousWeatherPoints: THREE.Points = null;
	public previousWeatherVelocities: number[];
	public previousWeatherRotationsAngle: number[];
	public previousWeatherRotationsPoint: THREE.Vector3[];
	public weatherPoints: THREE.Points = null;
	public weatherVelocities: number[];
	public weatherRotationsAngle: number[];
	public weatherRotationsPoint: THREE.Vector3[];
	public sunLight: THREE.DirectionalLight;
	public floorsChunks: FloorsChunks;
	public cameraHidingActive: boolean = false;
	public ambientLight: THREE.AmbientLight;
	private _currentLightTotal = new THREE.Color();
	public overflowSprites: globalThis.Map<string, Set<string>> = new globalThis.Map();
	public overflowMountains: globalThis.Map<string, Set<string>> = new globalThis.Map();
	public overflowObjects3D: globalThis.Map<string, Set<string>> = new globalThis.Map();
	/** Most object lights that cast shadows at once when Advanced shadows is off. */
	public static MAX_OBJECT_LIGHT_SHADOWS = 6;
	/** Squares the camera target must go past a portion border before the loaded portions follow it. */
	public static PORTION_CHANGE_MARGIN = 2;
	/** Portions read in the background around the loaded ones. */
	public static PORTIONS_PREFETCH_RAY = 1;
	/** A light that already casts counts as this much closer (squared distance), so shadows do not flicker. */
	public static LIGHT_SHADOW_STICKINESS = 0.8;
	public static LIGHT_SHADOW_MIN_BRIGHTNESS = 0.03;
	public static LIGHT_SHADOW_MAX_RANGE = 500;
	public static LIGHT_SHADOW_PASSES_PER_FRAME = 6;
	private lightShadowFrame = 0;
	private _lightCullMatrix = new THREE.Matrix4();
	private _lightCullFrustum = new THREE.Frustum();
	private _lightCullSphere = new THREE.Sphere();
	public static OBJECTS_UPDATE_VIEW_MARGIN = 2;
	private _objectsViewMatrix = new THREE.Matrix4();
	private _objectsViewFrustum = new THREE.Frustum();
	private _objectsViewSphere = new THREE.Sphere();
	private _cameraDirection: THREE.Vector3 = new THREE.Vector3();
	private heroTrail: Array<{ pos: THREE.Vector3; dist: number; orientation: ORIENTATION }> = [];
	private heroTrailTotalDist: number = 0;
	private heroTrailLastPos: THREE.Vector3 | null = null;
	private heroJumpFollowerStartPositions: THREE.Vector3[] | null = null;
	private heroJumpStartPosition: THREE.Vector3 | null = null;
	private heroJumpProgress: number = 0;
	private previousLayerDepthOffset: number = -1;
	private cameraHidingDelayTime: number = 0;

	constructor(
		id: number,
		isBattleMap: boolean = false,
		minimal: boolean = false,
		heroOrientation: ORIENTATION = null,
	) {
		super(false);

		this.id = id;
		this.isBattleMap = isBattleMap;
		this.mapFilename = Scene.Map.generateMapName(id);
		this.loading = false;
		this.heroOrientation = heroOrientation;
		if (!minimal) {
			this.clearOnLoad = true;
			this.loading = true;
			this.load().catch(console.error);
		}
	}

	/**
	 *  Load async stuff.
	 */
	async load() {
		Scene.Map.current = this;

		if (!this.isBattleMap) {
			Game.current.currentMapID = this.id;
		}
		this.scene = new THREE.Scene();
		this.floorsChunks = new FloorsChunks(this.scene);

		// Adding meshes for collision
		this.collisions = [];
		await this.readMapProperties();
		this.initializeSunLight();
		this.mapProperties.updateFog();
		if (!this.isBattleMap) {
			// Keep a command tone across every map load until a tone command restores the map default.
			if (!Manager.GL.screenToneByCommand) {
				this.mapProperties.updateScreenTone();
			}
		}
		this.initializeCamera();
		this.initializePortionsObjects();
		await this.loadTextures();
		this.loadCollisions();
		await this.initializePortions();
		if (!this.isBattleMap) {
			await this.initCaterpillarFollowers();
		}
		this.createWeather(false);
		this.createWeather();

		Manager.Stack.requestPaintHUD = true;
		this.clearOnLoad = false;
		this.loading = false;
	}

	/**
	 *  Reload only the textures + collisions
	 */
	async reloadTextures() {
		const limit = Data.Systems.PORTIONS_RAY;
		let i: number, j: number, k: number;
		for (i = -limit; i <= limit; i++) {
			for (j = -limit; j <= limit; j++) {
				for (k = -limit; k <= limit; k++) {
					const mapPortion = this.getMapPortion(i, j, k);
					if (mapPortion) {
						mapPortion.cleanStatic();
					}
				}
			}
		}
		this.collisions = [];
		await this.loadTextures();
		this.loadCollisions();
		type ReloadTask = { mapPortion: MapPortion; portion: Portion };
		const reloadTasks: ReloadTask[] = [];
		for (i = -limit; i <= limit; i++) {
			for (j = -limit; j <= limit; j++) {
				for (k = -limit; k <= limit; k++) {
					const mapPortion = this.getMapPortion(i, j, k);
					if (mapPortion) {
						reloadTasks.push({
							mapPortion,
							portion: new Portion(
								this.currentPortion.x + i,
								this.currentPortion.y + j,
								this.currentPortion.z + k,
							),
						});
					}
				}
			}
		}
		const reloadJsons = await Promise.all(
			reloadTasks.map((t) =>
				Platform.parseFileJSON(Paths.FILE_MAPS + this.mapFilename + '/' + t.portion.getFileName()),
			),
		);
		for (let n = 0; n < reloadTasks.length; n++) {
			await reloadTasks[n].mapPortion.readStatic(reloadJsons[n]);
		}
		await MapObject.refreshTextures();
		this.loading = false;
	}

	/**
	 *  Generate the map name according to the ID.
	 *  @static
	 *  @param {number} id - ID of the map
	 *  @returns {string}
	 */
	static generateMapName(id: number): string {
		return 'MAP' + Utils.formatNumber(id, 4);
	}

	/**
	 *  Read the map properties file.
	 */
	async readMapProperties(minimal: boolean = false) {
		const previousStartupObject = this.mapProperties?.startupObject;
		const json = (await Platform.parseFileJSON(Paths.FILE_MAPS + this.mapFilename + Paths.FILE_MAP_INFOS)) as any;
		if (this.isBattleMap && json.tileset === undefined) {
			Platform.showErrorMessage(
				'The battle map ' + this.id + " doesn't " + 'exists. Please check your battle maps.',
			);
		}
		this.mapProperties = new Model.MapProperties(json);
		await this.mapProperties.load();
		if (previousStartupObject?.timeEventsEllapsed) {
			const previousEvents = previousStartupObject.system.timeEvents;
			const currentEvents = this.mapProperties.startupObject.system.timeEvents;
			const timeEvents: [Model.Event, number][] = [];
			for (const entry of previousStartupObject.timeEventsEllapsed) {
				const index = previousEvents.indexOf(entry[0]);
				if (index >= 0 && index < currentEvents.length) {
					entry[0] = currentEvents[index];
					timeEvents.push(entry);
				}
			}
			this.mapProperties.startupObject.timeEventsEllapsed = timeEvents;
		}
		if (!minimal) {
			this.mapProperties.updateBackground();
		}
	}

	/**
	 *  Get all the possible targets of a skill.
	 *  @param {TARGET_KIND} targetKind
	 *  @returns {Player[]}
	 */
	getPossibleTargets(targetKind: TARGET_KIND): Player[] {
		if (targetKind === TARGET_KIND.USER) {
			return this.user ? [this.user.player] : Game.current.teamHeroes;
		} else if (targetKind === TARGET_KIND.ALLY || targetKind === TARGET_KIND.ALL_ALLIES) {
			return Game.current.teamHeroes;
		} else {
			return [];
		}
	}

	/**
	 *  Get the sunlight or ambient light values from the map properties.
	 *  @param {boolean} isSun
	 *  @returns {Manager.LightingOverride}
	 */
	getMapLight(isSun: boolean): Manager.LightingOverride {
		const properties = this.mapProperties;
		if (isSun) {
			return {
				color: new THREE.Color(properties.sunlightColor.getValue() as string),
				intensity: properties.isSunLight ? (properties.sunlightIntensity.getValue() as number) : 0,
			};
		}
		return {
			color: new THREE.Color(properties.ambientLightColor.getValue() as string),
			intensity: properties.isAmbientLight ? (properties.ambientLightIntensity.getValue() as number) : 0,
		};
	}

	/**
	 *  Get the current sunlight or ambient light values (changed by command or
	 *  from map properties).
	 *  @param {boolean} isSun
	 *  @returns {Manager.LightingOverride}
	 */
	getCurrentLight(isSun: boolean): Manager.LightingOverride {
		const override = this.isLightingOverrideActive()
			? isSun
				? Manager.GL.lightingSun
				: Manager.GL.lightingAmbient
			: null;
		return override ? { color: override.color.clone(), intensity: override.intensity } : this.getMapLight(isSun);
	}

	/**
	 *  Check if the sunlight and ambient light values changed by command apply
	 *  to this map.
	 *  @returns {boolean}
	 */
	isLightingOverrideActive(): boolean {
		return Manager.GL.lightingKeep || Manager.GL.lightingMapID === this.id;
	}

	/**
	 *  Update sunlight, ambient light and sky tint.
	 */
	updateLights() {
		const properties = this.mapProperties;
		if (!Manager.GL.lightingKeep && Manager.GL.lightingMapID !== this.id && !this.isBattleMap) {
			if (Manager.GL.lightingSun || Manager.GL.lightingAmbient) {
				Manager.GL.resetLighting();
			}
		}
		const getFactor = (offset: number, time: number) =>
			1 +
			(offset / 100) * (time > 0 && offset !== 0 ? (1 - Math.cos((Math.PI * performance.now()) / time)) / 2 : 0);
		const currentLight = this._currentLightTotal.setRGB(0, 0, 0);
		if (properties.isSunLight && this.sunLight) {
			const current = this.getCurrentLight(true);
			const factor = getFactor(
				properties.sunlightIntensityOffset.getValue() as number,
				properties.sunlightIntensityTime.getValue() as number,
			);
			this.sunLight.intensity = Math.max(0, current.intensity * factor);
			this.sunLight.color.copy(current.color);
			currentLight.add(current.color.multiplyScalar(current.intensity));
		}
		const current = this.getCurrentLight(false);
		const factor = getFactor(
			properties.ambientLightIntensityOffset.getValue() as number,
			properties.ambientLightIntensityTime.getValue() as number,
		);
		this.ambientLight.intensity = Math.max(0, current.intensity * factor);
		this.ambientLight.color.copy(current.color);
		currentLight.add(current.color.multiplyScalar(current.intensity));
		Manager.GL.updateLightingSky(currentLight, properties.isSunLight, properties.skyIgnoreLights);
	}

	/**
	 *  Initialize sun light.
	 */
	initializeSunLight() {
		this.ambientLight = new THREE.AmbientLight(
			this.mapProperties.ambientLightColor.getValue() as string,
			this.mapProperties.isAmbientLight ? (this.mapProperties.ambientLightIntensity.getValue() as number) : 0,
		);
		this.scene.add(this.ambientLight);
		if (this.mapProperties.isSunLight) {
			this.sunLight = new THREE.DirectionalLight(
				this.mapProperties.sunlightColor.getValue() as string,
				this.mapProperties.sunlightIntensity.getValue() as number,
			);
			this.sunLight.position.set(
				this.mapProperties.sunlightX,
				this.mapProperties.sunlightY + this.mapProperties.sunlightYPlus / Data.Systems.SQUARE_SIZE,
				this.mapProperties.sunlightZ,
			);
			this.sunLight.target.position.set(0, 0, 0);
			this.scene.add(this.sunLight);
			this.sunLight.castShadow = true;
			const shadowMapSize = Manager.ShadowTint.advanced
				? Manager.ShadowTint.SUN_MAP_SIZE_ADVANCED
				: Manager.ShadowTint.SUN_MAP_SIZE;
			this.sunLight.shadow.mapSize.width = shadowMapSize;
			this.sunLight.shadow.mapSize.height = shadowMapSize;
			const d = 10;
			this.sunLight.shadow.camera.left = -d;
			this.sunLight.shadow.camera.right = d;
			this.sunLight.shadow.camera.top = d;
			this.sunLight.shadow.camera.bottom = -d;
			this.sunLight.shadow.camera.far = 350;
			this.sunLight.shadow.bias = -0.0003;
			this.sunLight.shadow.normalBias = 0.5 / Constants.BASIC_SQUARE_SIZE;
		}
	}

	/**
	 *  Initialize the map objects.
	 */
	initializeCamera() {
		this.camera = new Camera(this.mapProperties.cameraProperties, Game.current.hero);
		this.camera.update();
		this.previousCameraPosition = null;
		if (this.mapProperties.skyboxGeometry !== null) {
			this.previousCameraPosition = this.camera.getThreeCamera().position.clone();
			this.mapProperties.skyboxGeometry.translate(
				this.camera.getThreeCamera().position.x,
				this.camera.getThreeCamera().position.y,
				this.camera.getThreeCamera().position.z,
			);
		}
	}

	/**
	 *  Initialize all the objects moved or / and with changed states.
	 */
	initializePortionsObjects() {
		const mapsData = Game.current.mapsData[this.id];
		let datas = null;
		const l = Math.ceil(this.mapProperties.length / Constants.PORTION_SIZE);
		const w = Math.ceil(this.mapProperties.width / Constants.PORTION_SIZE);
		const d = Math.ceil(this.mapProperties.depth / Constants.PORTION_SIZE);
		const h = Math.ceil(this.mapProperties.height / Constants.PORTION_SIZE);
		const objectsPortions = new Array(l);
		let i: number, j: number, jp: number, k: number, jabs: number;
		for (i = 0; i < l; i++) {
			objectsPortions[i] = new Array(2);
			objectsPortions[i][0] = new Array(d); // Depth
			objectsPortions[i][1] = new Array(h); // Height
			for (j = -d; j < h; j++) {
				jp = j < 0 ? 0 : 1;
				jabs = Math.abs(j);
				objectsPortions[i][jp][jabs] = new Array(w);
				for (k = 0; k < w; k++) {
					datas =
						mapsData && mapsData[i] && mapsData[i][jp] && mapsData[i][jp][jabs]
							? mapsData[i][jp][jabs][k]
							: null;
					const permanentlyRemoved = new Set<number>(datas?.pr ?? []);
					const activeObjects = (objects: MapObject[] = []) =>
						objects.filter((object) => !permanentlyRemoved.has(object.system.id));
					objectsPortions[i][jp][jabs][k] = {
						min: activeObjects(datas?.min),
						// All the moved objects that are in this
						// portion
						mout: activeObjects(datas?.mout),
						// All the moved objects that are from another
						// portion
						m: activeObjects(datas?.m),
						// All the moved objects that are from this
						// portion
						si: datas && datas.si ? datas.si : [],
						// Ids of the objects that have modified states
						s: datas && datas.s ? datas.s : [],
						// States of the objects according to id
						pi: datas && datas.pi ? datas.pi : [],
						// Ids of the objects that have modified properties
						p: datas && datas.p ? datas.p : [],
						// Properties values of the objects according to id
						r: [...(datas && datas.r ? datas.r : []), ...(datas && datas.pr ? datas.pr : [])],
						// Removed objects according to id
						soi: datas && datas.soi ? datas.soi : [],
						// Ids of the objects that have modified states options
						so: datas && datas.so ? datas.so : [],
						// States options of the objects according to id
						pr: datas && datas.pr ? datas.pr : [],
					};
					for (const removedID of objectsPortions[i][jp][jabs][k].pr) {
						this.mapProperties.maxObjectsID = Math.max(this.mapProperties.maxObjectsID, removedID);
					}
					for (const object of objectsPortions[i][jp][jabs][k].m) {
						if (object.modelID !== null) {
							this.mapProperties.allObjects.set(
								object.system.id,
								Position.createFromVector3(object.position),
							);
							this.mapProperties.maxObjectsID = Math.max(
								this.mapProperties.maxObjectsID,
								object.system.id,
							);
						}
					}
				}
			}
		}
		Game.current.mapsData[this.id] = objectsPortions;
		this.portionsObjectsUpdated = true;
	}

	/**
	 *  Load all the textures of the map.
	 */
	async loadTextures() {
		await Data.Pictures.ensureTextures();
		const tileset = this.mapProperties.tileset;
		const path = tileset.getPath();
		this.textureTileset = path ? await Manager.GL.loadTexture(path) : Manager.GL.loadTextureEmpty();
		const { width, height } = Manager.GL.getMaterialTextureSize(this.textureTileset);
		if (width % Data.Systems.SQUARE_SIZE !== 0 || height % Data.Systems.SQUARE_SIZE !== 0) {
			Platform.showErrorMessage(
				'Tileset in ' +
					path +
					' is not in a size multiple of ' +
					Data.Systems.SQUARE_SIZE +
					'. Please edit this picture size.',
			);
		}
	}

	/**
	 *  Load the collisions settings.
	 */
	loadCollisions() {
		// Tileset
		const texture = Manager.GL.getMaterialTexture(this.textureTileset);
		if (this.mapProperties.tileset.picture && texture) {
			this.mapProperties.tileset.picture.readCollisionsImage(texture.image as HTMLImageElement);
		}

		// Characters
		const pictures = Data.Pictures.getListByKind(PICTURE_KIND.CHARACTERS);
		this.collisions[PICTURE_KIND.CHARACTERS] = [];
		for (const [id, p] of pictures.entries()) {
			const material = Data.Pictures.texturesCharacters.get(id);
			const texture = Manager.GL.getMaterialTexture(material);
			let image: HTMLImageElement;
			if (texture) {
				image = texture.image as HTMLImageElement;
			}
			if (p) {
				p.readCollisionsImage(image);
				this.collisions[PICTURE_KIND.CHARACTERS][id] = p.getSquaresForStates(image);
			} else {
				this.collisions[PICTURE_KIND.CHARACTERS][id] = null;
			}
		}
	}

	/**
	 *  Initialize the map portions.
	 */
	async initializePortions() {
		this.updateCurrentPortion();
		await this.loadPortions();

		// Hero initialize
		if (!this.isBattleMap) {
			await Game.current.hero.changeState();
			const orientationOverride =
				this.heroOrientation !== null ? this.heroOrientation : Game.current.heroSavedOrientationEye;
			if (orientationOverride !== null) {
				Game.current.hero.orientation = orientationOverride;
				Game.current.hero.orientationEye = orientationOverride;
				Game.current.hero.updateUVs();
				Game.current.heroSavedOrientationEye = null;
			}
			if (Game.current.heroSavedCamera !== null) {
				const sc = Game.current.heroSavedCamera;
				this.camera.horizontalAngle = sc.horizontalAngle;
				this.camera.verticalAngle = sc.verticalAngle;
				this.camera.distance = sc.distance;
				this.camera.targetOffset.copy(sc.targetOffset);
				this.camera.update();
				Game.current.heroSavedCamera = null;
			}

			// Start music and background sound
			this.mapProperties.music.playMusic();
			this.mapProperties.backgroundSound.playMusic();

			// Background color update
			this.updateBackgroundColor();
		}
	}

	/**
	 *  Update previous and current portion and return true if current changed
	 *  from previous.
	 *  @returns {boolean}
	 */
	updateCurrentPortion(): boolean {
		if (!this.camera) {
			return false;
		}
		const target = this.camera.targetPosition ?? this.camera.getThreeCamera().position;
		this.previousPortion = this.currentPortion;
		const portion = Portion.createFromVector3(target);
		if (this.previousPortion && Data.Systems.PORTIONS_RAY > 0) {
			const margin = Scene.Map.PORTION_CHANGE_MARGIN;
			const size = Constants.PORTION_SIZE;
			const keep = (value: number, current: number, next: number) =>
				Math.abs(next - current) === 1 &&
				(next > current ? value < next * size + margin : value >= current * size - margin);
			if (keep(target.x, this.previousPortion.x, portion.x)) {
				portion.x = this.previousPortion.x;
			}
			if (keep(target.y, this.previousPortion.y, portion.y)) {
				portion.y = this.previousPortion.y;
			}
			if (keep(target.z, this.previousPortion.z, portion.z)) {
				portion.z = this.previousPortion.z;
			}
		}
		this.currentPortion = portion;
		if (!this.previousPortion) {
			this.previousPortion = this.currentPortion;
		}
		return !this.previousPortion.equals(this.currentPortion);
	}

	/**
	 *  Get the portion file name.
	 *  @param {boolean} update - Indicate if the map portions array had previous
	 *  values.
	 */
	async loadPortions(update: boolean = false) {
		const limit = Data.Systems.PORTIONS_RAY;
		const tasks: { realX: number; realY: number; realZ: number; x: number; y: number; z: number }[] = [];
		if (!update) {
			this.mapPortions = new Array(this.getMapPortionTotalSize()).fill(null);
			this.forEachPortionInRay(this.currentPortion, (i, j, k, x, y, z) => {
				tasks.push({ realX: x, realY: y, realZ: z, x: i, y: j, z: k });
			});
		} else {
			const offsetX = this.currentPortion.x - this.previousPortion.x;
			const offsetY = this.currentPortion.y - this.previousPortion.y;
			const offsetZ = this.currentPortion.z - this.previousPortion.z;
			const inRay = (i: number, j: number, k: number) =>
				i >= -limit && i <= limit && j >= -limit && j <= limit && k >= -limit && k <= limit;
			const previousPortions = this.mapPortions;
			this.mapPortions = new Array(previousPortions.length).fill(null);

			// Move the portions still in the ray, remove the others
			this.forEachPortionInRay(this.previousPortion, (i, j, k) => {
				const mapPortion = previousPortions[this.getPortionIndex(i, j, k)];
				if (!mapPortion) {
					return;
				}
				if (inRay(i - offsetX, j - offsetY, k - offsetZ)) {
					this.mapPortions[this.getPortionIndex(i - offsetX, j - offsetY, k - offsetZ)] = mapPortion;
				} else {
					mapPortion.cleanAll();
				}
			});

			for (const mapPortion of this.mapPortions) {
				mapPortion?.updateSmallDetailsVisibility();
			}

			// Load the portions entering the ray
			this.forEachPortionInRay(this.currentPortion, (i, j, k, x, y, z) => {
				if (!inRay(i + offsetX, j + offsetY, k + offsetZ)) {
					tasks.push({ realX: x, realY: y, realZ: z, x: i, y: j, z: k });
				}
			});
		}
		const jsons = await Promise.all(tasks.map((t) => this.fetchPortionJSON(t.realX, t.realY, t.realZ)));
		let lastYield = performance.now();
		for (let n = 0; n < tasks.length; n++) {
			await this.processPortionJSON(
				tasks[n].realX,
				tasks[n].realY,
				tasks[n].realZ,
				tasks[n].x,
				tasks[n].y,
				tasks[n].z,
				jsons[n],
				update,
			);
			if (performance.now() - lastYield > 8) {
				await new Promise((r) => setTimeout(r, 0));
				lastYield = performance.now();
			}
		}
		this.prefetchPortions();
		if (update) {
			this.loading = false;
		}
	}

	/**
	 *  Call a callback for each portion of the ray around a center portion that is inside the map.
	 *  @param {Portion} center - The global center portion
	 *  @param {Function} callback - Called with the local (i, j, k) and global (x, y, z) portion
	 */
	forEachPortionInRay(
		center: Portion,
		callback: (i: number, j: number, k: number, x: number, y: number, z: number) => void,
	) {
		const limit = Data.Systems.PORTIONS_RAY;
		const lx = Math.ceil(this.mapProperties.length / Constants.PORTION_SIZE);
		const lz = Math.ceil(this.mapProperties.width / Constants.PORTION_SIZE);
		const ld = Math.ceil(this.mapProperties.depth / Constants.PORTION_SIZE);
		const lh = Math.ceil(this.mapProperties.height / Constants.PORTION_SIZE);
		const minI = Math.max(-limit, -center.x);
		const maxI = Math.min(limit, lx - 1 - center.x);
		const minJ = Math.max(-limit, -ld - center.y);
		const maxJ = Math.min(limit, lh - 1 - center.y);
		const minK = Math.max(-limit, -center.z);
		const maxK = Math.min(limit, lz - 1 - center.z);
		for (let i = minI; i <= maxI; i++) {
			for (let j = minJ; j <= maxJ; j++) {
				for (let k = minK; k <= maxK; k++) {
					callback(i, j, k, center.x + i, center.y + j, center.z + k);
				}
			}
		}
	}

	/**
	 *  Indicate if a global portion is close enough to the current portion to display its small details.
	 *  @param {Portion} portion - The global portion
	 *  @returns {boolean}
	 */
	isInSmallDetailsRay(portion: Portion): boolean {
		const center = this.currentPortion;
		return (
			Math.max(Math.abs(portion.x - center.x), Math.abs(portion.y - center.y), Math.abs(portion.z - center.z)) <=
			Data.Systems.PORTIONS_RAY_SMALL_DETAILS
		);
	}

	/**
	 *  Read in the background the files of the portions just outside the ray, so that they are ready when the
	 *  current portion changes. Files farther away are forgotten.
	 */
	prefetchPortions() {
		const limit = Data.Systems.PORTIONS_RAY;
		const center = this.currentPortion;
		const distance = (x: number, y: number, z: number) =>
			Math.max(Math.abs(x - center.x), Math.abs(y - center.y), Math.abs(z - center.z));
		for (const [key, entry] of this.portionsPrefetched) {
			if (distance(entry.x, entry.y, entry.z) > limit + Scene.Map.PORTIONS_PREFETCH_RAY + 1) {
				this.portionsPrefetched.delete(key);
			}
		}
		const ray = limit + Scene.Map.PORTIONS_PREFETCH_RAY;
		const lx = Math.ceil(this.mapProperties.length / Constants.PORTION_SIZE);
		const lz = Math.ceil(this.mapProperties.width / Constants.PORTION_SIZE);
		const ld = Math.ceil(this.mapProperties.depth / Constants.PORTION_SIZE);
		const lh = Math.ceil(this.mapProperties.height / Constants.PORTION_SIZE);
		for (let x = Math.max(0, center.x - ray); x <= Math.min(lx - 1, center.x + ray); x++) {
			for (let y = Math.max(-ld, center.y - ray); y <= Math.min(lh - 1, center.y + ray); y++) {
				for (let z = Math.max(0, center.z - ray); z <= Math.min(lz - 1, center.z + ray); z++) {
					if (distance(x, y, z) <= limit) {
						continue;
					}
					const portion = new Portion(x, y, z);
					const key = portion.getFileName();
					if (!this.portionsPrefetched.has(key)) {
						const json = Platform.parseFileJSON(Paths.FILE_MAPS + this.mapFilename + '/' + key);
						json.catch(() => {});
						this.portionsPrefetched.set(key, { x, y, z, json });
					}
				}
			}
		}
	}

	/**
	 *  Load a portion.
	 *  @param {number} realX - The global x portion
	 *  @param {number} realY - The global y portion
	 *  @param {number} realZ - The global z portion
	 *  @param {number} x - The local x portion
	 *  @param {number} y - The local y portion
	 *  @param {number} z - The local z portion
	 *  @param {boolean} move - Indicate if the portion was moved or completely
	 *  loaded
	 */
	async loadPortion(
		realX: number,
		realY: number,
		realZ: number,
		x: number,
		y: number,
		z: number,
		move: boolean = false,
	) {
		const lx = Math.ceil(this.mapProperties.length / Constants.PORTION_SIZE);
		const lz = Math.ceil(this.mapProperties.width / Constants.PORTION_SIZE);
		const ld = Math.ceil(this.mapProperties.depth / Constants.PORTION_SIZE);
		const lh = Math.ceil(this.mapProperties.height / Constants.PORTION_SIZE);
		if (realX >= 0 && realX < lx && realY >= -ld && realY < lh && realZ >= 0 && realZ < lz) {
			const portion = new Portion(realX, realY, realZ);
			const json = (await Platform.parseFileJSON(
				Paths.FILE_MAPS + this.mapFilename + '/' + portion.getFileName(),
			)) as any;
			if (json && json.hasOwnProperty('lands')) {
				const mapPortion = new MapPortion(portion);
				this.setMapPortion(x, y, z, mapPortion, move);
				await mapPortion.read(json);
			} else {
				this.setMapPortion(x, y, z, null, move);
			}
		} else {
			this.setMapPortion(x, y, z, null, move);
		}
	}

	/**
	 *  Load a portion from a portion.
	 *  @param {Portion} portion - The portion
	 *  @param {number} x - The local x portion
	 *  @param {number} y - The local y portion
	 *  @param {number} z - The local z portion
	 *  @param {boolean} move - Indicate if the portion was moved or completely
	 *  loaded
	 */
	async loadPortionFromPortion(portion: Portion, x: number, y: number, z: number, move: boolean) {
		await this.loadPortion(portion.x + x, portion.y + y, portion.z + z, x, y, z, move);
	}

	/**
	 *  Fetch the raw JSON for a portion (bounds check + file I/O only).
	 *  Returns null when the coordinates are outside the map or the file is missing.
	 */
	private async fetchPortionJSON(realX: number, realY: number, realZ: number): Promise<any> {
		const lx = Math.ceil(this.mapProperties.length / Constants.PORTION_SIZE);
		const lz = Math.ceil(this.mapProperties.width / Constants.PORTION_SIZE);
		const ld = Math.ceil(this.mapProperties.depth / Constants.PORTION_SIZE);
		const lh = Math.ceil(this.mapProperties.height / Constants.PORTION_SIZE);
		if (realX >= 0 && realX < lx && realY >= -ld && realY < lh && realZ >= 0 && realZ < lz) {
			const key = new Portion(realX, realY, realZ).getFileName();
			const prefetched = this.portionsPrefetched.get(key);
			if (prefetched) {
				this.portionsPrefetched.delete(key);
				return prefetched.json;
			}
			return Platform.parseFileJSON(Paths.FILE_MAPS + this.mapFilename + '/' + key);
		}
		return null;
	}

	/**
	 *  Create and read a map portion from pre-fetched JSON.
	 *  Must be called sequentially, texture loading uses shared canvas state.
	 */
	private async processPortionJSON(
		realX: number,
		realY: number,
		realZ: number,
		x: number,
		y: number,
		z: number,
		json: any,
		move: boolean = false,
	) {
		if (json && json.hasOwnProperty('lands')) {
			const portion = new Portion(realX, realY, realZ);
			const mapPortion = new MapPortion(portion);
			this.setMapPortion(x, y, z, mapPortion, move);
			await mapPortion.read(json);
		} else {
			this.setMapPortion(x, y, z, null, move);
		}
	}

	/**
	 *  Remove a portion.
	 *  @param {number} x - The local x portion
	 *  @param {number} y - The local y portion
	 *  @param {number} z - The local z portion
	 */
	removePortion(x: number, y: number, z: number) {
		const index = this.getPortionIndex(x, y, z);
		const mapPortion = this.mapPortions[index];
		if (mapPortion !== null) {
			mapPortion.cleanAll();
			this.mapPortions[index] = null;
		}
	}

	/**
	 *  Set a portion.
	 *  @param {number} i - The previous x portion
	 *  @param {number} j - The previous y portion
	 *  @param {number} k - The previous z portion
	 *  @param {number} m - The new x portion
	 *  @param {number} n - The new y portion
	 *  @param {number} o - The new z portion
	 */
	setPortion(i: number, j: number, k: number, m: number, n: number, o: number) {
		this.setMapPortion(i, j, k, this.getMapPortion(m, n, o), true);
	}

	/**
	 *  Set a portion.
	 *  @param {number} x - The local x portion
	 *  @param {number} y - The local y portion
	 *  @param {number} z - The local z portion
	 *  @param {MapPortion} mapPortion - The new map portion
	 *  @param {boolean} move - Indicate if the portion was moved or completely
	 *  loaded
	 */
	setMapPortion(x: number, y: number, z: number, mapPortion: MapPortion, move: boolean) {
		const index = this.getPortionIndex(x, y, z);
		const currentMapPortion = this.mapPortions[index];
		if (currentMapPortion && !move) {
			currentMapPortion.cleanAll();
		}
		this.mapPortions[index] = mapPortion;
	}

	/**
	 *  Get the objects at a specific portion.
	 *  @param {Portion} portion
	 *  @returns {Record<string, any>}
	 */
	getObjectsAtPortion(portion: Portion): Record<string, any> {
		return Game.current.getPortionData(this.id, portion);
	}

	/**
	 *  Rebuild the objects spatial hash (collision broad phase) from every
	 *  loaded portion. Must run before objects move on the current frame.
	 */
	updateObjectsSpatialHash() {
		const hash = this.objectsSpatialHash;
		const landHash = this.landObjectsSpatialHash;
		const rebuildLandHash = this.landObjectsSpatialHashDirty;
		hash.clear();
		if (rebuildLandHash) {
			landHash.clear();
		}
		const cellSize = Manager.Collisions.SPATIAL_HASH_CELL_SIZE;
		const add = function (list: MapObject[]) {
			if (!list) {
				return;
			}
			for (let i = 0, l = list.length; i < l; i++) {
				const obj = list[i];
				if (!obj || obj.removed || !obj.meshBoundingBox || !obj.position) {
					continue;
				}
				const key = Manager.Collisions.spatialHashKey(
					Math.floor(obj.position.x / cellSize),
					Math.floor(obj.position.z / cellSize),
				);
				let cell = hash.get(key);
				if (cell === undefined) {
					cell = [];
					hash.set(key, cell);
				}
				cell.push(obj);
				if (!rebuildLandHash) continue;
				for (const collision of obj.landCollisions ?? []) {
					const b = collision.b;
					if (!b) continue;
					const minX = Math.floor((obj.position.x + b[0] - b[3] / 2) / cellSize);
					const maxX = Math.floor((obj.position.x + b[0] + b[3] / 2) / cellSize);
					const minZ = Math.floor((obj.position.z + b[2] - b[4] / 2) / cellSize);
					const maxZ = Math.floor((obj.position.z + b[2] + b[4] / 2) / cellSize);
					for (let x = minX; x <= maxX; x++) {
						for (let z = minZ; z <= maxZ; z++) {
							const landKey = Manager.Collisions.spatialHashKey(x, z);
							let lands = landHash.get(landKey);
							if (lands === undefined) {
								lands = [];
								landHash.set(landKey, lands);
							}
							lands.push({ object: obj, collision });
						}
					}
				}
			}
		};
		this.updatePortions(this, function (x: number, y: number, z: number, i: number, j: number, k: number) {
			const mapPortion = this.getMapPortion(i, j, k);
			if (mapPortion) {
				add(mapPortion.objectsList);
			}
			const datas = Game.current.getPortionData(this.id, new Portion(x, y, z));
			add(datas.min);
			add(datas.mout);
		});
		this.landObjectsSpatialHashDirty = false;
	}

	updateObjectsViewFrustum() {
		const camera = this.camera.getThreeCamera();
		camera.updateMatrixWorld();
		this._objectsViewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		this._objectsViewFrustum.setFromProjectionMatrix(this._objectsViewMatrix);
	}

	isInObjectsView(position: THREE.Vector3): boolean {
		this._objectsViewSphere.center.copy(position);
		this._objectsViewSphere.radius = Scene.Map.OBJECTS_UPDATE_VIEW_MARGIN;
		return this._objectsViewFrustum.intersectsSphere(this._objectsViewSphere);
	}

	/**
	 *  Get a map portion at local postions.
	 *  @param {number} x - The local x portion
	 *  @param {number} y - The local y portion
	 *  @param {number} z - The local z portion
	 *  @returns {MapPortion}
	 */
	getMapPortion(x: number, y: number, z: number): MapPortion {
		return this.getBrutMapPortion(this.getPortionIndex(x, y, z));
	}

	/**
	 *  Get a map portion at local portion.
	 *  @param {Portion} portion - The local portion
	 *  @returns {MapPortion}
	 */
	getMapPortionFromPortion(portion: Portion): MapPortion {
		return this.getMapPortion(portion.x, portion.y, portion.z);
	}

	/**
	 *  Get a map portion at json position.
	 *  @param {Position} position - The position
	 *  @returns {MapPortion}
	 */
	getMapPortionByPosition(position: Position): MapPortion {
		return this.getMapPortionFromPortion(this.getLocalPortion(position.getGlobalPortion()));
	}

	/**
	 *  Get map portion according to portion index.
	 *  @param {number} index - The portion index
	 *  @returns {MapPortion}
	 */
	getBrutMapPortion(index: number): MapPortion {
		return this.mapPortions[index];
	}

	/**
	 *  Get portion index according to local positions of portion.
	 *  @param {number} x - The local x position of portion
	 *  @param {number} y - The local y position of portion
	 *  @param {number} z - The local z position of portion
	 *  @returns {number}
	 */
	getPortionIndex(x: number, y: number, z: number): number {
		const size = this.getMapPortionSize();
		const limit = Data.Systems.PORTIONS_RAY;
		return (x + limit) * size * size + (y + limit) * size + (z + limit);
	}

	/**
	 *  Get portion index according to local portion.
	 *  @param {Portion} portion - The local portion
	 *  @returns {number}
	 */
	getPortionIndexFromPortion(portion: Portion): number {
		return this.getPortionIndex(portion.x, portion.y, portion.z);
	}

	/**
	 *  Set a local portion with a global portion.
	 *  @param {Portion} portion - The global portion
	 *  @returns {Portion}
	 */
	getLocalPortion(portion: Portion): Portion {
		return new Portion(
			portion.x - this.currentPortion.x,
			portion.y - this.currentPortion.y,
			portion.z - this.currentPortion.z,
		);
	}

	/**
	 *  Get the map portions size.
	 *  @returns {number}
	 */
	getMapPortionSize(): number {
		return Data.Systems.PORTIONS_RAY * 2 + 1;
	}

	/**
	 *  Get the map portion total size.
	 *  @returns {number}
	 */
	getMapPortionTotalSize(): number {
		const size = this.getMapPortionSize();
		return size * size * size;
	}

	/**
	 *  Check if a local portion if in the limit
	 *  @param {Portion} portion - The local portion
	 *  @returns {boolean}
	 */
	isInPortion(portion: Portion): boolean {
		const limit = Data.Systems.PORTIONS_RAY;
		return (
			portion.x >= -limit &&
			portion.x <= limit &&
			portion.y >= -limit &&
			portion.y <= limit &&
			portion.z >= -limit &&
			portion.z <= limit
		);
	}

	/**
	 *  Check if a position is in the map.
	 *  @param {Position} position - The json position
	 *  @returns {boolean}
	 */
	isInMap(position: Position): boolean {
		return (
			position.x >= 0 &&
			position.x < this.mapProperties.length &&
			position.z >= 0 &&
			position.z < this.mapProperties.width
		);
	}

	/**
	 *  Get the hero position according to battle map.
	 *  @returns {THREE.Vector3}
	 */
	getHeroPosition(): THREE.Vector3 {
		return this.isBattleMap ? Game.current.heroBattle.position : Game.current.hero.position;
	}

	/**
	 *  Update the background color.
	 */
	updateBackgroundColor() {
		this.mapProperties.updateBackgroundColor();
		Manager.GL.updateBackgroundColor(this.mapProperties.backgroundColor);
	}

	/**
	 *  Load collision for special elements.
	 *  @param {number[]} list - The IDs list
	 *  @param {PICTURE_KIND} kind - The picture kind
	 *  @param {SpecialElement[]} specials - The specials list
	 */
	loadSpecialsCollision(list: number[], kind: PICTURE_KIND, specials: Model.SpecialElement[]) {
		let special: Model.SpecialElement, picture: Model.Picture;
		for (let i = 0, l = list.length; i < l; i++) {
			const id = list[i];
			special = specials[id];
			if (special) {
				let pictureID = undefined;
				switch (kind) {
					case PICTURE_KIND.AUTOTILES:
						pictureID = Game.current.textures.autotiles[id];
						break;
					case PICTURE_KIND.MOUNTAINS:
						pictureID = Game.current.textures.mountains[id];
						break;
					case PICTURE_KIND.WALLS:
						pictureID = Game.current.textures.walls[id];
						break;
					case PICTURE_KIND.OBJECTS_3D:
						pictureID = Game.current.textures.objects3D[id];
						break;
				}
				if (pictureID === undefined) {
					pictureID = special.pictureID;
				}
				picture = Data.Pictures.get(kind, pictureID);
				if (picture) {
					picture.readCollisions();
				}
			}
		}
	}

	/**
	 *  Update portions according to a callback.
	 */
	updatePortions(base: object, callback: Function) {
		this.forEachPortionInRay(this.currentPortion, (i, j, k, x, y, z) => {
			callback.call(base, x, y, z, i, j, k);
		});
	}

	updateLayerOffsets() {
		const layerDepthOffset = this.camera.getLayerDepthOffset();
		if (layerDepthOffset === this.previousLayerDepthOffset) {
			return;
		}
		this.previousLayerDepthOffset = layerDepthOffset;
		for (const mapPortion of this.mapPortions) {
			mapPortion?.updateLayerOffsets();
		}
		this.floorsChunks.setLayerDepth(layerDepthOffset);
	}

	/**
	 *  Get a random particle weather position according to options.
	 *  @param {number} portionsRay
	 *  @param {boolean} [offset=true]
	 *  @returns {number}
	 */
	getWeatherPosition(portionsRay: number, offset: boolean = true): number {
		const area = (Constants.PORTION_SIZE * Constants.PORTION_SIZE) / Constants.BASIC_SQUARE_SIZE;
		return Math.random() * (area * (portionsRay * 2 + 1)) - area * (portionsRay + (offset ? 0.5 : 0));
	}

	/**
	 *  Get the center of the weather particles: at the camera height and in front of it, so that the box fills the view.
	 *  @param {number} portionsRay - The weather portions ray
	 *  @returns {THREE.Vector3}
	 */
	getWeatherCenter(portionsRay: number): THREE.Vector3 {
		const camera = this.camera.getThreeCamera();
		const area = (Constants.PORTION_SIZE * Constants.PORTION_SIZE) / Constants.BASIC_SQUARE_SIZE;
		const direction = camera.getWorldDirection(new THREE.Vector3());
		direction.y = 0;
		return direction
			.normalize()
			.multiplyScalar(area * (portionsRay + 0.5))
			.add(camera.position);
	}

	/**
	 *  Create the weather mesh system.
	 */
	createWeather(current: boolean = true) {
		let options: Record<string, any>,
			points: THREE.Points,
			velocities: number[],
			rotationsAngle: number[],
			rotationsPoints: THREE.Vector3[];
		if (current) {
			options = Game.current.currentWeatherOptions;
		} else {
			options = Game.current.previousWeatherOptions;
		}
		if (options === null || options.isNone) {
			return;
		}
		// Create the weather variables
		const vertices = [];
		velocities = [];
		rotationsAngle = [];
		rotationsPoints = [];
		Interpreter.evaluate(
			'Scene.Map.current.add' +
				(current ? '' : 'Previous') +
				'WeatherYRotation=function(){return ' +
				options.yRotationAddition +
				';}',
			{ addReturn: false },
		);
		Interpreter.evaluate(
			'Scene.Map.current.add' +
				(current ? '' : 'Previous') +
				'WeatherVelocityn=function(){return ' +
				options.velocityAddition +
				';}',
			{ addReturn: false },
		);
		let initialVelocity = Interpreter.evaluate(options.initialVelocity) as number;
		initialVelocity /= Constants.BASIC_SQUARE_SIZE;
		const initialYRotation = Interpreter.evaluate(options.initialYRotation) as number;
		const portionsRay = options.portionsRay;
		const particlesNumber = options.finalParticlesNumber;
		const center = this.getWeatherCenter(portionsRay);
		for (let i = 0; i < particlesNumber; i++) {
			const x = this.getWeatherPosition(portionsRay);
			const y = this.getWeatherPosition(portionsRay, false);
			const z = this.getWeatherPosition(portionsRay);
			vertices.push(x, y, z);
			velocities.push(initialVelocity);
			rotationsAngle.push(initialYRotation);
			rotationsPoints.push(center.clone());
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		const material = new THREE.PointsMaterial({
			color: options.isColor ? options.color.getHex() : 0xffffff,
			size: options.size / Constants.BASIC_SQUARE_SIZE,
			transparent: true,
			depthTest: options.depthTest,
			depthWrite: options.depthWrite,
		});
		if (!options.isColor) {
			const texture = new THREE.TextureLoader().load(
				Data.Pictures.get(PICTURE_KIND.PARTICLES, options.imageID).getPath(),
			);
			texture.magFilter = THREE.NearestFilter;
			texture.minFilter = THREE.NearestFilter;
			material.map = texture;
		}
		points = new THREE.Points(geometry, material);
		points.position.copy(center);
		points.renderOrder = 100;
		this.scene.add(points);
		if (current) {
			this.weatherPoints = points;
			this.weatherVelocities = velocities;
			this.weatherRotationsAngle = rotationsAngle;
			this.weatherRotationsPoint = rotationsPoints;
		} else {
			this.previousWeatherPoints = points;
			this.previousWeatherVelocities = velocities;
			this.previousWeatherRotationsAngle = rotationsAngle;
			this.previousWeatherRotationsPoint = rotationsPoints;
		}
	}

	/**
	 *  Function to overwrite with interpreter to add rotation to particles.
	 */
	addPreviousWeatherYRotation() {
		return 0;
	}

	/**
	 *  Function to overwrite with interpreter to add velocity to particles.
	 */
	addPreviousWeatherVelocity() {
		return 0;
	}

	/**
	 *  Function to overwrite with interpreter to add rotation to particles.
	 */
	addWeatherYRotation() {
		return 0;
	}

	/**
	 *  Function to overwrite with interpreter to add velocity to particles.
	 */
	addWeatherVelocity() {
		return 0;
	}

	switchPreviousWeather() {
		Game.current.previousWeatherOptions = Game.current.currentWeatherOptions;
		this.previousWeatherPoints = this.weatherPoints;
		this.previousWeatherVelocities = this.weatherVelocities;
		this.previousWeatherRotationsAngle = this.weatherRotationsAngle;
		this.previousWeatherRotationsPoint = this.weatherRotationsPoint;
		this.addPreviousWeatherVelocity = this.addWeatherVelocity;
		this.addPreviousWeatherYRotation = this.addWeatherYRotation;
	}

	/**
	 *  Update the weather particles moves.
	 */
	updateWeather(current: boolean = true) {
		let options: Record<string, any>,
			points: THREE.Points,
			velocities: number[],
			rotationsAngle: number[],
			rotationsPoints: THREE.Vector3[];
		if (current) {
			options = Game.current.currentWeatherOptions;
			points = this.weatherPoints;
			velocities = this.weatherVelocities;
			rotationsAngle = this.weatherRotationsAngle;
			rotationsPoints = this.weatherRotationsPoint;
		} else {
			options = Game.current.previousWeatherOptions;
			points = this.previousWeatherPoints;
			velocities = this.previousWeatherVelocities;
			rotationsAngle = this.previousWeatherRotationsAngle;
			rotationsPoints = this.previousWeatherRotationsPoint;
		}
		if (options === null || options.isNone || !points) {
			return;
		}
		let initialVelocity = Interpreter.evaluate(options.initialVelocity) as number;
		initialVelocity /= Constants.BASIC_SQUARE_SIZE;
		const initialYRotation = Interpreter.evaluate(options.initialYRotation) as number;
		const portionsRay = options.portionsRay;
		const positionAttribute = points.geometry.getAttribute('position');
		const yAxis = new THREE.Vector3(0, 1, 0);
		const particlesNumber = Math.round(options.particlesNumber);
		const frames = Manager.Stack.elapsedFrames;
		const center = this.getWeatherCenter(portionsRay);
		points.geometry.drawRange.count = particlesNumber;
		let y: number, v: THREE.Vector3;
		for (let i = 0; i < particlesNumber; i++) {
			y = positionAttribute.getY(i);
			if (
				y <
				(<THREE.PointsMaterial>points.material).size -
					((Constants.PORTION_SIZE * Constants.PORTION_SIZE) / Constants.BASIC_SQUARE_SIZE) * portionsRay
			) {
				y +=
					((Constants.PORTION_SIZE * Constants.PORTION_SIZE) / Constants.BASIC_SQUARE_SIZE) *
					(portionsRay + 1);
				velocities[i] = initialVelocity;
				rotationsAngle[i] = initialYRotation;
				rotationsPoints[i] = center.clone();
				positionAttribute.setX(i, this.getWeatherPosition(portionsRay));
				positionAttribute.setZ(i, this.getWeatherPosition(portionsRay));
			}
			v = new THREE.Vector3(positionAttribute.getX(i), y, positionAttribute.getZ(i));
			rotationsAngle[i] +=
				(((current ? this.addWeatherYRotation() : this.addPreviousWeatherYRotation()) * Math.PI) / 180) *
				frames;
			v.applyAxisAngle(yAxis, rotationsAngle[i] * frames);
			positionAttribute.setX(i, v.x);
			positionAttribute.setZ(i, v.z);
			velocities[i] +=
				((current ? this.addWeatherVelocity() : this.addPreviousWeatherVelocity()) /
					Constants.BASIC_SQUARE_SIZE) *
				frames;
			positionAttribute.setY(i, v.y + velocities[i] * frames);
		}
		positionAttribute.needsUpdate = true;
		points.position.copy(center);
	}

	/**
	 *  Update and move the camera position for hiding stuff.
	 *  @param {THREE.Vector3[]} targets Positions on the hero to keep visible
	 */
	updateCameraHiding(targets: THREE.Vector3[]) {
		const verticalAngle = (this.camera.verticalAngle * Math.PI) / 180.0;
		const horizontalAngle = (this.camera.horizontalAngle * Math.PI) / 180.0;
		const horizontalDistance = this.camera.distance * Math.sin(verticalAngle);
		const origin = this.camera.targetPosition.clone();
		origin.x -= horizontalDistance * Math.cos(horizontalAngle);
		origin.y += this.camera.distance * Math.cos(verticalAngle);
		origin.z -= horizontalDistance * Math.sin(horizontalAngle);
		const cameraDirection = this.camera.targetPosition.clone().sub(origin).normalize();
		const margin = 1 / Data.Systems.SQUARE_SIZE;
		const minimumDistance = this.camera.isPerspective
			? this.camera.perspectiveCamera.near
			: this.camera.orthographicCamera.near;
		const rayBounds = new THREE.Box3().setFromPoints([origin, this.camera.targetPosition, ...targets]);
		const candidates: THREE.Object3D[] = [];
		const clearanceCandidates: THREE.Object3D[] = [];
		const meshSphere = new THREE.Sphere();
		const onlyWalls = Data.Systems.moveCameraOnlyWalls;
		this.scene.traverse((object) => {
			if (
				!(object instanceof THREE.Mesh) ||
				(!object.layers.isEnabled(1) && !object.userData.cameraVisualOccluder)
			) {
				return;
			}
			if (object.matrixAutoUpdate || object.parent !== this.scene) {
				object.updateWorldMatrix(true, false);
			}
			const geometry = object.geometry;
			if (!geometry.boundingSphere) {
				geometry.computeBoundingSphere();
			}
			if (geometry.boundingSphere) {
				meshSphere.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld);
				if (meshSphere.intersectsBox(rayBounds)) {
					if (object.userData.staticCameraBlocker) {
						if (!geometry.boundsTree) {
							geometry.boundsTree = new MeshBVH(geometry, { indirect: true });
						}
						object.raycast = acceleratedRaycast;
					}
					if (object.layers.isEnabled(1) && (!onlyWalls || object.userData.cameraWall)) {
						candidates.push(object);
					}
					clearanceCandidates.push(object);
				}
			}
		});
		let hidingDistance = -1;
		const raycaster = Manager.GL.raycaster;
		const previousFirstHitOnly = raycaster.firstHitOnly;
		raycaster.firstHitOnly = true;
		for (const target of targets) {
			const direction = target.clone().sub(origin);
			const rayLength = direction.length();
			Manager.GL.raycaster.set(origin, direction.normalize());
			Manager.GL.raycaster.layers.set(1);
			Manager.GL.raycaster.far = rayLength;
			const intersects = Manager.GL.raycaster.intersectObjects(candidates, false);
			if (intersects.length === 0) {
				continue;
			}
			Manager.GL.raycaster.set(target, direction.negate());
			const reverseIntersects = Manager.GL.raycaster.intersectObjects(candidates, false);
			const point = reverseIntersects.length > 0 ? reverseIntersects[0].point : intersects[0].point;
			let distance = Math.max(
				minimumDistance,
				this.camera.targetPosition.clone().sub(point).dot(cameraDirection) - margin,
			);
			Manager.GL.raycaster.set(
				this.camera.targetPosition,
				origin.clone().sub(this.camera.targetPosition).normalize(),
			);
			Manager.GL.raycaster.far = this.camera.distance;
			Manager.GL.raycaster.layers.enable(0);
			const cameraPathIntersects = Manager.GL.raycaster.intersectObjects(clearanceCandidates, false);
			Manager.GL.raycaster.layers.set(1);
			if (cameraPathIntersects.length > 0) {
				distance = Math.min(distance, Math.max(minimumDistance, cameraPathIntersects[0].distance - margin));
			}
			if (hidingDistance === -1 || distance < hidingDistance) {
				hidingDistance = distance;
			}
		}
		raycaster.firstHitOnly = previousFirstHitOnly;
		this.camera.hidingDistance = hidingDistance;
	}

	/**
	 *  Update the scene.
	 */
	update() {
		// Flush BB flash meshes from the previous frame before starting collision checks
		Manager.Collisions.flushBBFlash();

		// Mouse down repeat
		if (!this.loading) {
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					5,
					Utils.arrayToMap([
						Model.DynamicValue.createNumber(Inputs.mouseX),
						Model.DynamicValue.createNumber(Inputs.mouseY),
						Model.DynamicValue.createSwitch(Inputs.mouseLeftPressed),
						Model.DynamicValue.createSwitch(true),
					]),
					true,
					false,
				);
			}
		}

		// Update autotiles animated
		if (Scene.Map.autotileFrame.update()) {
			Scene.Map.autotilesOffset.setY(
				(Scene.Map.autotileFrame.value * Autotiles.COUNT_LIST * 2 * Data.Systems.SQUARE_SIZE) /
					Constants.MAX_PICTURE_SIZE,
			);
		}

		// Update scene game (interpreters)
		Manager.Profiler.begin('events');
		this.mapProperties.startupObject.update();
		super.update();
		Manager.Profiler.end('events');
		Manager.Profiler.count('interpreters', this.reactionInterpreters.length);

		// If map changed or a new scene was pushed during interpreter update, stop processing
		if (Scene.Map.current !== this || Manager.Stack.top !== this) {
			return;
		}

		// Update camera
		this.camera.forceNoHide = true;
		this.camera.update();
		this.updateLights();
		if (this.mapProperties.skyboxMesh) {
			Manager.GL.updateSkyTint(this.mapProperties.skyboxMesh.material);
		}
		if (this.mapProperties.backgroundColor) {
			Manager.GL.updateBackgroundColor(this.mapProperties.backgroundColor);
		}
		this.updateLayerOffsets();

		// Update skybox
		if (this.mapProperties.skyboxGeometry !== null && this.previousCameraPosition) {
			const posDif = this.camera.getThreeCamera().position.clone().sub(this.previousCameraPosition);
			this.mapProperties.skyboxGeometry.translate(posDif.x, posDif.y, posDif.z);
			this.previousCameraPosition = this.camera.getThreeCamera().position.clone();
		}

		// Getting the Y angle of the camera
		const vector = this._cameraDirection;
		this.camera.getThreeCamera().getWorldDirection(vector);
		const angle = Math.atan2(vector.x, vector.z) + Math.PI;

		// Send team updated event if the team changed
		if (!this.isBattleMap && Game.current !== null && Game.current.checkTeamUpdated()) {
			Manager.Events.sendEvent(null, 0, 0, true, 9, new globalThis.Map(), true, false);
		}

		// Refresh caterpillar followers if requested
		if (Scene.Map.caterpillarNeedsRefresh && !this.isBattleMap && Game.current !== null) {
			Scene.Map.caterpillarNeedsRefresh = false;
			this.refreshCaterpillarFollowers().catch(console.error);
		}

		// Update the objects
		Manager.Profiler.begin('objects');
		if (Game.current !== null) {
			this.updateObjectsViewFrustum();
			this.updateObjectsSpatialHash();
			Game.current.hero.update(angle);
			// Update caterpillar followers
			if (!this.isBattleMap && Game.current.caterpillarFollowers.length > 0) {
				this.updateHeroTrail();
				const offset = (Data.Systems.caterpillarOffset.getValue() as number) / Data.Systems.SQUARE_SIZE;
				let cumulativeDist = 0;
				let prevWidth = Game.current.hero.contentWidth;
				for (let i = 0, l = Game.current.caterpillarFollowers.length; i < l; i++) {
					const follower = Game.current.caterpillarFollowers[i];
					cumulativeDist += offset + prevWidth / 2 + follower.contentWidth / 2;
					prevWidth = follower.contentWidth;
					const targetDist = this.heroTrailTotalDist - cumulativeDist;
					let { pos: targetPos, orientation: targetOri } = this.getTrailAtDist(targetDist);
					if (this.heroJumpFollowerStartPositions !== null && this.heroJumpStartPosition !== null) {
						const startPos = this.heroJumpFollowerStartPositions[i] ?? follower.position;
						const startOffset = startPos.clone().sub(this.heroJumpStartPosition);
						targetPos = Game.current.hero.position
							.clone()
							.addScaledVector(startOffset, 1 - this.heroJumpProgress);
						targetOri = Game.current.hero.orientationEye;
					}
					const prevPos = follower.previousPosition ? follower.previousPosition.clone() : targetPos.clone();
					follower.moving = prevPos.distanceTo(targetPos) > 0.001;
					if (follower.moving) {
						follower.orientationEye = targetOri;
						follower.updateOrientation();
					}
					follower.position = targetPos.clone();
					follower.update(angle);
					if (follower.mesh) {
						follower.mesh.renderOrder = 1 - (i + 1) * 0.001;
					}
				}
			}
		}
		this.updatePortions(this, function (x: number, y: number, z: number, i: number, j: number, k: number) {
			const objects = Game.current.getPortionData(this.id, new Portion(x, y, z));
			let movedObjects = objects.min;
			let p: number, l: number;
			for (p = 0, l = movedObjects.length; p < l; p++) {
				movedObjects[p].update(angle);
			}
			movedObjects = objects.mout;
			for (p = 0, l = movedObjects.length; p < l; p++) {
				movedObjects[p].update(angle);
			}

			// Update face sprites
			const mapPortion = this.getMapPortion(i, j, k);
			if (mapPortion) {
				mapPortion.updateFaceSprites(angle);
			}
		});

		Manager.Profiler.end('objects');

		// Update camera hiding
		if (Game.current !== null && Data.Systems.moveCameraOnBlockView.getValue()) {
			this.cameraHidingActive = true;
			Manager.Profiler.begin('camHiding');
			this.camera.forceNoHide = false;
			const previousHidingDistance = this.camera.hidingDistance;
			this.camera.hidingDistance = -1;
			const hero = this.camera.target;
			const upperCenter = hero.position.clone();
			upperCenter.y += hero.height * 0.9;
			this.updateCameraHiding([upperCenter]);
			if (this.camera.isHiding() !== (previousHidingDistance !== -1)) {
				this.cameraHidingDelayTime += Manager.Stack.elapsedTime;
				if (this.cameraHidingDelayTime < Camera.HIDING_DELAY) {
					this.camera.hidingDistance = previousHidingDistance;
				} else {
					this.cameraHidingDelayTime = 0;
				}
			} else {
				this.cameraHidingDelayTime = 0;
			}
			if (this.camera.isHiding()) {
				if (previousHidingDistance === -1) {
					this.camera.hidingCurrent = this.camera.hidingDistance;
					this.camera.hidingStart = this.camera.hidingDistance;
					this.camera.hidingEnd = this.camera.hidingDistance;
				}
			} else if (previousHidingDistance !== -1) {
				// Match the immediate camera move when an obstruction appears.
				this.camera.hidingCurrent = this.camera.distance;
				this.camera.hidingStart = this.camera.distance;
				this.camera.hidingEnd = this.camera.distance;
				this.camera.hidingTime = Camera.HIDDING_MOVE_TIME;
			}
			this.camera.updateTimer();
			if (this.camera.isHiding()) {
				// Never leave the camera beyond the nearest obstruction while moving toward it.
				this.camera.hidingCurrent = Math.min(this.camera.hidingCurrent, this.camera.hidingDistance);
				this.camera.update();
			}
			let opacity = 1;
			if (this.camera.isHiding()) {
				if (this.camera.hidingDistance < 2) {
					if (this.camera.hidingDistance < 1) {
						opacity = 0;
					} else {
						opacity = 0.5;
					}
				}
			}
			if (Game.current && Game.current.hero.mesh) {
				Game.current.hero.mesh.material.opacity = opacity;
				for (const follower of Game.current.caterpillarFollowers) {
					if (follower.mesh) {
						follower.mesh.material.opacity = opacity;
					}
				}
			}
			Manager.Profiler.end('camHiding');
		} else if (this.cameraHidingActive) {
			this.cameraHidingActive = false;
			this.camera.resetHiding();
			if (Game.current && Game.current.hero.mesh) {
				Game.current.hero.mesh.material.opacity = 1;
				for (const follower of Game.current.caterpillarFollowers) {
					if (follower.mesh) {
						follower.mesh.material.opacity = 1;
					}
				}
			}
		}

		this.updateWeather(false);
		this.updateWeather();

		// Update portion
		if (!this.loading && Scene.Map.current.updateCurrentPortion()) {
			this.loadPortions(true).catch(console.error);
			this.loading = true;
		}
	}

	/**
	 *  Handle scene key pressed.
	 *  @param {number} key - The key ID
	 */
	onKeyPressed(key: string) {
		if (!this.loading) {
			// Send keyPressEvent to all the objects
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					3,
					Utils.arrayToMap([
						Model.DynamicValue.createMessage(key),
						Model.DynamicValue.createSwitch(false),
						Model.DynamicValue.create(DYNAMIC_VALUE_KIND.ANYTHING),
					]),
					true,
					false,
				);
			}
			super.onKeyPressed(key);
		}
	}

	/**
	 *  Handle scene key released.
	 *  @param {number} key - The key ID
	 */
	onKeyReleased(key: string) {
		if (!this.loading) {
			// Send keyReleaseEvent to all the objects
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					4,
					Utils.arrayToMap([Model.DynamicValue.createMessage(key)]),
					true,
					false,
				);
			}
			super.onKeyReleased(key);
		}
	}

	/**
	 *  Handle scene pressed repeat key.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedRepeat(key: string): boolean {
		if (!this.loading) {
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					3,
					Utils.arrayToMap([
						Model.DynamicValue.createMessage(key),
						Model.DynamicValue.createSwitch(true),
						Model.DynamicValue.createSwitch(true),
					]),
					true,
					false,
				);
			}
			return super.onKeyPressedRepeat(key);
		}
		return true;
	}

	/**
	 *  Handle scene pressed and repeat key.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedAndRepeat(key: string): boolean {
		if (!this.loading) {
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					3,
					Utils.arrayToMap([
						Model.DynamicValue.createMessage(key),
						Model.DynamicValue.createSwitch(true),
						Model.DynamicValue.createSwitch(false),
					]),
					true,
					false,
				);
			}
			super.onKeyPressedAndRepeat(key);
		}
		return true;
	}

	/**
	 *  Mouse down handle for the scene.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseDown(x: number, y: number) {
		if (!this.loading) {
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					5,
					Utils.arrayToMap([
						Model.DynamicValue.createNumber(x),
						Model.DynamicValue.createNumber(y),
						Model.DynamicValue.createSwitch(Inputs.mouseLeftPressed),
						Model.DynamicValue.createSwitch(false),
					]),
					true,
					false,
				);
			}
			super.onMouseDown(x, y);
		}
	}

	/**
	 *  Mouse move handle for the scene.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseMove(x: number, y: number) {
		if (!this.loading) {
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					7,
					Utils.arrayToMap([Model.DynamicValue.createNumber(x), Model.DynamicValue.createNumber(y)]),
					true,
					false,
				);
			}
			super.onMouseMove(x, y);
		}
	}

	/**
	 *  Mouse up handle for the scene.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseUp(x: number, y: number) {
		if (!this.loading) {
			if (!ReactionInterpreter.blockingHero && !this.isBattleMap) {
				Manager.Events.sendEvent(
					null,
					2,
					0,
					true,
					6,
					Utils.arrayToMap([
						Model.DynamicValue.createNumber(x),
						Model.DynamicValue.createNumber(y),
						Model.DynamicValue.createSwitch(Inputs.mouseLeftPressed),
					]),
					true,
					false,
				);
			}
			super.onMouseUp(x, y);
		}
	}

	/**
	 *  Restrict shadow-casting object lights to the closest ones fitting in the
	 *  GPU texture units budget.
	 */
	limitObjectLightShadows() {
		const shadowBudget = Math.max(0, Manager.GL.renderer.capabilities.maxTextures - 8);
		const targetPosition = this.camera.targetPosition;
		const lightPosition = new THREE.Vector3();
		const objectLights: { light: THREE.Light; distance: number }[] = [];
		let otherShadows = 0;
		this.scene.traverse((object) => {
			if (!(object instanceof THREE.Light)) {
				return;
			}
			if (!object.userData.isObjectLight) {
				if (object.castShadow) {
					otherShadows++;
				}
				return;
			}
			if (!object.userData.castShadow) {
				object.castShadow = false;
				return;
			}
			objectLights.push({
				light: object,
				distance:
					object instanceof THREE.DirectionalLight
						? -1
						: object.getWorldPosition(lightPosition).distanceToSquared(targetPosition) *
							(object.castShadow ? Scene.Map.LIGHT_SHADOW_STICKINESS : 1),
			});
		});
		objectLights.sort((a, b) => a.distance - b.distance || a.light.id - b.light.id);
		let allowed = this.mapProperties.objectLightsShadows ? Math.max(0, shadowBudget - otherShadows) : 0;
		allowed = Math.min(
			allowed,
			Manager.ShadowTint.advanced
				? Math.max(0, Manager.ShadowTint.MAX_LIGHTS - otherShadows)
				: Scene.Map.MAX_OBJECT_LIGHT_SHADOWS,
		);
		for (let i = 0; i < objectLights.length; i++) {
			objectLights[i].light.castShadow = i < allowed;
		}
		this.limitLightShadowRange(objectLights, lightPosition);
	}

	/**
	 *  Limit the shadows of point and spot lights to the distance where the light is bright enough to see
	 *  (see LIGHT_SHADOW_MIN_BRIGHTNESS), or to their range if smaller. Lights without a range get a shadow camera
	 *  that ends there, so farther objects are not drawn into their shadow map. A light whose reach does not touch
	 *  the camera view does not redraw its shadow map.
	 *  @param {{ light: THREE.Light }[]} objectLights - The object lights
	 *  @param {THREE.Vector3} position - A scratch vector
	 */
	private limitLightShadowRange(objectLights: { light: THREE.Light }[], position: THREE.Vector3) {
		const camera = this.camera.getThreeCamera();
		camera.updateMatrixWorld();
		this._lightCullMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		this._lightCullFrustum.setFromProjectionMatrix(this._lightCullMatrix);
		const frame = ++this.lightShadowFrame;
		const visible: (THREE.PointLight | THREE.SpotLight)[] = [];
		let passes = 0;
		for (const { light } of objectLights) {
			if (!(light instanceof THREE.PointLight || light instanceof THREE.SpotLight)) {
				continue;
			}
			let inView = true;
			if (light.castShadow) {
				const strength = Math.max(light.color.r, light.color.g, light.color.b) * light.intensity;
				let range =
					light.decay > 0
						? Math.pow(strength / (Math.PI * Scene.Map.LIGHT_SHADOW_MIN_BRIGHTNESS), 1 / light.decay)
						: Infinity;
				range = Math.min(range, Scene.Map.LIGHT_SHADOW_MAX_RANGE);
				if (light.distance > 0) {
					range = Math.min(range, light.distance);
				} else {
					// three.js uses light.distance as the far plane when it is not 0, so only change it otherwise
					const shadowCamera = light.shadow.camera;
					const far = Math.max(range, shadowCamera.near + 1);
					if (shadowCamera.far !== far) {
						shadowCamera.far = far;
						shadowCamera.updateProjectionMatrix();
					}
				}
				this._lightCullSphere.set(light.getWorldPosition(position), range + 1);
				inView = this._lightCullFrustum.intersectsSphere(this._lightCullSphere);
			}
			light.shadow.autoUpdate = inView;
			if (light.castShadow && inView) {
				visible.push(light);
				passes += light instanceof THREE.PointLight ? 6 : 1;
			} else {
				light.userData.shadowFrame = -1;
			}
		}
		if (passes <= Scene.Map.LIGHT_SHADOW_PASSES_PER_FRAME) {
			for (const light of visible) {
				light.userData.shadowFrame = frame;
			}
			return;
		}
		visible.sort((a, b) => (a.userData.shadowFrame ?? -1) - (b.userData.shadowFrame ?? -1) || a.id - b.id);
		let budget = Scene.Map.LIGHT_SHADOW_PASSES_PER_FRAME;
		for (const light of visible) {
			const cost = light instanceof THREE.PointLight ? 6 : 1;
			light.shadow.autoUpdate = false;
			if (light.userData.shadowFrame === -1 || light.userData.shadowFrame === undefined || cost <= budget) {
				light.shadow.needsUpdate = true;
				light.userData.shadowFrame = frame;
				budget -= cost;
			}
		}
	}

	/**
	 *  Draw the 3D scene.
	 */
	draw3D() {
		this.floorsChunks.update();
		Manager.Profiler.begin('lights');
		this.limitObjectLightShadows();
		Manager.Profiler.end('lights');
		Manager.Profiler.begin('shadowTint');
		Manager.ShadowTint.applyQuality(this.sunLight);
		Manager.ShadowTint.render(Manager.GL.renderer, this.scene, Manager.GL.SHADOW_ALPHA_THRESHOLD);
		Manager.Profiler.end('shadowTint');
		Manager.Profiler.begin('render');
		Manager.GL.renderer.clear();
		Manager.GL.renderer.render(this.scene, this.camera.getThreeCamera());
		Manager.Profiler.end('render');
		if (!this.isBattleMap && Data.Systems.silhouetteOnBlockView.getValue()) {
			Manager.Profiler.begin('silhouette');
			Manager.Silhouette.render(this);
			Manager.Profiler.end('silhouette');
		}
	}

	/**
	 *  Close the map.
	 */
	close(preserveReactions = false) {
		if (!preserveReactions) {
			this.reactionInterpreters = [];
			this.reactionInterpretersEffects = [];
			this.parallelCommands = [];
		}
		if (Game.current !== null && !this.isBattleMap) {
			Game.current.caterpillarFollowers = [];
		}
		this.heroTrail = [];
		this.heroTrailTotalDist = 0;
		this.heroTrailLastPos = null;

		const l = Math.ceil(this.mapProperties.length / Constants.PORTION_SIZE);
		const w = Math.ceil(this.mapProperties.width / Constants.PORTION_SIZE);
		const d = Math.ceil(this.mapProperties.depth / Constants.PORTION_SIZE);
		const h = Math.ceil(this.mapProperties.height / Constants.PORTION_SIZE);
		let i: number, j: number, k: number, portion: Record<string, any>, x: number;
		for (i = 0; i < l; i++) {
			for (j = -d; j < h; j++) {
				for (k = 0; k < w; k++) {
					portion = Game.current.getPortionPosData(this.id, i, j, k);
					for (x = portion.min.length - 1; x >= 0; x--) {
						if (
							!portion.min[x].currentState ||
							(!portion.min[x].currentStateInstance.keepPosition && !portion.min[x].isPersistent)
						) {
							portion.min.splice(x, 1);
						} else {
							portion.min[x].removeFromScene();
						}
					}
					for (x = portion.mout.length - 1; x >= 0; x--) {
						if (
							!portion.mout[x].currentState ||
							(!portion.mout[x].currentStateInstance.keepPosition && !portion.mout[x].isPersistent)
						) {
							portion.mout.splice(x, 1);
						} else {
							portion.mout[x].removeFromScene();
						}
					}
					for (x = portion.m.length - 1; x >= 0; x--) {
						if (
							!portion.m[x].currentState ||
							(!portion.m[x].currentStateInstance.keepPosition && !portion.m[x].isPersistent)
						) {
							portion.m.splice(x, 1);
						} else {
							portion.m[x].removeFromScene();
						}
					}
					portion.r = [];
				}
			}
		}

		// Clear scene
		const sceneObjects: THREE.Object3D[] = [];
		this.scene.traverse((obj) => sceneObjects.push(obj));
		for (const obj of sceneObjects) {
			if (obj instanceof THREE.Mesh) {
				obj?.geometry?.dispose();
			}
		}
		for (i = this.scene.children.length - 1; i >= 0; i--) {
			this.scene.remove(this.scene.children[i]);
		}
		Manager.GL.renderer.renderLists.dispose();

		// Clear reusable collision probes without leaving zero-scale state behind.
		Manager.Collisions.resetBBBoxes();
	}

	/**
	 *  Rebuild caterpillar followers, preserving positions of existing slots.
	 *  Old followers stay visible until all new ones are ready (no blank frame).
	 */
	private async refreshCaterpillarFollowers() {
		const oldFollowers = Game.current.caterpillarFollowers.slice();
		const restoreStates = oldFollowers.map((f) => ({
			pos: f.position.clone(),
			prevPos: f.previousPosition ? f.previousPosition.clone() : f.position.clone(),
			orientationEye: f.orientationEye,
		}));
		const newFollowers = await this.buildCaterpillarFollowers(false, restoreStates);
		for (const f of oldFollowers) {
			f.removeFromScene();
		}
		Game.current.caterpillarFollowers = newFollowers;
	}

	private async initCaterpillarFollowers(resetTrail: boolean = true) {
		if (Game.current === null) {
			return;
		}
		Game.current.caterpillarFollowers = await this.buildCaterpillarFollowers(resetTrail);
	}

	private async buildCaterpillarFollowers(
		resetTrail: boolean = true,
		restoreStates?: Array<{ pos: THREE.Vector3; prevPos: THREE.Vector3; orientationEye: ORIENTATION }>,
	): Promise<MapObject[]> {
		if (Game.current === null) {
			return [];
		}

		const maxMembers = Data.Systems.caterpillarMaxPartyMembers.getValue() as number;
		if (maxMembers <= 0) {
			if (resetTrail) {
				this.heroTrail = [];
				this.heroTrailTotalDist = 0;
				this.heroTrailLastPos = null;
			}
			return [];
		}

		let ox = 0,
			oz = 0;
		switch (Game.current.hero.orientationEye) {
			case ORIENTATION.SOUTH:
				oz = -1;
				break;
			case ORIENTATION.NORTH:
				oz = 1;
				break;
			case ORIENTATION.EAST:
				ox = -1;
				break;
			case ORIENTATION.WEST:
				ox = 1;
				break;
		}

		const spawnStep = (Data.Systems.caterpillarOffset.getValue() as number) / Data.Systems.SQUARE_SIZE + 1;
		if (resetTrail) {
			const heroPos = Game.current.hero.position;
			const heroOri = Game.current.hero.orientationEye;
			const steps = maxMembers + 1;
			this.heroTrail = [];
			const stackPos = new THREE.Vector3(heroPos.x + ox * 0.25, heroPos.y, heroPos.z + oz * 0.25);
			for (let k = 0; k <= steps; k++) {
				this.heroTrail.push({
					pos: stackPos.clone(),
					dist: k * spawnStep,
					orientation: heroOri,
				});
			}
			this.heroTrailTotalDist = steps * spawnStep;
			this.heroTrailLastPos = heroPos.clone();
		}

		const firstIndex = Data.Systems.caterpillarFirstIndex.getValue() as number;
		let bx = 0,
			bz = 0;
		switch (Game.current.hero.orientationEye) {
			case ORIENTATION.SOUTH:
				bz = -1;
				break;
			case ORIENTATION.NORTH:
				bz = 1;
				break;
			case ORIENTATION.EAST:
				bx = -1;
				break;
			case ORIENTATION.WEST:
				bx = 1;
				break;
		}
		const newFollowers: MapObject[] = [];
		for (let i = 0; i < maxMembers; i++) {
			const memberIndex = firstIndex + i;
			if (memberIndex >= Game.current.teamHeroes.length) {
				break;
			}
			let initPos: THREE.Vector3;
			let initOri: ORIENTATION;
			if (restoreStates && i < restoreStates.length) {
				initPos = restoreStates[i].pos.clone();
				initOri = restoreStates[i].orientationEye;
			} else if (restoreStates) {
				const refPos =
					i > 0 && i - 1 < restoreStates.length ? restoreStates[i - 1].pos : Game.current.hero.position;
				initPos = new THREE.Vector3(refPos.x + bx * spawnStep, refPos.y, refPos.z + bz * spawnStep);
				initOri = Game.current.hero.orientationEye;
			} else {
				initPos = new THREE.Vector3(
					Game.current.hero.position.x + ox * 0.25,
					Game.current.hero.position.y,
					Game.current.hero.position.z + oz * 0.25,
				);
				initOri = Game.current.hero.orientationEye;
			}
			const follower = new MapObject(Data.Systems.modelHero.system, initPos, true);
			follower.isCaterpillarFollower = true;
			follower.initializeProperties();
			const player = Game.current.teamHeroes[memberIndex];
			if (player.kind === CHARACTER_KIND.HERO) {
				const heroData = Data.Heroes.get(player.id);
				if (heroData && heroData.idCharacter !== -1) {
					for (let j = 0; j < follower.statesInstance.length; j++) {
						follower.statesInstance[j].graphicID = heroData.idCharacter;
					}
				}
			}
			const changeStatePromise = follower.changeState();
			follower.orientationEye = initOri;
			follower.updateOrientation();
			follower.updateUVs();
			await changeStatePromise;
			follower.orientationEye = initOri;
			follower.updateOrientation();
			follower.updateUVs();
			follower.previousPosition =
				restoreStates && i < restoreStates.length ? restoreStates[i].prevPos.clone() : initPos.clone();
			newFollowers.push(follower);
		}
		if (restoreStates && newFollowers.length > restoreStates.length) {
			this.extendHeroTrail(newFollowers, restoreStates.length, bx, bz);
		}
		return newFollowers;
	}

	/**
	 *  Place newly added followers behind the existing ones and extend the
	 *  trail so that they stay at their spawn position.
	 */
	private extendHeroTrail(followers: MapObject[], firstNewIndex: number, bx: number, bz: number) {
		const hero = Game.current.hero;
		if (firstNewIndex === 0 || this.heroTrail.length === 0 || this.heroTrailLastPos === null) {
			this.heroTrail = [
				{ pos: hero.position.clone(), dist: this.heroTrailTotalDist, orientation: hero.orientationEye },
			];
			this.heroTrailLastPos = hero.position.clone();
		}
		const offset = (Data.Systems.caterpillarOffset.getValue() as number) / Data.Systems.SQUARE_SIZE;
		let cumulativeDist = 0;
		let prevWidth = hero.contentWidth;
		let prevPos = hero.position;
		for (let i = 0; i < followers.length; i++) {
			const follower = followers[i];
			const gap = offset + prevWidth / 2 + follower.contentWidth / 2;
			cumulativeDist += gap;
			prevWidth = follower.contentWidth;
			if (i >= firstNewIndex) {
				const targetDist = this.heroTrailTotalDist - cumulativeDist;
				let pos: THREE.Vector3;
				if (targetDist >= this.heroTrail[0].dist) {
					pos = this.getTrailAtDist(targetDist).pos;
				} else {
					pos = new THREE.Vector3(prevPos.x + bx * gap, prevPos.y, prevPos.z + bz * gap);
					this.heroTrail.unshift({ pos: pos.clone(), dist: targetDist, orientation: hero.orientationEye });
				}
				follower.position = pos;
				follower.previousPosition = pos.clone();
			}
			prevPos = follower.position;
		}
	}

	/**
	 *  Sample the hero's current position into the trail.
	 */
	private updateHeroTrail() {
		const heroPos = Game.current.hero.position;
		if (this.heroTrailLastPos === null) {
			this.heroTrailLastPos = heroPos.clone();
			this.heroTrail = [{ pos: heroPos.clone(), dist: 0, orientation: Game.current.hero.orientationEye }];
			this.heroTrailTotalDist = 0;
			return;
		}
		const delta = heroPos.distanceTo(this.heroTrailLastPos);
		if (delta > 0) {
			this.heroTrailTotalDist += delta;
			this.heroTrail.push({
				pos: heroPos.clone(),
				dist: this.heroTrailTotalDist,
				orientation: Game.current.hero.orientationEye,
			});
			this.heroTrailLastPos = heroPos.clone();
		}
		const offset = (Data.Systems.caterpillarOffset.getValue() as number) / Data.Systems.SQUARE_SIZE;
		let maxNeeded = 1;
		let prevWidth = Game.current.hero.contentWidth;
		for (const follower of Game.current.caterpillarFollowers) {
			maxNeeded += offset + prevWidth / 2 + follower.contentWidth / 2;
			prevWidth = follower.contentWidth;
		}
		while (this.heroTrail.length > 1 && this.heroTrailTotalDist - this.heroTrail[0].dist > maxNeeded) {
			this.heroTrail.shift();
		}
	}

	/** Give followers the hero's jump arc, with their starting offset fading by landing. */
	beginHeroJump() {
		this.heroJumpStartPosition = Game.current.hero.position.clone();
		this.heroJumpFollowerStartPositions = Game.current.caterpillarFollowers.map((follower) =>
			follower.position.clone(),
		);
		this.heroJumpProgress = 0;
	}

	updateHeroJump(currentTime: number, finalTime: number) {
		if (this.heroJumpFollowerStartPositions !== null) {
			this.heroJumpProgress = finalTime > 0 ? Math.min(1, currentTime / finalTime) : 1;
		}
	}

	finishHeroJump() {
		if (this.heroJumpFollowerStartPositions === null) {
			return;
		}
		const hero = Game.current.hero;
		this.heroTrail = [{ pos: hero.position.clone(), dist: 0, orientation: hero.orientationEye }];
		this.heroTrailTotalDist = 0;
		this.heroTrailLastPos = hero.position.clone();
		this.heroJumpFollowerStartPositions = null;
		this.heroJumpStartPosition = null;
		this.heroJumpProgress = 0;
	}

	/**
	 *  Get an interpolated position and orientation at a given trail distance.
	 */
	private getTrailAtDist(targetDist: number): { pos: THREE.Vector3; orientation: ORIENTATION } {
		if (this.heroTrail.length === 0) {
			return { pos: Game.current.hero.position.clone(), orientation: Game.current.hero.orientationEye };
		}
		if (targetDist <= this.heroTrail[0].dist) {
			return { pos: this.heroTrail[0].pos.clone(), orientation: this.heroTrail[0].orientation };
		}
		for (let i = 1; i < this.heroTrail.length; i++) {
			if (this.heroTrail[i].dist >= targetDist) {
				const t =
					(targetDist - this.heroTrail[i - 1].dist) / (this.heroTrail[i].dist - this.heroTrail[i - 1].dist);
				return {
					pos: this.heroTrail[i - 1].pos.clone().lerp(this.heroTrail[i].pos, t),
					orientation: this.heroTrail[i].orientation,
				};
			}
		}
		const last = this.heroTrail[this.heroTrail.length - 1];
		return { pos: last.pos.clone(), orientation: last.orientation };
	}
}

export { Map };
