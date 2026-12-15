/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Data, Graphic, Manager, Model, Scene } from '..';
import { CHARACTER_KIND, LOOT_KIND, Platform, ScreenResolution } from '../Common';
import { Battler, Game, Item, Player, WindowBox } from '../Core';
import { Status } from '../Core/Status';

// -------------------------------------------------------
//
//  CLASS BattleVictory
//
//      SubStep 0 : Victory message
//      SubStep 1 : Experience update
//      SubStep 2 : Level up
//      SubStep 3 : End transition
//      SubStep 4 : Defeat message
//
// -------------------------------------------------------

class BattleVictory {
	public battle: Scene.Battle;
	public levelUpMusicEffectState: Record<string, unknown> = null;

	public constructor(battle: Scene.Battle) {
		this.battle = battle;
	}

	/**
	 *  Initialize step.
	 */
	public initialize() {
		// Remove status if release at end of battles
		let i: number, l: number, battler: Battler, s: Status;
		for (battler of this.battle.battlers[CHARACTER_KIND.HERO]) {
			s = battler.player.status[0];
			battler.player.removeEndBattleStatus();
			if (!battler.player.isDead()) {
				battler.updateStatusStep();
			}
			battler.updateAnimationStatus(s);
		}

		// Clear status animations for all battlers (visual only)
		for (battler of this.battle.battlers[CHARACTER_KIND.MONSTER]) {
			battler.currentStatusAnimation = null;
		}

		// If loosing, directly go to end transition
		if (!this.battle.winning) {
			(<Graphic.Text>this.battle.windowTopInformations.content).setText(Data.Languages.extras.defeat.name());
			this.battle.subStep = 4;
			return;
		}

		// Change information bar content
		(<Graphic.Text>this.battle.windowTopInformations.content).setText(Data.Languages.extras.victory.name());

		// Rewards
		this.prepareRewards();
		let id: string;
		for (id in this.battle.currencies) {
			Game.current.currencies.set(
				Number(id),
				Game.current.currencies.get(Number(id)) + this.battle.currencies[id],
			);
			if (this.battle.currencies[id] > 0) {
				Game.current.currenciesEarned.set(
					Number(id),
					Game.current.currenciesEarned.get(Number(id)) + this.battle.currencies[id],
				);
			} else {
				Game.current.currenciesUsed.set(
					Number(id),
					Game.current.currenciesUsed.get(Number(id)) - this.battle.currencies[id],
				);
			}
		}
		for (i = 0, l = this.battle.loots.length; i < l; i++) {
			for (id in this.battle.loots[i]) {
				this.battle.loots[i][id].addItems();
			}
		}

		// Heroes
		let xp: number;
		const allyDeadWinExp = Data.BattleSystems.allyDeadWinExp.getValue() as boolean;
		for (battler of this.battle.battlers[CHARACTER_KIND.HERO]) {
			if (battler.player.isDead()) {
				if (!allyDeadWinExp) {
					continue;
				}
			} else {
				battler.setVictory();
			}
			xp = this.battle.xp;
			if (battler.player.experienceGain[0]) {
				xp *= battler.player.experienceGain[0].multiplication;
				xp += (this.battle.xp * battler.player.experienceGain[0].addition) / 100;
			}
			battler.player.totalRemainingXP = Math.floor(xp);
		}

		// Time progression settings
		this.battle.time = new Date().getTime();
		this.battle.finishedXP = false;
		this.battle.user = null;
		this.battle.priorityIndex = 0;

		// Music
		if ((Game.current.victoryMusic.songID.getValue() as number) !== -1) {
			Game.current.victoryMusic.playMusic();
		}

		// Windows
		const w = 400 + WindowBox.SMALL_PADDING_BOX[0] + WindowBox.SMALL_PADDING_BOX[2];
		const h = this.battle.lootsNumber * 45 + WindowBox.SMALL_PADDING_BOX[1] + WindowBox.SMALL_PADDING_BOX[3];
		this.battle.windowLoots = new WindowBox(
			ScreenResolution.SCREEN_X - 40 - w,
			ScreenResolution.SCREEN_Y - 30 - h,
			w,
			h,
			{
				content: new Graphic.Loots(this.battle.loots, this.battle.lootsNumber),
				padding: WindowBox.SMALL_PADDING_BOX,
			},
		);
	}

	/**
	 *  Prepare the rewards (xp, currencies, loots).
	 */
	prepareRewards() {
		// Experience + currencies + loots
		this.battle.xp = 0;
		this.battle.currencies = {};
		this.battle.loots = [];
		this.battle.loots[LOOT_KIND.ITEM] = {};
		this.battle.loots[LOOT_KIND.WEAPON] = {};
		this.battle.loots[LOOT_KIND.ARMOR] = {};
		this.battle.lootsNumber = 0;
		const battlers = this.battle.battlers[CHARACTER_KIND.MONSTER];

		// Calculate rewards
		let i: number,
			j: number,
			l: number,
			m: number,
			player: Player,
			currencies: Map<number, number>,
			hero: Battler,
			currency: number;
		for (i = 0, l = battlers.length; i < l; i++) {
			player = battlers[i].player;
			this.battle.xp += player.getRewardExperience();
			currencies = player.getRewardCurrencies();
			for (const [id, baseCurrency] of currencies.entries()) {
				if (!Data.Systems.hasCurrency(id)) {
					continue;
				}
				currency = baseCurrency;
				// Get team currency bonus
				for (hero of this.battle.battlers[CHARACTER_KIND.HERO]) {
					if (hero.player.currencyGain[id]) {
						currency *= hero.player.currencyGain[id].multiplication;
					}
				}
				for (hero of this.battle.battlers[CHARACTER_KIND.HERO]) {
					if (hero.player.currencyGain[id]) {
						currency += (baseCurrency * hero.player.currencyGain[id].addition) / 100;
					}
				}
				if (this.battle.currencies.hasOwnProperty(id)) {
					this.battle.currencies[id] += currency;
				} else {
					this.battle.currencies[id] = currency;
				}
			}
			const list = player.getRewardLoots();
			for (j = 0, m = list.length; j < m; j++) {
				const loots = list[j];
				for (const [id, value] of loots.entries()) {
					if (this.battle.loots[j].hasOwnProperty(id)) {
						this.battle.loots[j][id].nb += value.nb;
					} else {
						this.battle.loots[j][id] = value;
						this.battle.lootsNumber++;
					}
				}
			}
		}
		this.battle.xp = Math.floor(this.battle.xp);
		for (const id in this.battle.currencies) {
			this.battle.currencies[id] = Math.floor(this.battle.currencies[id]);
		}
		for (i = 0, l = this.battle.loots.length; i < l; i++) {
			for (const id in this.battle.loots[i]) {
				this.battle.loots[i][id] = new Item(i, parseInt(id), this.battle.loots[i][id].nb);
			}
		}

		// Prepare graphics
		this.battle.graphicRewardTop = new Graphic.RewardsTop(this.battle.xp, this.battle.currencies);
	}

	/**
	 *  Update the team progression xp.
	 */
	updateTeamXP() {
		this.battle.finishedXP = true;
		let battler: Battler, player: Player, y: number, h: number;
		for (let i = this.battle.priorityIndex, l = this.battle.battlers[CHARACTER_KIND.HERO].length; i < l; i++) {
			battler = this.battle.battlers[CHARACTER_KIND.HERO][i];
			player = battler.player;
			if (!player.isExperienceUpdated()) {
				if (player.updateExperience()) {
					// Level up
					this.battle.user = battler;
					player.levelingUp = true;
					this.battle.finishedXP = false;
					(<Graphic.XPProgression>this.battle.windowExperienceProgression.content).updateExperience();
					this.battle.priorityIndex = i + (1 % Game.current.teamHeroes.length);
					this.pauseTeamXP();
					this.battle.finishedXP = false;
					player.stepLevelUp = 0;
					this.battle.windowStatisticProgression.content = new Graphic.StatisticProgression(
						this.battle.user.player,
					);
					h =
						(<Graphic.StatisticProgression>this.battle.windowStatisticProgression.content).getHeight() +
						2 * WindowBox.HUGE_PADDING_BOX[3];
					this.battle.windowStatisticProgression.setH(h);
					this.levelUpMusicEffectState = Data.BattleSystems.battleLevelUp.initialize();
					this.levelUpMusicEffectState.parallel = true;
					this.battle.subStep = 2;
					return;
				}
				this.battle.finishedXP = false;
			}
		}
		(<Graphic.XPProgression>this.battle.windowExperienceProgression.content).updateExperience();
		this.battle.priorityIndex = 0;
	}

	/**
	 *  Pause the team progression xp.
	 */
	pauseTeamXP() {
		const allyDeadWinExp = Data.BattleSystems.allyDeadWinExp.getValue() as boolean;
		for (const battler of this.battle.battlers[CHARACTER_KIND.HERO]) {
			if (!battler.player.isDead() || allyDeadWinExp) {
				battler.player.pauseExperience();
			}
		}
	}

	/**
	 *  Unpause the team progression xp.
	 */
	unpauseTeamXP() {
		const allyDeadWinExp = Data.BattleSystems.allyDeadWinExp.getValue() as boolean;
		for (const battler of this.battle.battlers[CHARACTER_KIND.HERO]) {
			if (!battler.player.isDead() || allyDeadWinExp) {
				battler.player.unpauseExperience();
			}
		}
		this.battle.user.player.updateRemainingXP(Scene.Battle.TIME_PROGRESSION_XP);
	}

	/**
	 *  Play map music.
	 */
	playMapMusic() {
		const isSameMusicAsMap =
			(Model.PlaySong.currentPlayingMusic.songID.getValue() as number) ===
			(this.battle.musicMap.songID.getValue() as number);
		if (isSameMusicAsMap) {
			return;
		}
		this.battle.musicMap.playMusic(undefined, 0, this.battle.musicMapTime);
		Manager.Songs.initializeProgressionMusic(
			0,
			this.battle.musicMap.volume.getValue() as number,
			0,
			Scene.Battle.TIME_LINEAR_MUSIC_START,
		);
	}

	/**
	 *  Prepare the end transition.
	 */
	prepareEndTransition() {
		if (this.levelUpMusicEffectState) {
			Manager.Songs.stopCurrentMusicEffect();
			this.levelUpMusicEffectState = null;
			if ((this.battle.musicMap.songID.getValue() as number) < 1) {
				Manager.Songs.stopMusic(0);
			}
		}
		this.battle.transitionEnded = false;
		const isSameMusicAsMap =
			(Model.PlaySong.currentPlayingMusic.songID.getValue() as number) ===
			(this.battle.musicMap.songID.getValue() as number);
		if (!isSameMusicAsMap) {
			Manager.Songs.initializeProgressionMusic(
				Model.PlaySong.currentPlayingMusic.volume.getValue() as number,
				0,
				0,
				Scene.Battle.TIME_LINEAR_MUSIC_END,
			);
		} else {
			Manager.Songs.isProgressionMusicEnd = true;
		}
		this.battle.subStep = 3;
		this.battle.time = new Date().getTime();
	}

	/**
	 *  A scene action.
	 *  @param {boolean} isKey
	 *  @param {{ key?: string, x?: number, y?: number }} [options={}]
	 */
	action(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		switch (this.battle.subStep) {
			case 1:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					if (this.battle.finishedXP) {
						this.prepareEndTransition();
					} else {
						// Pass xp
						{
							const allyDeadWinExpPass = Data.BattleSystems.allyDeadWinExp.getValue() as boolean;
							for (const battler of this.battle.battlers[CHARACTER_KIND.HERO]) {
								if (!battler.player.isDead() || allyDeadWinExpPass) {
									battler.player.passExperience();
									battler.player.updateObtainedExperience();
								}
							}
						}
					}
				}
				break;
			case 2:
				if (Scene.MenuBase.checkActionMenu(isKey, options)) {
					if (this.battle.user.player.stepLevelUp === 0) {
						this.battle.user.player.stepLevelUp = 1;
						(<Graphic.StatisticProgression>(
							this.battle.windowStatisticProgression.content
						)).updateStatisticProgression();
					} else {
						this.battle.user.player.levelingUp = false;
						this.unpauseTeamXP();
						this.battle.subStep = 1;
					}
					Manager.Stack.requestPaintHUD = true;
				}
				break;
			case 4:
				this.prepareEndTransition();
				if (!this.battle.winning) {
					this.battle.gameOver();
				}
				break;
		}
	}

	/**
	 *  Update the battle.
	 */
	update() {
		if (this.levelUpMusicEffectState) {
			Data.BattleSystems.battleLevelUp.playMusicEffect(this.levelUpMusicEffectState);
		}
		switch (this.battle.subStep) {
			case 0:
				if (new Date().getTime() - this.battle.time >= Scene.Battle.TIME_END_WAIT) {
					this.battle.time = new Date().getTime();
					this.battle.windowTopInformations.content = this.battle.graphicRewardTop;
					{
						const allyDeadWinExpSub = Data.BattleSystems.allyDeadWinExp.getValue() as boolean;
						for (const battler of this.battle.battlers[CHARACTER_KIND.HERO]) {
							if (battler.player.isDead() && !allyDeadWinExpSub) {
								continue;
							}
							battler.player.updateRemainingXP(Scene.Battle.TIME_PROGRESSION_XP);
						}
					}
					Manager.Stack.requestPaintHUD = true;
					this.battle.subStep = 1;
				}
				break;
			case 1:
				this.updateTeamXP();
				Manager.Stack.requestPaintHUD = true;
				break;
			case 2:
				break;
			case 3:
				Manager.Stack.requestPaintHUD = true;
				if (Manager.Songs.isProgressionMusicEnd && this.battle.transitionEnded) {
					if (this.battle.winning) {
						this.battle.win();
					} else {
						this.battle.endBattle();
					}
					if (Platform.MODE_TEST === Platform.MODE_TEST_BATTLE_TROOP) {
						Platform.quit();
					}
				}

				// Transition None
				if (this.battle.transitionEnd === 0) {
					this.battle.sceneMap?.updateBackgroundColor();
					this.playMapMusic();
				}

				// Transition zoom
				if (this.battle.transitionEnd === 2) {
					let offset;
					if (!this.battle.transitionZoom) {
						offset =
							(Scene.Battle.START_CAMERA_DISTANCE / this.battle.cameraDistance) *
							Scene.Battle.TRANSITION_ZOOM_TIME;
						this.battle.camera.distance =
							(1 -
								(new Date().getTime() - this.battle.time - offset) /
									(Scene.Battle.TRANSITION_ZOOM_TIME - offset)) *
							this.battle.cameraDistance;
						if (this.battle.camera.distance <= Scene.Battle.START_CAMERA_DISTANCE) {
							this.battle.camera.distance = Scene.Battle.START_CAMERA_DISTANCE;
							this.battle.transitionZoom = true;
							this.battle.sceneMap.updateBackgroundColor();
							this.playMapMusic();
							this.battle.time = new Date().getTime();
						}
						this.battle.camera.update();
						return;
					}
					if (this.battle.sceneMap.camera.distance < this.battle.mapCameraDistance) {
						offset =
							(Scene.Battle.START_CAMERA_DISTANCE / this.battle.mapCameraDistance) *
							Scene.Battle.TRANSITION_ZOOM_TIME;
						this.battle.sceneMap.camera.distance =
							((new Date().getTime() - this.battle.time - offset) /
								(Scene.Battle.TRANSITION_ZOOM_TIME - offset)) *
							this.battle.mapCameraDistance;
						if (this.battle.sceneMap.camera.distance >= this.battle.mapCameraDistance) {
							this.battle.sceneMap.camera.distance = this.battle.mapCameraDistance;
						} else {
							this.battle.sceneMap.camera.update();
							return;
						}
						this.battle.sceneMap.camera.update();
					}
				}

				// Transition fade
				if (this.battle.transitionEnd === 1) {
					if (!this.battle.transitionColor) {
						this.battle.transitionColorAlpha += Scene.Battle.TRANSITION_COLOR_VALUE * Manager.Stack.elapsedFrames;
						if (this.battle.transitionColorAlpha >= 1) {
							this.battle.transitionColorAlpha = 1;
							this.battle.transitionColor = true;
							this.battle.timeTransition = new Date().getTime();
							this.battle.sceneMap.updateBackgroundColor();
						}
						return;
					}
					if (new Date().getTime() - this.battle.timeTransition < Scene.Battle.TRANSITION_COLOR_END_WAIT) {
						return;
					} else {
						if (this.battle.timeTransition !== -1) {
							this.battle.timeTransition = -1;
							this.playMapMusic();
						}
					}
					if (this.battle.transitionColorAlpha > 0) {
						this.battle.transitionColorAlpha -= Scene.Battle.TRANSITION_COLOR_VALUE * Manager.Stack.elapsedFrames;
						if (this.battle.transitionColorAlpha <= 0) {
							this.battle.transitionColorAlpha = 0;
						}
						return;
					}
				}

				this.battle.transitionEnded = true;
				break;
		}
	}

	/**
	 *  Handle key pressed.
	 *  @param {number} key - The key ID
	 */
	onKeyPressedStep(key: string) {
		this.action(true, { key: key });
	}

	/**
	 *  Handle key released.
	 *  @param {number} key - The key ID
	 */
	onKeyReleasedStep(key: string) {}

	/**
	 *  Handle key repeat pressed.
	 *  @param {number} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedRepeatStep(key: string): boolean {
		return true;
	}

	/**
	 *  Handle key pressed and repeat.
	 *  @param {number} key - The key ID
	 */
	onKeyPressedAndRepeatStep(key: string): boolean {
		return true;
	}

	/**
	 *  @inheritdoc
	 */
	onMouseUpStep(x: number, y: number) {
		this.action(false, { x: x, y: y });
	}

	/**
	 *  Draw the battle HUD.
	 */
	drawHUDStep() {
		if (this.battle.subStep !== 3) {
			this.battle.windowTopInformations.draw();
		}
		if (this.battle.subStep === 1 || this.battle.subStep === 2) {
			this.battle.windowExperienceProgression.draw();
			if (this.battle.lootsNumber > 0) {
				this.battle.windowLoots.draw();
			}
		}
		switch (this.battle.subStep) {
			case 2:
				this.battle.windowStatisticProgression.draw();
				break;
			case 3:
				// Transition fade
				if (this.battle.transitionEnd === 1) {
					Platform.ctx.fillStyle =
						'rgba(' +
						this.battle.transitionEndColor.red +
						',' +
						this.battle.transitionEndColor.green +
						',' +
						this.battle.transitionEndColor.blue +
						',' +
						this.battle.transitionColorAlpha +
						')';
					Platform.ctx.fillRect(0, 0, ScreenResolution.CANVAS_WIDTH, ScreenResolution.CANVAS_HEIGHT);
				}
				break;
		}
	}
}

export { BattleVictory };
