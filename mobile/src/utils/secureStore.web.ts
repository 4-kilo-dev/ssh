// shortcut: browser storage is not secure; the web build is only used for development previews, never shipped.
export const getItemAsync = async (key: string) => globalThis.localStorage?.getItem(key) ?? null;
export const setItemAsync = async (key: string, value: string) => globalThis.localStorage?.setItem(key, value);
export const deleteItemAsync = async (key: string) => globalThis.localStorage?.removeItem(key);
