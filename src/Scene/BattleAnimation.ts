/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Data, Graphic, Manager, Model, Scene } from '..';
import {
	ANIMATION_EFFECT_CONDITION_KIND,
	ANIMATION_POSITION_KIND,
	ArrayUtils,
	BATTLE_STEP,
	BATTLER_STEP,
	CHARACTER_KIND,
	EFFECT_KIND,
	EFFECT_SPECIAL_ACTION_KIND,
	ITEM_KIND,
	Mathf,
	TARGET_KIND,
} from '../Common';
import { Animation, Battler, Game, Item } from '../Core';

// -------------------------------------------------------
//
//  CLASS SceneBattle
//
//      SubStep 0 : Animation user + animation sprite
//      SubStep 1 : Animation target
//      SubStep 2 : Damages
//
// -------------------------------------------------------

class BattleAnimation {
	public battle: Scene.Battle;
	public runOnEnemy = false;
	public isBattlerTurn = false;
	private pendingBattlerStep: BATTLER_STEP = BATTLER_STEP.NORMAL;
	private rootTargetKind: TARGET_KIND = TARGET_KIND.NONE;
	private originalTargets: Battler[] = null;
	private performTargetsSkill: Model.CommonSkillItem = null;
	private weaponSegments: {
		start: number;
		weapon: Model.Weapon;
		animationUser: Animation;
		animationTarget: Animation;
	}[] = [];
	private weaponSegmentIndex = -1;
	private weaponStep: BATTLER_STEP = BATTLER_STEP.NORMAL;

	public constructor(battle: Scene.Battle) {
		this.battle = battle;
	}

	/**
	 *  Get the state to save before a forced action.
	 *  @returns {Record<string, any>}
	 */
	public getState(): Record<string, any> {
		return {
			runOnEnemy: this.runOnEnemy,
			isBattlerTurn: this.isBattlerTurn,
			pendingBattlerStep: this.pendingBattlerStep,
			rootTargetKind: this.rootTargetKind,
			originalTargets: this.originalTargets,
			performTargetsSkill: this.performTargetsSkill,
			weaponSegments: this.weaponSegments,
			weaponSegmentIndex: this.weaponSegmentIndex,
			weaponStep: this.weaponStep,
		};
	}

	/**
	 *  Restore the state saved before a forced action.
	 *  @param {Record<string, any>} state - The state
	 */
	public setState(state: Record<string, any>) {
		this.runOnEnemy = state.runOnEnemy;
		this.isBattlerTurn = state.isBattlerTurn;
		this.pendingBattlerStep = state.pendingBattlerStep;
		this.rootTargetKind = state.rootTargetKind;
		this.originalTargets = state.originalTargets;
		this.performTargetsSkill = state.performTargetsSkill;
		this.weaponSegments = state.weaponSegments;
		this.weaponSegmentIndex = state.weaponSegmentIndex;
		this.weaponStep = state.weaponStep;
	}

	/**
	 *  Initialize step.
	 */
	public initialize() {
		this.isBattlerTurn =
			this.battle.user !== null &&
			this.battle.battleCommandKind !== EFFECT_SPECIAL_ACTION_KIND.END_TURN &&
			(!this.battle.forceAnAction || this.battle.forceAnActionUseTurn);
		const isTurnStarted = !this.battle.forceAnAction && this.battle.battlerTurnStartedUser === this.battle.user;
		if (isTurnStarted) {
			this.battle.battlerTurnStartedUser = null;
		}
		if (this.isBattlerTurn && !isTurnStarted) {
			this.battle.animationUser = null;
			this.battle.animationTarget = null;
			this.battle.subStep = 5;
			this.battle.runTroopReactions(this.battle.getBattlerTurnFrequencies(this.battle.user, true), () =>
				this.start(),
			);
			return;
		}
		this.start();
	}

	/**
	 *  Start the action animation.
	 */
	public start() {
		this.battle.subStep = 0;
		this.weaponSegments = [];
		this.weaponSegmentIndex = -1;
		let content: Model.CommonSkillItem;
		switch (this.battle.battleCommandKind) {
			case EFFECT_SPECIAL_ACTION_KIND.APPLY_WEAPONS:
				this.battle.informationText = this.battle.attackSkill.getMessage(this.battle.user, this.battle.targets);
				break;
			case EFFECT_SPECIAL_ACTION_KIND.OPEN_SKILLS:
				if (this.battle.forceAnAction) {
					content = this.battle.skill;
				} else {
					content =
						this.battle.attackingGroup === CHARACTER_KIND.HERO
							? this.battle.battleStartTurn.active
								? this.battle.currentSkill
								: (<Graphic.Skill>this.battle.windowChoicesSkills.getCurrentContent()).system
							: Data.Skills.get(this.battle.action.skillID.getValue() as number);
				}
				this.battle.informationText = content.getMessage(this.battle.user, this.battle.targets);
				break;
			case EFFECT_SPECIAL_ACTION_KIND.OPEN_ITEMS:
				if (this.battle.forceAnAction) {
					content = this.battle.skill;
				} else {
					content =
						this.battle.attackingGroup === CHARACTER_KIND.HERO
							? (<Graphic.Item>this.battle.windowChoicesItems.getCurrentContent()).item.system
							: Data.Items.get(this.battle.action.itemID.getValue() as number);
				}
				this.battle.informationText = content.getMessage(this.battle.user, this.battle.targets);
				break;
			case EFFECT_SPECIAL_ACTION_KIND.NONE: // If command was a skill without special action
				content = <Model.Skill>(
					(<Graphic.TextIcon>(
						this.battle.windowChoicesBattleCommands.getContent(this.battle.user.lastCommandIndex)
					)).system
				);
				this.battle.informationText = content.getMessage(this.battle.user, this.battle.targets);
				break;
			default:
				this.battle.informationText = '';
				break;
		}
		(<Graphic.Text>this.battle.windowTopInformations.content).setText(this.battle.informationText);
		this.battle.time = new Date().getTime();
		this.battle.effects = [];
		for (const target of this.battle.targets) {
			target.lastStatus = null;
			target.lastStatusHealed = null;
		}
		this.runOnEnemy = false;
		let i: number, l: number;
		switch (this.battle.battleCommandKind) {
			case EFFECT_SPECIAL_ACTION_KIND.APPLY_WEAPONS:
				this.battle.animationUser = null;
				this.battle.animationTarget = null;
				this.addWeaponsEffects(-1, this.battle.attackSkill.getEffects().slice(1), true);
				const defaultUserID = Data.Skills.get(1).animationUserID.getValue() as number;
				const defaultTargetID = Data.Skills.get(1).animationTargetID.getValue() as number;
				if (!this.battle.animationUser?.model) {
					this.battle.animationUser = new Animation(defaultUserID);
				}
				if (!this.battle.animationTarget?.model) {
					this.battle.animationTarget = new Animation(defaultTargetID);
				}
				for (const segment of this.weaponSegments) {
					if (!segment.animationUser) {
						const animation = new Animation(defaultUserID);
						segment.animationUser = animation.model ? animation : null;
					}
					if (!segment.animationTarget) {
						const animation = new Animation(defaultTargetID);
						segment.animationTarget = animation.model ? animation : null;
					}
				}
				if (this.battle.effects.length === 0) {
					const effects = this.battle.attackSkill.getEffects();
					for (i = 1, l = effects.length; i < l; i++) {
						this.battle.effects.push(effects[i]);
					}
				}
				this.runOnEnemy = this.battle.attackSkill.runOnEnemy.getValue() as boolean;
				this.battle.user.setAttacking();
				break;
			case EFFECT_SPECIAL_ACTION_KIND.OPEN_SKILLS:
			case EFFECT_SPECIAL_ACTION_KIND.NONE: {
				this.battle.animationUser = new Animation(content.animationUserID.getValue() as number);
				this.battle.animationTarget = new Animation(content.animationTargetID.getValue() as number);
				this.battle.effects = content.getEffects();
				const index = this.battle.effects.findIndex(
					(effect) => effect.specialActionKind === EFFECT_SPECIAL_ACTION_KIND.APPLY_WEAPONS,
				);
				if (index !== -1) {
					this.addWeaponsEffects(index);
				}
				content.cost();
				this.runOnEnemy = content.runOnEnemy.getValue() as boolean;
				this.battle.user.setUsingSkill();
				break;
			}
			case EFFECT_SPECIAL_ACTION_KIND.OPEN_ITEMS:
				this.battle.animationUser = new Animation(content.animationUserID.getValue() as number);
				this.battle.animationTarget = new Animation(content.animationTargetID.getValue() as number);
				this.battle.effects = content.getEffects();
				if (this.battle.user.player.kind === CHARACTER_KIND.HERO) {
					const item = this.battle.forceAnAction
						? Item.findItem(ITEM_KIND.ITEM, content.id)
						: (<Graphic.Item>this.battle.windowChoicesItems.getCurrentContent()).item;
					if (item) {
						Game.current.useItem(item);
					}
				}
				this.runOnEnemy = content.runOnEnemy.getValue() as boolean;
				this.battle.user.setUsingItem();
				break;
			case EFFECT_SPECIAL_ACTION_KIND.END_TURN:
				this.battle.time -= Scene.Battle.TIME_ACTION_ANIMATION;
				let user: Battler;
				for (i = 0, l = this.battle.battlers[CHARACTER_KIND.HERO].length; i < l; i++) {
					user = this.battle.battlers[CHARACTER_KIND.HERO][i];
					user.setActive(false);
					user.setSelected(false);
				}
				this.battle.subStep = 2;
				break;
			case EFFECT_SPECIAL_ACTION_KIND.DO_NOTHING:
				this.battle.time -= Scene.Battle.TIME_ACTION_ANIMATION;
				this.battle.subStep = 2;
				break;
		}
		this.rootTargetKind = content
			? content.targetKind
			: this.battle.battleCommandKind === EFFECT_SPECIAL_ACTION_KIND.APPLY_WEAPONS
				? (this.getWeapons()[0]?.targetKind ?? this.battle.attackSkill.targetKind)
				: (this.battle.attackSkill?.targetKind ?? TARGET_KIND.NONE);
		this.originalTargets = null;
		this.performTargetsSkill = null;
		this.battle.currentEffectIndex = -1;
		if (this.battle.effects.length > 0) {
			this.battle.effects[0].getMissAndCrit();
		}
		this.battle.currentTargetIndex = null;
		if (this.battle.user) {
			this.weaponStep = this.battle.user.step;
		}
		// For ForceAnAction: skip the sprite attacking animation wait in substep 0
		if (this.battle.forceAnAction && this.battle.user) {
			this.battle.user.frameAttacking.value = this.battle.user.frameAttacking.frames - 1;
		}
		if (this.battle.animationUser && this.battle.animationUser.model === null) {
			this.battle.animationUser = null;
		}
		if (this.battle.animationTarget && this.battle.animationTarget.model === null) {
			this.battle.animationTarget = null;
		}
		if (this.runOnEnemy) {
			this.pendingBattlerStep = this.battle.user.step;
			this.battle.user.step = BATTLER_STEP.NORMAL;
			this.battle.user.updateUVs();
			this.startRunToTarget();
			this.battle.subStep = 3;
		}
	}

	/**
	 *  Execute an effect, switching to the targets of the performed skill if it
	 *  comes from a perform skill effect.
	 *  @param {Model.Effect} effect - The effect to execute
	 */
	executeEffect(effect: Model.Effect) {
		this.updateEffectTargets(effect);
		effect.execute(true);
	}

	/**
	 *  Switch to the targets of the performed skill if the effect comes from a
	 *  perform skill effect, or back to the original targets.
	 *  @param {Model.Effect} effect - The effect
	 */
	updateEffectTargets(effect: Model.Effect) {
		const skill =
			effect.performSkill && effect.performSkill.targetKind !== this.rootTargetKind ? effect.performSkill : null;
		if (skill !== this.performTargetsSkill) {
			const targets = skill ? this.getPerformTargets(skill) : null;
			if (targets) {
				if (!this.originalTargets) {
					this.originalTargets = this.battle.targets;
				}
				this.battle.targets = targets;
				this.performTargetsSkill = skill;
				this.clearDamages(targets);
			} else if (this.originalTargets) {
				this.clearDamages(this.originalTargets);
				this.battle.targets = this.originalTargets;
				this.originalTargets = null;
				this.performTargetsSkill = null;
			}
		}
	}

	/**
	 *  Get the targets of a performed skill, or null to keep the current ones.
	 *  @param {Model.CommonSkillItem} skill - The performed skill
	 *  @returns {Battler[]}
	 */
	getPerformTargets(skill: Model.CommonSkillItem): Battler[] {
		const user = this.battle.user;
		const originals = this.originalTargets ?? this.battle.targets;
		const isAllyKind = (kind: TARGET_KIND) => kind === TARGET_KIND.ALLY || kind === TARGET_KIND.ALL_ALLIES;
		const isEnemyKind = (kind: TARGET_KIND) => kind === TARGET_KIND.ENEMY || kind === TARGET_KIND.ALL_ENEMIES;
		const userKind = user ? user.player.kind : CHARACTER_KIND.HERO;
		let side: CHARACTER_KIND;
		switch (skill.targetKind) {
			case TARGET_KIND.USER:
				return user ? [user] : null;
			case TARGET_KIND.ENEMY:
			case TARGET_KIND.ALL_ENEMIES:
				side =
					isEnemyKind(this.rootTargetKind) && originals.length > 0
						? originals[0].player.kind
						: userKind === CHARACTER_KIND.HERO
							? CHARACTER_KIND.MONSTER
							: CHARACTER_KIND.HERO;
				break;
			case TARGET_KIND.ALLY:
			case TARGET_KIND.ALL_ALLIES:
				side = isAllyKind(this.rootTargetKind) && originals.length > 0 ? originals[0].player.kind : userKind;
				break;
			default:
				return null;
		}
		const hasTargetFormula = skill.targetConditionFormula.getValue() !== null;
		const possible = this.battle.battlers[side].filter(
			(battler) =>
				!battler.hidden &&
				(hasTargetFormula || !battler.player.isDead()) &&
				skill.isPossible(battler.player, false),
		);
		if (possible.length === 0) {
			return null;
		}
		if (skill.targetKind === TARGET_KIND.ENEMY || skill.targetKind === TARGET_KIND.ALLY) {
			return [possible.find((battler) => originals.includes(battler)) ?? possible[Mathf.random(0, possible.length - 1)]];
		}
		return possible;
	}

	/**
	 *  Clear the damages displayed on battlers.
	 *  @param {Battler[]} battlers - The battlers
	 */
	clearDamages(battlers: Battler[]) {
		for (const battler of battlers) {
			battler.damages = null;
			battler.isDamagesMiss = false;
			battler.isDamagesCritical = false;
		}
	}

	/**
	 *  Get the weapons equipped by the user.
	 *  @returns {Model.Weapon[]}
	 */
	getWeapons(): Model.Weapon[] {
		if (!this.battle.user || this.battle.user.player.kind !== CHARACTER_KIND.HERO) {
			return [];
		}
		return this.battle.user.player.equip
			.filter((gameItem) => gameItem && gameItem.kind === ITEM_KIND.WEAPON)
			.map((gameItem) => gameItem.system);
	}

	addWeaponsEffects(index = -1, defaultEffects: Model.Effect[] = [], useWeaponTargets = false): void {
		if (this.battle.user.player.kind === CHARACTER_KIND.HERO) {
			const weapons = this.getWeapons();
			const getEffects = (weapon: Model.Weapon) => {
				const effects = weapon.getEffects().length > 0 ? weapon.getEffects() : defaultEffects;
				if (!useWeaponTargets) {
					return effects;
				}
				return effects.map((effect) => {
					if (effect.performSkill) {
						return effect;
					}
					const weaponEffect: Model.Effect = Object.create(effect);
					weaponEffect.performSkill = weapon;
					return weaponEffect;
				});
			};
			const main = weapons.find((weapon) => getEffects(weapon).length > 0) ?? weapons[0];
			if (main) {
				this.battle.animationUser = new Animation(main.animationUserID.getValue() as number);
				this.battle.animationTarget = new Animation(main.animationTargetID.getValue() as number);
			}
			let position = index === -1 ? this.battle.effects.length : index;
			for (const weapon of weapons) {
				const effects = getEffects(weapon);
				if (weapon !== main && effects.length > 0) {
					const animationUser = new Animation(weapon.animationUserID.getValue() as number);
					const animationTarget = new Animation(weapon.animationTargetID.getValue() as number);
					this.weaponSegments.push({
						start: position,
						weapon,
						animationUser: animationUser.model ? animationUser : null,
						animationTarget: animationTarget.model ? animationTarget : null,
					});
				}
				for (const effect of effects) {
					ArrayUtils.insert(this.battle.effects, position++, effect);
				}
			}
		}
	}

	/**
	 *  Check if another weapon still has to play its animation.
	 *  @returns {boolean}
	 */
	hasNextWeaponSegment(): boolean {
		return this.weaponSegmentIndex + 1 < this.weaponSegments.length;
	}

	/**
	 *  Start the animation of the next weapon if its effects are reached.
	 *  @returns {boolean}
	 */
	startNextWeaponSegment(): boolean {
		const segment = this.weaponSegments[this.weaponSegmentIndex + 1];
		if (!segment || segment.start !== this.battle.currentEffectIndex) {
			return false;
		}
		this.weaponSegmentIndex++;
		this.updateEffectTargets(this.battle.effects[segment.start]);
		if (!this.battle.targets.some((target) => segment.weapon.isPossible(target.player, false))) {
			if (!this.runOnEnemy || this.hasNextWeaponSegment()) {
				return false;
			}
			this.battle.currentEffectIndex--;
			this.battle.user.step = BATTLER_STEP.NORMAL;
			this.battle.user.updateUVs();
			this.startRunBack();
			this.battle.subStep = 4;
			return true;
		}
		this.battle.currentEffectIndex--;
		this.battle.animationUser = segment.animationUser;
		this.battle.animationTarget = segment.animationTarget;
		this.battle.effects[segment.start].getMissAndCrit();
		this.battle.user.updateStep(this.weaponStep);
		if (this.battle.forceAnAction) {
			this.battle.user.frameAttacking.value = this.battle.user.frameAttacking.frames - 1;
		}
		this.battle.subStep = 0;
		return true;
	}

	/**
	 *  Get the animation efect condition kind.
	 *  @returns {ANIMATION_EFFECT_CONDITION_KIND}
	 */
	public getCondition(): ANIMATION_EFFECT_CONDITION_KIND {
		for (const target of this.battle.targets) {
			if (target.tempIsDamagesMiss) {
				return ANIMATION_EFFECT_CONDITION_KIND.MISS;
			}
			if (target.tempIsDamagesCritical) {
				return ANIMATION_EFFECT_CONDITION_KIND.CRITICAL;
			}
		}
		return ANIMATION_EFFECT_CONDITION_KIND.HIT;
	}

	/**
	 *  Update the targets attacked and check if they are dead.
	 */
	public updateTargetsAttacked() {
		let target: Battler, isAttacked: boolean;
		for (let i = 0, l = this.battle.targets.length; i < l; i++) {
			target = this.battle.targets[i];
			isAttacked = (target.damages > 0 || target == null) && !target.isDamagesMiss;
			target.updateDead(isAttacked, this.battle.user ? this.battle.user.player : null);

			// Release status after attacked
			if (this.battle.currentEffectIndex === 0 && isAttacked) {
				target.player.removeAfterAttackedStatus(target);
			}
		}
	}

	/**
	 *  Update the battle.
	 */
	public update() {
		let i: number, l: number;
		switch (this.battle.subStep) {
			case 0: // Animation user
				// Before animation, wait for enemy moving
				if (this.battle.user.moving) {
					return;
				}

				// User animation if exists
				if (this.battle.animationUser) {
					this.battle.animationUser.update();
					this.battle.animationUser.playSounds(this.getCondition());
					Manager.Stack.requestPaintHUD = true;
				}

				// Test if animation finished
				if (
					(!this.battle.animationUser ||
						this.battle.animationUser.frame > this.battle.animationUser.model.maxFrameID) &&
					!this.battle.user.isAttacking()
				) {
					if (!this.battle.animationTarget) {
						if (this.runOnEnemy && !this.hasNextWeaponSegment()) {
							this.battle.user.step = BATTLER_STEP.NORMAL;
							this.battle.user.updateUVs();
							this.startRunBack();
							this.battle.subStep = 4;
						} else {
							this.battle.time =
								new Date().getTime() -
								Scene.Battle.TIME_ACTION_ANIMATION +
								Scene.Battle.TIME_ACTION_NO_ANIMATION;
							for (i = 0, l = this.battle.targets.length; i < l; i++) {
								this.battle.targets[i].timeDamage = 0;
							}
							this.battle.subStep = 2;
						}
					} else {
						if (this.runOnEnemy) {
							this.battle.currentEffectIndex++;
							for (l = this.battle.effects.length; this.battle.currentEffectIndex < l; this.battle.currentEffectIndex++) {
								const effect = this.battle.effects[this.battle.currentEffectIndex];
								this.executeEffect(effect);
								if (!effect.canSkip && effect.isAnimated()) {
									if (effect.kind === EFFECT_KIND.STATUS) {
										this.battle.currentTargetIndex = -1;
									}
									break;
								}
							}
							this.updateTargetsAttacked();
							for (i = 0, l = this.battle.targets.length; i < l; i++) {
								this.battle.targets[i].timeDamage = 0;
							}
						}
						this.battle.subStep = 1;
					}
				}
				break;
			case 1: // Animation target
				// Target animation if exists
				this.battle.animationTarget.update();
				this.battle.animationTarget.playSounds(this.getCondition());
				Manager.Stack.requestPaintHUD = true;
				if (this.battle.animationTarget.frame > this.battle.animationTarget.model.maxFrameID) {
					if (this.runOnEnemy && this.hasNextWeaponSegment()) {
						this.battle.time = new Date().getTime() - Scene.Battle.TIME_ACTION_ANIMATION / 2;
						this.battle.subStep = 2;
					} else if (this.runOnEnemy) {
						this.battle.user.step = BATTLER_STEP.NORMAL;
						this.battle.user.updateUVs();
						this.startRunBack();
						this.battle.subStep = 4;
					} else {
						this.battle.time = new Date().getTime() - Scene.Battle.TIME_ACTION_ANIMATION;
						for (i = 0, l = this.battle.targets.length; i < l; i++) {
							this.battle.targets[i].timeDamage = 0;
						}
						this.battle.subStep = 2;
					}
				}
				break;
			case 3: // Run to target
				if (this.battle.user.isRunMoving) {
					this.battle.user.updateRunMove();
					return;
				}
				this.battle.user.step = this.pendingBattlerStep;
				this.battle.user.updateUVs();
				this.battle.subStep = 0;
				break;
			case 4: // Run back
				if (this.battle.user.isRunMoving) {
					this.battle.user.updateRunMove();
					return;
				}
				this.battle.time = new Date().getTime() - Scene.Battle.TIME_ACTION_ANIMATION;
				for (i = 0, l = this.battle.targets.length; i < l; i++) {
					this.battle.targets[i].timeDamage = 0;
				}
				this.battle.subStep = 2;
				break;
			case 2: // Damages
				// If calling a common reaction, wait for it to be finished
				if (this.battle.reactionInterpretersEffects.length > 0 && !this.battle.forceAnAction) {
					for (i = 0, l = this.battle.targets.length; i < l; i++) {
						this.battle.targets[i].timeDamage = 0;
						this.battle.targets[i].damages = null;
						this.battle.targets[i].isDamagesMiss = false;
						this.battle.targets[i].isDamagesCritical = false;
					}
					return;
				}
				if (new Date().getTime() - this.battle.time >= Scene.Battle.TIME_ACTION_ANIMATION) {
					for (i = 0, l = this.battle.targets.length; i < l; i++) {
						this.battle.targets[i].updateDead(false);
					}
					if (this.battle.user) {
						this.battle.user.updateDead(false);
					}

					// Testing end of battle
					let isAnotherEffect: boolean;
					// Apply effect
					if (this.battle.currentTargetIndex === null) {
						(<Graphic.Text>this.battle.windowTopInformations.content).setText(this.battle.informationText);
						this.clearDamages(this.battle.targets);
						this.battle.currentEffectIndex++;
						for (
							l = this.battle.effects.length;
							this.battle.currentEffectIndex < l;
							this.battle.currentEffectIndex++
						) {
							if (this.startNextWeaponSegment()) {
								return;
							}
							const effect = this.battle.effects[this.battle.currentEffectIndex];
							this.executeEffect(effect);
							if (!effect.canSkip && effect.isAnimated()) {
								if (effect.kind === EFFECT_KIND.STATUS) {
									this.battle.currentTargetIndex = -1;
								}
								break;
							}
						}
					}
					this.updateTargetsAttacked();
					// Status message
					if (this.battle.currentTargetIndex !== null) {
						let target: Battler;
						this.battle.currentTargetIndex++;
						const messages: string[] = [];
						for (
							l = this.battle.targets.length;
							this.battle.currentTargetIndex < l;
							this.battle.currentTargetIndex++
						) {
							target = this.battle.targets[this.battle.currentTargetIndex];
							if (!target.isDamagesMiss) {
								if (target.lastStatus !== null && target.player.hasStatus(target.lastStatus.system.id)) {
									messages.push(
										target.player.kind === CHARACTER_KIND.HERO
											? target.lastStatus.getMessageAllyAffected(target)
											: target.lastStatus.getMessageEnemyAffected(target),
									);
								}
								if (target.lastStatusHealed !== null) {
									messages.push(target.lastStatusHealed.getMessageHealed(target));
								}
							}
						}
						(<Graphic.Text>this.battle.windowTopInformations.content).setText(messages.join(' '));
						this.battle.currentTargetIndex = null;
					}
					isAnotherEffect =
						this.battle.currentEffectIndex < this.battle.effects.length ||
						this.battle.currentTargetIndex !== null;
					if (isAnotherEffect) {
						this.battle.time = new Date().getTime() - Scene.Battle.TIME_ACTION_ANIMATION / 2;
						for (i = 0, l = this.battle.targets.length; i < l; i++) {
							this.battle.targets[i].timeDamage = 0;
						}
						return;
					} else {
						let target: Battler;
						if (this.originalTargets) {
							this.clearDamages(this.battle.targets);
							this.battle.targets = this.originalTargets;
							this.originalTargets = null;
							this.performTargetsSkill = null;
						}
						for (i = 0, l = this.battle.targets.length; i < l; i++) {
							target = this.battle.targets[i];
							target.updateDead(false);
							target.damages = null;
							target.isDamagesMiss = false;
							target.isDamagesCritical = false;
						}
						if (this.battle.user) {
							if (!this.battle.forceAnAction || this.battle.forceAnActionUseTurn) {
								this.battle.user.setActive(false);
								this.battle.user.setSelected(false);
							}
							if (this.battle.targets.length > 0) {
								this.battle.user.lastTarget = target;
							}
						}
					}

					if (this.isBattlerTurn && this.battle.user) {
						this.isBattlerTurn = false;
						this.battle.subStep = 6;
						this.battle.runTroopReactions(
							this.battle.getBattlerTurnFrequencies(this.battle.user, false),
							() => this.end(),
						);
						return;
					}
					this.end();
				}
				break;
		}
	}

	/**
	 *  End the action and go to the next step.
	 */
	public end() {
		for (const group of this.battle.battlers) {
			for (const battler of group) {
				if (!battler.hidden) {
					battler.updateDead(false);
				}
			}
		}
		if (this.battle.isWin()) {
			this.battle.forcedActions = [];
			this.battle.winning = true;
			this.battle.activeGroup();
			this.battle.changeStep(BATTLE_STEP.VICTORY);
		} else if (this.battle.isLose()) {
			this.battle.forcedActions = [];
			this.battle.winning = false;
			this.battle.changeStep(BATTLE_STEP.VICTORY);
		} else if (this.battle.forceAnAction) {
			this.battle.popForcedAction();
		} else {
			// Testing end of turn
			if (this.battle.battleStartTurn.active) {
				this.battle.changeStep(BATTLE_STEP.START_TURN);
				return;
			}
			if (this.battle.isEndTurn()) {
				this.battle.changeStep(BATTLE_STEP.END_TURN);
			} else {
				if (this.battle.attackingGroup === CHARACTER_KIND.HERO) {
					this.battle.changeStep(BATTLE_STEP.SELECTION); // Attack of heroes
				} else {
					this.battle.changeStep(BATTLE_STEP.ENEMY_ATTACK); // Attack of ennemies
				}
			}
		}
	}

	/**
	 *  Handle key pressed.
	 *   @param {number} key - The key ID
	 */
	public onKeyPressedStep(key: string) {}

	/**
	 *  Handle key released.
	 *  @param {number} key - The key ID
	 */
	public onKeyReleasedStep(key: string) {}

	/**
	 *  Handle key repeat pressed.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	public onKeyPressedRepeatStep(key: string): boolean {
		return true;
	}

	/**
	 *  Handle key pressed and repeat.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	public onKeyPressedAndRepeatStep(key: string): boolean {
		return true;
	}

	/**
	 *  Draw the battle HUD.
	 */
	public drawHUDStep() {
		this.battle.windowTopInformations.draw();

		// Draw animations
		if (this.battle.animationUser) {
			this.battle.animationUser.draw(this.battle.user);
		}
		let i: number, l: number;
		if (this.battle.animationTarget) {
			if (this.battle.animationTarget.model.positionKind === ANIMATION_POSITION_KIND.SCREEN_CENTER) {
				this.battle.animationTarget.draw(null);
			} else {
				for (i = 0, l = this.battle.targets.length; i < l; i++) {
					this.battle.animationTarget.draw(this.battle.targets[i]);
				}
			}
		}

		// Draw damages
		if (
			(this.battle.reactionInterpretersEffects.length === 0 || this.battle.forceAnAction) &&
			(this.battle.user === null || !this.battle.user.isAttacking()) &&
			(this.runOnEnemy ||
				!this.battle.animationTarget ||
				this.battle.animationTarget.frame > this.battle.animationTarget.model.maxFrameID)
		) {
			for (i = 0, l = this.battle.targets.length; i < l; i++) {
				this.battle.targets[i].drawDamages();
			}
		}
	}


	private startRunToTarget(): void {
		const targets = this.battle.targets;
		let targetX = 0;
		let targetZ = 0;
		let avgTargetWidth = 0;
		for (const target of targets) {
			targetX += target.mesh.position.x;
			targetZ += target.mesh.position.z;
			avgTargetWidth += target.width;
		}
		targetX /= targets.length;
		targetZ /= targets.length;
		avgTargetWidth /= targets.length;
		const offset = avgTargetWidth / 2;
		const directionX = Math.sign(this.battle.user.position.x - targetX);
		this.battle.user.startRunTo(targetX + directionX * offset, targetZ);
	}

	private startRunBack(): void {
		this.battle.user.startRunBack();
	}
}

export { BattleAnimation };
