/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { ALIGN, ALIGN_VERTICAL, Constants } from '../Common';
import { Base } from './Base';
import { Text } from './Text';

/** @class
 *  A debug list line with a left and a right text, and a details text for the information window.
 *  @extends Graphic.Base
 */
class DebugLine extends Base {
	public static LEFT_RATIO = 0.6;

	public graphicLeft: Text;
	public graphicRight: Text;
	public graphicDetails: Text;

	constructor(left: string, right: string, details: string) {
		super();
		this.graphicLeft = new Text(left);
		this.graphicLeft.ellipsis = true;
		this.graphicRight = new Text(right, { align: ALIGN.RIGHT });
		this.graphicRight.ellipsis = true;
		this.graphicDetails = new Text(details, {
			verticalAlign: ALIGN_VERTICAL.TOP,
			fontSize: Constants.MEDIUM_FONT_SIZE,
		});
	}

	/**
	 *  @inheritdoc
	 */
	getContentHeight(): number {
		return this.graphicDetails.textHeight;
	}

	/**
	 *  Drawing the line in a choice box.
	 */
	drawChoice(x: number, y: number, w: number, h: number) {
		const wLeft = w * DebugLine.LEFT_RATIO;
		this.graphicLeft.draw(x, y, wLeft, h);
		this.graphicRight.draw(x + wLeft, y, w - wLeft, h);
	}

	/**
	 *  Drawing the details.
	 */
	draw(x: number, y: number, w: number, h: number) {
		this.graphicDetails.draw(x, y, w, h);
	}
}

export { DebugLine };
