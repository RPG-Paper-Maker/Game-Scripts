/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { ALIGN, ALIGN_VERTICAL, Constants, PICTURE_KIND, ScreenResolution } from '../Common';
import { Picture2D } from '../Core';
import { Data, Graphic, Model } from '../index';
import { Base } from './Base';

/** @class
 *  The graphic for skill or item displaying.
 *  @extends Graphic.Base
 *  @param {System.CommonSkillItem} system
 */
class SkillItem extends Base {
	public system: Model.CommonSkillItem;
	public graphicElements: Picture2D[];
	public graphicName: Graphic.TextIcon;
	public graphicType: Graphic.Text;
	public graphicDescription: Graphic.Text;
	public graphicTarget: Graphic.Text;
	public graphicEffects: Graphic.Text[];
	public graphicCharacteristics: Graphic.Text[];
	public contentHeight: number = 0;

	constructor(system: Model.CommonSkillItem) {
		super();

		this.system = system;
		// All the graphics
		this.graphicElements = [];
		this.graphicName = Graphic.TextIcon.createFromSystem(system.name(), this.system);
		this.graphicName.graphicText.ellipsis = true;
		if (this.system.hasType) {
			this.graphicType = new Graphic.Text(system.getType().name(), {
				fontSize: Constants.MEDIUM_FONT_SIZE,
			});
		}
		this.graphicDescription = new Graphic.Text(system.description.name(), {
			verticalAlign: ALIGN_VERTICAL.TOP,
		});
		if (this.system.hasTARGET_KIND) {
			this.graphicTarget = new Graphic.Text(
				Data.Languages.extras.target.name() + ': ' + system.getTargetKindString(),
				{ align: ALIGN.RIGHT },
			);
		}
		this.graphicEffects = [];
		let i: number, l: number, effect: Model.Effect, txt: string, graphic: Graphic.Text, graphicIcon: Picture2D;
		for (i = 0, l = this.system.effects.length; i < l; i++) {
			effect = this.system.effects[i];
			txt = effect.toString();
			if (txt) {
				graphic = new Graphic.Text(txt);
				this.graphicEffects.push(graphic);
			}
			if (effect.isDamageElement) {
				const element = Data.BattleSystems.getElement(effect.damageElementID.getValue() as number);
				graphicIcon = Data.Pictures.getPictureCopy(PICTURE_KIND.ICONS, element.pictureID);
				graphicIcon.sx = element.pictureIndexX * Data.Systems.iconsSize;
				graphicIcon.sy = element.pictureIndexY * Data.Systems.iconsSize;
				this.graphicElements.push(graphicIcon);
				if (txt) {
					graphic['elementIcon'] = graphicIcon;
				}
			}
		}
		this.graphicCharacteristics = [];
		for (i = 0, l = this.system.characteristics.length; i < l; i++) {
			txt = this.system.characteristics[i].toString();
			if (txt) {
				this.graphicCharacteristics.push(new Graphic.Text(txt));
			}
		}
	}

	/**
	 *  Drawing the skill description.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position to draw graphic
	 *  @param {number} w - The width dimention to draw graphic
	 *  @param {number} h - The height dimention to draw graphic
	 */
	drawChoice(x: number, y: number, w: number, h: number) {
		this.draw(x, y, w, h);
	}

	/**
	 *  Drawing the skill description.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position to draw graphic
	 *  @param {number} w - The width dimention to draw graphic
	 *  @param {number} h - The height dimention to draw graphic
	 */
	draw(x: number, y: number, w: number, h: number, rightNameOffset: number = 0) {
		let offsetY = 0;
		const iconScreenSize = ScreenResolution.getScreenMinXY(Data.Systems.iconsSize) * 1.5;
		const nameOffset = this.graphicElements.length * (iconScreenSize + this.graphicName.space) + rightNameOffset;
		this.graphicName.draw(x, y, w - nameOffset, 0);
		offsetY += this.graphicName.getMaxHeight();
		if (this.system.hasTARGET_KIND) {
			this.graphicTarget.draw(x, y + offsetY, w, 0);
		}
		let offsetX = x + this.graphicName.getWidth() + this.graphicName.space;
		let i: number, l: number, graphic: Picture2D;
		for (i = 0, l = this.graphicElements.length; i < l; i++) {
			graphic = this.graphicElements[i];
			graphic.draw({
				x: offsetX,
				y: y - iconScreenSize / 2,
				sw: Data.Systems.iconsSize,
				sh: Data.Systems.iconsSize,
				w: Data.Systems.iconsSize * 1.5,
				h: Data.Systems.iconsSize * 1.5,
			});
			offsetX += iconScreenSize + this.graphicName.space;
		}
		if (this.system.hasType) {
			this.graphicType.draw(
				x + iconScreenSize + this.graphicName.space,
				y + offsetY,
				w,
				0,
			);
		}
		offsetY += ScreenResolution.getScreenY(Constants.MEDIUM_FONT_SIZE + Constants.LARGE_SPACE);
		this.graphicDescription.draw(x, y + offsetY, w, h);
		offsetY += this.graphicDescription.textHeight + ScreenResolution.getScreenY(Constants.LARGE_SPACE);
		let graphicText: Graphic.Text, pictureIcon: Picture2D;
		for (i = 0, l = this.graphicEffects.length; i < l; i++) {
			graphicText = this.graphicEffects[i];
			graphicText.draw(x, y + offsetY, w, 0);
			pictureIcon = graphicText['elementIcon'];
			if (pictureIcon) {
				graphicText.measureText();
				const iconScreenSize = ScreenResolution.getScreenMinXY(Data.Systems.iconsSize) * 1.5;
				pictureIcon.draw({
					x: Math.min(x + graphicText.textWidth + ScreenResolution.getScreenX(Constants.MEDIUM_SPACE), x + w - iconScreenSize),
					y: y + offsetY - iconScreenSize / 2,
					sw: Data.Systems.iconsSize,
					sh: Data.Systems.iconsSize,
					w: Data.Systems.iconsSize,
					h: Data.Systems.iconsSize,
				});
			}
			offsetY += graphicText.textHeight - graphicText.fontSize + ScreenResolution.getScreenY(Constants.MEDIUM_SPACE);
		}
		this.contentHeight = offsetY;
		offsetY += ScreenResolution.getScreenY(Constants.LARGE_SPACE);
		for (i = 0, l = this.graphicCharacteristics.length; i < l; i++) {
			graphicText = this.graphicCharacteristics[i];
			graphicText.draw(x, y + offsetY, w, 0);
			offsetY += graphicText.textHeight - graphicText.fontSize + ScreenResolution.getScreenY(Constants.MEDIUM_SPACE);
			this.contentHeight = offsetY;
		}
	}

	/**
	 *  @inheritdoc
	 */
	getContentHeight(): number {
		return this.contentHeight;
	}
}

export { SkillItem };
