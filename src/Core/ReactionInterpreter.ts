/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Platform } from '../Common';
import { EventCommand, Manager, Model, Scene } from '../index';
import { MapObject, Node } from './index';

/** @class
 *  A reaction command interpreter.
 *  @param {MapObject} sender - Current event sender (null for System events)
 *  @param {System.Reaction} reaction - Current reaction excecuted (only one per
 *  state)
 *  @param {MapObject} object - Current map object
 *  @param {number} state - Current state of map object reaction
 *  @param {Model.DynamicValue[]} parameters - All the parameters coming with
 *  this reaction
 *  @param {[Model.Event, number]} - event The current time events
 *  @param {Node} [command=reaction.getFirstCommand()] - The current command (by
 *  default the first reaction command)
 */
class ReactionInterpreter {
	public static currentObject: MapObject;
	public static currentParameters: Map<number, Model.DynamicValue>;
	public static currentReaction: ReactionInterpreter;
	public static executing: ReactionInterpreter = null;
	public static blockingHero: boolean;

	public currentSender: MapObject;
	public currentReaction: Model.Reaction;
	public currentMapObject: MapObject;
	public currentState: number;
	public currentParameters: Map<number, Model.DynamicValue>;
	public currentCommand: Node;
	public currentCommandState: Record<string, any>;
	public currentTimeState: [Model.Event, number];
	public localVariables: Map<string, unknown>;
	public isInMainMenu: boolean;
	public originMapID: number;
	public stopRequested: boolean = false;
	public pendingInitialize: boolean = false;
	public pausingMove: boolean = false;

	constructor(
		sender: MapObject,
		reaction: Model.Reaction,
		object: MapObject,
		state: number,
		parameters?: Map<number, Model.DynamicValue>,
		event?: [Model.Event, number],
		command: Node = reaction.getFirstCommand(),
		localVariables?: Map<string, unknown>,
	) {
		this.currentSender = sender;
		this.currentReaction = reaction;
		this.currentMapObject = object;
		this.currentState = state;
		this.currentParameters = parameters;
		this.currentCommand = command;
		this.localVariables = localVariables ?? new Map();
		this.updateObjectParameters();
		this.currentCommandState = this.currentCommand === null ? null : this.currentCommand.data.initialize();
		this.currentTimeState = event;
		this.isInMainMenu = Manager.Stack.isInMainMenu;
		this.originMapID = Scene.Map.current?.id;
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Check if the current reaction is finished (no more commands to excecute).
	 *  @returns {boolean}
	 */
	isFinished(): boolean {
		return this.currentCommand === null || this.currentCommand.data === null;
	}

	/**
	 *  Check if the command can be executed.
	 *  @returns {boolean}
	 */
	canExecute(): boolean {
		return this.isInMainMenu || this.isInMainMenu === Manager.Stack.isInMainMenu;
	}

	/**
	 *  Update current object and parameters (for variables).
	 */
	updateObjectParameters() {
		// Update for getValue() in Model.DynamicValue
		ReactionInterpreter.currentObject = this.currentMapObject;
		ReactionInterpreter.currentParameters = this.currentParameters;
	}

	/**
	 *  Update if finished.
	 */
	updateFinish() {
		if (this.currentTimeState) {
			this.currentTimeState[1] = new Date().getTime();
		}
		if (this.pausingMove && this.currentMapObject && this.currentMapObject.movingState !== null) {
			this.currentMapObject.movingState.pause = false;
		}
		this.currentMapObject = null;
		this.currentReaction = null;
	}

	/**
	 *  Update the current commands
	 */
	update() {
		if (this.isFinished() || Scene.Map.current.loading || !this.canExecute()) {
			return;
		}
		ReactionInterpreter.currentReaction = this;
		if (this.pendingInitialize) {
			this.pendingInitialize = false;
			this.updateObjectParameters();
			this.currentCommandState = this.currentCommand.data.initialize();
		}
		let directNode = true;
		let interpreter: ReactionInterpreter, newCommand: Node;
		while (directNode) {
			if (this.stopRequested && this.canStop()) {
				this.currentCommand = null;
				break;
			}
			if (this.currentCommand.data.parallel) {
				interpreter = new ReactionInterpreter(
					this.currentSender,
					this.currentReaction,
					this.currentMapObject,
					this.currentState,
					this.currentParameters,
					this.currentTimeState,
					this.currentCommand,
					this.localVariables,
				);
				interpreter.currentCommandState.parallel = true;
				Scene.Map.current.parallelCommands.push(interpreter);
			}
			newCommand = this.updateCommand();
			if (newCommand !== this.currentCommand) {
				Manager.Stack.requestPaintHUD = true;
				this.currentCommand = newCommand;
				if (this.currentCommand === null) {
					directNode = false;
				} else if (Scene.Map.current.loading) {
					this.currentCommandState = null;
					this.pendingInitialize = true;
					directNode = false;
				} else {
					this.currentCommandState = this.currentCommand.data.initialize();
					directNode = true;
				}
			} else {
				directNode = false;
			}
		}
	}

	canStop(): boolean {
		if (!(this.currentCommand.data instanceof EventCommand.MoveObject)) {
			return true;
		}
		const state = this.currentCommandState;
		if (!state) {
			return true;
		}
		if (state.distance > 0 || state.position !== null || state.currentTime !== -1 || state.commandState !== null) {
			return false;
		}
		const object: MapObject = state.object;
		if (object && object.previousMoveCommand === this.currentCommand.data) {
			object.previousMoveCommand = null;
			object.previousOrientation = null;
			object.otherMoveCommand = null;
		}
		return true;
	}

	/**
	 *  Update a command and return the next command to excecute (if finished)
	 *  @returns {Node}
	 */
	updateCommand(): Node {
		if (this.currentMapObject?.removed) {
			return null;
		}
		if (Scene.Map.current.loading) {
			return this.currentCommand;
		}
		if (this.stopRequested && this.canStop()) {
			return null;
		}
		this.updateObjectParameters();

		if (this.currentCommand.data.disabled) {
			if (typeof this.currentCommand.data.goToNextCommand === 'function') {
				return this.goToNextCommand(this.currentCommand);
			}
			return this.endOfBlock(this.currentCommand, this.currentCommand.next);
		}

		// Update can return different type of values
		ReactionInterpreter.currentReaction = this;
		const previousExecuting = ReactionInterpreter.executing;
		ReactionInterpreter.executing = this;
		let result: number;
		try {
			result = this.currentCommand.data.update(this.currentCommandState, this.currentMapObject, this.currentState);
		} finally {
			ReactionInterpreter.executing = previousExecuting;
		}
		let value = null;

		// If the value is a string, then it can only be a label call
		if (typeof result === 'string') {
			let tab: [Model.DynamicValue, Node];
			for (let i = 0, l = this.currentReaction.labels.length; i < l; i++) {
				tab = this.currentReaction.labels[i];
				if (result === (tab[0].getValue() as string)) {
					return tab[1].next;
				}
			}
		} else {
			/* Else, that means it's a number which represents the number 
            of nodes to skip */
			// If entering in a node
			if (result === -1) {
				if (this.currentCommand.firstChild === null) {
					return this.endOfBlock(new Node(this.currentCommand, null), null);
				} else {
					value = this.currentCommand.firstChild;
				}
			} else if (result === -2) {
				// If leaving last while node
				let whileNode = this.currentCommand.parent;
				while (whileNode !== null) {
					if (whileNode.data instanceof EventCommand.While) {
						return this.goToNextCommand(whileNode);
					}
					whileNode = whileNode.parent;
				}
				/* If going here, that means there is no parent while...
                bring error */
				Platform.showErrorMessage('Error: there is a breaking loop that is not inside a loop.');
			} else if (result === -3) {
				// If stopping the reaction
				return null;
			} else {
				// If positive number, then it's the number of nodes to skip
				value = this.currentCommand;
				for (let j = 1; j <= result; j++) {
					value = value.next;
				}
			}
		}
		return this.endOfBlock(this.currentCommand, value);
	}

	/**
	 *  Update a command that corresponds to the end of a block and return the
	 *  next command to excecute (if finished).
	 *  @param {Node} command - The command before updating
	 *  @param {Node} value - The next command after updating
	 *  @returns {Node}
	 */
	endOfBlock(command: Node, value: Node): Node {
		if (value === null) {
			if (command.parent.parent === null) {
				// If end of the event
				return null;
			} else {
				// Else, it's only the end of a bloc of instructions
				// If while...
				if (command.parent.data instanceof EventCommand.While) {
					return command.parent; // Redo the while command
				} else if (command.parent.data instanceof EventCommand.Choice) {
					// If choice, search end choice command
					let next = command.parent;
					while (next.data !== null) {
						next = next.next;
					}
					return this.endOfBlock(command.parent, next.next);
				} else {
					/* If condition, or other instruction bloc, leave it
                    and go to next command */
					return this.goToNextCommand(command.parent);
				}
			}
		}
		return value;
	}

	/**
	 *  After the end of a block, go to the next command.
	 *  @param {Node} command - The command before updating
	 *  @returns {Node}
	 */
	goToNextCommand(node: Node): Node {
		let value = node;
		for (let i = 1, l = node.data.goToNextCommand(); i <= l; i++) {
			value = value.next;
		}
		return this.endOfBlock(node, value);
	}

	/**
	 *  First key press handle for the current command
	 *  @param {number} key - The key ID pressed
	 */
	onKeyPressed(key: string) {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			this.currentCommand.data.onKeyPressed(this.currentCommandState, key);
		}
	}

	/**
	 *  First key release handle for the current command.
	 *  @param {number} key - The key ID released
	 */
	onKeyReleased(key: string) {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			this.currentCommand.data.onKeyReleased(this.currentCommandState, key);
		}
	}

	/**
	 *  Key pressed repeat handle for the current command.
	 *  @param {number} key - The key ID pressed
	 *  @returns {boolean} false if the other keys are blocked after it
	 */
	onKeyPressedRepeat(key: string): boolean {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			return this.currentCommand.data.onKeyPressedRepeat(this.currentCommandState, key);
		}
		return true;
	}

	/**
	 *  Key pressed repeat handle for the current command, but with a small
	 *  wait after the first pressure (generally used for menus).
	 *  @param {number} key - The key ID pressed
	 *  @returns {boolean} false if the other keys are blocked after it
	 */
	onKeyPressedAndRepeat(key: string): boolean {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			return this.currentCommand.data.onKeyPressedAndRepeat(this.currentCommandState, key);
		}
		return true;
	}

	/**
	 *  Mouse down handle for the current command.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseDown(x: number, y: number) {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			return this.currentCommand.data.onMouseDown(this.currentCommandState, x, y);
		}
	}

	/**
	 *  Mouse move handle for the current command.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseMove(x: number, y: number) {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			return this.currentCommand.data.onMouseMove(this.currentCommandState, x, y);
		}
	}

	/**
	 *  Mouse up handle for the current command.
	 *  @param {number} x - The x mouse position on screen
	 *  @param {number} y - The y mouse position on screen
	 */
	onMouseUp(x: number, y: number) {
		if (!this.isFinished() && !Scene.Map.current.loading && !this.pendingInitialize && this.canExecute()) {
			return this.currentCommand.data.onMouseUp(this.currentCommandState, x, y);
		}
	}

	/**
	 *  Draw HUD for the current command
	 */
	drawHUD() {
		if (this.currentCommand && this.currentCommand.data && !this.pendingInitialize) {
			this.currentCommand.data.drawHUD(this.currentCommandState);
		}
	}
}

export { ReactionInterpreter };
