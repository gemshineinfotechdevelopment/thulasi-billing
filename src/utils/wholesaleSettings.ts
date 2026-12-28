import {
  type ModulePrintSettings,
  MODULE_SETTINGS_KEYS,
  DEFAULT_MODULE_PRINT_SETTINGS,
  getModulePrintSettings,
  saveModulePrintSettings,
} from './modulePrintSettings';

export type WholesalePrintSettings = ModulePrintSettings;

export const WHOLESALE_SETTINGS_STORAGE_KEY = MODULE_SETTINGS_KEYS.wholesale.storageKey;
export const WHOLESALE_SETTINGS_UPDATED_EVENT = MODULE_SETTINGS_KEYS.wholesale.eventName;

export const DEFAULT_WHOLESALE_PRINT_SETTINGS: WholesalePrintSettings = {
  ...DEFAULT_MODULE_PRINT_SETTINGS,
};

export const getWholesalePrintSettings = (): WholesalePrintSettings =>
  getModulePrintSettings('wholesale');

export const saveWholesalePrintSettings = (settings: WholesalePrintSettings): void =>
  saveModulePrintSettings('wholesale', settings);
