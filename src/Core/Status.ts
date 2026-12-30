/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Data, Model } from '..';
import { ALIGN, DYNAMIC_VALUE_KIND, PICTURE_KIND, ScreenResolution } from '../Common';
import { Battler } from './Battler';
import { Picture2D } from './Picture2D';

/** @class
 *  A status affected to a player.
 *  @param {number} id - The ID of the status
 */
class Status {
	public id: number;
	public system: Model.Status;
	public turn: number;
	public picture: Picture2D;

	constructor(id: number, turn: number = 0) {
		this.id = id;
		this.system = Data.Status.get(id);
		this.turn = turn;
		this.picture = Data.Pictures.getPictureCopy(PICTURE_KIND.ICONS, this.system.pictureID);
	}

	/**
	 *  Get message and replace target name.
	 *  @static
	 *  @param {Model.DynamicValue} message
	 *  @param {Battler} target
	 *  @returns {string}
	 */
	static getMessage(message: Model.DynamicValue, translations: Model.Localization, target: Battler): string {
		const translated =
			message.kind === DYNAMIC_VALUE_KIND.MESSAGE
				? (translations.names.get(Data.Settings.currentLanguage) ??
					translations.names.get(Data.Languages.getMainLanguageID()))
				: undefined;
		return (translated ?? (message.getValue() as string)).replace('[target]', target.player.name);
	}

	/**
	 *  Draw the status on top of battler.
	 *  @static
	 *  @param {Status[]} statusList
	 *  @param {number} x - The x position
	 *  @param {number} y - The y position
	 *  @param {Align} [align=ALIGN.LEFT]
	 */
	static drawList(statusList: Status[], x: number, y: number, align = ALIGN.LEFT) {
		const size = Status.getIconSize();
		const step = size + Status.getIconSpacing();
		const totalWidth = Math.max(0, statusList.length * step - Status.getIconSpacing());
		switch (align) {
			case ALIGN.CENTER:
				x -= totalWidth / 2;
				break;
			case ALIGN.RIGHT:
				x -= totalWidth;
				break;
		}
		for (const [i, status] of statusList.entries()) {
			status.draw(x + i * step, y - (size * 2) / 3);
		}
	}

	/**
	 *  Get the size of a status icon in screen pixels.
	 *  @static
	 *  @returns {number}
	 */
	static getIconSize(): number {
		return ScreenResolution.getScreenMinXY(Data.Systems.iconsSize * Data.Systems.statusIconsScale);
	}

	/**
	 *  Get the space between two status icons in screen pixels.
	 *  @static
	 *  @returns {number}
	 */
	static getIconSpacing(): number {
		return ScreenResolution.getScreenMinXY(Data.Systems.statusIconsSpacing);
	}

	/**
	 *  Get message when ally affected.
	 *  @param {Battler} target
	 *  @returns {string}
	 */
	getMessageAllyAffected(target: Battler): string {
		return Status.getMessage(this.system.messageAllyAffected, this.system.messageAllyAffectedTranslations, target);
	}

	/**
	 *  Get message when enemy affected.
	 *  @param {Battler} target
	 *  @returns {string}
	 */
	getMessageEnemyAffected(target: Battler): string {
		return Status.getMessage(
			this.system.messageEnemyAffected,
			this.system.messageEnemyAffectedTranslations,
			target,
		);
	}

	/**
	 *  Get message when healed.
	 *  @param {Battler} target
	 *  @returns {string}
	 */
	getMessageHealed(target: Battler): string {
		return Status.getMessage(this.system.messageStatusHealed, this.system.messageStatusHealedTranslations, target);
	}

	/**
	 *  Get message when still affected.
	 *  @param {Battler} target
	 *  @returns {string}
	 */
	getMessageStillAffected(target: Battler): string {
		return Status.getMessage(
			this.system.messageStatusStillAffected,
			this.system.messageStatusStillAffectedTranslations,
			target,
		);
	}

	/**
	 *  Draw the status on top of battler.
	 *  @param {number} x - The x position
	 *  @param {number} y - The y position
	 */
	draw(x: number, y: number) {
		const iconSize = Data.Systems.iconsSize * Data.Systems.statusIconsScale;
		this.picture.draw({
			x: x,
			y: y,
			sx: this.system.pictureIndexX * Data.Systems.iconsSize,
			sy: this.system.pictureIndexY * Data.Systems.iconsSize,
			sw: Data.Systems.iconsSize,
			sh: Data.Systems.iconsSize,
			w: iconSize,
			h: iconSize,
		});
	}
}

export { Status };
