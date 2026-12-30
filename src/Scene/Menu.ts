/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { ALIGN, Inputs, ScreenResolution } from '../Common';
import { ChoicesOptions, Rectangle, WindowBox, WindowChoices } from '../Core';
import { Data, Graphic, Manager, Model, Scene } from '../index';
import { MenuBase } from './MenuBase';

interface StructPositionChoice {
	index: number;
	offset: number;
}

/**
 * The class who handle the scene menu in game.
 *
 * @class Menu
 * @extends {MenuBase}
 */
class Menu extends MenuBase {
	public selectedOrder: number;
	public isOrdering: boolean = false;
	public windowChoicesCommands: WindowChoices;
	public windowChoicesTeam: WindowChoices;
	public windowTimeCurrencies: WindowBox;

	constructor() {
		super();
		Manager.Stack.isInMainMenu = true;
		// Initializing order index
		this.selectedOrder = -1;
		// Play a sound when opening the menu
		Data.Systems.soundCursor.playSound();
	}

	/**
	 * @inheritdoc
	 *
	 * @memberof Menu
	 */
	create() {
		super.create();
		this.createAllWindows();
	}

	/**
	 * Create all the windows in the scene.
	 *
	 * @memberof Menu
	 */
	createAllWindows() {
		this.createCommandWindow();
		this.createTeamOrderWindow();
		this.createWindowTimeCurrencies();
	}

	/**
	 * Create the commands window
	 *
	 * @memberof Menu
	 */
	createCommandWindow() {
		const graphics: Graphic.Text[] = [];
		const actions: Function[] = [];
		let command: Model.MainMenuCommand;
		for (let i = 0, l = Data.Systems.mainMenuCommands.length; i < l; i++) {
			command = Data.Systems.mainMenuCommands[i];
			graphics[i] = new Graphic.Text(command.name(), { align: ALIGN.CENTER });
			graphics[i].ellipsis = true;
			actions[i] = command.getCallback(this);
		}
		const rect = new Rectangle(40, 30, 300, WindowBox.MEDIUM_SLOT_HEIGHT);
		const options: ChoicesOptions = {
			nbItemsMax: Math.min(8, graphics.length),
			listCallbacks: actions,
			padding: [0, 0, 0, 0],
		};
		this.windowChoicesCommands = new WindowChoices(rect.x, rect.y, rect.width, rect.height, graphics, options);
	}

	/**
	 * Create the team order window.
	 *
	 * @memberof Menu
	 */
	createTeamOrderWindow() {
		const rect = new Rectangle(380, 30, 860, 143);
		const options: ChoicesOptions = {
			nbItemsMax: 4,
			padding: WindowBox.VERY_SMALL_PADDING_BOX,
			space: 23,
			currentSelectedIndex: -1,
		};
		this.windowChoicesTeam = new WindowChoices(
			rect.x,
			rect.y,
			rect.width,
			rect.height,
			this.partyGraphics(),
			options,
		);
	}

	/**
	 * Create the time and currencies window.
	 *
	 * @memberof Menu
	 */
	createWindowTimeCurrencies() {
		const rect = new Rectangle(40, 0, 300, 0);
		this.windowTimeCurrencies = new WindowBox(rect.x, rect.y, rect.width, rect.height, {
			content: new Graphic.TimeCurrencies(),
			padding: [WindowBox.MEDIUM_PADDING_BOX[0], WindowBox.HUGE_PADDING_BOX[1], WindowBox.MEDIUM_PADDING_BOX[2], WindowBox.HUGE_PADDING_BOX[3]],
		});
		const h =
			(<Graphic.TimeCurrencies>this.windowTimeCurrencies.content).height +
			WindowBox.HUGE_PADDING_BOX[1] +
			WindowBox.HUGE_PADDING_BOX[3];
		this.windowTimeCurrencies.setY(ScreenResolution.SCREEN_Y - 30 - h);
		this.windowTimeCurrencies.setH(h);
	}

	/**
	 *  Update the scene.
	 *
	 * @memberof Menu
	 */
	update() {
		super.update();
		if (this.windowChoicesTeam.currentSelectedIndex === -1) {
			this.windowChoicesCommands.update();
		} else {
			this.windowChoicesTeam.update();
		}
		this.windowTimeCurrencies.content.update();
		let graphic: Graphic.Player;
		for (let i = 0, l = this.windowChoicesTeam.listWindows.length; i < l; i++) {
			graphic = <Graphic.Player>this.windowChoicesTeam.listWindows[i].content;
			graphic.updateBattler();
			graphic.updateStatus();
			graphic.update();
		}
	}

	/**
	 * function called when quitting the menu.
	 *
	 * @memberof Menu
	 */
	onQuitMenu() {
		Data.Systems.soundCancel.playSound();
		Manager.Stack.pop();
		Manager.Events.sendEvent(null, 0, 0, true, 8, new Map(), true, false);
	}

	/**
	 * function called when quitting the team order selection.
	 *
	 * @memberof Menu
	 */
	onTeamUnselect() {
		Data.Systems.soundCancel.playSound();
		this.unfocusTeam();
	}

	/**
	 * Move the cursor to the team window.
	 *
	 * @param {boolean} ordering - Indicate if selecting heroes to swap them
	 * @memberof Menu
	 */
	focusTeam(ordering: boolean) {
		this.isOrdering = ordering;
		this.windowChoicesTeam.select(this.windowChoicesTeam.getFirstVisibleIndex());
		if (!ordering) {
			this.setCommandSelected(false);
		}
	}

	/**
	 * Move the cursor back to the commands window.
	 *
	 * @memberof Menu
	 */
	unfocusTeam() {
		if (this.selectedOrder !== -1) {
			this.windowChoicesTeam.listWindows[this.selectedOrder].selected = false;
			this.selectedOrder = -1;
		}
		this.isOrdering = false;
		this.windowChoicesTeam.unselect();
		this.setCommandSelected(true);
	}

	/**
	 * Keep the first hero selected for a swap highlighted.
	 *
	 * @memberof Menu
	 */
	keepOrderSelected() {
		if (this.selectedOrder !== -1) {
			this.windowChoicesTeam.listWindows[this.selectedOrder].selected = true;
		}
	}

	/**
	 * Show or hide the current command selection.
	 *
	 * @param {boolean} selected
	 * @memberof Menu
	 */
	setCommandSelected(selected: boolean) {
		const index = this.windowChoicesCommands.currentSelectedIndex;
		if (index !== -1) {
			this.windowChoicesCommands.listWindows[index].selected = selected;
			Manager.Stack.requestPaintHUD = true;
		}
	}

	/**
	 * Switch the cursor between the commands and the team windows.
	 *
	 * @memberof Menu
	 */
	switchFocus() {
		if (this.windowChoicesTeam.currentSelectedIndex === -1) {
			if (this.party().length === 0) {
				return;
			}
			this.focusTeam(false);
		} else {
			this.unfocusTeam();
		}
		Data.Systems.soundCursor.playSound();
	}

	/**
	 * Get the switch arrow rectangle (in game units).
	 *
	 * @returns {Rectangle}
	 * @memberof Menu
	 */
	getSwitchArrowRect(): Rectangle {
		const ws = Data.Systems.getCurrentWindowSkin();
		const w = ws.arrowUpDown.height / 2;
		const h = ws.arrowUpDown.width;
		const left = this.windowChoicesCommands.oX + this.windowChoicesCommands.oW;
		const right = this.windowChoicesTeam.oX;
		return new Rectangle(
			(left + right - w) / 2,
			this.windowChoicesTeam.oY + (this.windowChoicesTeam.oH - h) / 2,
			w,
			h,
		);
	}

	/**
	 * Check if a screen position is on the switch arrow.
	 *
	 * @param {number} x - The x mouse position on screen
	 * @param {number} y - The y mouse position on screen
	 * @returns {boolean}
	 * @memberof Menu
	 */
	isInsideSwitchArrow(x: number, y: number): boolean {
		const rect = this.getSwitchArrowRect();
		const left = this.windowChoicesCommands.oX + this.windowChoicesCommands.oW;
		return new Rectangle(
			ScreenResolution.getScreenX(left),
			ScreenResolution.getScreenY(rect.y - 10),
			ScreenResolution.getScreenX(this.windowChoicesTeam.oX - left),
			ScreenResolution.getScreenY(rect.height + 20),
		).isInside(x, y);
	}

	/**
	 * swap two hero index in the active team.
	 *
	 * @param {number} id1
	 * @param {number} id2
	 * @memberof Menu
	 */
	swapHeroOrder(id1: number, id2: number) {
		const hero1 = this.party()[id1];
		const hero2 = this.party()[id2];
		this.party()[id1] = hero2;
		this.party()[id2] = hero1;
		Scene.Map.caterpillarNeedsRefresh = true;
	}

	/**
	 * function executed when you choose the order command.
	 *
	 * @memberof Menu
	 */
	onTeamSelect() {
		Data.Systems.soundConfirmation.playSound();
		const winTeam = this.windowChoicesTeam;
		const currentSelectedHero = winTeam.currentSelectedIndex;

		// If selecting the first hero to interchange
		if (this.selectedOrder === -1) {
			this.selectedOrder = currentSelectedHero;
		} else {
			this.swapHeroOrder(this.selectedOrder, currentSelectedHero);

			const graphic1 = winTeam.getContent(this.selectedOrder);
			const graphic2 = winTeam.getContent(currentSelectedHero);

			winTeam.setContent(this.selectedOrder, graphic2);
			winTeam.setContent(currentSelectedHero, graphic1);

			// Change background color
			winTeam.listWindows[this.selectedOrder].selected = false;
			this.selectedOrder = -1;
			winTeam.select(currentSelectedHero);
		}
	}

	/**
	 *  A scene action.
	 */
	action(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		if (this.windowChoicesTeam.currentSelectedIndex === -1) {
			if (isKey) {
				this.windowChoicesCommands.onKeyPressed(options.key, this);
			} else {
				this.windowChoicesCommands.onMouseUp(options.x, options.y, this);
			}
			// Quit the menu if cancelling + in window command
			if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
				this.onQuitMenu();
			}
		} else {
			// If in team window
			if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
				this.onTeamUnselect();
			} else if (Scene.MenuBase.checkActionMenu(isKey, options)) {
				if (this.isOrdering) {
					this.onTeamSelect();
				} else {
					Data.Systems.soundImpossible.playSound();
				}
			}
		}
	}

	/**
	 *  @inheritdoc
	 *
	 *  @param {number} key - The key ID
	 */
	onKeyPressed(key: string) {
		super.onKeyPressed(key);
		this.action(true, { key: key });
	}

	/**
	 *  @inheritdoc
	 *
	 *  @param {number} key - The key ID
	 */
	onKeyReleased(key: string) {
		super.onKeyReleased(key);
	}

	/**
	 *  @inheritdoc
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedRepeat(key: string): boolean {
		return super.onKeyPressedAndRepeat(key);
	}

	/**
	 *  @inheritdoc
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedAndRepeat(key: string): boolean {
		super.onKeyPressedAndRepeat(key);
		if (this.windowChoicesTeam.currentSelectedIndex === -1) {
			if (Data.Keyboards.isKeyEqual(key, Data.Keyboards.menuControls.Right)) {
				this.switchFocus();
				return true;
			}
			return this.windowChoicesCommands.onKeyPressedAndRepeat(key);
		} else {
			if (Data.Keyboards.isKeyEqual(key, Data.Keyboards.menuControls.Left)) {
				this.switchFocus();
				return true;
			}
			const res = this.windowChoicesTeam.onKeyPressedAndRepeat(key);
			this.keepOrderSelected();
			return res;
		}
	}

	/**
	 *  @inheritdoc
	 */
	onMouseMove(x: number, y: number) {
		super.onMouseMove(x, y);
		if (this.windowChoicesTeam.currentSelectedIndex === -1) {
			if (this.party().length > 0 && this.windowChoicesTeam.isInside(x, y)) {
				this.focusTeam(false);
				return this.windowChoicesTeam.onMouseMove(x, y);
			}
			return this.windowChoicesCommands.onMouseMove(x, y);
		} else {
			if (!this.isOrdering && this.windowChoicesCommands.isInside(x, y)) {
				this.unfocusTeam();
				return this.windowChoicesCommands.onMouseMove(x, y);
			}
			this.windowChoicesTeam.onMouseMove(x, y);
			this.keepOrderSelected();
		}
	}

	/**
	 *  @inheritdoc
	 */
	onMouseUp(x: number, y: number) {
		super.onMouseUp(x, y);
		if (Inputs.mouseLeftPressed && this.party().length > 0 && this.isInsideSwitchArrow(x, y)) {
			this.switchFocus();
			return;
		}
		this.action(false, { x: x, y: y });
	}

	/**
	 * @inheritdoc
	 *
	 * @memberof Menu
	 */
	drawHUD() {
		// Draw the local map behind
		Scene.Map.current.drawHUD();

		// Draw the windows
		this.windowChoicesCommands.draw();
		this.windowChoicesTeam.draw();
		if (this.party().length > 0) {
			const ws = Data.Systems.getCurrentWindowSkin();
			const rect = this.getSwitchArrowRect();
			if (this.windowChoicesTeam.currentSelectedIndex === -1) {
				ws.drawArrowRight(rect.x, rect.y);
			} else {
				ws.drawArrowLeft(rect.x, rect.y);
			}
		}

		// Draw play time and currencies
		this.windowTimeCurrencies.draw();

		// Draw interpreters
		super.drawHUD();
	}

	/**
	 * @inheritdoc
	 *
	 * @memberof Menu
	 */
	close() {
		Manager.Stack.isInMainMenu = false;
	}
}

export { Menu };
export type { StructPositionChoice };
