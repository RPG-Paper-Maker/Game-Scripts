/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Platform } from '../Common';
import { Core, Data, Model, Scene } from '../index';
import { Stack } from './Stack';

/**
 * A variable change registered in test mode.
 */
export type VariableLog = {
	id: number;
	before: unknown;
	after: unknown;
	time: number;
	mapID: number | null;
	mapName: string;
	scene: string;
	objectID: number | null;
	objectName: string;
	reaction: string;
	command: string;
	line: number | null;
};

/**
 * Game variables map logging every change in {@link Debug.logs}.
 */
class VariablesMap extends Map<number, unknown> {
	public tracking: boolean;

	constructor(entries?: Iterable<readonly [number, unknown]>) {
		super(entries);
		this.tracking = true;
	}

	set(id: number, value: unknown): this {
		if (this.tracking) {
			Debug.logVariable(id, this.get(id), value);
		}
		return super.set(id, value);
	}
}

/**
 * Debug tools only available in test mode (variables logs used by the debug scene).
 */
class Debug {
	public static MAX_LOGS = 300;
	public static logs: VariableLog[] = [];

	constructor() {
		throw new Error('This is a static class');
	}

	/**
	 * Check if debug tools are available (test mode only, never in deployed games).
	 */
	static isEnabled(): boolean {
		return !!Platform.IS_TEST;
	}

	/**
	 * Create the game variables map, tracking changes only in test mode.
	 */
	static createVariables(entries?: Iterable<readonly [number, unknown]>): Map<number, unknown> {
		return this.isEnabled() ? new VariablesMap(entries) : new Map(entries);
	}

	/**
	 * Register a variable change with the context it happened in.
	 */
	static logVariable(id: number, before: unknown, after: unknown) {
		if (Object.is(before, after)) {
			return;
		}
		const interpreter = Core.ReactionInterpreter.executing;
		const object = interpreter?.currentMapObject ?? null;
		const map = Scene.Map.current;
		this.logs.push({
			id: id,
			before: before,
			after: after,
			time: Core.Game.current?.playTime?.getSeconds() ?? 0,
			mapID: map?.id ?? null,
			mapName: map?.mapProperties?.name?.() ?? '',
			scene: Stack.top?.constructor.name ?? '',
			objectID: object?.system?.id ?? null,
			objectName: object?.system?.name ?? '',
			reaction: interpreter ? this.getReactionName(interpreter) : '',
			command: interpreter?.currentCommand?.data ? this.getCommandName(interpreter.currentCommand.data) : '',
			line: interpreter?.currentCommand?.data?.line ?? null,
		});
		if (this.logs.length > this.MAX_LOGS) {
			this.logs.splice(0, this.logs.length - this.MAX_LOGS);
		}
	}

	/**
	 * Get a readable name for an interpreter reaction (common reaction or object event and state).
	 */
	static getReactionName(interpreter: Core.ReactionInterpreter): string {
		const reaction = interpreter.currentReaction;
		if (!reaction) {
			return '';
		}
		if (reaction instanceof Model.CommonReaction) {
			return `Common reaction #${Data.CommonEvents.getCommonReactionID(reaction)}`;
		}
		const event = reaction.event;
		if (!event) {
			return '';
		}
		const kind = event.isSystem ? 'System' : 'User';
		const state = interpreter.currentState === undefined ? '' : `, state #${interpreter.currentState}`;
		return `${kind} event #${event.idEvent}${state}`;
	}

	/**
	 * Get a readable name for an event command class.
	 */
	static getCommandName(command: object): string {
		return command.constructor.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
	}

	/**
	 * Clear all the logs.
	 */
	static clearLogs() {
		this.logs = [];
	}

	/**
	 * Format a variable value for display.
	 */
	static formatValue(value: unknown): string {
		if (value === undefined) {
			return '(none)';
		}
		if (typeof value === 'string') {
			return `"${value}"`;
		}
		if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
			return String(value);
		}
		try {
			return JSON.stringify(value);
		} catch {
			return String(value);
		}
	}

	/**
	 * Check if a value is a number with decimals.
	 */
	static isDecimal(value: unknown): boolean {
		return typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value);
	}
}

export { Debug, VariablesMap };
