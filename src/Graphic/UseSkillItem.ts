/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Mathf, ScreenResolution, TARGET_KIND } from '../Common';
import { Battler, Game, Item, Player } from '../Core';
import { Data, Graphic, Manager, Model, Scene } from '../index';
import { Base } from './Base';

/** @class
 *  The graphic displaying a skill or an item use.
 *  @extends Graphic.Base
 */
class UseSkillItem extends Base {
	public static MAX_VISIBLE_CHARACTERS = 5;
	public static CHARACTER_GAP = 8;

	public skillItem: Model.CommonSkillItem;
	public graphicCharacters: Graphic.Player[];
	public all: boolean;
	public indexArrow: number;
	public offset: number = 0;
	public hideArrow: boolean;

	constructor({ hideArrow = false }: { hideArrow?: boolean } = {}) {
		super();
		this.updateGraphicCharactersEquip(null);
		this.hideArrow = hideArrow;
	}

	/**
	 *  Get the selected player.
	 *  @returns {Core.Player}
	 */
	getSelectedPlayer(): Player {
		return this.graphicCharacters[this.indexArrow].player;
	}

	/**
	 *  Set skill item.
	 *  @param {System.CommonSkillItem} skillItem
	 */
	setSkillItem(skillItem: Model.CommonSkillItem) {
		this.skillItem = skillItem;
	}

	/**
	 *  Check if a player can be selected as target.
	 *  @param {Core.Player} target
	 *  @returns {boolean}
	 */
	isTargetPossible(target: Player): boolean {
		if (this.skillItem.targetKind === TARGET_KIND.USER) {
			const user = Scene.Map.current.user;
			if (user && user.player !== target) {
				return false;
			}
		}
		return this.skillItem.isPossible(target);
	}

	/**
	 *  Set if all targets are selected or not.
	 *  @param {boolean} b - Indicate if all the targets are selected
	 */
	setAll(b: boolean) {
		this.all = b;
		if (b) {
			const l = Game.current.teamHeroes.length;
			Scene.Map.current.targets = new Array(l);
			for (let i = 0; i < l; i++) {
				Scene.Map.current.targets[i] = new Battler(Game.current.teamHeroes[i]);
			}
		} else {
			this.indexArrow = -1;
			this.goRight();
		}
	}

	/**
	 *  Udpate the battler.
	 */
	updateStats() {
		for (let i = 0, l = this.graphicCharacters.length; i < l; i++) {
			this.graphicCharacters[i].update();
		}
	}

	/**
	 *  Move arrow left.
	 */
	goLeft() {
		this.moveArrow(-1);
	}

	/**
	 *  Move arrow right.
	 */
	goRight() {
		this.moveArrow(1);
	}

	/**
	 *  Move an arrow according to index.
	 *  @param {number} index - The corresponding index
	 */
	moveArrow(index: number) {
		if (this.all) {
			const offset = Math.max(
				0,
				Math.min(this.offset + index, this.graphicCharacters.length - UseSkillItem.MAX_VISIBLE_CHARACTERS),
			);
			if (offset !== this.offset) {
				this.offset = offset;
				Manager.Stack.requestPaintHUD = true;
				Data.Systems.soundCursor.playSound();
			}
		} else {
			let target: Player;
			do {
				this.indexArrow = Mathf.mod(this.indexArrow + index, this.graphicCharacters.length);
				target = this.graphicCharacters[this.indexArrow].player;
			} while (!this.isTargetPossible(target));
			this.updateOffset();
			Scene.Map.current.targets = [new Battler(target)];
			Manager.Stack.requestPaintHUD = true;
			Data.Systems.soundCursor.playSound();
		}
	}

	/**
	 *  Scroll the visible characters so that the arrow stays visible.
	 */
	updateOffset() {
		const max = UseSkillItem.MAX_VISIBLE_CHARACTERS;
		if (this.indexArrow < this.offset) {
			this.offset = this.indexArrow;
		} else if (this.indexArrow >= this.offset + max) {
			this.offset = this.indexArrow - max + 1;
		}
		this.offset = Math.max(0, Math.min(this.offset, this.graphicCharacters.length - max));
	}

	/**
	 *  Get the index after the last visible character.
	 *  @returns {number}
	 */
	getVisibleEnd(): number {
		return Math.min(this.graphicCharacters.length, this.offset + UseSkillItem.MAX_VISIBLE_CHARACTERS);
	}

	/**
	 *  Update stat short.
	 *  @param {number} equipmentID
	 *  @param {System.CommonSkillItem} weaponArmor
	 */
	updateStatShort(weaponArmor: Model.CommonSkillItem) {
		for (let i = 0, l = this.graphicCharacters.length; i < l; i++) {
			this.graphicCharacters[i].updateStatShort(weaponArmor);
		}
	}

	/**
	 *  Update stat short to none.
	 */
	updateStatShortNone() {
		for (let i = 0, l = this.graphicCharacters.length; i < l; i++) {
			this.graphicCharacters[i].updateStatShortNone();
		}
	}

	updateGraphicCharactersEquip(equip: Item) {
		this.graphicCharacters = [];
		this.indexArrow = 0;
		this.offset = 0;
		let graphicPlayer: Graphic.Player, isPossible: boolean;
		for (const player of Game.current.teamHeroes) {
			isPossible = true;
			if (equip !== null) {
				isPossible = player.canEquipWeaponArmor(equip);
			}
			if (isPossible) {
				graphicPlayer = new Graphic.Player(player, { useHeroesStatistics: true });
				graphicPlayer.initializeCharacter(true);
				this.graphicCharacters.push(graphicPlayer);
			}
		}
	}

	/**
	 *  A widget move.
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	move(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		if (isKey) {
			this.onKeyPressedAndRepeat(options.key);
		} else {
			this.onMouseMove(options.x, options.y);
		}
	}

	/**
	 *  Update the battler frame.
	 */
	update() {
		for (let i = 0, l = this.graphicCharacters.length; i < l; i++) {
			this.graphicCharacters[i].updateBattler();
		}
	}

	/**
	 *  Key pressed repeat handle, but with a small wait after the first
	 *  pressure.
	 *  @param {number} key - The key ID pressed
	 */
	onKeyPressedAndRepeat(key: string) {
		if (Data.Keyboards.isKeyEqual(key, Data.Keyboards.menuControls.Right)) {
			this.goRight();
		} else if (Data.Keyboards.isKeyEqual(key, Data.Keyboards.menuControls.Left)) {
			this.goLeft();
		}
	}

	/**
	 *  Mouse move handle for the current stack.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseMove(x: number, y: number) {
		if (!this.all) {
			let changed = false;
			let i: number, l: number;
			for (i = this.offset, l = this.getVisibleEnd(); i < l; i++) {
				if (this.graphicCharacters[i].battlerRect.isInside(x, y)) {
					changed = true;
					break;
				}
			}
			if (changed && i !== this.indexArrow) {
				const target = this.graphicCharacters[i].player;
				if (this.isTargetPossible(target)) {
					this.indexArrow = i;
					Scene.Map.current.targets = [new Battler(target)];
					Manager.Stack.requestPaintHUD = true;
					Data.Systems.soundCursor.playSound();
				}
			}
		}
	}

	/**
	 *  Draw an arrow at a specific index.
	 *  @param {number} index - The corresponding index
	 *  @param {number} x - The x position
	 *  @param {number} y - The y position
	 *  @param {number} h - The h size
	 */
	drawArrowAtIndex(index: number, x: number, y: number, w: number, h: number) {
		Data.Systems.getCurrentWindowSkin().drawArrowTarget(
			this.graphicCharacters[index].battlerFrame.value,
			Math.round(this.getSlotX(index, x, w) + this.getSlotWidth(w) / 2),
			y + h - ScreenResolution.getScreenMinXY(30),
		);
	}

	/**
	 *  Get the space kept on each side for the scroll arrows.
	 *  @returns {number}
	 */
	getArrowSpace(): number {
		return ScreenResolution.getScreenX(Data.Systems.getCurrentWindowSkin().arrowUpDown.height / 2 + 5);
	}

	/**
	 *  Get the width of a character slot.
	 *  @param {number} w - The width of the content
	 *  @returns {number}
	 */
	getSlotWidth(w: number): number {
		return (w - 2 * this.getArrowSpace()) / UseSkillItem.MAX_VISIBLE_CHARACTERS;
	}

	/**
	 *  Get the x position of a character slot.
	 *  @param {number} index - The character index
	 *  @param {number} x - The x position of the content
	 *  @param {number} w - The width of the content
	 *  @returns {number}
	 */
	getSlotX(index: number, x: number, w: number): number {
		const slotWidth = this.getSlotWidth(w);
		const empty = UseSkillItem.MAX_VISIBLE_CHARACTERS - (this.getVisibleEnd() - this.offset);
		return x + this.getArrowSpace() + ((empty * slotWidth) / 2) + (index - this.offset) * slotWidth;
	}

	/**
	 *  Drawing the skill or item use informations.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position to draw graphic
	 *  @param {number} w - The width dimention to draw graphic
	 *  @param {number} h - The height dimention to draw graphic
	 */
	drawChoice(x: number, y: number, w: number, h: number) {
		this.draw(x, y, w, h);
	}

	/**
	 *  Drawing the skill or item use informations.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position to draw graphic
	 *  @param {number} w - The width dimention to draw graphic
	 *  @param {number} h - The height dimention to draw graphic
	 */
	draw(x: number, y: number, w: number, h: number) {
		let i: number;
		const l = this.getVisibleEnd();
		const gap = ScreenResolution.getScreenX(UseSkillItem.CHARACTER_GAP);
		const slotWidth = this.getSlotWidth(w);
		for (i = this.offset; i < l; i++) {
			this.graphicCharacters[i].drawCharacter(
				Math.round(this.getSlotX(i, x, w) + gap),
				y - ScreenResolution.getScreenMinXY(48),
				w,
				h,
				undefined,
				Math.round(slotWidth - 2 * gap),
			);
		}
		if (!this.hideArrow) {
			if (this.all) {
				for (i = this.offset; i < l; i++) {
					this.drawArrowAtIndex(i, x, y, w, h);
				}
			} else {
				this.drawArrowAtIndex(this.indexArrow, x, y, w, h);
			}
		}
		const ws = Data.Systems.getCurrentWindowSkin();
		const arrowY = ScreenResolution.getScreenYReverse(y + h / 2) - ws.arrowUpDown.width / 2;
		if (this.offset > 0) {
			ws.drawArrowLeft(ScreenResolution.getScreenXReverse(x), arrowY);
		}
		if (l < this.graphicCharacters.length) {
			ws.drawArrowRight(ScreenResolution.getScreenXReverse(x + w) - ws.arrowUpDown.height / 2, arrowY);
		}
	}
}

export { UseSkillItem };
