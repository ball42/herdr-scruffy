// The scene picker's starred scenes, kept in ~/.config/herdr-kit/scene-favorites.json in the order they were
// starred. The picker sets shared kit.sceneFavorites; main.js reads the file into it at start and writes it back.
// A scene that is gone keeps its place, since an overlay can bring it back. Pure.

const listOf = (v) => (Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === "string" && k !== ""))] : []);

/** The starred scene keys in the file's text: none for no file (null), and null for a damaged one, which is then never written over. */
export function readFavorites(text) {
  if (text === null) return [];
  try {
    const list = JSON.parse(text)?.favorites;
    return Array.isArray(list) ? listOf(list) : null;
  } catch {
    return null;
  }
}

/** The file's text for a list of scene keys. */
export const favoritesText = (list) => JSON.stringify({ favorites: listOf(list) }) + "\n";
