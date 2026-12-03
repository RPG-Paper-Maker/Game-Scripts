/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Data, Graphic, Manager, Scene } from '..';
import { ALIGN, Constants, ORIENTATION_WINDOW, ScreenResolution } from '../Common';
import { Game, Item, Player, Rectangle, WindowBox, WindowChoices } from '../Core';
import { SpinBox } from '../Core/SpinBox';
import { StructPositionChoice } from './Menu';
import { MenuBase } from './MenuBase';

/**
 * The scene handling and processing the shop system.
 * STEP 0 => Buy or sell?
 * STEP 1 => Selection of item
 * STEP 2 => Selection of number (spinbox)
 * STEP 3 => Selection of ally
 * STEP 4 => Confirmation of equip
 * @class
 * @extends {MenuBase}
 */
class MenuShop extends MenuBase {
	public windowBoxTop: WindowBox;
	public windowChoicesBuySell: WindowChoices;
	public windowChoicesItemsKind: WindowChoices;
	public windowChoicesList: WindowChoices;
	public windowBoxInformation: WindowBox;
	public windowBoxEmpty: WindowBox;
	public windowBoxUseItem: WindowBox;
	public windowBoxOwned: WindowBox;
	public windowBoxCurrencies: WindowBox;
	public windowBoxConfirmEquip: WindowBox;
	public windowChoicesConfirmEquip: WindowChoices;
	public spinBox: SpinBox;
	public shopID: number;
	public buyOnly: boolean;
	public stock: Item[];
	public step: number;
	public positionChoice: StructPositionChoice[];
	public currentEquipmentID: number;
	public currentList: number[];
	public currentBonus: number[];

	constructor(shopID: number, buyOnly: boolean, stock: Item[]) {
		super(shopID, buyOnly, stock);
	}

	initialize(shopID: number, buyOnly: boolean, stock: Item[]) {
		this.shopID = shopID;
		this.buyOnly = buyOnly;
		this.stock = stock;
		this.step = 0;
	}

	/**
	 *  Create the menu.
	 */
	create() {
		super.create();
		this.createAllWindows();
		this.updateItemsList();
	}

	/**
	 *  Create all the windows.
	 */
	createAllWindows() {
		this.createWindowBoxTop();
		this.createWindowChoicesBuySell();
		this.createWindowChoicesItemsKind();
		this.createWindowChoicesList();
		this.createWindowBoxInformation();
		this.createWindowBoxEmpty();
		this.createWindowBoxUseItem();
		this.createWindowBoxOwned();
		this.createWindowBoxCurrencies();
		this.createSpinBox();
		this.createWindowBoxConfirmEquip();
		this.createWindowChoicesConfirmEquip();
	}

	/**
	 *  Create the top window.
	 */
	createWindowBoxTop() {
		const rect = new Rectangle(
			Constants.HUGE_SPACE,
			Constants.HUGE_SPACE,
			WindowBox.MEDIUM_SLOT_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const graphic = new Graphic.Text(Data.Languages.extras.shop.name(), {
			align: ALIGN.CENTER,
		});
		const options = {
			content: graphic,
		};
		this.windowBoxTop = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Create the choice tab window buy/sell.
	 */
	createWindowChoicesBuySell() {
		const rect = new Rectangle(
			ScreenResolution.SCREEN_X - Constants.HUGE_SPACE - WindowBox.SMALL_SLOT_WIDTH * 2,
			Constants.HUGE_SPACE,
			WindowBox.SMALL_SLOT_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const buyText = new Graphic.Text(Data.Languages.extras.buy.name(), { align: ALIGN.CENTER });
		buyText.ellipsis = true;
		const list = [buyText];
		if (!this.buyOnly) {
			const sellText = new Graphic.Text(Data.Languages.extras.sell.name(), { align: ALIGN.CENTER });
			sellText.ellipsis = true;
			list.push(sellText);
		}
		const options = {
			orientation: ORIENTATION_WINDOW.HORIZONTAL,
			nbItemsMax: list.length,
			padding: WindowBox.NONE_PADDING,
		};
		this.windowChoicesBuySell = new WindowChoices(rect.x, rect.y, rect.width, rect.height, list, options);
	}

	/**
	 *  Create the choice tab window for sorting items kind.
	 */
	createWindowChoicesItemsKind() {
		const rect = new Rectangle(
			Constants.MEDIUM_SPACE,
			Constants.HUGE_SPACE + WindowBox.SMALL_SLOT_HEIGHT + Constants.LARGE_SPACE,
			ScreenResolution.SCREEN_X - Constants.MEDIUM_SPACE * 2,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		let l = Data.Systems.inventoryFilters.length;
		const list: Graphic.Text[] = [];
		let i: number;
		for (i = 0, l = Data.Systems.inventoryFilters.length; i < l; i++) {
			list[i] = new Graphic.Text(Data.Systems.inventoryFilters[i].name(), { align: ALIGN.CENTER });
		}
		// Per-tab widths adapted to each filter name text, capped at 150px with ellipsis
		const MAX_TAB_WIDTH = 300;
		const choiceWidths = list.map((text) => {
			text.ellipsis = true;
			return Math.min(MAX_TAB_WIDTH, Math.max(100, ScreenResolution.getScreenXReverse(text.textWidth) + 36));
		});
		const options = {
			orientation: ORIENTATION_WINDOW.HORIZONTAL,
			padding: [0, 0, 0, 0],
			choiceWidths: choiceWidths,
		};
		this.windowChoicesItemsKind = new WindowChoices(rect.x, rect.y, rect.width, rect.height, list, options);
		l = list.length;
		this.positionChoice = new Array(l);
		for (let i = 0; i < l; i++) {
			this.positionChoice[i] = {
				index: 0,
				offset: 0,
			};
		}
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
			padding: WindowBox.SMALL_SLOT_PADDING,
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
	 *  Create the empty window.
	 */
	createWindowBoxEmpty() {
		const rect = new Rectangle(
			Constants.LARGE_SPACE,
			WindowBox.SMALL_SLOT_WIDTH,
			ScreenResolution.SCREEN_X - Constants.HUGE_SPACE,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const graphic = new Graphic.Text(Data.Languages.extras.empty.name(), {
			align: ALIGN.CENTER,
		});
		const options = {
			content: graphic,
			padding: WindowBox.SMALL_SLOT_PADDING,
		};
		this.windowBoxEmpty = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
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
		const graphic = new Graphic.UseSkillItem({ hideArrow: true });
		const options = {
			content: graphic,
			padding: WindowBox.SMALL_PADDING_BOX,
		};
		this.windowBoxUseItem = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Create the owned items window.
	 */
	createWindowBoxOwned() {
		const rect = new Rectangle(
			Constants.LARGE_SPACE,
			ScreenResolution.SCREEN_Y - WindowBox.SMALL_SLOT_HEIGHT - Constants.LARGE_SPACE,
			WindowBox.SMALL_SLOT_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const graphic = new Graphic.Text('', { align: ALIGN.CENTER });
		const options = {
			content: graphic,
			padding: WindowBox.SMALL_SLOT_PADDING,
		};
		this.windowBoxOwned = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Create the currencies window.
	 */
	createWindowBoxCurrencies() {
		const graphic = new Graphic.ShopCurrencies();
		const width = graphic.getWidth() + WindowBox.SMALL_SLOT_PADDING[0] * 2;
		const rect = new Rectangle(
			ScreenResolution.SCREEN_X - Constants.LARGE_SPACE - width,
			ScreenResolution.SCREEN_Y - WindowBox.SMALL_SLOT_HEIGHT - Constants.LARGE_SPACE,
			width,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const options = {
			content: graphic,
			padding: WindowBox.SMALL_SLOT_PADDING,
		};
		this.windowBoxCurrencies = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Create the currencies window.
	 */
	createSpinBox() {
		const width = SpinBox.DEFAULT_WIDTH;
		const height = SpinBox.DEFAULT_HEIGHT;
		this.spinBox = new SpinBox((ScreenResolution.SCREEN_X - width) / 2, (ScreenResolution.SCREEN_Y - height) / 2);
	}

	/**
	 *  Create the confirm equip window.
	 */
	createWindowBoxConfirmEquip() {
		const width = 600;
		const height = 150;
		const rect = new Rectangle(
			(ScreenResolution.SCREEN_X - width) / 2,
			(ScreenResolution.SCREEN_Y - height) / 2,
			width,
			height,
		);
		const graphic = new Graphic.Text(Data.Languages.extras.equipQuestion.name(), { align: ALIGN.CENTER });
		const options = {
			content: graphic,
			padding: WindowBox.SMALL_SLOT_PADDING,
		};
		this.windowBoxConfirmEquip = new WindowBox(rect.x, rect.y, rect.width, rect.height, options);
	}

	/**
	 *  Create the confirm equip window choice.
	 */
	createWindowChoicesConfirmEquip() {
		const rect = new Rectangle(
			(ScreenResolution.SCREEN_X - WindowBox.SMALL_SLOT_WIDTH) / 2,
			this.windowBoxConfirmEquip.oY + this.windowBoxConfirmEquip.oH,
			WindowBox.SMALL_SLOT_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
		);
		const yesText = new Graphic.Text(Data.Languages.extras.yes.name(), { align: ALIGN.CENTER });
		yesText.ellipsis = true;
		const noText = new Graphic.Text(Data.Languages.extras.no.name(), { align: ALIGN.CENTER });
		noText.ellipsis = true;
		const list = [yesText, noText];
		const options = {
			nbItemsMax: list.length,
			padding: WindowBox.NONE_PADDING,
		};
		this.windowChoicesConfirmEquip = new WindowChoices(rect.x, rect.y, rect.width, rect.height, list, options);
	}

	/**
	 *  Check if is in buy mode.
	 *  @returns {boolean}
	 */
	isBuy(): boolean {
		return this.windowChoicesBuySell.currentSelectedIndex === 0;
	}

	/**
	 *  Get the current selected player.
	 *  @returns {Core.Player}
	 */
	getCurrentPlayer(): Player {
		return (<Graphic.UseSkillItem>this.windowBoxUseItem.content).getSelectedPlayer();
	}

	/**
	 *  Update items list.
	 */
	updateItemsList() {
		const listToSort = this.isBuy() ? this.stock : Game.current.items;
		const indexTab = this.windowChoicesItemsKind.currentSelectedIndex;
		const list: Graphic.Item[] = [];
		let item: Item;
		for (let i = 0, l = listToSort.length; i < l; i++) {
			item = listToSort[i];
			if (
				item.nb !== 0 &&
				(this.isBuy() || (item.system.canBeSold.getValue() as number)) &&
				Data.Systems.inventoryFilters[indexTab].getFilter()(item)
			) {
				list.push(
					this.isBuy()
						? new Graphic.Item(item, { nbItem: item.nb, possible: item.shop.isPossiblePrice() })
						: new Graphic.Item(item, { showSellPrice: true }),
				);
			}
		}
		this.windowChoicesList.setContentsCallbacks(list);
		this.windowChoicesList.unselect();
		this.windowChoicesList.offsetSelectedIndex = this.positionChoice[indexTab].offset;
		this.windowChoicesList.select(this.positionChoice[indexTab].index);
		this.synchronize();
	}

	/**
	 *  Update informations to display.
	 */
	synchronize() {
		if (this.windowChoicesList.listContents.length === 0) {
			return;
		}
		this.windowBoxInformation.content = this.windowChoicesList.getCurrentContent();
		if (this.windowBoxInformation.content) {
			let owned = 0;
			let item: Item;
			for (let i = 0, l = Game.current.items.length; i < l; i++) {
				item = Game.current.items[i];
				if (item.kind === (<Graphic.Item>this.windowBoxInformation.content).item.kind && item.system.id === (<Graphic.Item>this.windowBoxInformation.content).item.system.id) {
					owned = item.nb;
					break;
				}
			}
			(<Graphic.Text>this.windowBoxOwned.content).setText(Data.Languages.extras.owned.name() + ': ' + owned);
			(<Graphic.UseSkillItem>this.windowBoxUseItem.content).updateGraphicCharactersEquip(
				(<Graphic.Item>this.windowBoxInformation.content).item,
			);
		}
	}

	/**
	 *  Move tab according to key.
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	moveTabKey(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		// Tab
		const indexTab = this.windowChoicesItemsKind.currentSelectedIndex;
		this.windowChoicesItemsKind.move(isKey, options);
		if (indexTab !== this.windowChoicesItemsKind.currentSelectedIndex) {
			this.updateItemsList();
		}

		// List
		const indexList = this.windowChoicesList.currentSelectedIndex;
		this.windowChoicesList.move(isKey, options);
		if (indexList !== this.windowChoicesList.currentSelectedIndex) {
			this.synchronize();
		}

		// Update stats short if weapon / armor
		if (this.windowChoicesList.getCurrentContent()) {
			const system = (<Graphic.Item>this.windowChoicesList.getCurrentContent()).item.system;
			if (system.isWeaponArmor()) {
				(<Graphic.UseSkillItem>this.windowBoxUseItem.content).updateStatShort(system);
			} else {
				(<Graphic.UseSkillItem>this.windowBoxUseItem.content).updateStatShortNone();
			}
		}

		// Update position
		if (this.windowChoicesList.currentSelectedIndex !== -1) {
			const position = this.positionChoice[this.windowChoicesItemsKind.currentSelectedIndex];
			position.index = this.windowChoicesList.currentSelectedIndex;
			position.offset = this.windowChoicesList.offsetSelectedIndex;
		}
	}

	/**
	 *  Update the equipments stats when selecting a player.
	 */
	updateEquipmentStats() {
		const player = this.getCurrentPlayer();
		const result = player.getBestWeaponArmorToReplace(
			(<Graphic.Item>this.windowChoicesList.getCurrentContent()).item.system,
		);
		this.windowBoxInformation.content = new Graphic.EquipStats(player, result[2][0], false);
		this.currentEquipmentID = result[1];
		this.currentList = result[2][0];
		this.currentBonus = result[2][1];
	}

	/**
	 *  Equip the selected equipment.
	 */
	equip(shopItem: Item) {
		const player = this.getCurrentPlayer();
		const item = Item.findItem(shopItem.kind, shopItem.system.id);
		const prev = player.equip[this.currentEquipmentID];
		player.equip[this.currentEquipmentID] = item;
		item.remove(1);
		if (prev) {
			const existing = Item.findItem(prev.kind, prev.system.id);
			if (existing) {
				existing.nb += 1;
			} else {
				prev.nb = 1;
				Game.current.items.push(prev);
			}
		}
		player.updateEquipmentStats(this.currentList, this.currentBonus);
	}

	/**
	 *  A scene action.
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	action(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		const graphic = <Graphic.Item>this.windowChoicesList.getCurrentContent();
		switch (this.step) {
			case 0:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					Data.Systems.soundConfirmation.playSound();
					this.updateItemsList();
					this.step = 1;
					Manager.Stack.requestPaintHUD = true;
				} else if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
					Data.Systems.soundCancel.playSound();
					Scene.Map.current.user = null;
					Manager.Stack.pop();
				}
				break;
			case 1:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					if (this.windowBoxInformation.content === null || !graphic) {
						return;
					}
					if (this.isBuy()) {
						if (graphic.item.shop.isPossiblePrice()) {
							Data.Systems.soundConfirmation.playSound();
							if (
								graphic.item.system.isWeaponArmor() &&
								(<Graphic.UseSkillItem>this.windowBoxUseItem.content).graphicCharacters.length > 0
							) {
								(<Graphic.UseSkillItem>this.windowBoxUseItem.content).hideArrow = false;
								(<Graphic.UseSkillItem>this.windowBoxUseItem.content).indexArrow = 0;
								(<Graphic.UseSkillItem>this.windowBoxUseItem.content).setSkillItem(graphic.item.system);
								this.updateEquipmentStats();
								this.step = 3;
							} else {
								this.spinBox.max = graphic.item.getMaxBuy();
								this.spinBox.updateValue(1);
								this.step = 2;
							}
							Manager.Stack.requestPaintHUD = true;
						} else {
							Data.Systems.soundImpossible.playSound();
						}
					} else {
						Data.Systems.soundConfirmation.playSound();
						this.spinBox.max = graphic.item.nb;
						this.spinBox.updateValue(1);
						this.step = 2;
						Manager.Stack.requestPaintHUD = true;
					}
				} else if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
					Data.Systems.soundCancel.playSound();
					this.step = 0;
					Manager.Stack.requestPaintHUD = true;
				}
				break;
			case 2:
			case 4:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					Data.Systems.soundConfirmation.playSound();
					const shopItem = graphic.item;
					if (this.isBuy()) {
						if (
							this.step === 2 &&
							graphic.item.system.isWeaponArmor() &&
							(<Graphic.UseSkillItem>this.windowBoxUseItem.content).graphicCharacters.length > 0
						) {
							this.step = 4;
							Manager.Stack.requestPaintHUD = true;
							break;
						} else {
							if (graphic.item.buy(this.shopID, this.spinBox.value)) {
								this.windowChoicesList.removeCurrent();
							} else {
								graphic.updateName();
							}
						}
					} else {
						if (graphic.item.sell(this.spinBox.value)) {
							this.windowChoicesList.removeCurrent();
						} else {
							graphic.updateNb();
						}
					}
					this.windowBoxCurrencies.update();
					// If equip
					if (this.step === 4 && this.windowChoicesConfirmEquip.currentSelectedIndex === 0) {
						this.equip(shopItem);
						(<Graphic.UseSkillItem>this.windowBoxUseItem.content).hideArrow = true;
					}
					if (this.isBuy()) {
						this.updateItemsList();
					} else {
						this.synchronize();
					}
					this.step = 1;
					Manager.Stack.requestPaintHUD = true;
				} else if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
					Data.Systems.soundCancel.playSound();
					this.step = (this.isBuy() && graphic.item.system.isWeaponArmor()) ? 3 : 1;
					Manager.Stack.requestPaintHUD = true;
				}
				break;
			case 3:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					Data.Systems.soundConfirmation.playSound();
					this.spinBox.max = graphic.item.getMaxBuy();
					this.spinBox.updateValue(1);
					this.step = 2;
					Manager.Stack.requestPaintHUD = true;
				} else if (Scene.MenuBase.checkCancelMenu(isKey, options)) {
					Data.Systems.soundCancel.playSound();
					(<Graphic.UseSkillItem>this.windowBoxUseItem.content).hideArrow = true;
					this.synchronize();
					this.step = 1;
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
		switch (this.step) {
			case 0:
				this.windowChoicesBuySell.move(isKey, options);
				break;
			case 1:
				this.moveTabKey(isKey, options);
				break;
			case 2:
				this.spinBox.move(isKey, options);
				break;
			case 3:
				(<Graphic.UseSkillItem>this.windowBoxUseItem.content).move(isKey, options);
				if ((<Graphic.UseSkillItem>this.windowBoxUseItem.content).graphicCharacters.length > 0) {
					this.updateEquipmentStats();
				}
				break;
			case 4:
				this.windowChoicesConfirmEquip.move(isKey, options);
				break;
		}
	}

	/**
	 *  Update the scene.
	 */
	update() {
		this.windowBoxUseItem.content.update();
		this.windowChoicesBuySell.update();
		this.windowChoicesConfirmEquip.update();
		if (this.windowChoicesItemsKind.update()) {
			this.updateItemsList();
		}
		this.windowChoicesList.update();
		this.spinBox.update();
		if (this.step > 0 && this.windowChoicesList.listWindows.length > 0) {
			this.windowBoxInformation.update();
		}
	}

	/**
	 *  Handle scene key pressed.
	 *  @param {number} key - The key ID
	 */
	onKeyPressed(key: string) {
		super.onKeyPressed(key);
		this.action(true, { key: key });
	}

	/**
	 *  Handle scene pressed and repeat key.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedAndRepeat(key: string): boolean {
		const res = super.onKeyPressedAndRepeat(key);
		this.move(true, { key: key });
		return res;
	}

	/**
	 *  @inheritdoc
	 */
	onMouseMove(x: number, y: number) {
		super.onMouseMove(x, y);
		this.move(false, { x: x, y: y });
	}

	/**
	 *  @inheritdoc
	 */
	onMouseUp(x: number, y: number) {
		super.onMouseUp(x, y);
		this.action(false, { x: x, y: y });
	}

	/**
	 *  Draw the HUD scene.
	 */
	drawHUD() {
		super.drawHUD();
		this.windowBoxTop.draw();
		this.windowChoicesBuySell.draw();
		if (this.step > 0) {
			this.windowChoicesItemsKind.draw();
			this.windowChoicesList.draw();
			if (this.windowChoicesList.listWindows.length > 0) {
				this.windowBoxInformation.draw();
				this.windowBoxUseItem.draw();
				if (this.isBuy()) {
					this.windowBoxOwned.draw();
				}
			} else {
				this.windowBoxEmpty.draw();
			}
			if (this.step === 2) {
				this.spinBox.draw();
			} else if (this.step === 4) {
				this.windowBoxConfirmEquip.draw();
				this.windowChoicesConfirmEquip.draw();
			}
		}
		this.windowBoxCurrencies.draw();
	}
}

export { MenuShop };
