import * as Native from "expo-secure-store";
import { Platform } from "react-native";

// Browser previews have no native secure store. Keep bearer tokens only in memory.
const session = new Map<string, string>();
export const storage =
  Platform.OS === "web"
    ? {
        async getItemAsync(key: string) {
          return session.get(key) ?? null;
        },
        async setItemAsync(key: string, value: string) {
          session.set(key, value);
        },
        async deleteItemAsync(key: string) {
          session.delete(key);
        },
      }
    : Native;
