/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Platform, ScreenResolution } from '../Common';
import { Status } from '../Core/Status';
import { Manager } from '../index';
import { Base } from './Base';

/** @class
 *  The graphic displaying a line of status icons, automatically scrolling when
 *  there is not enough space.
 *  @extends Graphic.Base
 *  @param {Status[]} [statusList=[]] - The status to display
 */
class StatusList extends Base {
	public static SCROLL_WAIT = 1500;
	public static SCROLL_SPEED = 40;
	public static SCROLL_BACK_SPEED = 150;

	public statusList: Status[];
	public scrollTime: number = 0;
	public scrollMax: number = 0;

	constructor(statusList: Status[] = []) {
		super();
		this.statusList = statusList;
	}

	/**
	 *  Restart the scroll from the first icon.
	 */
	resetScroll() {
		this.scrollTime = 0;
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Get the current scroll position in screen pixels.
	 *  @returns {number}
	 */
	getScroll(): number {
		if (this.scrollMax <= 0) {
			return 0;
		}
		const forward = (this.scrollMax / StatusList.SCROLL_SPEED) * 1000;
		const back = (this.scrollMax / StatusList.SCROLL_BACK_SPEED) * 1000;
		let time = this.scrollTime % (StatusList.SCROLL_WAIT * 2 + forward + back);
		let scroll = this.scrollMax;
		if (time < StatusList.SCROLL_WAIT + forward) {
			scroll *= Math.max(0, time - StatusList.SCROLL_WAIT) / forward;
		} else {
			time -= StatusList.SCROLL_WAIT * 2 + forward;
			scroll *= 1 - Math.max(0, time) / back;
		}
		return Math.round(ScreenResolution.getScreenMinXY(scroll));
	}

	/**
	 *  Update the scroll.
	 */
	update() {
		if (this.scrollMax <= 0) {
			this.scrollTime = 0;
			return;
		}
		const scroll = this.getScroll();
		this.scrollTime += Manager.Stack.elapsedTime;
		if (this.getScroll() !== scroll) {
			Manager.Stack.requestPaintHUD = true;
		}
	}

	/**
	 *  Drawing the status icons.
	 *  @param {number} x - The x position to draw graphic
	 *  @param {number} y - The y position of the center of the icons
	 *  @param {number} w - The available width (at least one icon is displayed)
	 *  @param {number} h - The height dimention to draw graphic
	 */
	draw(x: number, y: number, w: number, h: number) {
		const list = this.statusList.filter((status) => status.system.pictureID !== -1);
		if (list.length === 0) {
			this.scrollMax = 0;
			return;
		}
		const size = Status.getIconSize();
		const step = size + Status.getIconSpacing();
		const width = Math.max(size, w);
		const overflow = list.length * step - Status.getIconSpacing() - width;
		this.scrollMax = overflow > 1 ? overflow / ScreenResolution.getScreenMinXY(1) : 0;
		const scroll = this.getScroll();
		const top = Math.round(y - size / 2);
		Platform.ctx.save();
		if (this.scrollMax > 0) {
			Platform.ctx.beginPath();
			Platform.ctx.rect(Math.round(x), top, Math.ceil(width), Math.ceil(size) + 1);
			Platform.ctx.clip();
		}
		for (const [i, status] of list.entries()) {
			const offset = i * step - scroll;
			if (offset + size > 0 && offset < width) {
				status.draw(x + offset, top);
			}
		}
		Platform.ctx.restore();
	}
}

export { StatusList };
