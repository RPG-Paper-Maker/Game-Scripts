/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { ALIGN, AVAILABLE_KIND, Constants, ORIENTATION_WINDOW, ScreenResolution, TARGET_KIND } from '../Common';
import { Game, Item, Rectangle, WindowBox, WindowChoices } from '../Core';
import { Data, Graphic, Manager, Scene } from '../index';
import { Base } from './Base';
import { StructPositionChoice } from './Menu';

/** @class
 *  A scene in the menu for describing inventory.
 *  @extends Scene.Base
 */
class MenuInventory extends Base {
	public windowTop: WindowBox;
	public windowChoicesTabs: WindowChoices;
	public windowChoicesList: WindowChoices;
	public windowBoxInformation: WindowBox;
	public windowEmpty: WindowBox;
	public windowBoxUseItem: WindowBox;
	public positionChoice: StructPositionChoice[];
	public substep: number;
	public title: string;

	constructor(title: string) {
		super(false);

		this.title = title;
		Scene.Map.current.user = null;
		Scene.Map.current.targets = [];

		// Initializing the top menu for item kinds
		let l = Data.Systems.inventoryFilters.length;
		const menuKind: Graphic.Text[] = [];
		let i: number;
		for (i = 0, l = Data.Systems.inventoryFilters.length; i < l; i++) {
			menuKind[i] = new Graphic.Text(Data.Systems.inventoryFilters[i].name(), { align: ALIGN.CENTER });
		}

		// Per-tab widths adapted to each filter name text, capped at 100px with ellipsis
		const MAX_TAB_WIDTH = 300;
		const choiceWidths = menuKind.map((text) => {
			text.ellipsis = true;
			return Math.min(MAX_TAB_WIDTH, Math.max(100, ScreenResolution.getScreenXReverse(text.textWidth) + 36));
		});

		// All the windows
		this.windowTop = new WindowBox(40, 30, 400, 45, {
			content: new Graphic.Text(this.title, { align: ALIGN.CENTER }),
		});
		this.windowChoicesTabs = new WindowChoices(
			10,
			90,
			ScreenResolution.SCREEN_X - 20,
			WindowBox.SMALL_SLOT_HEIGHT,
			menuKind,
			{
				orientation: ORIENTATION_WINDOW.HORIZONTAL,
				choiceWidths: choiceWidths,
			},
		);
		this.createWindowChoicesList();
		this.createWindowBoxInformation();
		this.windowEmpty = new WindowBox(20, 150, ScreenResolution.SCREEN_X - 40, WindowBox.SMALL_SLOT_HEIGHT, {
			content: new Graphic.Text('Empty', { align: ALIGN.CENTER }),
			padding: WindowBox.SMALL_SLOT_PADDING,
		});
		this.createWindowBoxUseItem();
		l = menuKind.length;
		this.positionChoice = new Array(l);
		for (i = 0; i < l; i++) {
			this.positionChoice[i] = {
				index: 0,
				offset: 0,
			};
		}

		// Update for changing tab
		this.substep = 0;
		this.updateForTab();
		this.synchronize();
	}

	/**
	 *  Create the choice list.
	 */
	createWindowChoicesList() {
		const rect = new Rectangle(
			Constants.HUGE_SPACE,
			Constants.HUGE_SPACE + (WindowBox.SMALL_SLOT_HEIGHT + Constants.LARGE_SPACE) * 2,
			WindowBox.LARGE_SLOT_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const options = {
			nbItemsMax: Scene.Menu.SLOTS_TO_DISPLAY,
		};
		this.windowChoicesList = new WindowChoices(rect.x, rect.y, rect.width, rect.height, [], options);
	}

	/**
	 *  Create the information window.
	 */
	createWindowBoxInformation() {
		const width =
			ScreenResolution.SCREEN_X - Constants.HUGE_SPACE * 2 - WindowBox.LARGE_SLOT_WIDTH - Constants.LARGE_SPACE;
		const height = 323;
		const rect = new Rectangle(
			ScreenResolution.SCREEN_X - Constants.HUGE_SPACE - width,
			Constants.HUGE_SPACE + (WindowBox.SMALL_SLOT_HEIGHT + Constants.LARGE_SPACE) * 2,
			width,
			height,
		);
		const options = {
			padding: WindowBox.HUGE_PADDING_BOX,
			scrollable: true,
		};
		this.windowBoxInformation = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Create the user item window.
	 */
	createWindowBoxUseItem() {
		const width = this.windowBoxInformation.oW;
		const height = 210;
		const rect = new Rectangle(
			ScreenResolution.SCREEN_X - Constants.HUGE_SPACE - width,
			this.windowBoxInformation.oY + this.windowBoxInformation.oH + Constants.MEDIUM_SPACE,
			width,
			height,
		);
		const graphic = new Graphic.UseSkillItem();
		const options = {
			content: graphic,
			padding: WindowBox.SMALL_PADDING_BOX,
		};
		this.windowBoxUseItem = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Update informations to display.
	 */
	synchronize() {
		this.windowBoxInformation.content = this.windowChoicesList.getCurrentContent();
	}

	/**
	 *  Update tab.
	 */
	updateForTab() {
		const indexTab = this.windowChoicesTabs.currentSelectedIndex;
		const nbItems = Game.current.items.length;
		const list = [];
		let ownedItem: Item;
		for (let i = 0; i < nbItems; i++) {
			ownedItem = Game.current.items[i];
			if (Data.Systems.inventoryFilters[indexTab].getFilter()(ownedItem)) {
				list.push(
					new Graphic.Item(ownedItem, {
						possible:
							!ownedItem.system.isWeaponArmor() &&
							ownedItem.system.isPossible() &&
							(ownedItem.system.availableKind === AVAILABLE_KIND.ALWAYS ||
								ownedItem.system.availableKind === AVAILABLE_KIND.MAIN_MENU) &&
							(ownedItem.system.targetKind === TARGET_KIND.NONE ||
								ownedItem.system.targetKind === TARGET_KIND.USER ||
								ownedItem.system.targetKind === TARGET_KIND.ALLY ||
								ownedItem.system.targetKind === TARGET_KIND.ALL_ALLIES),
					}),
				);
			}
		}
		this.windowChoicesList.setContentsCallbacks(list);
		this.windowChoicesList.unselect();
		this.windowChoicesList.offsetSelectedIndex = this.positionChoice[indexTab].offset;
		this.windowChoicesList.select(this.positionChoice[indexTab].index);
	}

	/**
	 *  Use the current item.
	 */
	useItem() {
		const graphic = <Graphic.Item>this.windowBoxInformation.content;
		if (graphic.item.system.consumable) {
			Game.current.useItem(graphic.item);
		}
		if (graphic.item.nb > 0) {
			graphic.updateNb();
		} else {
			this.updateForTab();
			this.synchronize();
			this.substep = 0;
			Manager.Stack.requestPaintHUD = true;
		}
		(<Graphic.UseSkillItem>this.windowBoxUseItem.content).updateStats();
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Move tab according to key.
	 *  @param {number} key - The key ID
	 */
	moveTabKey(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		// Tab
		const indexTab = this.windowChoicesTabs.currentSelectedIndex;
		if (isKey) {
			this.windowChoicesTabs.onKeyPressedAndRepeat(options.key);
		} else {
			this.windowChoicesTabs.onMouseMove(options.x, options.y);
		}
		if (indexTab !== this.windowChoicesTabs.currentSelectedIndex) {
			this.updateForTab();
		}

		// List
		if (isKey) {
			this.windowChoicesList.onKeyPressedAndRepeat(options.key);
		} else {
			this.windowChoicesList.onMouseMove(options.x, options.y);
		}
		const position = this.positionChoice[this.windowChoicesTabs.currentSelectedIndex];
		position.index = this.windowChoicesList.currentSelectedIndex;
		position.offset = this.windowChoicesList.offsetSelectedIndex;

		this.synchronize();
	}

	/**
	 *  A scene action.
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	action(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		const graphic = <Graphic.Item>this.windowBoxInformation.content;
		const graphicUse = <Graphic.UseSkillItem>this.windowBoxUseItem.content;
		switch (this.substep) {
			case 0:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					if (this.windowBoxInformation.content === null) {
						return;
					}
					const targetKind = graphic.item.system.targetKind;
					const availableKind = graphic.item.system.availableKind;
					if (
						graphic.item.system.isPossible() &&
						(availableKind === AVAILABLE_KIND.ALWAYS || availableKind === AVAILABLE_KIND.MAIN_MENU)
					) {
						if (
							targetKind === TARGET_KIND.USER ||
							targetKind === TARGET_KIND.ALLY ||
							targetKind === TARGET_KIND.ALL_ALLIES
						) {
							Data.Systems.soundConfirmation.playSound();
							this.substep = 1;
							graphicUse.setSkillItem(graphic.item.system);
							graphicUse.setAll(targetKind === TARGET_KIND.ALL_ALLIES);
							graphicUse.updateStats();
						} else if (targetKind === TARGET_KIND.NONE) {
							if (graphic.item.system.use()) {
								Data.Systems.soundConfirmation.playSound();
								this.useItem();
							} else {
								Data.Systems.soundImpossible.playSound();
							}
						} else {
							Data.Systems.soundImpossible.playSound();
						}
						Manager.Stack.requestPaintHUD = true;
					} else {
						Data.Systems.soundImpossible.playSound();
					}
				} else if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
					Data.Systems.soundCancel.playSound();
					Manager.Stack.pop();
				}
				break;
			case 1:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					if (graphic.item.system.targetKind === TARGET_KIND.USER) {
						Scene.Map.current.user = Scene.Map.current.targets[0];
					}
					const used = graphic.item.system.isPossible() && graphic.item.system.use();
					Scene.Map.current.user = null;
					if (used) {
						Data.Systems.soundConfirmation.playSound();
						this.useItem();
					} else {
						Data.Systems.soundCancel.playSound();
					}
				} else if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
					Data.Systems.soundCancel.playSound();
					this.substep = 0;
					Manager.Stack.requestPaintHUD = true;
				}
				break;
		}
	}

	/**
	 *  A scene move.
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	move(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		switch (this.substep) {
			case 0:
				this.moveTabKey(isKey, options);
				break;
			case 1:
				if (isKey) {
					(<Graphic.UseSkillItem>this.windowBoxUseItem.content).onKeyPressedAndRepeat(options.key);
				} else {
					(<Graphic.UseSkillItem>this.windowBoxUseItem.content).onMouseMove(options.x, options.y);
				}
				break;
		}
	}

	/**
	 *  Update the scene.
	 */
	update() {
		const hadEffectReactions = this.reactionInterpretersEffects.length > 0;
		super.update();
		if (hadEffectReactions && this.reactionInterpretersEffects.length === 0) {
			this.updateForTab();
			this.synchronize();
			(<Graphic.UseSkillItem>this.windowBoxUseItem.content).updateStats();
			this.substep = 0;
			Manager.Stack.requestPaintHUD = true;
		}
		this.windowChoicesList.update();
		if (this.windowChoicesTabs.update()) {
			this.updateForTab();
			this.synchronize();
		}
		if (this.windowChoicesList.currentSelectedIndex !== -1) {
			this.windowBoxUseItem.update();
		}
		if (this.windowChoicesList.listWindows.length > 0) {
			this.windowBoxInformation.update();
		}
	}

	/**
	 *  Handle scene key pressed.
	 *  @param {number} key - The key ID
	 */
	onKeyPressed(key: string) {
		super.onKeyPressed(key);
		if (this.getAllReactionInterpreters().length === 0) {
			this.action(true, { key: key });
		}
	}

	/**
	 *  Handle scene key released.
	 *  @param {number} key - The key ID
	 */
	onKeyReleased(key: string) {
		super.onKeyReleased(key);
	}

	/**
	 *  Handle scene pressed repeat key.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedRepeat(key: string): boolean {
		return super.onKeyPressedRepeat(key);
	}

	/**
	 *  Handle scene pressed and repeat key.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedAndRepeat(key: string): boolean {
		const res = super.onKeyPressedAndRepeat(key);
		if (this.getAllReactionInterpreters().length === 0) {
			this.move(true, { key: key });
		}
		return res;
	}

	/**
	 *  @inheritdoc
	 */
	onMouseMove(x: number, y: number) {
		super.onMouseMove(x, y);
		if (this.getAllReactionInterpreters().length === 0) {
			this.move(false, { x: x, y: y });
		}
	}

	/**
	 *  @inheritdoc
	 */
	onMouseUp(x: number, y: number) {
		super.onMouseUp(x, y);
		if (this.getAllReactionInterpreters().length === 0) {
			this.action(false, { x: x, y: y });
		}
	}

	/**
	 *  Draw the HUD scene.
	 */
	drawHUD() {
		// Draw the local map behind
		Scene.Map.current.drawHUD();

		// Draw the menu
		this.windowTop.draw();
		this.windowChoicesTabs.draw();
		this.windowChoicesList.draw();
		if (this.windowChoicesList.listWindows.length > 0) {
			this.windowBoxInformation.draw();
			if (this.substep === 1) {
				this.windowBoxUseItem.draw();
			}
		} else {
			this.windowEmpty.draw();
		}

		// Draw interpreters
		super.drawHUD();
	}
}

export { MenuInventory };
