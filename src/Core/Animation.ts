/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Battler } from '.';
import { Data, Manager, Model } from '..';
import { ANIMATION_EFFECT_CONDITION_KIND, PICTURE_KIND } from '../Common';
import { Picture2D } from './Picture2D';

/**
 * Runtime instance of an animation (plays, loops, draws, triggers sounds).
 */
export class Animation {
	public model: Model.Animation;
	public picture: Picture2D;
	public frame: number;
	public loop: boolean;
	/** Time in milliseconds not yet turned into frames. */
	public tick: number;
	/** Frames reached during the last update, for playing their sounds. */
	public reachedFrames: number[] = [];

	/** Maximum frames an update can advance, so a long freeze does not play many sounds at once. */
	public static MAX_FRAMES_PER_UPDATE = 6;

	constructor(id: number, loop: boolean = false) {
		this.model = Data.Animations.get(id);
		if (this.model) {
			this.picture = Data.Pictures.getPictureCopy(PICTURE_KIND.ANIMATIONS, this.model.pictureID);
			this.frame = 0;
			this.loop = loop;
			this.tick = Manager.Stack.FRAME_DURATION;
		}
	}

	/**
	 *  Update frame according to elapsed time, at 60 frames per second.
	 */
	update() {
		this.reachedFrames.length = 0;
		if (!this.model) {
			return;
		}
		const duration = Manager.Stack.FRAME_DURATION;
		this.tick = Math.min(this.tick + Manager.Stack.elapsedTime, duration * Animation.MAX_FRAMES_PER_UPDATE);
		while (this.tick >= duration) {
			this.tick -= duration;
			this.frame++;
			if (this.loop) {
				this.frame %= this.model.maxFrameID;
			}
			this.reachedFrames.push(this.frame);
		}
	}

	/**
	 *  Play the sounds of the frames reached during the last update.
	 */
	playSounds(conditionKind: ANIMATION_EFFECT_CONDITION_KIND) {
		for (const frame of this.reachedFrames) {
			this.model?.playSounds(frame, conditionKind);
		}
	}

	/**
	 *  Draw the animation on top of battler.
	 */
	draw(battler: Battler) {
		this.model?.draw(this.picture, this.frame, battler);
	}
}
