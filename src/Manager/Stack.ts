/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { CHARACTER_KIND, Constants, GROUP_KIND, Inputs, Paths, Platform, ScreenResolution, Utils } from '../Common';
import { Game, MapObject, Picture2D, Player } from '../Core';
import { Common, Data, Graphic, Manager, Model, Scene } from '../index';

/** @class
 *  The game stack that is organizing the game scenes.
 *  @static
 */
class Stack {
	public static top: Scene.Base = null;
	public static subTop: Scene.Base = null;
	public static bot: Scene.Base = null;
	public static content: Scene.Base[] = [];
	public static requestPaintHUD: boolean = false;
	public static sceneLoading: Scene.Loading;
	public static loadingDelay = 0;
	public static elapsedTime = 0;
	public static averageElapsedTime = 0;
	public static lastUpdateTime = performance.now();
	public static displayedPictures: [number, Picture2D][] = [];
	public static shakeOffsetX: number = 0;
	public static isInMainMenu: boolean = false;
	/** Duration in milliseconds of one frame for content designed per frame at 60 FPS (animations, battle camera, ...). */
	public static readonly FRAME_DURATION = 1000 / 60;

	/**
	 *  The elapsed time of the current update, in frames of 60 FPS.
	 */
	static get elapsedFrames(): number {
		return this.elapsedTime / this.FRAME_DURATION;
	}

	constructor() {
		throw new Error('This is a static class');
	}

	/**
	 *  Push a new scene in the stack.
	 *  @param {Scene.Base} scene - The scene to push
	 */
	static push(scene: Scene.Base) {
		this.content.push(scene);
		this.top = scene;
		this.subTop = this.at(this.content.length - 2);
		this.bot = this.at(0);
		this.requestPaintHUD = true;
	}

	/**
	 *  Pop (remove) the last scene in the stack.
	 *  @returns {Scene.Base} The last scene that is removed
	 */
	static pop(): Scene.Base {
		const scene = this.content.pop();
		this.top = this.at(this.content.length - 1);
		this.subTop = this.at(this.content.length - 2);
		this.bot = this.at(0);
		scene.close();
		this.requestPaintHUD = true;
		return scene;
	}

	/**
	 *  Pop (remove) all the scene in the stack.
	 *  @returns Scene.Base
	 */
	static popAll(): Scene.Base {
		let scene: Scene.Base;
		for (let i = this.content.length - 1; i >= 0; i--) {
			scene = this.content.pop();
			scene.close();
		}
		this.top = null;
		this.subTop = null;
		this.bot = null;
		this.requestPaintHUD = true;
		return scene;
	}

	/**
	 *  Replace the last scene in the stack by a new scene.
	 *  @param {SceneGame} scene - The scene to replace
	 *  @returns {SceneGame} The last scene that is replaced
	 */
	static replace(scene: Scene.Base): Scene.Base {
		const pop = this.pop();
		this.push(scene);
		return pop;
	}

	/**
	 *  Get the scene at a specific index in the stack. 0 is the bottom of the
	 *  stack.
	 *  @param {number} i - Index in the stack
	 *  @returns {SceneGame} The scene in the index of the stack
	 */
	static at(i: number): Scene.Base {
		return Utils.valueOrDefault(this.content[i], null);
	}

	/**
	 *  Check if the stack is empty.
	 *  @returns {boolean}
	 */
	static isEmpty(): boolean {
		return this.top === null;
	}

	/**
	 *  Check if top content is loading.
	 *  @returns {boolean}
	 */
	static isLoading(): boolean {
		return this.isEmpty() || this.top.loading;
	}

	/**
	 *  Push the title screen when empty.
	 *  @param {boolean} startAtLoop - Skip the title video introduction.
	 *  @returns {Scene.TitleScreen}
	 */
	static pushTitleScreen(startAtLoop: boolean = false): Scene.TitleScreen {
		const scene = new Scene.TitleScreen(startAtLoop);
		this.push(scene);
		return scene;
	}

	/**
	 *  Push the game over.
	 *  @returns {Scene.GameOver}
	 */
	static pushGameOver(): Scene.GameOver {
		const scene = new Scene.GameOver();
		this.push(scene);
		return scene;
	}

	/**
	 *  Push a battle scene for testing troop.
	 */
	static async pushBattleTest() {
		const json = (await Common.Platform.parseFileJSON(Paths.FILE_TEST)) as any;
		const troopID = json.troopID;
		const battleMap = Data.BattleSystems.getBattleMap(json.battleTroopTestBattleMapID);
		const heroes = Utils.readJSONList(json.battleTroopTestHeroes, Model.HeroTroopBattleTest);
		Game.current = new Game();
		Game.current.initializeDefault();
		Game.current.heroBattle = new MapObject(Game.current.hero.system, battleMap.position.toVector3(), true);
		let player: Player;
		Game.current.teamHeroes = [];
		for (const hero of heroes) {
			player = Game.current.instanciateTeam(GROUP_KIND.TEAM, CHARACTER_KIND.HERO, hero.heroID, hero.level, 1);
			hero.equip(player);
		}
		const scene = new Scene.Battle(troopID, true, true, battleMap, 0, 0, null, null);
		this.push(scene);
	}

	static async pushShowTextPreview() {
		this.push(new Scene.ShowTextPreview());
	}

	/**
	 *  Clear the HUD canvas.
	 */
	static clearHUD() {
		Platform.ctx.clearRect(0, 0, ScreenResolution.CANVAS_WIDTH, ScreenResolution.CANVAS_HEIGHT);
		Platform.ctx.lineWidth = 1;
		Platform.ctx.imageSmoothingEnabled = false;
		Platform.ctxBelow.clearRect(0, 0, ScreenResolution.CANVAS_WIDTH, ScreenResolution.CANVAS_HEIGHT);
		Platform.ctxBelow.lineWidth = 1;
		Platform.ctxBelow.imageSmoothingEnabled = false;
	}

	/**
	 *  Translate all the current scenes.
	 */
	static translateAll() {
		for (const scene of this.content) {
			scene.translate();
		}
	}

	/**
	 *  Update the stack.
	 */
	static update() {
		// Update game timer if there's a current game
		if (Game.current !== null) {
			Game.current.update();
		}

		// Update songs manager
		Manager.Songs.update();

		// Repeat keypress as long as not blocking
		let continuePressed: boolean;
		for (const keyPressed of Inputs.keysPressed) {
			continuePressed = this.onKeyPressedRepeat(keyPressed);
			if (!continuePressed) {
				break;
			}
		}
		this.top.update();
		Inputs.wheelDeltaY = 0;
	}

	/**
	 *  First key press handle for the current stack.
	 *  @param {number} key - The key ID pressed
	 */
	static onKeyPressed(key: string) {
		if (!this.isEmpty()) {
			this.top.onKeyPressed(key);
		}
	}

	/**
	 *  First key release handle for the current stack.
	 *  @param {number} key - The key ID released
	 */
	static onKeyReleased(key: string) {
		if (!this.isEmpty()) {
			this.top.onKeyReleased(key);
		}
	}

	/**
	 *  Key pressed repeat handle for the current stack.
	 *  @param {number} key - The key ID pressed
	 *  @returns {boolean} false if the other keys are blocked after it
	 */
	static onKeyPressedRepeat(key: string): boolean {
		return this.isEmpty() ? true : this.top.onKeyPressedRepeat(key);
	}

	/**
	 *  Key pressed repeat handle for the current stack, but with
	 *  a small wait after the first pressure (generally used for menus).
	 *  @param {number} key - The key ID pressed
	 *  @returns {boolean} false if the other keys are blocked after it
	 */
	static onKeyPressedAndRepeat(key: string): boolean {
		return this.isEmpty() ? true : this.top.onKeyPressedAndRepeat(key);
	}

	/**
	 *  Mouse down handle for the current stack.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	static onMouseDown(x: number, y: number) {
		if (!this.isEmpty()) {
			this.top.onMouseDown(x, y);
		}
	}

	/**
	 *  Mouse move handle for the current stack.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	static onMouseMove(x: number, y: number) {
		if (!this.isEmpty()) {
			this.top.onMouseMove(x, y);
		}
	}

	/**
	 *  Mouse up handle for the current stack.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	static onMouseUp(x: number, y: number) {
		if (!this.isEmpty()) {
			this.top.onMouseUp(x, y);
		}
	}

	/**
	 *  Draw the 3D for the current stack.
	 */
	static draw3D() {
		if (!this.isEmpty()) {
			if (this.isLoading() && this.top.clearOnLoad) {
				if (this.subTop !== null) {
					this.subTop.draw3D();
				} else {
					Manager.GL.renderer.setClearColor(0x000000, 1);
					Manager.GL.renderer.clear();
				}
			} else {
				this.top.draw3D();
			}
		}
	}

	/**
	 *  Draw HUD for the current stack.
	 */
	static drawHUD() {
		if (this.requestPaintHUD) {
			if (this.isLoading() && this.sceneLoading) {
				this.loadingDelay += this.elapsedTime;
				if (this.loadingDelay >= Scene.Loading.MIN_DELAY) {
					this.requestPaintHUD = false;
					this.clearHUD();
					this.sceneLoading.drawHUD();
				}
			} else {
				this.requestPaintHUD = false;
				this.loadingDelay = 0;
				this.clearHUD();
				if (!this.isEmpty()) {
					const videoIndex = Manager.Videos.index;
					let i = 0;
					const l = this.displayedPictures.length;
					for (; i < l && this.displayedPictures[i][0] < videoIndex; i++) {
						this.drawDisplayedPicture(this.displayedPictures[i][1], Platform.ctxBelow);
					}
					for (; i < l && this.displayedPictures[i][0] < 0; i++) {
						this.drawDisplayedPicture(this.displayedPictures[i][1], Platform.ctx);
					}
					this.top.drawHUD();
					for (; i < l; i++) {
						this.drawDisplayedPicture(this.displayedPictures[i][1], Platform.ctx);
					}
				}
			}
			if (Game.current !== null) {
				Game.current.drawHUD();
			}
		}
	}

	private static drawDisplayedPicture(picture: Picture2D, ctx: CanvasRenderingContext2D) {
		const textPicture = picture as Picture2D & { textMessage?: Graphic.Message; textWidth?: number };
		const textMessage = textPicture.textMessage;
		if (!textMessage) {
			ctx.save();
			ctx.translate(this.shakeOffsetX, 0);
			picture.draw({ ctx });
			ctx.restore();
			return;
		}
		const previousCtx = Platform.ctx;
		Platform.ctx = ctx;
		ctx.save();
		ctx.globalAlpha = Math.max(0, Math.min(1, picture.opacity));
		ctx.translate(
			picture.x + this.shakeOffsetX,
			picture.y + (textMessage.heights[0] / 2 - ScreenResolution.getScreenY(Constants.HUGE_SPACE)) * picture.zoom,
		);
		ctx.rotate((picture.angle * Math.PI) / 180);
		ctx.scale(picture.zoom, picture.zoom);
		if (picture.centered) {
			ctx.translate(-textMessage.totalWidths[0] / 2, -textMessage.heights[0]);
		}
		textMessage.draw(
			0,
			0,
			ScreenResolution.getScreenX(textPicture.textWidth ?? 1280),
			ScreenResolution.CANVAS_HEIGHT,
		);
		ctx.restore();
		Platform.ctx = previousCtx;
	}
}

export { Stack };
