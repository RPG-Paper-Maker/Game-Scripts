/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { DYNAMIC_VALUE_KIND, ScreenResolution, Utils } from '../Common';
import { Game, MapObject, ReactionInterpreter, WindowBox, WindowChoices } from '../Core';
import { Data, Graphic, Model, Scene } from '../index';
import { Base } from './Base';
import { ShowText } from './ShowText';

/** @class
 *  An event command for displaying a choice.
 *  @extends EventCommand.Base
 *  @param {any[]} command - Direct JSON command to parse
 */
class DisplayChoice extends Base {
	public cancelAutoIndex: Model.DynamicValue;
	public maxNumberChoices: Model.DynamicValue;
	public isStockChoiceIndex: boolean;
	public stockChoiceIndexVariable: Model.DynamicValue;
	public choices: string[];
	public localizations: Model.Localization[];
	public windowChoices: WindowChoices;
	public showText: ShowText;
	public graphics: Graphic.Message[];
	public maxWidth: number;

	constructor(command: any[]) {
		super();

		const iterator = {
			i: 0,
		};
		this.cancelAutoIndex = Model.DynamicValue.createValueCommand(command, iterator);
		this.maxNumberChoices = Model.DynamicValue.createValueCommand(command, iterator);
		this.isStockChoiceIndex =
			iterator.i < command.length && command[iterator.i] !== '-'
				? Utils.numberToBool(command[iterator.i++])
				: false;
		if (this.isStockChoiceIndex) {
			this.stockChoiceIndexVariable = Model.DynamicValue.createValueCommand(command, iterator);
		}
		this.localizations = [];
		const l = command.length;
		let lang: Model.Localization = null;
		while (iterator.i < l) {
			if (command[iterator.i] === '-') {
				iterator.i++;
				lang = new Model.Localization();
				this.localizations.push(lang);
			} else {
				lang.getCommand(command, iterator);
			}
		}
		this.choices = [];
		this.graphics = [];
		this.updateLanguage();
	}

	/**
	 *  Update the choices texts according to the current game language.
	 */
	updateLanguage() {
		for (let i = 0; i < this.localizations.length; i++) {
			const text = this.localizations[i].name();
			if (this.choices[i] !== text) {
				this.choices[i] = text;
				this.graphics[i] = new Graphic.Message(`[c]${text}[/c]`, -1, 0, 0);
			}
		}
	}

	/**
	 *  Set the show text property.
	 *  @param {EventCommand.ShowText} showText - The show text value
	 */
	setShowText(showText: ShowText) {
		this.showText = showText;
	}

	/**
	 *  An event action.
	 *  @param {Record<string ,any>} currentState
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	action(currentState: Record<string, any>, isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		if (Scene.MenuBase.checkActionMenu(isKey, options)) {
			Data.Systems.soundConfirmation.playSound();
			currentState.index = this.windowChoices.currentSelectedIndex;
		} else if (Scene.MenuBase.checkCancel(isKey, options)) {
			Data.Systems.soundCancel.playSound();
			currentState.index = (this.cancelAutoIndex.getValue() as number) - 1;
		}
	}

	/**
	 *  An event move.
	 *  @param {Record<string ,any>} currentState
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	move(currentState: Record<string, any>, isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		this.windowChoices.move(isKey, options);
	}

	/**
	 *  Initialize the current state.
	 *  @returns {Record<string, any>} The current state
	 */
	initialize(): Record<string, any> {
		this.updateLanguage();
		this.maxWidth = WindowBox.MEDIUM_SLOT_WIDTH;
		for (const graphic of this.graphics) {
			graphic.update();
			let lineWidth = 0;
			for (let i = 0; i < graphic.graphics.length; i++) {
				if (graphic.graphics[i] === null) {
					lineWidth = 0;
				} else {
					lineWidth += graphic.positions[i];
				}
				this.maxWidth = Math.max(this.maxWidth, Math.ceil(lineWidth / ScreenResolution.WINDOW_X));
			}
		}
		this.maxWidth += WindowBox.SMALL_SLOT_PADDING[0] + WindowBox.SMALL_SLOT_PADDING[2];
		const maxItems = this.maxNumberChoices.getValue() as number;
		this.windowChoices = new WindowChoices(
			(ScreenResolution.SCREEN_X - this.maxWidth) / 2,
			ScreenResolution.SCREEN_Y -
				15 -
				225 -
				Math.min(this.choices.length, maxItems) * WindowBox.MEDIUM_SLOT_HEIGHT,
			this.maxWidth,
			WindowBox.MEDIUM_SLOT_HEIGHT,
			this.graphics,
			{
				nbItemsMax: maxItems,
			},
		);
		// Move to right if show text before
		if (this.showText) {
			this.windowChoices.setX(ScreenResolution.SCREEN_X - this.windowChoices.oW - 15);
		}
		return {
			index: -1,
		};
	}

	/**
	 *  Update and check if the event is finished.
	 *  @param {Record<string, any>}} - currentState The current state of the
	 *  event
	 *  @param {MapObject} object - The current object reacting
	 *  @param {number} state - The state ID
	 *  @returns {number} The number of node to pass
	 */
	update(currentState: Record<string, any>, object: MapObject, state: number): number {
		this.windowChoices.update();
		if (this.isStockChoiceIndex && currentState.index >= 0) {
			if (this.stockChoiceIndexVariable.kind === DYNAMIC_VALUE_KIND.LOCAL_VARIABLE) {
				ReactionInterpreter.currentReaction.localVariables.set(
					this.stockChoiceIndexVariable.value as string,
					currentState.index,
				);
			} else {
				Game.current.variables.set(this.stockChoiceIndexVariable.getValue(true) as number, currentState.index);
			}
		}
		return currentState.index + 1;
	}

	/**
	 *  Returns the number of node to pass.
	 *  @returns {number}
	 */
	goToNextCommand(): number {
		return 1;
	}

	/**
	 *  First key press handle for the current stack.
	 *  @param {Record<string, any>} - currentState The current state of the event
	 *  @param {number} key - The key ID pressed
	 */
	onKeyPressed(currentState: Record<string, any>, key: string) {
		this.action(currentState, true, { key: key });
	}

	/**
	 *  Key pressed repeat handle for the current stack, but with
	 *  a small wait after the first pressure (generally used for menus).
	 *  @param {Record<string, any>}} - currentState The current state of the event
	 *  @param {number} key - The key ID pressed
	 */
	onKeyPressedAndRepeat(currentState: Record<string, any>, key: string): boolean {
		this.move(currentState, true, { key: key });
		return true;
	}

	/**
	 *  @inheritdoc
	 */
	onMouseMove(currentState: Record<string, any>, x: number, y: number) {
		this.move(currentState, false, { x: x, y: y });
	}

	/**
	 *  @inheritdoc
	 */
	onMouseUp(currentState: Record<string, any>, x: number, y: number) {
		this.action(currentState, false, { x: x, y: y });
	}

	/**
	 *  Draw the HUD
	 *  @param {Record<string, any>} - currentState The current state of the event
	 */
	drawHUD(currentState?: Record<string, any>) {
		// Display text command if existing
		if (this.showText) {
			this.showText.drawHUD();
		}
		this.windowChoices.draw();
	}
}

export { DisplayChoice };
