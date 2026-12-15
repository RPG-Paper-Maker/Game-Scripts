/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { SONG_KIND } from '../Common';
import { MapObject } from '../Core';
import { EventCommand } from '../index';
import { Base } from './Base';

/** @class
 *  An event command for stopping the background sound.
 *  @extends EventCommand.Base
 *  @param {any[]} command - Direct JSON command to parse
 */
class StopBackgroundSound extends Base {
	constructor(command: any[]) {
		super();

		EventCommand.StopMusic.parseStopSong(this, command, SONG_KIND.BACKGROUND_SOUND);
		this.parallel = true;
	}

	/**
	 *  Initialize the current state.
	 *  @returns {Record<string, any>} The current state
	 */
	initialize(): Record<string, any> {
		return EventCommand.StopMusic.initializeStopSong(this, SONG_KIND.BACKGROUND_SOUND);
	}

	/**
	 *  Update and check if the event is finished.
	 *  @param {Record<string, any>} - currentState The current state of the event
	 *  @param {MapObject} object - The current object reacting
	 *  @param {number} state - The state ID
	 *  @returns {number} The number of node to pass
	 */
	update(currentState: Record<string, any>, object: MapObject, state: number): number {
		const stopped = EventCommand.StopMusic.stopSong(this, SONG_KIND.BACKGROUND_SOUND, currentState);
		return currentState.parallel ? stopped : 1;
	}
}

export { StopBackgroundSound };
