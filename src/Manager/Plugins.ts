/*
    RPG Paper Maker Copyright (C) 2017-2026 Wano
    RPG Paper Maker engine is under proprietary license.
    This source code is also copyrighted.
    Use Commercial edition for commercial use of your games.
    See RPG Paper Maker EULA here:
        http://rpg-paper-maker.com/index.php/eula.
*/

import { Interpreter, Paths, Platform, Utils } from '../Common';
import { Model } from '../index';

type ClassMethod<T extends NewableFunction, M extends keyof T['prototype']> = (
	this: T['prototype'],
	...args: Parameters<T['prototype'][M]>
) => ReturnType<T['prototype'][M]>;

/** @class
 *  The class who handles plugins of RPG Paper Maker.
 *  @static
 *  @author Nio Kasgami, Wano, Trico Everfire
 */
class Plugins {
	public static plugins: Record<string, Model.Plugin> = {};
	public static pluginsNames: string[] = [];

	constructor() {
		throw new Error('This is a static class');
	}

	/**
	 *  Load all the game plugins.
	 *  @static
	 *  @async
	 */
	static async load() {
		const plugins = Utils.valueOrDefault((await Platform.parseFileJSON(Paths.FILE_SCRIPTS)).plugins, []) as any;
		for (let i = 0, l = plugins.length; i < l; i++) {
			await this.loadPlugin(plugins[i]);
		}
	}

	/**
	 *  Load a particular plugin.
	 *  @static
	 *  @async
	 *  @param {Record<string, any>}  pluginJSON - the plugin details to load
	 *  @returns {Promise<boolean>}
	 */
	static async loadPlugin(pluginJSON: Record<string, any>): Promise<boolean> {
		const json = (await Platform.parseFileJSON(
			Paths.PLUGINS + pluginJSON.name + '/' + Paths.FILE_PLUGIN_DETAILS,
		)) as any;
		const plugin = new Model.Plugin(pluginJSON.id, json);
		// FIX 01 : plugin wasn't unloaded if not enabled.
		if (Utils.valueOrDefault(pluginJSON.checked, true)) {
			this.register(plugin);
			const code = await Platform.loadFile(Paths.PLUGINS + pluginJSON.name + '/' + Paths.FILE_PLUGIN_CODE);
			Interpreter.evaluate(code, { addReturn: false });
			return true;
		}
	}

	/**
	 *  Register plugin parameters.
	 *  @static
	 *  @param {System.Plugin} plugin
	 */
	static register(plugin: Model.Plugin) {
		if (this.plugins.hasOwnProperty(plugin.name)) {
			throw new Error('Duplicate error: ' + plugin + ' is an duplicate of ' + plugin.name);
		} else {
			this.plugins[plugin.name] = plugin;
			this.pluginsNames[plugin.id] = plugin.name;
		}
	}

	/**
	 *  Register a plugin command.
	 *  @static
	 *  @param {string} pluginName
	 *  @param {string} commandName
	 *  @param {Function} command
	 */
	static registerCommand(pluginName: string, commandName: string, command: (...args: unknown[]) => void) {
		this.fetch(pluginName).commands[commandName] = command;
	}

	/**
	 *  Execute a plugin command.
	 *  @static
	 *  @param {number} pluginID
	 *  @param {number} commandID
	 *  @param {any[]} args
	 */
	static executeCommand(pluginID: number, commandID: number, args: any[]) {
		const plugin = this.fetch(this.pluginsNames[pluginID]);
		const commandName = plugin.commandsNames.get(commandID);
		const command = plugin.commands[commandName];
		if (typeof command !== 'function') {
			throw new Error(
				`Plugin command error: "${commandName ?? commandID}" of plugin "${plugin.name}" was not registered. ` +
					`The plugin code must call Manager.Plugins.registerCommand("${plugin.name}", "${commandName}", ...).`,
			);
		}
		command.apply(this, args);
	}

	/**
	 *  Return the plugin object.
	 *  @static
	 *  @param {string} pluginName
	 *  @returns {System.Plugin}
	 */
	static fetch(pluginName: string): Model.Plugin {
		if (!this.plugins.hasOwnProperty(pluginName)) {
			throw new Error('Unindenfied plugin error: ' + pluginName + " doesn't exist in the current workspace!");
		} else {
			return this.plugins[pluginName];
		}
	}

	/**
	 *  Check whether the plugin exist or not. It's used for compatbilities
	 *  purpose.
	 *  @static
	 *  @param {string} pluginName
	 *  @returns {boolean}
	 */
	static exists(pluginName: string): boolean {
		for (const pluginNameExisting in this.plugins) {
			if (pluginNameExisting === pluginName) {
				return true;
			}
		}
		return false;
	}

	/**
	 *  Get plugin parameters.
	 *  @static
	 *  @param {string} pluginName -
	 *  @returns {Record<string, DynamicValue>}
	 */
	static getParameters(pluginName: string): any {
		return this.plugins[pluginName].parameters;
	}

	/**
	 *  Get a plugin parameter.
	 *  @static
	 *  @param {string} pluginName
	 *  @param {string} parameter
	 *  @param {boolean} [forceDeepGetValue=true]
	 *  @returns {any}
	 */
	static getParameter(pluginName: string, parameter: string, forceDeepGetValue: boolean = true): any {
		return this.getParameters(pluginName)[parameter].getValue(false, forceDeepGetValue);
	}

	/**
	 *  Merge the two plugins to extends their plugins data.
	 *  @static
	 *  @usage This function is used to extends the parameters of other plugins.
	 *  See Patch Model.
	 *  @experimental This is a experimental features that is yet to be support
	 *  in RPM.
	 *  @param {string} parent
	 *  @param {string} child
	 */
	static merge(parent: string, child: string) {
		/*
        const par = this.plugins[parent].parameter;
        const chi = this.plugins[child].parameter;
        this.plugins[parent].parameters = { ...par, ...chi };
        */
	}

	/**
	 *  @static
	 *  @usage This function is used to inject/overwrite original class methods and variables.
	 *  @experimental This function is experimental and has yet to be thoroughly tested.
	 *  @param classObject The class or newable function that you want to inject/overwrite a variable/method into.
	 *  @param prototypeName The variable/method name you want to overwrite/inject code into.
	 *  @param prototype The new variable/method you want to inject/overwrite.
	 *  @param staticType Sets rather this is a static method/variable or a non static method/variable (NOTE: Both a static and non static variable/method can exist at the same time with the same name.) (DEFAULT: false)
	 *  @param overwrite (METHODS ONLY) Should call original method's code or overwrite original method. (DEFAULT: false)
	 *  @param loadBefore (METHODS ONLY) Should original method's code be executed before or after your code (NOTE: This is obviously disabled if param overwrite is set to true.) (DEFAULT: true)
	 */
	static inject<
		T extends NewableFunction,
		M extends keyof T,
		LT extends keyof T['prototype'],
		CXT = ClassMethod<T, LT>,
		TR = string,
		LM = NewableFunction,
	>(
		classObject: T,
		prototypeName: LT | TR | M,
		prototype: CXT | T[M] | LM,
		staticType: boolean = false,
		overwrite: boolean = false,
		loadOriginalBefore: boolean = true,
	) {
		const TheAnyPrototype: any = prototype; //force any type, system will not accept otherwise!
		if (!staticType) {
			const classPrototype = classObject.prototype[prototypeName];
			if (classPrototype instanceof Function) {
				if (overwrite) {
					classObject.prototype[prototypeName] = function (...args) {
						this.super = (...arggs) => {
							classPrototype.call(this, ...arggs);
						};
						return TheAnyPrototype.call(this, ...args);
					};
				} else if (loadOriginalBefore) {
					classObject.prototype[prototypeName] = function (...args) {
						const result = classPrototype.call(this, ...args);
						this.super = (...arggs) => {
							classPrototype.call(this, ...arggs);
						};
						this.callResult = result;
						return TheAnyPrototype.call(this, ...args);
					};
				} else {
					classObject.prototype[prototypeName] = function (...args) {
						this.super = (...arggs) => {
							classPrototype.call(this, ...arggs);
						};
						TheAnyPrototype.call(this, ...args);
						return classPrototype.call(this, ...args);
					};
				}
			} else {
				classObject.prototype[prototypeName] = prototype;
			}
		} else {
			const classAnyObject: any = classObject; //force any type, system will not accept otherwise!
			const classMethod = classAnyObject[prototypeName];
			if (classMethod instanceof Function) {
				if (overwrite) {
					classAnyObject[prototypeName] = function (...args) {
						this.super = (...arggs) => {
							classMethod.call(this, ...arggs);
						};
						return TheAnyPrototype.call(this, ...args);
					};
				} else if (loadOriginalBefore) {
					classAnyObject[prototypeName] = function (...args) {
						const result = classMethod.call(this, ...args);
						this.super = (...arggs) => {
							classMethod.call(this, ...arggs);
						};
						this.callResult = result;
						return TheAnyPrototype.call(this, ...args);
					};
				} else {
					classAnyObject[prototypeName] = function (...args) {
						this.super = (...arggs) => {
							classMethod.call(this, ...arggs);
						};
						TheAnyPrototype.call(this, ...args);
						return classMethod.call(this, ...args);
					};
				}
			} else {
				classAnyObject[prototypeName] = prototype;
			}
		}
	}
}

export { Plugins };
