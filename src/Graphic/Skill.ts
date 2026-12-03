/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { ALIGN, Constants, ScreenResolution } from '../Common';
import { Core, Data, Graphic, Model } from '../index';
import { Base } from './Base';

/** @class
 *  The graphic displaying the player skills informations in skill menu.
 *  @extends Graphic.Base
 *  @param {Skill} skill - The current selected skill
 */
class Skill extends Base {
	public system: Model.Skill;
	public graphicName: Graphic.TextIcon;
	public graphicCost: Graphic.Text;
	public graphicInformations: Graphic.SkillItem;

	constructor(skill: Core.Skill, possible = true) {
		super();

		this.system = Data.Skills.get(skill.id);
		const colorOpts = possible ? {} : { color: Model.Color.GREY };
		this.graphicName = Graphic.TextIcon.createFromSystem(this.system.name(), this.system, {}, colorOpts);
		this.graphicCost = new Graphic.Text(this.system.getCostString(), { align: ALIGN.RIGHT, ...colorOpts });
		this.graphicCost.ellipsis = true;
		this.graphicInformations = new Graphic.SkillItem(this.system);
	}

	/**
	 *  Drawing the skill in choice box.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position to draw graphic
	 *  @param {number} w - The width dimention to draw graphic
	 *  @param {number} h - The height dimention to draw graphic
	 */
	drawChoice(x: number, y: number, w: number, h: number) {
		const offset = this.graphicName.getWidth() + ScreenResolution.getScreenX(Constants.MEDIUM_SPACE);
		this.graphicName.draw(x, y, w, h);
		this.graphicCost.draw(x + offset, y, w - offset, h);
	}

	/**
	 *  Drawing the skill description.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position to draw graphic
	 *  @param {number} w - The width dimention to draw graphic
	 *  @param {number} h - The height dimention to draw graphic
	 */
	draw(x: number, y: number, w: number, h: number) {
		const costOffset = this.graphicCost.textWidth + ScreenResolution.getScreenX(Constants.MEDIUM_SPACE);
		this.graphicInformations.draw(x, y, w, h, costOffset);
		this.graphicCost.draw(x, y, w, 0);
	}

	/**
	 *  @inheritdoc
	 */
	getContentHeight(): number {
		return this.graphicInformations.getContentHeight();
	}
}

export { Skill };
