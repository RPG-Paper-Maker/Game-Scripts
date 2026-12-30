/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Mathf, Platform, ScreenResolution, Utils } from '../Common';
import { Frame, Game, MapObject, Position, ReactionInterpreter, StructSearchResult } from '../Core';
import { Data, Manager, Model, Scene } from '../index';
import { Base } from './Base';
import { StopMusic } from './StopMusic';

/** @class
 *  An event command for teleporting an object.
 *  @extends EventCommand.Base
 *  @param {any[]} command - Direct JSON command to parse
 */
class TeleportObject extends Base {
	public static TRANSITION_DURATION = 1000;

	public objectID: Model.DynamicValue;
	public objectIDPosition: Model.DynamicValue;
	public mapID: Model.DynamicValue;
	public x: Model.DynamicValue;
	public y: Model.DynamicValue;
	public yPlus: Model.DynamicValue;
	public z: Model.DynamicValue;
	public direction: number;
	public transitionStart: number;
	public transitionStartColor: Model.DynamicValue;
	public transitionEnd: number;
	public transitionEndColor: Model.DynamicValue;

	constructor(command: any[]) {
		super();

		const iterator = {
			i: 0,
		};

		// Object ID
		this.objectID = Model.DynamicValue.createValueCommand(command, iterator);

		// Position
		this.objectIDPosition = null;
		this.mapID = null;
		switch (command[iterator.i++]) {
			case 0:
				this.mapID = Model.DynamicValue.createNumber(command[iterator.i++]);
				this.x = Model.DynamicValue.createNumber(command[iterator.i++]);
				this.y = Model.DynamicValue.createNumber(command[iterator.i++]);
				this.yPlus = Model.DynamicValue.createNumber(command[iterator.i++]);
				this.z = Model.DynamicValue.createNumber(command[iterator.i++]);
				break;
			case 1:
				this.mapID = Model.DynamicValue.createValueCommand(command, iterator);
				this.x = Model.DynamicValue.createValueCommand(command, iterator);
				this.y = Model.DynamicValue.createValueCommand(command, iterator);
				this.yPlus = Model.DynamicValue.createValueCommand(command, iterator);
				this.z = Model.DynamicValue.createValueCommand(command, iterator);
				break;
			case 2:
				this.objectIDPosition = Model.DynamicValue.createValueCommand(command, iterator);
				break;
		}

		// Transition
		this.direction = command[iterator.i++];
		this.transitionStart = command[iterator.i++];
		if (Utils.numberToBool(this.transitionStart)) {
			this.transitionStartColor = Model.DynamicValue.createValueCommand(command, iterator);
		}
		this.transitionEnd = command[iterator.i++];
		if (Utils.numberToBool(this.transitionEnd)) {
			this.transitionEndColor = Model.DynamicValue.createValueCommand(command, iterator);
		}
	}

	/**
	 *  Initialize the current state.
	 *  @returns {Record<string, any>} The current state
	 */
	initialize(): Record<string, any> {
		return {
			position: null,
			waitingPosition: false,
			waitingObject: false,
			teleported: false,
			transitionedStart: this.transitionStart === 0,
			transitionedEnd: this.transitionEnd === 0,
			startColor:
				this.transitionStart === 1
					? Data.Systems.getColor(this.transitionStartColor.getValue() as number)
					: null,
			endColor:
				this.transitionEnd === 1 ? Data.Systems.getColor(this.transitionEndColor.getValue() as number) : null,
			transitionColorAlpha: 0,
			distance: Scene.Map.current.camera.distance,
			transitioning: false,
			endTransition: false,
			frame: new Frame(TeleportObject.TRANSITION_DURATION),
		};
	}

	/**
	 *  Update and check if the event is finished.
	 *  @param {Record<string, any>} - currentState The current state of the event
	 *  @param {MapObject} object - The current object reacting
	 *  @param {number} state - The state ID
	 *  @returns {number} The number of node to pass
	 */
	update(currentState: Record<string, any>, object: MapObject, state: number): number {
		let coef: number;

		// Apply start transition
		if (!currentState.transitionedStart) {
			coef = currentState.frame.update() ? 1 : currentState.frame.tick / TeleportObject.TRANSITION_DURATION;
			if (this.transitionStart === 1) {
				if (currentState.transitionColorAlpha < 1) {
					currentState.transitionColorAlpha = coef;
				}
			} else if (this.transitionStart === 2) {
				if (Scene.Map.current.camera.distance > 0) {
					const zoomDistance = Math.min(1, currentState.distance);
					Scene.Map.current.camera.distance =
						zoomDistance + (1 - coef) * (currentState.distance - zoomDistance);
				}
			}
			if (coef < 1) {
				return 0;
			} else {
				currentState.transitionedStart = true;
			}
		}
		// Search object
		if (!currentState.waitingObject) {
			const objectID = this.objectID.getValue() as number;
			if (!currentState.waitingPosition) {
				// Set object's position
				if (this.objectIDPosition === null) {
					currentState.position = new Position(
						this.x.getValue() as number,
						this.y.getValue() as number,
						this.z.getValue() as number,
						((this.yPlus.getValue() as number) * 100) / Data.Systems.SQUARE_SIZE,
					).toVector3();
				} else {
					MapObject.search(
						this.objectIDPosition.getValue() as number,
						(result: StructSearchResult) => {
							currentState.position = result.object.position;
						},
						object,
					);
				}
				currentState.waitingPosition = true;
			}
			if (currentState.position !== null) {
				MapObject.search(
					objectID,
					async (result: StructSearchResult) => {
						// If needs teleport hero in another map
						let needReload = false;
						if (this.mapID !== null) {
							const id = this.mapID.getValue() as number;

							// If hero set the current map
							if (result.object.isHero) {
								Game.current.hero.position = currentState.position;
								const direction =
									this.direction === 0 ? Game.current.hero.orientation : this.direction - 1;
								if (Scene.Map.current.id !== id) {
									// The old map's parallel commands stop updating after replacement
									if (
										Scene.Map.current.parallelCommands.some(
											(interpreter) => interpreter.currentCommand?.data instanceof StopMusic,
										)
									) {
										Manager.Songs.stopMusic(0);
									}
									const map = new Scene.Map(id, false, false, direction);
									// Include current reaction in the new map so it excecute commands after teleport
									map.reactionInterpreters.push(ReactionInterpreter.currentReaction);
									// Initialize time event again to reinclude time repeat off
									Game.current.hero.initializeTimeEvents();
									Manager.Stack.replace(map);
									Scene.Map.current = map;
									currentState.distance = null;
								} else {
									needReload = true;
									Game.current.hero.orientationEye = Mathf.mod(
										direction + Scene.Map.current.camera.getMapOrientation() - 2,
										4,
									);
									Game.current.hero.updateUVs();
								}
							}
						}
						result.object.teleport(currentState.position);
						if (needReload) {
							Scene.Map.current.camera.updateTargetPosition();
							Scene.Map.current.camera.updateCameraPosition();
							if (Scene.Map.current.updateCurrentPortion()) {
								await Scene.Map.current.loadPortions(true);
							}
						}
						currentState.teleported = true;
					},
					object,
				);
				currentState.waitingObject = true;
			}
		}
		// Apply end transition
		if (currentState.teleported && !currentState.transitionedEnd) {
			if (!currentState.transitioning) {
				currentState.frame.reset();
				if (this.transitionEnd === 2 && currentState.distance !== null) {
					Scene.Map.current.camera.distance = Math.min(1, currentState.distance);
				}
			}
			currentState.endTransition = true;
			currentState.transitioning = true;
			coef = currentState.frame.update() ? 1 : currentState.frame.tick / TeleportObject.TRANSITION_DURATION;
			if (this.transitionEnd === 1) {
				if (currentState.transitionColorAlpha > 0) {
					currentState.transitionColorAlpha = 1 - coef;
				}
			} else if (this.transitionEnd === 2) {
				if (currentState.distance === null) {
					if (
						Scene.Map.current.camera &&
						Scene.Map.current.camera.system &&
						Scene.Map.current.camera.distance !== undefined
					) {
						currentState.distance = Scene.Map.current.camera.distance;
						Scene.Map.current.camera.distance = Math.min(1, currentState.distance);
					} else {
						return 0;
					}
				}
				if (Scene.Map.current.camera.distance < currentState.distance) {
					Scene.Map.current.camera.distance = 1 + coef * (currentState.distance - 1);
				}
			}
			if (coef < 1) {
				return 0;
			}
		}
		return currentState.teleported ? 1 : 0;
	}

	/**
	 *  Draw the HUD
	 *  @param {Record<string ,any>} - currentState The current state of the event
	 */
	drawHUD(currentState?: Record<string, any>) {
		if (this.transitionStart === 1 && !currentState.endTransition) {
			Platform.ctx.fillStyle = `rgba(${currentState.startColor.red},${currentState.startColor.green},${currentState.startColor.blue},${currentState.transitionColorAlpha})`;
			Platform.ctx.fillRect(0, 0, ScreenResolution.CANVAS_WIDTH, ScreenResolution.CANVAS_HEIGHT);
		}
		if (this.transitionEnd === 1 && currentState.transitioning && !currentState.transitionedEnd) {
			Platform.ctx.fillStyle = `rgba(${currentState.endColor.red},${currentState.endColor.green},${currentState.endColor.blue},${currentState.transitionColorAlpha})`;
			Platform.ctx.fillRect(0, 0, ScreenResolution.CANVAS_WIDTH, ScreenResolution.CANVAS_HEIGHT);
		}
	}
}

export { TeleportObject };
