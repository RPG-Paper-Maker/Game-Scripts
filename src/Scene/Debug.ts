/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano

    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.

    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { ALIGN, ALIGN_VERTICAL, Constants, Inputs, ORIENTATION_WINDOW, Platform, ScreenResolution, Utils } from '../Common';
import { Game, WindowBox, WindowChoices } from '../Core';
import { Data, Graphic, Manager } from '../index';
import { Base } from './Base';

/**
 * The debug scene tabs.
 */
enum DEBUG_TAB {
	VARIABLES,
	VARIABLES_LOGS,
}

/** @class
 *  A debug scene only available in test mode (opened with F9): edit variables and check their changes logs.
 *  @extends Scene.Base
 */
class Debug extends Base {
	public static KEY = 'F9';
	public static TABS = ['Variables', 'Variables logs'];
	public static LIST_WIDTH = 720;
	public static SLOTS_TO_DISPLAY = 12;
	public static MAX_EDIT_LENGTH = 100;
	public static NUMBER_REGEX = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
	public static ID_REGEX = /^#?\d+$/;

	public previousScene: Base;
	public windowChoicesTabs: WindowChoices;
	public windowChoicesList: WindowChoices;
	public windowBoxDetails: WindowBox;
	public windowBoxEmpty: WindowBox;
	public windowBoxHelp: WindowBox;
	public windowBoxEdit: WindowBox;
	public variableIDs: number[];
	public positions: { index: number; offset: number }[];
	public logsFilterID: number | null;
	public logs: Manager.VariableLog[];
	public editing: boolean;
	public editingFilter: boolean;
	public editText: string;
	public editReplace: boolean;
	public onEditKeyDown: (event: KeyboardEvent) => void;

	constructor(previousScene: Base) {
		super(false, previousScene);
	}

	/**
	 *  Open the debug scene, or close it if already opened.
	 *  @returns {boolean} true if the key was handled
	 */
	static toggle(): boolean {
		if (!Manager.Debug.isEnabled()) {
			return false;
		}
		const top = Manager.Stack.top;
		if (top instanceof Debug) {
			top.exit();
			return true;
		}
		if (Game.current === null || Game.current.variables === undefined || Manager.Stack.isEmpty()) {
			return false;
		}
		Manager.Stack.push(new Debug(top));
		Manager.Stack.requestPaintHUD = true;
		return true;
	}

	initialize(previousScene: Base) {
		this.previousScene = previousScene;
	}

	/**
	 *  Create the windows.
	 */
	create() {
		const tabs = Debug.TABS.map((name) => new Graphic.Text(name, { align: ALIGN.CENTER }));
		this.windowChoicesTabs = new WindowChoices(
			Constants.HUGE_SPACE,
			Constants.HUGE_SPACE,
			ScreenResolution.SCREEN_X - 2 * Constants.HUGE_SPACE,
			WindowBox.SMALL_SLOT_HEIGHT,
			tabs,
			{
				orientation: ORIENTATION_WINDOW.HORIZONTAL,
				choiceWidths: tabs.map((text) => Math.max(150, ScreenResolution.getScreenXReverse(text.textWidth) + 40)),
			},
		);
		const listY = Constants.HUGE_SPACE + WindowBox.SMALL_SLOT_HEIGHT + Constants.LARGE_SPACE;
		this.windowChoicesList = new WindowChoices(
			Constants.HUGE_SPACE,
			listY,
			Debug.LIST_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
			[],
			{ nbItemsMax: Debug.SLOTS_TO_DISPLAY },
		);
		const listHeight = WindowBox.SMALL_SLOT_HEIGHT * Debug.SLOTS_TO_DISPLAY;
		const detailsX = Constants.HUGE_SPACE + Debug.LIST_WIDTH + Constants.LARGE_SPACE;
		this.windowBoxDetails = new WindowBox(
			detailsX,
			listY,
			ScreenResolution.SCREEN_X - detailsX - Constants.HUGE_SPACE,
			listHeight,
			{ padding: WindowBox.SMALL_PADDING_BOX, scrollable: true },
		);
		this.windowBoxEmpty = new WindowBox(
			Constants.HUGE_SPACE,
			listY,
			Debug.LIST_WIDTH,
			WindowBox.SMALL_SLOT_HEIGHT,
			{
				content: new Graphic.Text('Empty', { align: ALIGN.CENTER }),
				padding: WindowBox.SMALL_SLOT_PADDING,
			},
		);
		this.windowBoxHelp = new WindowBox(
			Constants.HUGE_SPACE,
			listY + listHeight + Constants.LARGE_SPACE,
			ScreenResolution.SCREEN_X - 2 * Constants.HUGE_SPACE,
			WindowBox.SMALL_SLOT_HEIGHT,
			{
				content: new Graphic.Text('', { align: ALIGN.CENTER }),
				padding: WindowBox.SMALL_SLOT_PADDING,
			},
		);
		const editWidth = 700;
		const editHeight = 180;
		this.windowBoxEdit = new WindowBox(
			(ScreenResolution.SCREEN_X - editWidth) / 2,
			(ScreenResolution.SCREEN_Y - editHeight) / 2,
			editWidth,
			editHeight,
			{
				content: new Graphic.Text('', { verticalAlign: ALIGN_VERTICAL.TOP }),
				padding: WindowBox.MEDIUM_PADDING_BOX,
			},
		);
		this.positions = Debug.TABS.map(() => ({ index: 0, offset: 0 }));
		this.logsFilterID = null;
		this.logs = [];
		this.editing = false;
		this.editingFilter = false;
		this.editText = '';
		this.onEditKeyDown = this.onRawKeyDown.bind(this);
		this.updateForTab();
	}

	/**
	 *  Get the current tab.
	 */
	getTab(): DEBUG_TAB {
		return this.windowChoicesTabs.currentSelectedIndex;
	}

	/**
	 *  Get a variable name, or an empty string if not existing in the database.
	 */
	getVariableName(id: number): string {
		return Data.Variables.names.get(id) ?? '';
	}

	/**
	 *  Get the variable title with formatted ID and name.
	 */
	getVariableTitle(id: number): string {
		return `#${Utils.formatNumber(id, 4)} ${this.getVariableName(id)}`;
	}

	/**
	 *  Update the list and details according to the current tab.
	 */
	updateForTab() {
		const tab = this.getTab();
		let list: Graphic.DebugLine[];
		let callbacks: (() => boolean)[] = null;
		if (tab === DEBUG_TAB.VARIABLES) {
			const ids = new Set([...Data.Variables.names.keys(), ...Game.current.variables.keys()]);
			this.variableIDs = [...ids].sort((a, b) => a - b);
			list = this.variableIDs.map((id) => this.createVariableLine(id));
			callbacks = list.map(() => this.startEdit);
		} else {
			this.logs = Manager.Debug.logs
				.filter((log) => this.logsFilterID === null || log.id === this.logsFilterID)
				.reverse();
			list = this.logs.map((log) => this.createLogLine(log));
		}
		this.windowChoicesList.setContentsCallbacks(list, callbacks);
		this.windowChoicesList.unselect();
		const position = this.positions[tab];
		this.windowChoicesList.offsetSelectedIndex = Math.min(position.offset, Math.max(list.length - 1, 0));
		this.windowChoicesList.select(Math.min(position.index, Math.max(list.length - 1, 0)));
		this.synchronize();
		this.updateHelp();
	}

	/**
	 *  Create a line for a variable.
	 */
	createVariableLine(id: number): Graphic.DebugLine {
		const value = Game.current.variables.get(id);
		return new Graphic.DebugLine(
			this.getVariableTitle(id),
			Manager.Debug.formatValue(value),
			this.getVariableDetails(id),
		);
	}

	/**
	 *  Get the details text of a variable.
	 */
	getVariableDetails(id: number): string {
		const value = Game.current.variables.get(id);
		const type = value === undefined ? 'none' : Manager.Debug.isDecimal(value) ? 'number (decimal)' : typeof value;
		const lines = [
			`Variable #${Utils.formatNumber(id, 4)}`,
			`Name: ${this.getVariableName(id)}`,
			`Value: ${Manager.Debug.formatValue(value)}`,
			`Type: ${type}`,
			`Default value: ${Manager.Debug.formatValue(Data.Variables.getDefaultValue(id))}`,
		];
		const logs = Manager.Debug.logs.filter((log) => log.id === id);
		lines.push(`Logged changes: ${logs.length}`);
		const last = logs[logs.length - 1];
		if (last) {
			lines.push('Last change:', ...this.getLogContextLines(last));
		}
		return lines.join('\n');
	}

	/**
	 *  Create a line for a variable log.
	 */
	createLogLine(log: Manager.VariableLog): Graphic.DebugLine {
		const details = [
			`Time: ${Utils.getStringDate(log.time)}`,
			`Variable: ${this.getVariableTitle(log.id)}`,
			`Before: ${Manager.Debug.formatValue(log.before)}`,
			`After: ${Manager.Debug.formatValue(log.after)}`,
			...this.getLogContextLines(log),
		];
		return new Graphic.DebugLine(
			`${Utils.getStringDate(log.time)}  ${this.getVariableTitle(log.id)}`,
			`${Manager.Debug.formatValue(log.before)} → ${Manager.Debug.formatValue(log.after)}`,
			details.join('\n'),
		);
	}

	/**
	 *  Get the context lines of a log (where the change happened).
	 */
	getLogContextLines(log: Manager.VariableLog): string[] {
		const lines = [];
		if (log.mapID !== null) {
			lines.push(`Map: #${Utils.formatNumber(log.mapID, 4)} ${log.mapName}`);
		}
		lines.push(`Scene: ${log.scene}`);
		if (log.objectID !== null) {
			lines.push(`Object: #${Utils.formatNumber(log.objectID, 4)} ${log.objectName}`);
		}
		if (log.reaction) {
			lines.push(`Reaction: ${log.reaction}`);
		}
		if (log.command) {
			lines.push(`Command: ${log.command}${log.line ? ` (line ${log.line})` : ''}`);
		}
		if (log.scene === Debug.name) {
			lines.push('(Edited manually)');
		}
		return lines;
	}

	/**
	 *  Update the details window with the selected line.
	 */
	synchronize() {
		const content = this.windowChoicesList.getCurrentContent();
		if (this.windowBoxDetails.content !== content) {
			this.windowBoxDetails.content = content;
			this.windowBoxDetails.resetScroll();
		}
	}

	/**
	 *  Update the help text.
	 */
	updateHelp() {
		let text: string;
		if (this.editing && this.editingFilter) {
			text = 'Type a variable ID (empty: all variables) | Enter: confirm | Escape: cancel';
		} else if (this.editing) {
			text = 'Typing replaces the value | true/false for booleans | Enter: confirm | Escape: cancel | "12" forces text';
		} else if (this.getTab() === DEBUG_TAB.VARIABLES) {
			text = 'Action: edit value (toggle if boolean) | Left/Right: change tab | Scroll up/down: page | Cancel/F9: close';
		} else {
			const filter = this.logsFilterID === null ? 'all variables' : this.getVariableTitle(this.logsFilterID);
			text = `Filter: ${filter} | Action: filter by ID | Scroll up/down: page | Delete: clear logs | Cancel/F9: close`;
		}
		(<Graphic.Text>this.windowBoxHelp.content).setText(text);
	}

	/**
	 *  Start editing the selected variable value.
	 */
	startEdit(): boolean {
		const id = this.variableIDs[this.windowChoicesList.currentSelectedIndex];
		if (id === undefined) {
			return false;
		}
		const value = Game.current.variables.get(id);
		if (typeof value === 'boolean') {
			this.setVariable(id, !value);
			return true;
		}
		this.editText = value === undefined ? '' : typeof value === 'string' ? value : Manager.Debug.formatValue(value);
		this.openEdit(false);
		return true;
	}

	/**
	 *  Start editing the logs filter, prefilled with the selected log variable ID.
	 */
	startFilterEdit() {
		const id = this.logs[this.windowChoicesList.currentSelectedIndex]?.id ?? this.logsFilterID;
		this.editText = id === null || id === undefined ? '' : String(id);
		this.openEdit(true);
		Data.Systems.soundConfirmation.playSound();
	}

	/**
	 *  Open the edit window and start listening to raw key down.
	 */
	openEdit(filter: boolean) {
		this.editing = true;
		this.editingFilter = filter;
		this.editReplace = true;
		document.addEventListener('keydown', this.onEditKeyDown, false);
		this.updateEdit();
		this.updateHelp();
	}

	/**
	 *  Stop editing, applying the value if confirmed.
	 */
	endEdit(confirm: boolean) {
		document.removeEventListener('keydown', this.onEditKeyDown, false);
		this.editing = false;
		if (confirm && this.editingFilter) {
			this.applyFilter();
		} else if (confirm) {
			this.setVariable(this.variableIDs[this.windowChoicesList.currentSelectedIndex], this.parseEditText());
			Data.Systems.soundConfirmation.playSound();
		} else {
			Data.Systems.soundCancel.playSound();
		}
		this.updateHelp();
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Apply the typed logs filter (empty for all variables).
	 */
	applyFilter() {
		const text = this.editText.trim();
		if (text !== '' && !Debug.ID_REGEX.test(text)) {
			Data.Systems.soundImpossible.playSound();
			return;
		}
		this.logsFilterID = text === '' ? null : Number(text.replace('#', ''));
		this.positions[DEBUG_TAB.VARIABLES_LOGS] = { index: 0, offset: 0 };
		this.updateForTab();
		Data.Systems.soundConfirmation.playSound();
	}

	/**
	 *  Set the selected variable value and refresh its line.
	 */
	setVariable(id: number, value: unknown) {
		Game.current.variables.set(id, value);
		this.windowChoicesList.setContent(this.windowChoicesList.currentSelectedIndex, this.createVariableLine(id));
		this.windowChoicesList.selectCurrent();
		this.synchronize();
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Parse the edited text to a boolean, a number, or a string otherwise.
	 */
	parseEditText(): boolean | number | string {
		const text = this.editText.trim();
		if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
			return text.slice(1, -1);
		}
		if (text === '') {
			return 0;
		}
		if (text === 'true' || text === 'false') {
			return text === 'true';
		}
		return Debug.NUMBER_REGEX.test(text) ? Number(text) : this.editText;
	}

	/**
	 *  Update the edit window text.
	 */
	updateEdit() {
		const text = this.editingFilter
			? `Filter logs by variable ID\nID: ${this.editText}_`
			: `Edit variable ${this.getVariableTitle(
					this.variableIDs[this.windowChoicesList.currentSelectedIndex],
				)}\nValue: ${this.editText}_`;
		(<Graphic.Text>this.windowBoxEdit.content).setText(text);
		Manager.Stack.requestPaintHUD = true;
	}

	/**
	 *  Handle raw key down while editing (case sensitive typing).
	 */
	onRawKeyDown(event: KeyboardEvent) {
		if (!this.editing) {
			return;
		}
		switch (event.key) {
			case 'Enter':
				this.endEdit(true);
				break;
			case 'Escape':
				this.endEdit(false);
				break;
			case 'Backspace':
				this.editText = this.editText.slice(0, -1);
				this.editReplace = false;
				this.updateEdit();
				break;
			default:
				if (event.key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey) {
					return;
				}
				if (this.editReplace) {
					this.editText = '';
					this.editReplace = false;
				}
				if (this.editText.length < Debug.MAX_EDIT_LENGTH) {
					this.editText += event.key;
				}
				this.updateEdit();
				break;
		}
		event.preventDefault();
	}

	/**
	 *  Clear the variables logs.
	 */
	clearLogs() {
		Manager.Debug.clearLogs();
		this.positions[DEBUG_TAB.VARIABLES_LOGS] = { index: 0, offset: 0 };
		this.updateForTab();
		Data.Systems.soundConfirmation.playSound();
	}

	/**
	 *  Exit the debug scene.
	 */
	exit() {
		Data.Systems.soundCancel.playSound();
		Manager.Stack.pop();
	}

	/**
	 *  @inheritdoc
	 */
	close() {
		document.removeEventListener('keydown', this.onEditKeyDown, false);
		this.editing = false;
	}

	/**
	 *  Move tabs and list selection.
	 */
	move(isKey: boolean, options: { key?: string; x?: number; y?: number } = {}) {
		const indexTab = this.windowChoicesTabs.currentSelectedIndex;
		this.windowChoicesTabs.move(isKey, options);
		if (indexTab !== this.windowChoicesTabs.currentSelectedIndex) {
			this.updateForTab();
		}
		this.windowChoicesList.move(isKey, options);
		const position = this.positions[this.getTab()];
		position.index = this.windowChoicesList.currentSelectedIndex;
		position.offset = this.windowChoicesList.offsetSelectedIndex;
		this.synchronize();
	}

	/**
	 *  Move the list selection by one page.
	 *  @param {number} direction - -1 for up, 1 for down
	 */
	movePage(direction: number) {
		const list = this.windowChoicesList;
		const current = list.currentSelectedIndex;
		if (current === -1 || list.listWindows.length === 0) {
			return;
		}
		const index = Math.max(0, Math.min(current + direction * Debug.SLOTS_TO_DISPLAY, list.listWindows.length - 1));
		if (index === current) {
			return;
		}
		list.listWindows[current].selected = false;
		list.offsetSelectedIndex = Math.min(list.offsetSelectedIndex, index);
		list.select(index);
		Data.Systems.soundCursor.playSound();
		const position = this.positions[this.getTab()];
		position.index = list.currentSelectedIndex;
		position.offset = list.offsetSelectedIndex;
		this.synchronize();
	}

	/**
	 *  Update the scene.
	 */
	update() {
		super.update();
		if (this.editing) {
			return;
		}
		this.windowChoicesList.update();
		if (this.windowChoicesTabs.update()) {
			this.updateForTab();
		}
		if (
			!Data.Keyboards.isHeld(Data.Keyboards.menuControls.ScrollUp) &&
			!Data.Keyboards.isHeld(Data.Keyboards.menuControls.ScrollDown)
		) {
			this.windowBoxDetails.update();
		}
	}

	/**
	 *  Handle scene key pressed.
	 *  @param {string} key - The key ID
	 */
	onKeyPressed(key: string) {
		if (this.editing) {
			return;
		}
		if (Data.Keyboards.checkCancelMenu(key)) {
			this.exit();
		} else if (this.getTab() === DEBUG_TAB.VARIABLES) {
			this.windowChoicesList.onKeyPressed(key, this);
		} else if (key === 'DELETE') {
			this.clearLogs();
		} else if (Data.Keyboards.checkActionMenu(key)) {
			this.startFilterEdit();
		}
	}

	/**
	 *  Handle scene pressed and repeat key.
	 *  @param {string} key - The key ID
	 *  @returns {boolean}
	 */
	onKeyPressedAndRepeat(key: string): boolean {
		if (this.editing) {
			return true;
		}
		const scrollUp = Data.Keyboards.isKeyEqual(key, Data.Keyboards.menuControls.ScrollUp);
		const scrollDown = Data.Keyboards.isKeyEqual(key, Data.Keyboards.menuControls.ScrollDown);
		if (scrollUp || scrollDown) {
			this.movePage(scrollUp ? -1 : 1);
		} else {
			this.move(true, { key: key });
		}
		return true;
	}

	/**
	 *  @inheritdoc
	 */
	onMouseMove(x: number, y: number) {
		if (!this.editing) {
			this.move(false, { x: x, y: y });
		}
	}

	/**
	 *  @inheritdoc
	 */
	onMouseUp(x: number, y: number) {
		if (this.editing) {
			if (Inputs.mouseRightPressed) {
				this.endEdit(false);
			}
			return;
		}
		if (Inputs.mouseRightPressed) {
			this.exit();
		} else if (this.windowChoicesList.isInside(x, y) || this.windowBoxEmpty.isInside(x, y)) {
			if (this.getTab() === DEBUG_TAB.VARIABLES) {
				this.windowChoicesList.onMouseUp(x, y, this);
			} else {
				this.startFilterEdit();
			}
		}
	}

	/**
	 *  Draw the HUD scene.
	 */
	drawHUD() {
		this.previousScene.drawHUD();
		Platform.ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
		Platform.ctx.fillRect(0, 0, Platform.canvasHUD.width, Platform.canvasHUD.height);
		this.windowChoicesTabs.draw();
		if (this.windowChoicesList.listWindows.length > 0) {
			this.windowChoicesList.draw();
			this.windowBoxDetails.draw();
		} else {
			this.windowBoxEmpty.draw();
		}
		this.windowBoxHelp.draw();
		if (this.editing) {
			this.windowBoxEdit.draw();
		}
	}
}

export { Debug, DEBUG_TAB };
