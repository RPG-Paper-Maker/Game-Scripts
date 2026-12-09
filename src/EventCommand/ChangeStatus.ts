/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Model } from '..';
import { Game, MapObject, Player } from '../Core';
import { Base } from './Base';

/** @class
 *  An event command for changing status.
 *  @extends EventCommand.Base
 */
class ChangeStatus extends Base {
	public selection: number;
	public heInstanceID: Model.DynamicValue;
	public groupIndex: number;
	public operation: number;
	public statusID: Model.DynamicValue;

	constructor(command: any[]) {
		super();

		const iterator = {
			i: 0,
		};

		// Selection
		this.selection = command[iterator.i++];
		switch (this.selection) {
			case 0:
				this.heInstanceID = Model.DynamicValue.createValueCommand(command, iterator);
				break;
			case 1:
				this.groupIndex = command[iterator.i++];
				break;
		}

		// Operation
		this.operation = command[iterator.i++];

		// Status
		this.statusID = Model.DynamicValue.createValueCommand(command, iterator);
	}

	/**
	 *  Update and check if the event is finished.
	 *  @param {Record<string, any>} - currentState The current state of the event
	 *  @param {MapObject} object - The current object reacting
	 *  @param {number} state - The state ID
	 *  @returns {number} The number of node to pass
	 */
	update(currentState: Record<string, any>, object: MapObject, state: number): number {
		const statusID = this.statusID.getValue() as number;
		let targets: Player[];
		switch (this.selection) {
			case 0:
				targets = Game.current.getHeroTargetsByInstanceID(this.heInstanceID.getValue() as number, 'Change status');
				break;
			case 1:
				targets = Game.current.getTeam(this.groupIndex);
				break;
		}
		let target: Player;
		for (let i = 0, l = targets.length; i < l; i++) {
			target = targets[i];
			switch (this.operation) {
				case 0:
					target.addStatus(statusID);
					break;
				case 1:
					target.removeStatus(statusID);
					break;
			}
		}
		return 1;
	}
}

export { ChangeStatus };
