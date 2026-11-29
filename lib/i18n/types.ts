export type Locale = "en" | "am";
export type CopyKey = string;
export type Dictionary = Record<string, string>;

export function parseDictionary(text: string): Dictionary {
  return Object.fromEntries(
    text
      .trim()
      .split("\n")
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index), line.slice(index + 1)];
      })
  );
}
