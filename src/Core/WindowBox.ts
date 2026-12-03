/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Inputs, Platform, ScreenResolution, Utils } from '../Common';
import { Data, Graphic, Manager } from '../index';
import { Bitmap } from './Bitmap';
import { Rectangle } from './Rectangle';

/**
 * the window box options
 *
 * @interface WindowBoxOptions
 */
interface WindowBoxOptions {
	/**
	 *  The contents displayed inside the window.
	 *
	 *  @type {Graphic.Base}
	 *  @default null
	 *  @memberof WindowBoxOption
	 */
	content?: Graphic.Base;
	/**
	 *  The window padding
	 *
	 *  @type {number[]}
	 *  @default [0,0,0,0]
	 *  @memberof WindowBoxOption
	 */
	padding?: number[];
	/**
	 *  If enabled the contents will be cut according to the padding size.
	 *
	 *  @type {boolean}
	 *  @default true
	 *  @memberof WindowBoxOption
	 */
	limitContent?: boolean;
	/**
	 *  Indicate if selected.
	 *
	 *  @type {boolean}
	 *  @default false
	 *  @memberof WindowBoxOption
	 */
	selected?: boolean;
	/**
	 *  If enabled, contents taller than the window can be scrolled (auto
	 *  scroll, menu scroll keys and mouse wheel) and a scrollbar is drawn.
	 *
	 *  @type {boolean}
	 *  @default false
	 *  @memberof WindowBoxOption
	 */
	scrollable?: boolean;
}

/**
 *  The auto scroll steps of a scrollable window box.
 */
enum AUTO_SCROLL_STEP {
	WAIT_TOP,
	SCROLL_DOWN,
	WAIT_BOTTOM,
	SCROLL_UP,
}

/**
 * The class for window boxes.
 *
 * @class WindowBox
 * @extends {Bitmap}
 */
class WindowBox extends Bitmap {
	public static readonly NONE_PADDING = [0, 0, 0, 0];
	public static readonly VERY_SMALL_PADDING_BOX = [8, 8, 8, 8];
	public static readonly SMALL_PADDING_BOX = [15, 15, 15, 15];
	public static readonly MEDIUM_PADDING_BOX = [30, 30, 30, 30];
	public static readonly HUGE_PADDING_BOX = [45, 45, 45, 45];
	public static readonly DIALOG_PADDING_BOX = [45, 75, 45, 75];
	public static readonly SMALL_SLOT_PADDING = [15, 8, 15, 8];
	public static readonly SMALL_SLOT_HEIGHT = 45;
	public static readonly LARGE_SLOT_WIDTH = 500;
	public static readonly MEDIUM_SLOT_WIDTH = 400;
	public static readonly SMALL_SLOT_WIDTH = 200;
	public static readonly MEDIUM_SLOT_HEIGHT = 60;
	public static readonly LARGE_SLOT_HEIGHT = 90;
	public static AUTO_SCROLL_WAIT_TOP = 2000;
	public static AUTO_SCROLL_WAIT_BOTTOM = 2000;
	public static AUTO_SCROLL_SPEED = 25;
	public static AUTO_SCROLL_UP_SPEED = 150;
	public static KEY_SCROLL_SPEED = 300;
	public static WHEEL_SCROLL_FACTOR = 0.5;
	public static SCROLLBAR_WIDTH = 4;
	public static SCROLLBAR_MIN_THUMB = 16;

	public content: Graphic.Base;
	public padding: number[];
	public limitContent: boolean;
	public bordersOpacity: number;
	public backgroundOpacity: number;
	public selected: boolean;
	public bordersVisible: boolean;
	public contentDimension: number[];
	public windowDimension: number[];
	public scrollable: boolean;
	public scrollY: number = 0;
	public scrollMax: number = 0;
	public scrollContentHeight: number = 0;
	public scrollContent: Graphic.Base = null;
	public autoScrollStep: AUTO_SCROLL_STEP = AUTO_SCROLL_STEP.WAIT_TOP;
	public autoScrollTime: number = 0;
	public autoScrollDisabled: boolean = false;

	/**
	 *
	 * @param {number} x - The x coordinates
	 * @param {number} y - The y coordinates
	 * @param {number} w - The width coordinates
	 * @param {number} h - The height coordinates
	 * @param {WindowBoxOption} [options={}] - the window options
	 * @memberof WindowBox
	 */
	constructor(x: number, y: number, w: number, h: number, options: WindowBoxOptions = {}) {
		super(x, y, w, h);
		this.content = Utils.valueOrDefault(options.content, null);
		this.padding = Utils.valueOrDefault(options.padding, [0, 0, 0, 0]);
		this.limitContent = Utils.valueOrDefault(options.limitContent, true);
		this.selected = Utils.valueOrDefault(options.selected, false);
		this.scrollable = Utils.valueOrDefault(options.scrollable, false);
		this.updateDimensions();
		this.bordersOpacity = 1;
		this.backgroundOpacity = 1;
		this.bordersVisible = true;
	}

	/**
	 *  Set the x value.
	 *  @param {number} x - The x value
	 */
	setX(x: number) {
		super.setX(x);
		if (this.padding) {
			this.updateDimensions();
		}
	}

	/**
	 *  Set the y value.
	 *  @param {number} y - The y value
	 */
	setY(y: number) {
		super.setY(y);
		if (this.padding) {
			this.updateDimensions();
		}
	}

	/**
	 *  Set the w value.
	 *  @param {number} w - The w value
	 */
	setW(w: number) {
		super.setW(w);
		if (this.padding) {
			this.updateDimensions();
		}
	}

	/**
	 *  Set the h value.
	 *  @param {number} h - The h value
	 */
	setH(h: number) {
		super.setH(h);
		if (this.padding) {
			this.updateDimensions();
		}
	}

	/**
	 *  Update the content and window dimensions.
	 */
	updateDimensions() {
		// Setting content dimensions
		this.contentDimension = [
			ScreenResolution.getScreenX(this.oX + this.padding[0]),
			ScreenResolution.getScreenY(this.oY + this.padding[1]),
			ScreenResolution.getScreenX(this.oW - 2 * this.padding[2]),
			ScreenResolution.getScreenY(this.oH - 2 * this.padding[3]),
		];

		// Adjusting dimensions
		this.windowDimension = [this.oX, this.oY, this.oW, this.oH];
	}

	/**
	 *  Update the content.
	 */
	update() {
		if (this.content) {
			this.content.update();
		}
		if (this.scrollable) {
			this.updateScroll();
		}
	}

	/**
	 *  Reset the scroll to the top and restart the auto scroll.
	 */
	resetScroll() {
		this.scrollY = 0;
		this.autoScrollStep = AUTO_SCROLL_STEP.WAIT_TOP;
		this.autoScrollTime = 0;
		this.autoScrollDisabled = false;
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Set the scroll position (clamped).
	 *  @param {number} y - The scroll position in screen pixels
	 */
	setScrollY(y: number) {
		y = Math.max(0, Math.min(this.scrollMax, y));
		if (y !== this.scrollY) {
			this.scrollY = y;
			Manager.Stack.requestPaintHUD = true;
		}
	}

	/**
	 *  Get the screen y coordinates of the visible area of the content.
	 *  @returns {[number, number]}
	 */
	getScrollClip(): [number, number] {
		return [
			ScreenResolution.getScreenY(this.oY + this.padding[1] / 3),
			ScreenResolution.getScreenY(this.oY + this.oH - this.padding[3] / 3),
		];
	}

	/**
	 *  Update the scroll according to inputs or auto scroll.
	 */
	updateScroll() {
		if (this.content !== this.scrollContent) {
			this.scrollContent = this.content;
			this.resetScroll();
		}
		if (this.scrollMax <= 0) {
			return;
		}
		const elapsed = Manager.Stack.elapsedTime;

		// Manual scroll
		let delta = 0;
		const direction =
			(Data.Keyboards.isHeld(Data.Keyboards.menuControls.ScrollDown) ? 1 : 0) -
			(Data.Keyboards.isHeld(Data.Keyboards.menuControls.ScrollUp) ? 1 : 0);
		if (direction !== 0) {
			delta += (direction * ScreenResolution.getScreenY(WindowBox.KEY_SCROLL_SPEED) * elapsed) / 1000;
		}
		if (Inputs.wheelDeltaY !== 0 && this.isInside(Inputs.mouseX, Inputs.mouseY)) {
			delta += ScreenResolution.getScreenY(Inputs.wheelDeltaY * WindowBox.WHEEL_SCROLL_FACTOR);
			Inputs.wheelDeltaY = 0;
		}
		if (delta !== 0) {
			this.autoScrollDisabled = true;
			this.setScrollY(this.scrollY + delta);
			return;
		}
		if (this.autoScrollDisabled) {
			return;
		}

		// Auto scroll
		this.autoScrollTime += elapsed;
		switch (this.autoScrollStep) {
			case AUTO_SCROLL_STEP.WAIT_TOP:
				if (this.autoScrollTime >= WindowBox.AUTO_SCROLL_WAIT_TOP) {
					this.autoScrollStep = AUTO_SCROLL_STEP.SCROLL_DOWN;
				}
				break;
			case AUTO_SCROLL_STEP.SCROLL_DOWN:
				this.setScrollY(
					this.scrollY + (ScreenResolution.getScreenY(WindowBox.AUTO_SCROLL_SPEED) * elapsed) / 1000,
				);
				if (this.scrollY >= this.scrollMax) {
					this.autoScrollStep = AUTO_SCROLL_STEP.WAIT_BOTTOM;
					this.autoScrollTime = 0;
				}
				break;
			case AUTO_SCROLL_STEP.WAIT_BOTTOM:
				if (this.autoScrollTime >= WindowBox.AUTO_SCROLL_WAIT_BOTTOM) {
					this.autoScrollStep = AUTO_SCROLL_STEP.SCROLL_UP;
				}
				break;
			case AUTO_SCROLL_STEP.SCROLL_UP:
				this.setScrollY(
					this.scrollY - (ScreenResolution.getScreenY(WindowBox.AUTO_SCROLL_UP_SPEED) * elapsed) / 1000,
				);
				if (this.scrollY <= 0) {
					this.autoScrollStep = AUTO_SCROLL_STEP.WAIT_TOP;
					this.autoScrollTime = 0;
				}
				break;
		}
	}

	/**
	 *  Update the maximum scroll after the content was drawn.
	 */
	updateScrollMax(contentY: number, clipBottom: number) {
		this.scrollContentHeight = this.content.getContentHeight();
		const max = Math.max(0, Math.round(this.scrollContentHeight - (clipBottom - contentY)));
		if (max !== this.scrollMax) {
			this.scrollMax = max;
			this.scrollY = Math.min(this.scrollY, max);
			Manager.Stack.requestPaintHUD = true;
		}
	}

	/**
	 *  Draw the scrollbar in the right padding.
	 */
	drawScrollbar(clipTop: number, clipBottom: number) {
		const ctx = Platform.ctx;
		const width = ScreenResolution.getScreenMinXY(WindowBox.SCROLLBAR_WIDTH);
		const x = ScreenResolution.getScreenX(this.oX + this.oW - this.padding[2] / 2) - width / 2;
		const trackHeight = clipBottom - clipTop;
		const visible = trackHeight / (trackHeight + this.scrollMax);
		const thumbHeight = Math.max(
			ScreenResolution.getScreenMinXY(WindowBox.SCROLLBAR_MIN_THUMB),
			trackHeight * visible,
		);
		const thumbY = clipTop + ((trackHeight - thumbHeight) * this.scrollY) / this.scrollMax;
		ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
		ctx.fillRect(x, clipTop, width, trackHeight);
		ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
		ctx.fillRect(x, thumbY, width, thumbHeight);
	}

	/**
	 *  Draw the window.
	 *  @param {boolean} [isChoice=false] - Indicate if this window box is used
	 *  for a window choices
	 *  @param {number[]} [windowDimension - = this.windowDimension] Dimensions
	 *  of the window
	 *  @param {number[]} [contentDimension - = this.contentDimension] Dimension
	 *  of content
	 */
	draw(
		isChoice: boolean = false,
		windowDimension: number[] = this.windowDimension,
		contentDimension: number[] = this.contentDimension,
	) {
		// Content behind
		if (this.content) {
			this.content.drawBehind(contentDimension[0], contentDimension[1], contentDimension[2], contentDimension[3]);
		}

		// Draw box
		Data.Systems.getCurrentWindowSkin().drawBox(
			Rectangle.createFromArray(windowDimension), // to improve
			this.selected,
			this.bordersVisible,
		);

		// Draw content
		if (this.content && this.scrollable && !isChoice) {
			const [clipTop, clipBottom] = this.getScrollClip();
			Platform.ctx.save();
			Platform.ctx.beginPath();
			Platform.ctx.rect(contentDimension[0], clipTop, contentDimension[2], clipBottom - clipTop);
			Platform.ctx.clip();
			this.content.draw(
				contentDimension[0],
				contentDimension[1] - this.scrollY,
				contentDimension[2],
				contentDimension[3],
			);
			Platform.ctx.restore();
			this.updateScrollMax(contentDimension[1], clipBottom);
			if (this.scrollMax > 0) {
				this.drawScrollbar(clipTop, clipBottom);
			}
		} else if (this.content) {
			if (!isChoice && this.limitContent) {
				Platform.ctx.save();
				Platform.ctx.beginPath();
				Platform.ctx.rect(
					contentDimension[0],
					ScreenResolution.getScreenY(this.oY),
					contentDimension[2],
					ScreenResolution.getScreenY(this.oH),
				);
				Platform.ctx.clip();
			}
			if (isChoice) {
				this.content.drawChoice(
					contentDimension[0],
					contentDimension[1],
					contentDimension[2],
					contentDimension[3],
				);
			} else {
				this.content.draw(contentDimension[0], contentDimension[1], contentDimension[2], contentDimension[3]);
			}
			if (!isChoice && this.limitContent) {
				Platform.ctx.restore();
			}
		}
	}
}

export { WindowBox };
export type { WindowBoxOptions };
