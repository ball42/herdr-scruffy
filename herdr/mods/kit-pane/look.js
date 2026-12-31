// Shared look for the herdr-kit focus view: each scene's glyph for "needs
// you" (twin suns on Tatooine, a fir with fireflies on Endor), a blue check for
// "done", and a one-time flare when a Claude newly blocks.
// Colors are never the only cue: every state also has a glyph.
import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";

// Each scene's needs-you glyph and its state colors in a dark and a light
// tone of the same hue, so "needs you" keeps its hue and "done" stays blue on
// either theme. Not taken from the theme: a preset could make them red and
// green. `orange` is the needs-you color, whatever its hue (desert amber on
// Tatooine, moss lemon on Endor; each scene's is in herdr-signals/scenes.js),
// always warm against the blue so they stay apart for colour-blind eyes. The keys are the kit scenes, in herdr-signals/scenes.js's
// order (a mod can't import another's files; tests/scenes.test.js checks they match).
// `models` holds each model family's chip fill and ink, chosen per scene and mode so
// the six families stay apart from each other, from needs-you, done and the
// theme's working colour, and from the card fills a chip sits on (raised, chrome,
// selected) with deuteranopia (tests/model-tones.test.js). They colour
// chips only, never a card. `unknown` is the fallback for a theme without chrome
// or muted: its chip is drawn dashed in the theme's own colours.
export const TONES = {
  tatooine: {
    glyph: "suns",
    dark: {
      orange: "#fd9f01", blue: "#58a6ff", sun: "#fff1d6", dune: "#a8714f", count: "#fd9f01", badge: "#5a3815", ink: "#0d1117",
      models: {
        opus: { fill: "#7c57db", ink: "#ffffff" }, sonnet: { fill: "#36737d", ink: "#ffffff" }, haiku: { fill: "#c0f2d0", ink: "#0d1117" },
        fable: { fill: "#b63d6b", ink: "#ffffff" }, codex: { fill: "#88929d", ink: "#0d1117" }, other: { fill: "#9e662e", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#b35900", blue: "#0969da", sun: "#f5c000", dune: "#7a4f4a", count: "#9d4d00", badge: "#f6f0ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#1a4a4d", ink: "#ffffff" }, haiku: { fill: "#79a970", ink: "#0d1117" },
        fable: { fill: "#d94cc9", ink: "#0d1117" }, codex: { fill: "#67727e", ink: "#ffffff" }, other: { fill: "#623911", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  endor: {
    glyph: "fireflies",
    dark: {
      orange: "#c9c510", blue: "#58a6ff", sun: "#fff0a8", tree: "#7fd4b0", count: "#c9c510", badge: "#525116", ink: "#0d1117",
      models: {
        opus: { fill: "#7c57db", ink: "#ffffff" }, sonnet: { fill: "#2d8186", ink: "#ffffff" }, haiku: { fill: "#baebca", ink: "#0d1117" },
        fable: { fill: "#d9267a", ink: "#ffffff" }, codex: { fill: "#9da2af", ink: "#0d1117" }, other: { fill: "#9e662e", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#8b8810", blue: "#0969da", sun: "#d9a521", tree: "#2f7a5c", count: "#7a770d", badge: "#fcfcfa", ink: "#0d1117",
      models: {
        opus: { fill: "#3213ac", ink: "#ffffff" }, sonnet: { fill: "#0aa9c2", ink: "#0d1117" }, haiku: { fill: "#568f69", ink: "#0d1117" },
        fable: { fill: "#701054", ink: "#ffffff" }, codex: { fill: "#67727e", ink: "#ffffff" }, other: { fill: "#5b534b", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  hoth: {
    glyph: "beacon",
    dark: {
      orange: "#ffe5de", blue: "#58a6ff", sun: "#ffd1bd", flake: "#b5e3ff", count: "#ffe5de", badge: "#6a5f5d", ink: "#0d1117",
      models: {
        opus: { fill: "#8759c0", ink: "#ffffff" }, sonnet: { fill: "#507677", ink: "#ffffff" }, haiku: { fill: "#80b388", ink: "#0d1117" },
        fable: { fill: "#ac3956", ink: "#ffffff" }, codex: { fill: "#979eaa", ink: "#0d1117" }, other: { fill: "#a87631", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#d76549", blue: "#0969da", sun: "#e8896a", flake: "#2f6fb0", count: "#b1523b", badge: "#faf1f0", ink: "#0d1117",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#084245", ink: "#ffffff" }, haiku: { fill: "#678b73", ink: "#0d1117" },
        fable: { fill: "#d94cbd", ink: "#0d1117" }, codex: { fill: "#626c77", ink: "#ffffff" }, other: { fill: "#634d42", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  dagobah: {
    glyph: "rocks",
    dark: {
      orange: "#b4cc1d", blue: "#58a6ff", sun: "#fff0c0", stone: "#9fab8c", count: "#b4cc1d", badge: "#495418", ink: "#0d1117",
      models: {
        opus: { fill: "#7c57db", ink: "#ffffff" }, sonnet: { fill: "#29717c", ink: "#ffffff" }, haiku: { fill: "#206d39", ink: "#ffffff" },
        fable: { fill: "#cf3d81", ink: "#ffffff" }, codex: { fill: "#9cabbd", ink: "#0d1117" }, other: { fill: "#a4794f", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#63710b", blue: "#0969da", sun: "#d99a3a", stone: "#5b6849", count: "#566308", badge: "#f1f1ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#0b4136", ink: "#ffffff" }, haiku: { fill: "#709f60", ink: "#0d1117" },
        fable: { fill: "#942b76", ink: "#ffffff" }, codex: { fill: "#7a8992", ink: "#0d1117" }, other: { fill: "#523814", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  coruscant: {
    glyph: "skyline",
    dark: {
      orange: "#f775ad", blue: "#58a6ff", sun: "#ffe0a8", towers: "#c8a6ff", count: "#f775ad", badge: "#4a2436", ink: "#0d1117",
      models: {
        opus: { fill: "#251197", ink: "#ffffff" }, sonnet: { fill: "#75dff0", ink: "#0d1117" }, haiku: { fill: "#73b96d", ink: "#0d1117" },
        fable: { fill: "#bf4071", ink: "#ffffff" }, codex: { fill: "#565c9f", ink: "#ffffff" }, other: { fill: "#9e662e", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#c64882", blue: "#0969da", sun: "#e09a40", towers: "#6a3fb0", count: "#ae3e72", badge: "#f8f0f2", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#033a3d", ink: "#ffffff" }, haiku: { fill: "#709f60", ink: "#0d1117" },
        fable: { fill: "#91154f", ink: "#ffffff" }, codex: { fill: "#8394bc", ink: "#0d1117" }, other: { fill: "#86592d", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  bespin: {
    glyph: "cloudCity",
    dark: {
      orange: "#fd8a8f", blue: "#58a6ff", sun: "#ffe2d6", city: "#ffb59e", count: "#fd8a8f", badge: "#5a3135", ink: "#0d1117",
      models: {
        opus: { fill: "#8b50d3", ink: "#ffffff" }, sonnet: { fill: "#2a7b7e", ink: "#ffffff" }, haiku: { fill: "#559e21", ink: "#0d1117" },
        fable: { fill: "#8a2e4e", ink: "#ffffff" }, codex: { fill: "#919191", ink: "#0d1117" }, other: { fill: "#7e551b", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#aa4049", blue: "#0969da", sun: "#e7c3c9", city: "#a0466a", count: "#95373f", badge: "#f5eff0", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#063938", ink: "#ffffff" }, haiku: { fill: "#62a63f", ink: "#0d1117" },
        fable: { fill: "#d94cbd", ink: "#0d1117" }, codex: { fill: "#868686", ink: "#0d1117" }, other: { fill: "#523314", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  naboo: {
    glyph: "palace",
    dark: {
      orange: "#cc930d", blue: "#58a6ff", sun: "#ffe4c4", palace: "#c8d2e6", count: "#cc930d", badge: "#3d2c16", ink: "#0d1117",
      models: {
        opus: { fill: "#7c57db", ink: "#ffffff" }, sonnet: { fill: "#467981", ink: "#ffffff" }, haiku: { fill: "#78ae81", ink: "#0d1117" },
        fable: { fill: "#953255", ink: "#ffffff" }, codex: { fill: "#979eaa", ink: "#0d1117" }, other: { fill: "#946638", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#ae7c04", blue: "#0969da", sun: "#e0a060", palace: "#4f6680", count: "#996c03", badge: "#fcfbfa", ink: "#0d1117",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#0ba4ce", ink: "#0d1117" }, haiku: { fill: "#568f64", ink: "#0d1117" },
        fable: { fill: "#783a67", ink: "#ffffff" }, codex: { fill: "#6d8285", ink: "#0d1117" }, other: { fill: "#544438", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  scarif: {
    glyph: "lagoon",
    dark: {
      orange: "#aba700", blue: "#58a6ff", sun: "#ffe0b0", palm: "#7fd0b0", tower: "#a8b8cc", count: "#aba700", badge: "#3b3b15", ink: "#0d1117",
      models: {
        opus: { fill: "#8b50d3", ink: "#ffffff" }, sonnet: { fill: "#2a7b7e", ink: "#ffffff" }, haiku: { fill: "#5bb078", ink: "#0d1117" },
        fable: { fill: "#ac3962", ink: "#ffffff" }, codex: { fill: "#8f9ba3", ink: "#0d1117" }, other: { fill: "#936525", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#8b8810", blue: "#0969da", sun: "#d08a40", palm: "#1f7a5a", tower: "#5a6a80", count: "#7a770d", badge: "#fcfcfa", ink: "#0d1117",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#084245", ink: "#ffffff" }, haiku: { fill: "#568f69", ink: "#0d1117" },
        fable: { fill: "#a63f81", ink: "#ffffff" }, codex: { fill: "#8f9ca3", ink: "#0d1117" }, other: { fill: "#5b534b", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  kamino: {
    glyph: "storm",
    dark: {
      orange: "#d1bc8a", blue: "#58a6ff", sun: "#bcdcec", pod: "#a8bccc", count: "#d1bc8a", badge: "#494333", ink: "#0d1117",
      models: {
        opus: { fill: "#6c55ec", ink: "#ffffff" }, sonnet: { fill: "#074d83", ink: "#ffffff" }, haiku: { fill: "#57755e", ink: "#ffffff" },
        fable: { fill: "#c6539c", ink: "#0d1117" }, codex: { fill: "#b3bccc", ink: "#0d1117" }, other: { fill: "#a6733f", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#958151", blue: "#0969da", sun: "#5a8aa8", pod: "#4e6070", count: "#837146", badge: "#f9f9f8", ink: "#0d1117",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#36737d", ink: "#ffffff" }, haiku: { fill: "#14451c", ink: "#ffffff" },
        fable: { fill: "#ce57c0", ink: "#0d1117" }, codex: { fill: "#939393", ink: "#0d1117" }, other: { fill: "#70645c", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  mustafar: {
    glyph: "volcano",
    dark: {
      orange: "#ffd84d", blue: "#58a6ff", sun: "#ff9a6a", rock: "#a8968e", count: "#ffd84d", badge: "#6a5924", ink: "#0d1117",
      models: {
        opus: { fill: "#8357ce", ink: "#ffffff" }, sonnet: { fill: "#29787c", ink: "#ffffff" }, haiku: { fill: "#377722", ink: "#ffffff" },
        fable: { fill: "#cf3d75", ink: "#ffffff" }, codex: { fill: "#8f97a3", ink: "#0d1117" }, other: { fill: "#b98046", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#8a6a00", blue: "#0969da", sun: "#c4602e", rock: "#5a4a44", count: "#795c00", badge: "#f3f1ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#1a4a4d", ink: "#ffffff" }, haiku: { fill: "#41bd28", ink: "#0d1117" },
        fable: { fill: "#d94cc9", ink: "#0d1117" }, codex: { fill: "#67727e", ink: "#ffffff" }, other: { fill: "#9e826e", ink: "#0d1117" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  "asteroid-belt": {
    glyph: "asteroids",
    dark: {
      orange: "#fd9f01", blue: "#58a6ff", sun: "#e8dcc0", rock: "#aaa49a", count: "#fd9f01", badge: "#5a3815", ink: "#0d1117",
      models: {
        opus: { fill: "#7c57db", ink: "#ffffff" }, sonnet: { fill: "#418c98", ink: "#0d1117" }, haiku: { fill: "#3a783f", ink: "#ffffff" },
        fable: { fill: "#d65c8b", ink: "#0d1117" }, codex: { fill: "#abb3c7", ink: "#0d1117" }, other: { fill: "#b08243", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#a76700", blue: "#0969da", sun: "#9a8460", rock: "#5e5a54", count: "#935a00", badge: "#f5f1ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#36737d", ink: "#ffffff" }, haiku: { fill: "#7ea970", ink: "#0d1117" },
        fable: { fill: "#741943", ink: "#ffffff" }, codex: { fill: "#8f93a3", ink: "#0d1117" }, other: { fill: "#85716d", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  "small-moon": {
    glyph: "layered",
    dark: {
      orange: "#c8be9a", blue: "#58a6ff", sun: "#ffd6b0", body: "#b4bcc8", count: "#c8be9a", badge: "#464338", ink: "#0d1117",
      models: {
        opus: { fill: "#6b4ce6", ink: "#ffffff" }, sonnet: { fill: "#3a6c5e", ink: "#ffffff" }, haiku: { fill: "#3db326", ink: "#0d1117" },
        fable: { fill: "#bf409b", ink: "#ffffff" }, codex: { fill: "#a3afc2", ink: "#0d1117" }, other: { fill: "#926646", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#89805e", blue: "#0969da", sun: "#c98a5a", body: "#5a6474", count: "#787052", badge: "#f6f6f5", ink: "#0d1117",
      models: {
        opus: { fill: "#1a14b8", ink: "#ffffff" }, sonnet: { fill: "#044a55", ink: "#ffffff" }, haiku: { fill: "#6cb326", ink: "#0d1117" },
        fable: { fill: "#d94cc9", ink: "#0d1117" }, codex: { fill: "#67707e", ink: "#ffffff" }, other: { fill: "#625850", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  lothal: {
    glyph: "spire",
    dark: {
      orange: "#ffd36b", blue: "#58a6ff", sun: "#ffe2a0", spire: "#b8c4d8", count: "#ffd36b", badge: "#6a572f", ink: "#0d1117",
      models: {
        opus: { fill: "#4c2ff4", ink: "#ffffff" }, sonnet: { fill: "#177482", ink: "#ffffff" }, haiku: { fill: "#70b043", ink: "#0d1117" },
        fable: { fill: "#a14568", ink: "#ffffff" }, codex: { fill: "#88929d", ink: "#0d1117" }, other: { fill: "#8b6735", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#8a6200", blue: "#0969da", sun: "#c98a3a", spire: "#4f5a6a", count: "#795500", badge: "#f3f1ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#1a4a4d", ink: "#ffffff" }, haiku: { fill: "#6a9f60", ink: "#0d1117" },
        fable: { fill: "#d94cc9", ink: "#0d1117" }, codex: { fill: "#67727e", ink: "#ffffff" }, other: { fill: "#57390f", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  crait: {
    glyph: "streak",
    dark: {
      orange: "#ff6a55", blue: "#58a6ff", sun: "#ffd0c4", salt: "#e6e2ee", count: "#ff6a55", badge: "#4d2120", ink: "#0d1117",
      models: {
        opus: { fill: "#6c55ec", ink: "#ffffff" }, sonnet: { fill: "#074d83", ink: "#ffffff" }, haiku: { fill: "#9fc6a6", ink: "#0d1117" },
        fable: { fill: "#c24978", ink: "#ffffff" }, codex: { fill: "#758fa3", ink: "#0d1117" }, other: { fill: "#94682b", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#b3261e", blue: "#0969da", sun: "#d76a55", salt: "#6b6478", count: "#9d2019", badge: "#f6efef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#0b413f", ink: "#ffffff" }, haiku: { fill: "#6ba44f", ink: "#0d1117" },
        fable: { fill: "#c84376", ink: "#ffffff" }, codex: { fill: "#8594ad", ink: "#0d1117" }, other: { fill: "#634d42", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  yavin: {
    glyph: "temple",
    dark: {
      orange: "#ff8a3d", blue: "#58a6ff", sun: "#ffc08a", stone: "#a8b0a0", count: "#ff8a3d", badge: "#5b311d", ink: "#0d1117",
      models: {
        opus: { fill: "#8b50d3", ink: "#ffffff" }, sonnet: { fill: "#0c576e", ink: "#ffffff" }, haiku: { fill: "#53ac71", ink: "#0d1117" },
        fable: { fill: "#b82167", ink: "#ffffff" }, codex: { fill: "#818a98", ink: "#0d1117" }, other: { fill: "#94602b", ink: "#ffffff" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#b04a00", blue: "#0969da", sun: "#c46a2a", stone: "#4f5a4a", count: "#9b4000", badge: "#f6f0ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#0b3e41", ink: "#ffffff" }, haiku: { fill: "#5bb05b", ink: "#0d1117" },
        fable: { fill: "#e4418d", ink: "#0d1117" }, codex: { fill: "#7583a3", ink: "#0d1117" }, other: { fill: "#62462a", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  hyperspace: {
    glyph: "streaks",
    dark: {
      orange: "#ffe9a8", blue: "#58a6ff", sun: "#dfe6ff", count: "#ffe9a8", badge: "#6a6147", ink: "#0d1117",
      models: {
        opus: { fill: "#7c57db", ink: "#ffffff" }, sonnet: { fill: "#29717c", ink: "#ffffff" }, haiku: { fill: "#6cc82a", ink: "#0d1117" },
        fable: { fill: "#a33660", ink: "#ffffff" }, codex: { fill: "#939393", ink: "#0d1117" }, other: { fill: "#a4794f", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#8a6a00", blue: "#0969da", sun: "#4e5a8c", count: "#795c00", badge: "#f3f1ef", ink: "#ffffff",
      models: {
        opus: { fill: "#1e0f8a", ink: "#ffffff" }, sonnet: { fill: "#124746", ink: "#ffffff" }, haiku: { fill: "#5b976a", ink: "#0d1117" },
        fable: { fill: "#a63f6f", ink: "#ffffff" }, codex: { fill: "#7d8ea8", ink: "#0d1117" }, other: { fill: "#635036", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  kessel: {
    glyph: "maelstrom",
    dark: {
      orange: "#ffcf5c", blue: "#58a6ff", sun: "#7fd4c8", count: "#ffcf5c", badge: "#6a5629", ink: "#0d1117",
      models: {
        opus: { fill: "#202bf3", ink: "#ffffff" }, sonnet: { fill: "#077283", ink: "#ffffff" }, haiku: { fill: "#7ece92", ink: "#0d1117" },
        fable: { fill: "#ac3965", ink: "#ffffff" }, codex: { fill: "#818b98", ink: "#0d1117" }, other: { fill: "#a4794f", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#8a6100", blue: "#0969da", sun: "#2a7a72", count: "#795400", badge: "#f3f1ef", ink: "#ffffff",
      models: {
        opus: { fill: "#3213ac", ink: "#ffffff" }, sonnet: { fill: "#044946", ink: "#ffffff" }, haiku: { fill: "#609f65", ink: "#0d1117" },
        fable: { fill: "#b2346f", ink: "#ffffff" }, codex: { fill: "#7d91a8", ink: "#0d1117" }, other: { fill: "#62412a", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
  utapau: {
    glyph: "sinkhole",
    dark: {
      orange: "#ffb347", blue: "#58a6ff", sun: "#ffd9a0", rock: "#a9b4c2", count: "#ffb347", badge: "#6a4a22", ink: "#0d1117",
      models: {
        opus: { fill: "#7157db", ink: "#ffffff" }, sonnet: { fill: "#064574", ink: "#ffffff" }, haiku: { fill: "#7ece98", ink: "#0d1117" },
        fable: { fill: "#d45283", ink: "#0d1117" }, codex: { fill: "#6e849e", ink: "#0d1117" }, other: { fill: "#a6733f", ink: "#0d1117" },
        unknown: { fill: "#21262d", ink: "#8b949e" },
      },
    },
    light: {
      orange: "#9a5a00", blue: "#0969da", sun: "#c98a3a", rock: "#5d6878", count: "#874e00", badge: "#f4f0ef", ink: "#ffffff",
      models: {
        opus: { fill: "#42248f", ink: "#ffffff" }, sonnet: { fill: "#0b413f", ink: "#ffffff" }, haiku: { fill: "#809f60", ink: "#0d1117" },
        fable: { fill: "#bc376a", ink: "#ffffff" }, codex: { fill: "#88929d", ink: "#0d1117" }, other: { fill: "#62412a", ink: "#ffffff" },
        unknown: { fill: "#f6f8fa", ink: "#59636e" },
      },
    },
  },
};
/** The tree behind Endor's fireflies, tinted with the text color. */
export const TREE_SVG = "mods/kit-rail/tree.svg";
/** Dagobah's cairn and its lifted stone, tinted with the text color. */
export const CAIRN_SVG = "mods/kit-rail/cairn.svg";
export const ROCK_SVG = "mods/kit-rail/rock.svg";
/** Coruscant's towers, tinted with the text color. */
export const TOWERS_SVG = "mods/kit-rail/towers.svg";
/** Bespin's floating city, tinted with the text color. */
export const CLOUD_CITY_SVG = "mods/kit-rail/cloud-city.svg";
/** Tatooine's rolling dune line, 14 by 14 and one colour, drawn over its twin suns. */
export const DUNES_SVG = "mods/kit-rail/dunes.svg";
/** Naboo's domed palace, tinted with the text color. */
export const PALACE_SVG = "mods/kit-rail/palace.svg";
/** Scarif's palm, tinted with the text color. */
export const PALM_SVG = "mods/kit-rail/palm.svg";
/** Kamino's stilt pod, tinted with the text color. */
export const POD_SVG = "mods/kit-rail/pod.svg";
/** Mustafar's cone, tinted with the text color. */
export const CONE_SVG = "mods/kit-rail/cone.svg";
/** The Asteroid Belt's cratered rock, tinted with the text color. */
export const ASTEROID_SVG = "mods/kit-rail/asteroid.svg";
/** Lothal's needle spire on its low base, tinted with the text color. */
export const SPIRE_SVG = "mods/kit-rail/spire.svg";
/** Crait's scar, a wedge from the foot of the frame to the horizon, tinted with the text color. */
export const STREAK_SVG = "mods/kit-rail/streak.svg";
/** Yavin 4's stepped temple, tinted with the text color. */
export const TEMPLE_SVG = "mods/kit-rail/temple.svg";
/** Hyperspace's starburst, six rays round a bright centre, tinted with the text color. */
export const BURST_SVG = "mods/kit-rail/burst.svg";
/** Kessel's open spiral, tinted with the text color. */
export const SPIRAL_SVG = "mods/kit-rail/spiral.svg";
/** Utapau's sinkhole rim and its stepped ledges, tinted with the text color. */
export const RIM_SVG = "mods/kit-rail/rim.svg";
/**
 * A scene's glyph drawn from layer files in Herdr's home, not from code:
 * `glyphs/<scene>-body.svg`, `-edge.svg`, `-light.svg` and `-mover.svg`, each a 14 by 14
 * one-colour SVG. install.sh links herdr/glyphs/ there per file, and an
 * overlay can link its own over them (as it does scene pictures).
 */
export function glyphLayers(sceneKey) {
  const at = (layer) => `glyphs/${sceneKey}-${layer}.svg`;
  return { body: at("body"), edge: at("edge"), light: at("light"), mover: at("mover") };
}
/** Hoth's snowflake, tinted with the text color. */
export const FLAKE_SVG = "mods/kit-rail/snowflake.svg";
// Live bindings: useTheme() swaps them, and importers see the new values.
export let ORANGE = TONES.tatooine.dark.orange;
export let BLUE = TONES.tatooine.dark.blue;
/** Text on an ORANGE fill. */
export let INK = TONES.tatooine.dark.ink;
let tone = TONES.tatooine.dark;
let models = TONES.tatooine.dark.models;
let scene = "tatooine";
let glyph = TONES.tatooine.glyph;
// What useTheme last drew from, for a scene key whose tones haven't arrived: {scene, tones, resolved, carried}.
let last = { scene: "tatooine", tones: TONES.tatooine, resolved: null, carried: false };

/** Whether a `#rrggbb` background is light (luminance over half). */
export function isLight(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex ?? "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
}

/**
 * A small button's label (pill): the quietest colour from the theme's muted
 * toward its foreground that reads 4.5:1 on every card it can sit on. The
 * theme's dim and muted alone don't, on a focused card least of all. Set by
 * useTheme.
 */
export let PILL_INK = "#8b949e";
const hex6 = (h) => typeof h === "string" && /^#[0-9a-fA-F]{6}$/.test(h);
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (cs) => "#" + cs.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
const luminance = (h) => {
  const [r, g, b] = channels(h).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// A #rrggbbaa tint (Herdr's hover and selected) laid over `base`; a plain colour as it is.
export const flat = (c, base) => {
  if (hex6(c)) return c;
  if (typeof c !== "string" || !/^#[0-9a-fA-F]{8}$/.test(c) || !hex6(base)) return null;
  const a = parseInt(c.slice(7, 9), 16) / 255;
  const top = channels(c.slice(0, 7));
  return toHex(channels(base).map((v, i) => top[i] * a + v * (1 - a)));
};

/**
 * The fills a rail button sits on: the card, the rail, a hovered and an open card, on the
 * strip and in the current space's tray (its accent at tray.js's strength), and the focused
 * card (kit.here's, when given), each plain and with the pointer on the button.
 */
export function cardFills(t, here = null) {
  // Over a picture the theme's chrome is clear (herdr-signals/dress.js): the rail's rows then sit on its background (tray.js ground).
  const rail = [t?.chrome, t?.background].find(hex6);
  const tray = hex6(t?.accent) ? flat(`${t.accent}1c`, rail) : rail;
  const cards = [t?.raised, rail, ...[t?.raised, tray].flatMap((base) => [flat(t?.hover, base), flat(t?.selected, base)]), here?.hereFill];
  return [...cards, ...cards.map((c) => flat(t?.hover, c))].filter(hex6);
}

/**
 * A pane header button's label (the run ✕, Show, the ⋯): as PILL_INK, but worked
 * out for the header's own fill, the theme's background, plain and hovered. Set by useTheme.
 */
export let HEADER_INK = "#8b949e";

/** The fills a pane header button sits on: the header (the theme's background) and a hovered button on it. */
export function headerFills(t) {
  return [t?.background, flat(t?.hover, t?.background)].filter(hex6);
}

/** The first of muted, then muted mixed a twentieth at a time toward the foreground, that reads 4.5:1 on every one of `fills`. */
export function quietInk(t, fills) {
  const fg = hex6(t?.foreground) ? t.foreground : null;
  const from = [t?.muted, t?.dim, fg].find(hex6);
  if (!from) return PILL_INK;
  if (!fg) return from;
  const [a, b] = [channels(from), channels(fg)];
  for (let i = 0; i <= 20; i++) {
    const c = i === 0 ? from.toLowerCase() : i === 20 ? fg : toHex(a.map((v, n) => v + (b[n] - v) * (i / 20)));
    if (fills.every((f) => ratio(c, f) >= 4.5)) return c;
  }
  return fg;
}

/**
 * Pick the tone for theme `t` (from theme()) in scene `sceneKey` (shared
 * "kit.scene"): its scene's (an overlay's scene is drawn from `resolved.full`; until that arrives the last scene's stay, in the theme's own mode), Tatooine's for null, with
 * `resolved` (shared "kit.tones": the config's alert colours, resolved by
 * herdr-signals) laid over it, unless it names another scene (a render
 * between herdr-signals' kit.scene and kit.tones writes). Only that last scene is
 * kept across calls, so a scene or colour change shows on the next render.
 * `here` (shared "kit.here") gives the focused card's fill, so PILL_INK reads on it too.
 */
export function useTheme(t, sceneKey = null, resolved = null, here = null) {
  PILL_INK = quietInk(t, cardFills(t, here));
  HEADER_INK = quietInk(t, headerFills(t));
  // A scene outside TONES (an overlay's) is drawn from `resolved.full`, which names it.
  const carried = !Object.hasOwn(TONES, sceneKey) && resolved?.scene === sceneKey && resolved.full && typeof resolved.full === "object" ? resolved.full : null;
  // A key outside TONES whose tones haven't arrived yet (kit.tones follows kit.scene) keeps what was drawn last, never Tatooine.
  // The theme may have turned light or dark in the same moment, so the mode is still picked below.
  if (carried || sceneKey == null || Object.hasOwn(TONES, sceneKey)) {
    const key = sceneKey ?? "tatooine";
    const mine = resolved && (resolved.scene === undefined || resolved.scene === key);
    last = { scene: key, tones: carried ?? TONES[key], resolved: mine ? resolved : null, carried: Boolean(carried) };
  }
  scene = last.scene;
  const tones = last.tones;
  glyph = tones.glyph;
  const mode = isLight(t?.background) ? "light" : "dark";
  const over = typeof last.resolved?.[mode] === "object" ? last.resolved[mode] : null;
  tone = over ? { ...tones[mode], ...over } : tones[mode];
  // A carried scene names its body and sun (extra-scenes.js), and never a dune: the suns glyph draws that in a
  // neutral grey, never a state colour. The blue and orange stand in should a body or sun not come.
  if (last.carried) tone = { body: tone.blue, sun: tone.orange, dune: mode === "light" ? "#6e7781" : "#8b949e", ...tone };
  ORANGE = tone.orange; BLUE = tone.blue; INK = tone.ink;
  // An overlay's scene may name no model tones: Tatooine's stand in.
  models = tone.models ?? TONES.tatooine[mode].models;
}
// The flare rises in 120 ms, so hold long enough to reach full strength.
const FLARE_HOLD = 450;
// While a Claude stays blocked and unseen, flare again after each of these
// gaps in turn; the last one repeats.
export const FLARE_EVERY = [15_000, 30_000, 60_000];

/** How long ago `since` (epoch ms) was: "12s", "4m", "1h 5m". */
export function waited(since, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

/** The snooze choices the rail and the pane header offer: [choice, label]. */
export const SNOOZE_CHOICES = [["15m", "zz 15m"], ["1h", "1h"], ["done", "till done"]];
const END_SNOOZE = "End snooze undoes it.";
const SNOOZE_TIPS = {
  "15m": `Snooze for 15 minutes: no alerts, and left out of the strip's counts. ${END_SNOOZE}`,
  "1h": `Snooze for 1 hour: no alerts, and left out of the strip's counts. ${END_SNOOZE}`,
  done: `Snooze until it finishes or asks something new: no alerts, and left out of the strip's counts. ${END_SNOOZE}`,
};
// The ⋯ menu of a title bar says these too (kit-pane/menu.js); a sleeping agent's Wake is another thing.
const SNOOZE_SAY = { "15m": "Snooze for 15 minutes", "1h": "Snooze for 1 hour", done: "Snooze until done" };

/**
 * `kit.snooze` with `address` snoozed by `choice` ("15m", "1h", "done"), or
 * woken (null). A new choice replaces the old one. herdr-signals/snooze.js
 * reads the shapes written here.
 */
export function snoozeSet(snooze, address, choice, now = Date.now()) {
  const next = { ...(snooze ?? {}) };
  delete next[address];
  if (choice === "15m") next[address] = now + 15 * 60_000;
  else if (choice === "1h") next[address] = now + 60 * 60_000;
  else if (choice === "done") next[address] = { done: now };
  return next;
}

/**
 * `kit.settle` with `address` settled (a done or idle Claude put away) or, when
 * it already is, settled no more. A working or blocked Claude can't be settled.
 * herdr-signals/settle.js reads the shape written here.
 */
export function settleSet(settle, address, status, now = Date.now()) {
  const next = { ...(settle ?? {}) };
  if (next[address]) delete next[address];
  else if (status === "done" || status === "idle") next[address] = { at: now };
  return next;
}

/** "✓ settled" / "zz 42m" / "zz 1h 5m" / "zz till done" for a snoozed model row, else null. */
export function snoozeLabel(a, now = Date.now()) {
  if (!a?.snoozed) return null;
  if (a.settled) return "✓ settled";
  if (a.snooze_focus) return "◎ focus";
  if (a.snooze_till_done) return "zz till done";
  if (typeof a.snooze_until !== "number") return "zz";
  const m = Math.max(1, Math.ceil((a.snooze_until - now) / 60_000));
  if (m < 60) return `zz ${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `zz ${h}h ${m % 60}m` : `zz ${h}h`;
}

// Context meter thresholds, in % of context left.
const CTX_LOW = 30;      // brighter fill, figure shown: worth a /clear soon
const CTX_CRITICAL = 15; // bold figure: compaction is close

/**
 * The context meter for `left` (whole % of context left, from the status
 * line): `used` (0-100, the fill), `tone` ("calm", "low", "critical") and
 * `figure` ("18%", only once low). Null when there's no data.
 */
export function ctxMeter(left) {
  if (typeof left !== "number" || !Number.isFinite(left)) return null;
  const l = Math.min(100, Math.max(0, Math.round(left)));
  const tone = l <= CTX_CRITICAL ? "critical" : l <= CTX_LOW ? "low" : "calm";
  return { used: 100 - l, tone, figure: tone === "calm" ? null : `${l}%` };
}

/**
 * True when a Claude is sitting at a prompt (done or idle) with context
 * critical, so "/compact" can be typed for it. Never while it works or waits
 * on a question, and never for one on another machine: a press there can't be
 * undone and is left to its own terminal.
 */
export function canCompact(a) {
  if (!a || a.app === "codex" || (a.status !== "done" && a.status !== "idle")) return false;
  if (String(a.address).includes("/")) return false;
  return ctxMeter(a.ctx_left)?.tone === "critical";
}

const COMPACT_TIP = "The agent sums up its conversation to free context. It can't be undone.";

/** The "⟲ compact" pill, or "sending…" in its place while the send runs. `act` is its click. */
export function compactPill(t, a, sending, act) {
  if (sending) return div().flex_none().text_size(11).text_color(t.muted).child("sending…");
  return pill(t, `rail-compact-${a.address}`, "⟲ compact", act, null, "Compact the context").tooltip(COMPACT_TIP);
}

/**
 * A 3px bar along the bottom edge of a card (its parent must be relative),
 * inset by `inset` px so it clears the card's rounded corners. Weight, not
 * hue: grey fill, foreground once low, so it never reads as orange (needs
 * you) or blue (done).
 */
export function ctxEdge(m, t, inset = 6) {
  if (!m) return null;
  const fill = m.tone === "calm" ? t.muted : t.foreground;
  const bar = div().absolute().left(inset).right(inset).bottom_0().h(3).rounded(2)
    .child(div().absolute().inset_0().rounded(2).bg(t.muted).opacity(0.2));
  return m.used > 0 ? bar.child(div().absolute().left_0().top_0().bottom_0().w(`${m.used}%`).rounded(2).bg(fill)) : bar;
}

/** The "18%" beside the name once context is low (bold when critical), else null. */
export function ctxFigure(m, t) {
  if (!m?.figure) return null;
  const el = div().id("ctx-left").flex_none().text_size(10.5).tooltip(`${m.figure} of its context is left`).child(m.figure);
  return m.tone === "critical" ? el.font_bold().text_color(t.foreground) : el.text_color(t.muted);
}

/** What a waiting Claude needs: run a command, make a decision, answer a question. */
const CARD_GLYPHS = { run: "▶", decide: "◆", ask: "?" };

/** The glyph for a card kind, or null. */
export function cardGlyph(card) {
  return Object.prototype.hasOwnProperty.call(CARD_GLYPHS, card) ? CARD_GLYPHS[card] : null;
}

/** `text` with the card glyph in front; unchanged without a card. */
export function withCard(card, text) {
  const g = cardGlyph(card);
  return g ? `${g} ${text}` : text;
}

/** The card glyph as a small bold mark in `color`, or null. */
export function cardMark(card, color) {
  const g = cardGlyph(card);
  return g ? div().flex_none().text_size(12).font_semibold().text_color(color).child(g) : null;
}

/** The "asleep" glyph shown on a snoozed Claude, or its snoozeLabel ("zz 42m"). */
export function snoozeGlyph(color, label = "zz") {
  return div().flex_none().text_size(11).font_semibold().text_color(color).child(label ?? "zz");
}

/**
 * Snooze pills for a Claude's row: the three choices, or "end snooze" while snoozed.
 * A done or idle Claude also gets "✓ settle" (put it away until its next
 * turn), and a settled one "unsettle"; `pick` gets "settle" or "unsettle".
 */
export function snoozeControls(t, id, a, pick) {
  const row = h_flex().flex_none().gap(4).items_center();
  if (a?.settled) return row.child(pill(t, `${id}-unsettle`, "unsettle", () => pick("unsettle"), PILL_INK, "Unsettle")
    .tooltip("Bring it back as it was before you settled it. ✓ settle puts it away again."));
  if (a?.snoozed && !a.snooze_focus) return row.child(pill(t, `${id}-end-snooze`, "end snooze", () => pick(null), PILL_INK, "End snooze")
    .tooltip("Its alerts come back, and the strip counts it again. The zz pills snooze it again."));
  const settle = a?.status === "done" || a?.status === "idle" ? [pill(t, `${id}-settle`, "✓ settle", () => pick("settle"), PILL_INK, "Settle")
    .tooltip("You've seen it: put it away, dimmed and out of the DONE count, until its next turn. Unsettle undoes it.")] : [];
  return row.children([...SNOOZE_CHOICES.map(([c, label]) => pill(t, `${id}-${c}`, label, () => pick(c), PILL_INK, SNOOZE_SAY[c]).tooltip(SNOOZE_TIPS[c])), ...settle]);
}

/** The needs-you glyph of the shown scene (its tones' glyph); breathes only while unseen. */
export function needsGlyph(pulse) {
  return (GLYPHS[glyph] ?? suns)(pulse);
}

/** Tatooine: twin suns, 6px each, setting over a rolling dune line; they sink and rise while unseen. */
export function suns(pulse) {
  // Two suns alike in size on a diagonal, the needs-you one lower, setting behind a dune
  // line drawn last; while unseen each sinks a little and rises, at its own pace.
  const sun = (left, top, color, dip, period) => {
    const dot = div().absolute().left(left).top(top).size(6).rounded(6).bg(color);
    return pulse ? dot.loop("top", { from: top, to: top + dip, period }) : dot;
  };
  // The pale sun is half set behind the crest; the needs-you one sits in the trough and
  // dips only a pixel, so the state colour stays in view.
  return div().relative().flex_none().w(16).h(14)
    .child(sun(2, 3, tone.sun, 2, 2600))
    .child(sun(8, 4, ORANGE, 1, 2200))
    .child(svg(DUNES_SVG).absolute().left(1).top(0).size(14).text_color(tone.dune));
}

/** A small fir with three fireflies around it; only the fireflies breathe, each at its own pace. */
export function fireflies(pulse) {
  const fly = (size, left, top, color, period) => {
    const dot = div().absolute().left(left).top(top).size(size).rounded(size).bg(color);
    return pulse ? dot.loop("opacity", { from: 0.35, to: 1, period }) : dot;
  };
  return div().relative().flex_none().w(16).h(13)
    .child(svg(TREE_SVG).absolute().left(3).top(0).w(9).h(13).text_color(tone.tree))
    .child(fly(4, 11, 1, ORANGE, 1700))
    .child(fly(3, 0, 3, ORANGE, 2300))
    .child(fly(3, 12, 9, tone.sun, 1900));
}

/** Hoth: a snowflake with a signal beacon at its shoulder; only the beacon pulses. */
export function beacon(pulse) {
  const light = div().absolute().left(11).top(0).size(5).rounded(5).bg(ORANGE);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(FLAKE_SVG).absolute().left(0).top(1).size(13).text_color(tone.flake))
    .child(div().absolute().left(10).top(-1).size(7).rounded(7).bg(tone.sun).opacity(pulse ? 0.45 : 0.25))
    .child(pulse ? light.loop("opacity", { from: 0.3, to: 1, period: 1400 }) : light);
}

/** Dagobah: a stone lifted off the cairn, in the needs-you colour. It rises while unseen. */
export function rocks(pulse) {
  const rock = svg(ROCK_SVG).absolute().left(3).top(0).w(8).h(5).text_color(ORANGE);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(CAIRN_SVG).absolute().left(1).top(0).w(12).h(14).text_color(tone.stone))
    .child(pulse ? rock.loop("top", { from: 1.5, to: 0, period: 2400 }) : rock);
}

/** Coruscant: three towers, a warning light blinking on the tallest and a speeder crossing while unseen. */
export function skyline(pulse) {
  const beacon = div().absolute().left(5).top(-2).size(4).rounded(4).bg(ORANGE);
  const speeder = div().absolute().left(0).top(5).w(4).h(2).rounded(1).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(TOWERS_SVG).absolute().left(1).top(0).size(14).text_color(tone.towers))
    .child(pulse ? beacon.loop("opacity", { from: 0.2, to: 1, period: 1200 }) : beacon)
    .child(pulse ? speeder.loop("left", { from: -2, to: 14, period: 2400 }) : speeder.opacity(0));
}

/** Bespin: the floating city on its stalk, a landing light pulsing and a cloud drifting past while unseen. */
export function cloudCity(pulse) {
  const light = div().absolute().left(6).top(-2).size(4).rounded(4).bg(ORANGE);
  const cloud = div().absolute().left(9).top(9).w(7).h(3).rounded(2).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(CLOUD_CITY_SVG).absolute().left(1).top(0).size(14).text_color(tone.city))
    .child(pulse ? light.loop("opacity", { from: 0.3, to: 1, period: 1600 }) : light)
    .child(pulse ? cloud.loop("left", { from: 10, to: -1, period: 4200 }) : cloud);
}

/** Naboo: the domed palace under a moon, its great window glowing and a fall of water running while unseen. */
export function palace(pulse) {
  const window_ = div().absolute().left(6).top(7).size(3).rounded(1).bg(ORANGE);
  const water = div().absolute().left(2).top(11).w(1).h(3).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(PALACE_SVG).absolute().left(0).top(0).size(14).text_color(tone.palace))
    .child(div().absolute().left(13).top(-1).size(3).rounded(3).bg(tone.sun))
    .child(pulse ? window_.loop("opacity", { from: 0.35, to: 1, period: 1500 }) : window_)
    .child(pulse ? water.loop("top", { from: 10, to: 13, period: 900 }).loop("opacity", { from: 1, to: 0.2, period: 900 }) : water.opacity(0));
}

/** Scarif: a palm beside the citadel tower, its beacon pulsing and a swell of surf rolling in while unseen. */
export function lagoon(pulse) {
  const light = div().absolute().left(12).top(0).size(4).rounded(4).bg(ORANGE);
  const surf = div().absolute().left(0).top(12).w(5).h(2).rounded(1).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(PALM_SVG).absolute().left(0).top(0).size(13).text_color(tone.palm))
    .child(div().absolute().left(13).top(3).w(2).h(11).bg(tone.tower))
    .child(pulse ? light.loop("opacity", { from: 0.25, to: 1, period: 1300 }) : light)
    .child(pulse ? surf.loop("left", { from: -2, to: 8, period: 2800 }).loop("opacity", { from: 1, to: 0.2, period: 2800 }) : surf.opacity(0));
}

/** Kamino: a domed pod on its piers, its window band glowing and rain falling past while unseen. */
export function storm(pulse) {
  const band = div().absolute().left(3).top(7).w(8).h(2).rounded(1).bg(ORANGE);
  const drop = div().absolute().left(14).top(0).w(1).h(3).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(POD_SVG).absolute().left(0).top(0).size(14).text_color(tone.pod))
    .child(pulse ? band.loop("opacity", { from: 0.3, to: 1, period: 1400 }) : band)
    .child(pulse ? drop.loop("top", { from: -1, to: 12, period: 700 }) : drop.opacity(0));
}

/** Mustafar: a cone, its crater glowing white-hot and an ember rising off it while unseen. */
export function volcano(pulse) {
  const crater = div().absolute().left(4).top(3).w(6).h(3).rounded(2).bg(ORANGE);
  const ember = div().absolute().left(9).top(0).size(2).rounded(2).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(CONE_SVG).absolute().left(0).top(0).size(14).text_color(tone.rock))
    .child(pulse ? crater.loop("opacity", { from: 0.35, to: 1, period: 1300 }) : crater)
    .child(pulse ? ember.loop("top", { from: 3, to: -3, period: 1600 }).loop("opacity", { from: 1, to: 0, period: 1600 }) : ember.opacity(0));
}

/** The Asteroid Belt: a cratered rock with a comet beside it, the comet pulsing and a pebble drifting past while unseen. */
export function asteroids(pulse) {
  const comet = div().absolute().left(9).top(0).w(7).h(4)
    .child(div().absolute().left(0).top(1).w(4).h(2).rounded(1).bg(ORANGE).opacity(0.5))
    .child(div().absolute().left(3).top(0).size(4).rounded(4).bg(ORANGE));
  const pebble = div().absolute().left(14).top(11).size(2).rounded(2).bg(tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(svg(ASTEROID_SVG).absolute().left(0).top(2).size(12).text_color(tone.rock))
    .child(pulse ? comet.loop("opacity", { from: 0.3, to: 1, period: 1400 }) : comet)
    .child(pulse ? pebble.loop("left", { from: 15, to: 0, period: 3000 }) : pebble.opacity(0));
}

/**
 * The shown scene's glyph from its layer files (glyphLayers): the body in the
 * scene's body tone, and while unseen the light (in the needs-you colour, over
 * its edge in the ink tone, which sits near the page's own colour so the light
 * stands off the body on either theme) pulses and the mover (in the sun tone)
 * crosses left to right. Seen, the light holds and the mover hides. Small Moon
 * draws this way.
 */
export function layered(pulse) {
  const files = glyphLayers(scene);
  const layer = (file, color) => svg(file).absolute().left(0).top(0).size(14).text_color(color);
  const light = div().absolute().left(0).top(0).size(14)
    .child(layer(files.edge, INK))
    .child(layer(files.light, ORANGE));
  const mover = layer(files.mover, tone.sun);
  return div().relative().flex_none().w(16).h(14)
    .child(layer(files.body, tone.body))
    .child(pulse ? light.loop("opacity", { from: 0.3, to: 1, period: 1500 }) : light)
    .child(pulse ? mover.loop("left", { from: -1, to: 13, period: 2000 }) : mover.opacity(0));
}

/** Lothal: a needle spire on a low base, the light at its tip blinking while unseen. */
export function spire(pulse) {
  const tip = div().absolute().left(5).top(0).size(4).rounded(4).bg(ORANGE);
  return div().relative().flex_none().w(14).h(14)
    .child(svg(SPIRE_SVG).absolute().left(0).top(0).size(14).text_color(tone.spire))
    .child(pulse ? tip.loop("opacity", { from: 0.2, to: 1, period: 1400 }) : tip);
}

/** Crait: a salt horizon and a red scar across it, which draws itself across the salt while unseen. */
export function streak(pulse) {
  const scar = div().absolute().left(0).top(0).w(14).h(14).overflow_hidden()
    .child(svg(STREAK_SVG).absolute().left(0).top(0).size(14).text_color(ORANGE));
  return div().relative().flex_none().w(14).h(14)
    .child(div().absolute().left(0).top(8).w(14).h(1).bg(tone.salt))
    .child(pulse ? scar.loop("width", { from: 3, to: 14, period: 1800 }) : scar);
}

/** Yavin 4: a stepped temple with the gas giant behind it, rising while unseen. */
export function temple(pulse) {
  const planet = div().absolute().left(7).top(4).size(7).rounded(7).bg(ORANGE);
  return div().relative().flex_none().w(14).h(14)
    .child(pulse ? planet.loop("top", { from: 6, to: 0, period: 2200 }) : planet)
    .child(svg(TEMPLE_SVG).absolute().left(0).top(0).size(14).text_color(tone.stone));
}

/** Hyperspace: a starburst whose rays stretch from its centre while unseen, as if the jump is about to drop out. */
export function streaks(pulse) {
  const burst = svg(BURST_SVG).absolute().left(0).top(0).size(14).text_color(ORANGE);
  return div().relative().flex_none().w(14).h(14)
    .child(pulse ? ["left", "top"].reduce((el, side) => el.loop(side, { from: 2, to: 0, period: 1600 }), burst.loop("width", { from: 10, to: 14, period: 1600 }).loop("height", { from: 10, to: 14, period: 1600 })) : burst);
}

/** Kessel: an open spiral that turns and brightens while unseen, winding in. */
export function maelstrom(pulse) {
  const spiral = svg(SPIRAL_SVG).absolute().left(0).top(0).size(14).text_color(ORANGE);
  return div().relative().flex_none().w(14).h(14)
    .child(pulse ? spiral.spin(2400).loop("opacity", { from: 0.5, to: 1, period: 1800 }) : spiral);
}

/** Utapau: the sinkhole rim, a lantern sinking down into it while unseen. */
export function sinkhole(pulse) {
  const lantern = div().absolute().left(5.5).top(5).size(3).rounded(3).bg(ORANGE);
  return div().relative().flex_none().w(14).h(14)
    .child(svg(RIM_SVG).absolute().left(0).top(0).size(14).text_color(tone.rock))
    .child(pulse ? lantern.loop("top", { from: 5, to: 10, period: 2000 }) : lantern);
}

const GLYPHS = { suns, fireflies, beacon, rocks, skyline, cloudCity, palace, lagoon, storm, volcano, asteroids, layered, spire, streak, temple, streaks, maelstrom, sinkhole };

/**
 * The needs-you glyph in sand with the open-item count; hover lists every open
 * card: the decision, each Run label and each Ask. Its glyph fades once left 30 minutes, never the count.
 * On a blocked Claude it stands in for the attention glyph, so it pulses while
 * unseen (`pulse`); otherwise it stays still: the reply is already on screen.
 */
export function asksBadge(items, stale = false, pulse = false) {
  return h_flex().flex_none().items_center().gap(4).px(5).py(1).rounded(4)
    .tooltip([...items, ...(stale ? ["Unanswered for 30+ minutes"] : [])].join("\n"))
    .bg(tone.badge)
    .accessibility_label(`${items.length} open ${items.length === 1 ? "item" : "items"}`)
    .child(stale ? div().flex_none().opacity(0.45).child(needsGlyph(pulse)) : needsGlyph(pulse))
    .child(div().text_size(10.5).font_semibold().text_color(tone.count).child(String(items.length)));
}

/** A Claude's open cards as hover lines, decision first. A run that went clean is closed. */
export function openItems(a) {
  return [
    ...(a.card === "decide" && a.ask ? [`◆ ${a.ask}`] : []),
    ...(a.runs ?? []).filter((r) => !(r.state?.state === "done" && r.state.exit === 0)).map((r) => `▶ ${r.label}`),
    ...(a.asks ?? []).map((q) => `? ${q}`),
  ];
}

/** The glyph for an attention kind, or null. */
export function mark(kind, pulse) {
  if (kind === "blocked") return needsGlyph(pulse);
  if (kind === "done") return div().flex_none().text_size(12).font_semibold().text_color(BLUE).child("✓");
  return null;
}

/**
 * The attention kind a tab shows: herdr-kit's own when it has one, else the
 * tab's Herdr status when that is blocked or done (a tab herdr-kit hasn't
 * modelled yet), so every state gets a glyph, never a bare coloured dot.
 */
export function tabKind(kitKind, status) {
  if (kitKind) return kitKind;
  return status === "blocked" || status === "done" ? status : null;
}

/** Orange 2px for blocked, blue 1px for done, the theme border otherwise. */
export function outline(el, kind, t) {
  if (kind === "blocked") return el.border(2).border_color(ORANGE);
  if (kind === "done") return el.border(1).border_color(BLUE);
  return el.border(1).border_color(t.border);
}

/**
 * Flares a Claude once when it newly blocks, then again every FLARE_EVERY ms
 * while it stays blocked and unseen (the same `pulse` that keeps the suns
 * breathing). The first render records what is already blocked without
 * flaring it at once; those still re-flare.
 */
export class Flares {
  constructor() { this.seen = {}; this.lit = {}; this.clocks = {}; this.primed = false; }

  /** Call once per render with [{key, kind, since, pulse, snoozed}]. */
  update(items, cx) {
    const want = {};
    for (const it of items) {
      if (it.kind !== "blocked") continue;
      if (it.snoozed) { this.seen[it.key] = it.since; continue; }
      if (it.pulse) want[it.key] = it.since;
      if (this.seen[it.key] === it.since) continue;
      this.seen[it.key] = it.since;
      if (this.primed) this.flash(it.key, cx, false);
    }
    for (const key of Object.keys(this.clocks)) {
      if (this.clocks[key].since !== want[key]) { this.clocks[key].task.cancel(); delete this.clocks[key]; }
    }
    for (const [key, since] of Object.entries(want)) {
      if (!this.clocks[key]) { this.clocks[key] = { since }; this.arm(key, 0, cx); }
    }
    this.primed = true;
  }

  /** Schedules re-flare number `n` for `key`; each one schedules the next. */
  arm(key, n, cx) {
    const clock = this.clocks[key];
    clock.task = cx.timer.after(FLARE_EVERY[Math.min(n, FLARE_EVERY.length - 1)], (acx) => {
      this.flash(key, acx);
      this.arm(key, n + 1, acx);
    });
  }

  /** Lights one overlay, then lets it fade. Inside a render, skip notify. */
  flash(key, cx, notify = true) {
    this.lit[key] = true;
    if (notify) cx.notify();
    cx.timer.after(FLARE_HOLD, (acx) => { this.lit[key] = false; acx.notify(); });
  }

  /**
   * An overlay that snaps to orange, holds, then fades; put it in a relative
   * parent. It is a solid frame, never a sheet: `frame` is its width at the left,
   * the right and above and below, each inside the parent's own padding, so it
   * is as bright as it can be and no word is under it. A transition animates the next target change with the policy on
   * the element at that render, so rise and fade each get their own speed.
   */
  overlay(key, { l, r, y }) {
    const lit = !!this.lit[key];
    return div().id(`flare-${key}`).absolute().inset_0().rounded(6)
      .border_l(l).border_r(r).border_t(y).border_b(y).border_color(ORANGE)
      .opacity(lit ? 1 : 0)
      .transition("opacity", lit ? { duration: 120, easing: "ease-out" } : { duration: 1200, easing: "ease-in" });
  }
}

/**
 * What clicking a Claude's card or chip does. `g` is {view, space,
 * spotlight, tiles} from shared state. In the focus view, open the grid on
 * that Claude. In the grid, a Claude of the current space swaps into the
 * spotlight unless it already has a tile to focus.
 * Returns {grid: address}, {focus: address} or {spotlight: address}.
 */
export function cardClick(address, space, g) {
  if (g?.view !== "grid") return { grid: address };
  if (space !== g.space) return { focus: address };
  if (!g.spotlight && (g.tiles ?? []).includes(address)) return { focus: address };
  return { spotlight: address };
}

/** `s` as one single-quoted shell word. */
export function shellQuote(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

const QUIET = [
  /^cd(?:\s|$)/,
  /^open\s/,
  /^gh\s+browse(?:\s|$)/,
  /^gh\s.*\s(?:--web|-w)(?:\s|$)/,
];

/**
 * True when every command in the block only changes folder or opens
 * something (open <file|url>, gh ... --web, gh browse): a run with no output
 * worth reading. Comment lines are ignored, backslash continuations joined,
 * and && / ; chains checked part by part. A pipe or redirect is never quiet.
 */
export function isQuietCommand(command) {
  const joined = String(command ?? "").replace(/\\\n/g, " ");
  const parts = joined.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .flatMap((l) => l.split(/\s*(?:&&|;)\s*/)).filter(Boolean);
  return parts.length > 0 && parts.every((p) => QUIET.some((re) => re.test(`${p} `)) && !/[|>]/.test(p));
}

/**
 * A Run card's one-line preview: the block's first line that does something,
 * past blank lines, `#` comments and bare `cd` lines (cards keep lines to 60
 * characters, so `cd` often comes first on its own line), with " …" when the
 * block has more. A block of only `cd` and comments shows its first line.
 */
export function commandPreview(command) {
  const lines = String(command ?? "").split("\n");
  const work = lines.find((l) => {
    const s = l.trim();
    return s && !s.startsWith("#") && !/^cd(\s+[^;&|]*)?$/.test(s);
  });
  const shown = work ?? lines.find((l) => l.trim()) ?? "";
  const more = lines.filter((l) => l.trim()).length > 1;
  return shown.trim() + (more ? " …" : "");
}

/** A Run card's command, exactly. The previews show it, Copy copies it and ▶ Run runs it: nothing else reads a card's command for those. */
export const runText = (r) => String(realRun(r)?.command ?? "");

/** A set's commands in order, as one text. */
export const runTextAll = (steps) => steps.map(runText).join("\n");

/** Where a run for `address` opens: {pane, cwd, machine (null for this Mac)}, or null once its pane is gone. */
export function runPlace(address, panes) {
  const pane = (panes ?? []).find((x) => x.terminal === address);
  const at = String(address).lastIndexOf("/");
  return pane ? { pane, cwd: pane.cwd ?? null, machine: at < 0 ? null : String(address).slice(0, at) } : null;
}

/** A run's folder in words: ~ for this Mac's home. */
export function placeFolder(place, home) {
  const cwd = place?.cwd;
  if (!cwd) return "the terminal's own";
  return place.machine || !home ? cwd : cwd === home ? "~" : cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
}

// Characters that draw nothing, look like a space or reorder the text around them: controls, format characters
// and odd spaces, then the letters and marks Unicode says to ignore (fillers, variation selectors), and the blank Braille cell.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u{34F}\u{115F}\u{1160}\u{17B4}\u{17B5}\u{180B}-\u{180F}\u{2065}\u{2800}\u{3164}\u{FE00}-\u{FE0F}\u{FFA0}\u{FFF0}-\u{FFF8}\u{E0000}-\u{E0FFF}]|(?! )\p{Zs}/gu;

/** A command's line with those spelled out ("⟨U+202E⟩"), so what is read is what runs. A tab stays. */
const plainLine = (line) => line.replace(UNSEEN, (c) => (c === "\t" ? c : `⟨U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}⟩`));

const SHIPPED_MONO = ["JetBrains Mono", "Geist Mono"]; // come with Herdr; its terminals fall back to the first
const FONTS_MS = 60_000; // a font put in meanwhile is found within this
let fontPick = null; // {name, font, at}: the last answer, since every draw asks

/**
 * The font a command is drawn in: the terminal's, or the monospaced one the terminal itself falls back to when this Mac
 * hasn't got it (an element would fall back to the interface font). `fonts` is the function from "herdr"; with no
 * list to go by, the name stands. Every place that draws a command asks this: commandFont(settings(), fonts).
 */
export function commandFont(settings, fonts) {
  const name = typeof settings?.font_family === "string" ? settings.font_family.trim() : "";
  if (!name) return SHIPPED_MONO[0];
  const same = (f) => typeof f === "string" && f.toLowerCase() === name.toLowerCase();
  const shipped = SHIPPED_MONO.find(same);
  if (shipped) return shipped;
  const now = Date.now();
  if (fontPick?.name === name && Math.abs(now - fontPick.at) < FONTS_MS) return fontPick.font;
  let here = null;
  try { here = fonts(); } catch { /* no list */ }
  if (!Array.isArray(here) || !here.length) return name;
  fontPick = { name, font: here.find(same) ?? SHIPPED_MONO[0], at: now };
  return fontPick.font;
}

/** One line of a command in a preview, whole: it wraps, and a blank one keeps its height. */
export function commandLine(t, id, line, font) {
  const el = div().id(id).w_full().min_w(0).text_size(12).text_color(t.foreground);
  return (font ? el.font_family(font) : el).child(line === "" ? "\xa0" : plainLine(line));
}

/** Holds ▶ Run's place while it can't be pressed, so the button never comes up under a pointer that was after another. */
export const heldRun = (t, id, label) => div().id(id).flex_none().border_1().border_dashed().border_color(t.border).text_color(t.muted).child(label);

/**
 * A record name runArgv takes in place of a Claude (note.record): letters first, and a
 * dash, so it can't be an agent's terminal id ("t12") or another machine's ("studio/t12").
 */
export const RECORD_NAME = /^[a-z][a-z0-9]*-[A-Za-z0-9_-]{1,60}$/;

/** What the Run terminal types into its Claude when it ends. */
export const RUN_NOTE = "[herdr-kit] ▶ Run";

const oneLine = (s) => String(s ?? "").replace(/[\r\n]+/g, " ");

/** How many characters a Run or log terminal's pane name may have; a longer label is cut with "…". */
export const PANE_NAME_MAX = 48;
/** How long herdr-signals looks for a split to name (kit.paneNames) before leaving it unnamed. (herdr-signals/pane-names.js has the same.) */
export const PANE_NAME_FOR = 10_000;

/** A pane name: `head`, the label on one line, then `tail`, at most PANE_NAME_MAX characters: the label is what's cut, with "…". */
export function paneName(head, label, tail = "") {
  const chars = [...oneLine(label).replace(/\s+/g, " ").trim()];
  const room = PANE_NAME_MAX - [...head].length - [...tail].length;
  const text = chars.length > room ? `${chars.slice(0, room - 1).join("").trimEnd()}…` : chars.join("");
  return `${head}${text}${tail}`;
}

/** The pane name of a ▶ Run ("▶ <label>") or a Run all ("▶ <first label> (N steps)"); null for a bare command, which has no label. */
export function runPaneName(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return null;
  const label = String(steps[0]?.label ?? "").trim() ? steps[0].label : "Run";
  return paneName("▶ ", label, steps.length > 1 ? ` (${steps.length} steps)` : "");
}

/** The pane name of a run's log viewer: "Log: <label>", or the log's file name when there is no label. */
export function logPaneName(label, log) {
  return paneName("Log: ", String(label ?? "").trim() ? label : String(log ?? "").split("/").pop());
}

/** The terminal panes in `tab` that `before` (pane ids) didn't have: what a split there added. (A copy is in herdr-signals/pane-names.js.) */
export function newPanes(before, panes, tab) {
  return (panes ?? []).filter((p) => p.tab === tab && p.terminal && !before.includes(p.pane)).map((p) => p.pane);
}

/**
 * kit.paneNames before a split in `tab`: {busy, rest}. `busy` when a name already
 * waits there, since one new pane could then be either split's; `rest` is the
 * other tabs' waits still in time. (A copy is in herdr-signals/pane-names.js.)
 */
export function claimTab(waits, tab, now) {
  const live = (Array.isArray(waits) ? waits : []).filter((w) => w && now - w.at >= 0 && now - w.at < PANE_NAME_FOR);
  return { busy: live.some((w) => w.tab === tab), rest: live.filter((w) => w.tab !== tab) };
}

/**
 * Splits `argv` under the pane `p` and names the new terminal `name`. The new
 * one is the terminal the split added to p's tab, never the focused pane: when
 * Herdr hasn't listed it yet, herdr-signals looks on each poll for the one running `argv` (kit.paneNames).
 * It stays unnamed with more than one new, and when a name already waited in
 * that tab (claimTab), which then stays unnamed too. A refused split throws; a
 * refused name doesn't, since the run has started.
 */
function splitNamed(p, argv, name, h) {
  const before = h.panes().filter((x) => x.tab === p.tab).map((x) => x.pane);
  const now = Date.now();
  const { busy, rest } = claimTab(h.shared("kit.paneNames"), p.tab, now);
  h.run("pane.split", { direction: "down", pane: p.pane, argv });
  try {
    if (busy) h.setShared("kit.paneNames", rest.length ? rest : null);
    if (busy || !name || !p.tab) return;
    const fresh = newPanes(before, h.panes(), p.tab);
    if (fresh.length === 1) h.run("pane.rename", { pane: fresh[0], name });
    else if (fresh.length === 0) h.setShared("kit.paneNames", [...rest, { tab: p.tab, before, name, argv, at: now }]);
  } catch {
    // It keeps Herdr's own name.
  }
}

// Prints config run_log_pipe of the machine it runs on; nothing when there is none.
const OWN_PIPE = 'const p = JSON.parse(require("fs").readFileSync(process.env.HOME + "/.config/herdr-kit/config.json", "utf8")).run_log_pipe; if (typeof p === "string") process.stdout.write(p.trim())';

/** A Run card label as a filename word: "run-merge-the-harness". */
export function runSlug(label) {
  const w = oneLine(label).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return w ? `run-${w}` : "run";
}

/**
 * The argv that runs Run cards: a login zsh (your PATH), started in the
 * Claude's folder. `steps` is [{id, label, command, step?, of?}]; two or more
 * run in order in the same shell and stop at the first failure (the rest are
 * skipped). Non-interactive while they run, so `#` comment lines work, and
 * Ctrl-C stops a step but not the script.
 * The steps run under `script`, which keeps a real terminal (colours, prompts)
 * and records everything. When they end, the record goes through `note.pipe`
 * (config `run_log_pipe`, a command that takes the log's name and prints the
 * path it filed it at), or into ~/.config/herdr-kit/runlogs/ when that is empty
 * or prints nothing, and the terminal closes.
 * For a Claude on another machine `note.ownPipe` is true instead: the script
 * reads `run_log_pipe` from the config of the machine it runs on.
 * Each step with an id writes ~/.config/herdr-kit/runstate/<claude>-<id>.json
 * (running, with the steps still to come as `rest`, then done with its exit code, or skipped; its card's
 * `label` in each) for the rail, and for a script that asks which card ran. With
 * `note` ({claude, pipe, ownPipe}) it tells that Claude, via `hc send`, how it ended and
 * where the log is. With `note.record` in place of `claude` (a name with a dash in it, such
 * as "deploy-a12", so it is never an agent's terminal id) the runstate files are
 * runstate/<record>-<id>.json and nothing is sent: an add-on runs a command
 * of its own and reads how it went from those files (RECORD_NAME, docs/addons.md).
 * Such records never show as Run cards, since no agent has that address.
 * The exit code and the log are written before that send, and
 * the send's outcome after it, as `sent` ("sending", then "yes" or "no"),
 * `message` (the text it sent) and `batch` (how many steps the run had): a
 * result that didn't arrive never changes how the run itself went, and the rail
 * can offer the message to copy (undelivered).
 */
export function runArgv(steps, cwd, note = null) {
  const list = Array.isArray(steps) ? steps : [{ label: "", command: String(steps) }];
  const many = list.length > 1;
  const claude = note?.claude ?? null;
  // Whose runstate files these are: the Claude's, or a record name of an add-on's own.
  const owner = claude ?? (RECORD_NAME.test(String(note?.record ?? "")) ? note.record : null);
  // The inner script: the steps themselves, run under `script`.
  const I = [];
  if (owner) {
    I.push(`__kit_claude=${shellQuote(owner)}`);
    I.push(`__kit_dir="$HOME/.config/herdr-kit/runstate"`);
    I.push(`mkdir -p "$__kit_dir" 2>/dev/null`);
    // __kit_state <id> <state> [exit] [rest] [label]: one small JSON file, swapped in whole.
    I.push(`__kit_state() { local f="$__kit_dir/$__kit_claude-$1.json"; printf '{"state":"%s","exit":%s,"terminal":"%s","at":%s%s}\\n' "$2" "\${3:-null}" "$__kit_me" "$(date +%s)" "\${4:+,\\"rest\\":[$4]}\${5:+,\\"label\\":$5}" > "$f.tmp" 2>/dev/null && mv -f "$f.tmp" "$f" 2>/dev/null; return 0; }`);
  } else {
    I.push(`__kit_state() { return 0; }`);
  }
  I.push(`__kit_failed=`);
  I.push(`__kit_rc=0`);
  I.push(`__kit_sum=`);
  list.forEach((s, i) => {
    const id = shellQuote(s.id ?? "");
    // Which card it was, in full: the log's name is cut, and a run that only opens something has no log.
    const label = oneLine(s.label) ? shellQuote(JSON.stringify(oneLine(s.label))) : "";
    const tag = many ? `${s.step ?? i + 1}/${s.of ?? list.length} "${oneLine(s.label)}"` : `"${oneLine(s.label)}"`;
    const sep = i ? "; " : "";
    I.push(`if [ -z "$__kit_failed" ]; then`);
    // A running step names the ones still to come: closing its terminal ends them too, and nothing is left to say so (herdr-signals/stopped.js).
    const rest = list.slice(i + 1).filter((x) => x.id).map((x) => JSON.stringify(x.id)).join(",");
    if (s.id) I.push(`__kit_state ${id} running "" ${shellQuote(rest)} ${label}`);
    if (many) I.push(`printf '\\033[90m── step %s ──\\033[0m\\n' ${shellQuote(tag)}`);
    // The block runs in a function under ERR_RETURN, like set -e: the first
    // line that fails ends it with that line's code. A function,
    // not a subshell, so a cd still carries to the next step.
    I.push("__kit_step() {");
    I.push("setopt localoptions err_return");
    I.push(String(s.command));
    I.push("}");
    I.push("trap : INT");
    I.push("__kit_step");
    I.push("__kit_rc=$?");
    I.push("trap - INT");
    I.push("unfunction __kit_step 2>/dev/null");
    if (s.id) I.push(`__kit_state ${id} done "$__kit_rc" "" ${label}`);
    I.push(many ? `__kit_sum="$__kit_sum"${shellQuote(`${sep}${tag} exit `)}"$__kit_rc"` : `__kit_sum=${shellQuote(`${tag} exited `)}"$__kit_rc"`);
    I.push(`[ "$__kit_rc" -ne 0 ] && __kit_failed=1`);
    I.push("else");
    if (s.id) I.push(`__kit_state ${id} skipped "" "" ${label}`);
    I.push(`__kit_sum="$__kit_sum"${shellQuote(`${sep}${tag} skipped`)}`);
    I.push("fi");
  });
  // Hand the result back to the outer shell.
  I.push(`typeset -p __kit_failed __kit_rc __kit_sum > "$__kit_res" 2>/dev/null`);

  const L = [];
  L.push(`export __kit_me=\${HC_TERMINAL_ID:-unknown}`);
  if (cwd) L.push(`cd -- ${shellQuote(cwd)} 2>/dev/null`);
  L.push(`__kit_tmp=$(mktemp -d "\${TMPDIR:-/tmp}/kit-run.XXXXXX")`);
  L.push(`export __kit_res="$__kit_tmp/res"`);
  L.push(`__kit_failed=1 __kit_rc=1 __kit_sum=${shellQuote(`"${oneLine(list[0]?.label)}" didn't finish`)}`);
  L.push(`script -q "$__kit_tmp/raw" zsh -c ${shellQuote(I.join("\n"))}`);
  L.push(`[ -r "$__kit_res" ] && source "$__kit_res"`);
  // Only opens something (a file, a page, a PR in the browser) and it worked:
  // nothing to keep, and don't wake the Claude for it.
  if (list.every((s) => isQuietCommand(s.command))) L.push(`[ -z "$__kit_failed" ] && { rm -rf "$__kit_tmp"; exit 0; }`);
  // Keep the output: through the configured pipe, else in herdr-kit's own folder.
  const slug = shellQuote(runSlug(many ? `${oneLine(list[0].label)} all` : list[0]?.label));
  L.push(`__kit_log=`);
  L.push(`if [ -s "$__kit_tmp/raw" ]; then`);
  const pipe = typeof note?.pipe === "string" ? note.pipe.trim() : "";
  if (note?.ownPipe) {
    L.push(`__kit_slug=${slug} __kit_pipe=$(node -e ${shellQuote(OWN_PIPE)} 2>/dev/null)`);
    L.push(`[ -n "$__kit_pipe" ] && __kit_log=$(eval "$__kit_pipe \"\$__kit_slug\"" < "$__kit_tmp/raw" 2>/dev/null)`);
  } else if (pipe) L.push(`__kit_log=$(${pipe} ${slug} < "$__kit_tmp/raw" 2>/dev/null)`);
  L.push(`if [ -z "$__kit_log" ]; then __kit_log="$HOME/.config/herdr-kit/runlogs/$(date +%Y-%m-%d-%H%M%S)-"${slug}.log; mkdir -p "\${__kit_log:h}" && mv -f "$__kit_tmp/raw" "$__kit_log" || __kit_log=; fi`);
  L.push(`fi`);
  L.push(`rm -rf "$__kit_tmp"`);
  if (owner) {
    const ids = list.filter((s) => s.id).map((s) => shellQuote(s.id));
    // __kit_esc <text>: as the inside of a JSON string.
    L.push(`__kit_esc() { local s=\${1//\\\\/\\\\\\\\}; s=\${s//\\"/\\\\\\"}; printf '%s' "$s" | LC_ALL=C tr '\\001-\\037' ' '; }`);
    // __kit_add <fields>: adds them to each step's runstate file in place of an
    // earlier `sent`. A step started again since belongs to its new terminal: left alone.
    L.push(`__kit_add() {`);
    L.push(`local id f c`);
    L.push(`for id in ${ids.join(" ")}; do`);
    L.push(`f="$HOME/.config/herdr-kit/runstate/"${shellQuote(owner)}"-$id.json"`);
    L.push(`[ -r "$f" ] || continue`);
    L.push(`c=$(<"$f")`);
    L.push(`[[ "$c" == *"\\"terminal\\":\\"$__kit_me\\""* ]] || continue`);
    L.push(`c=\${c%\\}*}; c=\${c%%,\\"sent\\":*}`);
    L.push(`printf '%s,%s}\\n' "$c" "$1" > "$f.tmp" 2>/dev/null && mv -f "$f.tmp" "$f" 2>/dev/null`);
    L.push(`done`);
    L.push(`return 0`);
    L.push(`}`);
    // The log's path goes in each step's runstate file, so its row can open it.
    L.push(`[ -n "$__kit_log" ] && __kit_add "\\"log\\":\\"$(__kit_esc "$__kit_log")\\""`);
  }
  if (claude) {
    const head = many ? `${RUN_NOTE} all finished: ` : `${RUN_NOTE} finished: `;
    L.push(`if [ -n "$__kit_log" ]; then __kit_where="Output: $__kit_log"; else __kit_where="No output."; fi`);
    // One send and one outcome for the whole run. "sending" goes first: a terminal closed mid-send leaves it behind.
    L.push(`__kit_msg=${shellQuote(head)}"$__kit_sum. $__kit_where"`);
    L.push(`__kit_note="\\"message\\":\\"$(__kit_esc "$__kit_msg")\\",\\"batch\\":${list.length}"`);
    L.push(`__kit_add "\\"sent\\":\\"sending\\",$__kit_note"`);
    L.push(`if command -v hc >/dev/null 2>&1 && hc send ${shellQuote(claude)} "$__kit_msg" >/dev/null 2>&1; then __kit_add '"sent":"yes"'; else __kit_add "\\"sent\\":\\"no\\",$__kit_note"; fi`);
  }
  L.push("exit 0");
  return ["zsh", "-lc", L.join("\n")];
}

/** The requests waiting for the focus view (kit.afterView), first first: the first one holds the rest as its `next`. */
export function waitingAsks(after) {
  if (typeof after?.address !== "string") return [];
  const { next, ...first } = after;
  return [first, ...(Array.isArray(next) ? next : [])];
}

/** What a button says while its request is the first to wait for the focus view, and the same for a narrow tile. */
export const OPENING = "◌ Opening in Focus…";
export const OPENING_SHORT = "◌ Focus…";

/**
 * What the button of a waiting request says, or null when it isn't waiting: OPENING for the first,
 * "2nd: <what>" for the one behind it. `launch` (a runKey) finds a Run card's, `log` (its path) a
 * log's; with neither it is the pane header's Open.
 */
export function askText(after, address, { launch = null, log = null, what }) {
  const at = waitingAsks(after).findIndex((x) => x.address === address
    && (launch ? x.launch?.key === launch : log ? Boolean(x.log) && x.argv?.at(-1) === log : !x.argv));
  return at < 0 ? null : at === 0 ? OPENING : `${{ 2: "2nd", 3: "3rd" }[at + 1] ?? `${at + 1}th`}: ${what}`;
}

/** Whether a press goes to herdr-signals: from the grid, and in the focus view while one from the grid still waits its turn there. */
const handsOver = (h) => h.shared("kit.view") === "grid" || Boolean(h.shared("kit.afterView")?.queued);

/** That text where the button was: it can't be pressed again. */
export const waitPill = (t, id, text) => heldRun(t, id, text).px(6).py(1).rounded(4).text_size(11).font_medium().text_color(t.foreground);

const sameAsk = (a, b) => a.address === b.address && JSON.stringify(a.argv ?? null) === JSON.stringify(b.argv ?? null);

/**
 * In the grid: asks herdr-signals for the focus view, then to focus `address`
 * and split `argv` under it (no `argv`: only focus it). A request made while others wait
 * lines up behind them, and herdr-signals takes them one at a time (runAfter), each once; the same
 * one pressed again keeps its place. afterView goes first, so it is there when the
 * viewWant is handled. `launch` ({key, label, at}) marks a Run card's press, so
 * herdr-signals can say when it came to nothing; `log` (logWhere) does the same
 * for a log. `name` is the pane name the split gets (splitNamed). Returns true.
 */
function viewThen(address, argv, h, launch = null, log = null, name = null) {
  const ask = { view: "focus", address, ...(argv ? { argv } : {}), ...(launch ? { launch } : {}), ...(log ? { log } : {}), ...(name ? { name } : {}) };
  const asks = waitingAsks(h.shared("kit.afterView"));
  const at = asks.findIndex((x) => sameAsk(x, ask));
  if (at < 0) asks.push(ask); else asks[at] = { ...asks[at], ...ask };
  const [first, ...next] = asks;
  h.setShared("kit.afterView", next.length ? { ...first, next } : first);
  h.setShared("kit.viewWant", "focus");
  return true;
}

/** Leaves the grid for the focus view, on the agent at `address`; behind what already waits for it. */
export const openInFocus = (address, h) => viewThen(address, null, h);

/**
 * How long a press on ▶ may take to show as running before the card says there
 * is no sign of it, and the button comes back. (herdr-signals/view.js
 * LAUNCH_FOR is the same: a launch still waiting for the grid to close by then
 * never starts.)
 */
export const RUN_START_FOR = 20_000;
/** The same for an agent on another machine, whose listing alone may take 10 s. */
export const REMOTE_START_FOR = 45_000;
/** How long a press that came to nothing is said on its card. */
export const LAUNCH_KEEP = 10 * 60_000;
/** Why nothing ran, when Herdr refused to open its terminal. */
export const NO_SPLIT = "Herdr couldn't open a terminal for it, so nothing ran.";
/** Why nothing ran, when the pane a run opens under has closed. */
export const PANE_GONE = "The agent's pane is gone, so nothing ran.";

// The run a state belongs to: a new one differs in its terminal and times. The log and the delivery come later.
const runSig = (s) => (s ? [s.state, s.exit, s.terminal, s.since, s.ended].join("|") : "");

/**
 * The next kit.runLaunch after a press on `steps` at `now`: {[runKey of the
 * first step]: {at, was, n, why?}}. `was` is the state it had then, `n` how many
 * steps the press runs, `why` the reason when nothing started. Old ones go (it
 * is persisted).
 */
export function launchSet(launches, address, steps, now, why = null) {
  const next = {};
  for (const [k, l] of Object.entries(launches ?? {})) if (now - l?.at >= 0 && now - l.at < LAUNCH_KEEP) next[k] = l;
  next[runKey(address, steps[0])] = { at: now, was: runSig(steps[0].state), n: steps.length, ...(why ? { why } : {}) };
  return next;
}

/**
 * What the last press on `r` has come to while its run hasn't shown up, or null:
 * {text, tip, n, held}. `held` while it may still be starting: its ▶ waits, so a
 * slow start can't be pressed into a second run.
 */
export function launchStatus(launches, address, r, now = Date.now()) {
  const l = launches?.[runKey(address, r)];
  if (!l || !(now - l.at >= 0 && now - l.at < LAUNCH_KEEP) || runSig(r.state) !== l.was) return null;
  if (l.why) return { text: "✗ didn't start", tip: l.why, n: l.n, held: false };
  if (now - l.at < (String(address).includes("/") ? REMOTE_START_FOR : RUN_START_FOR)) return { text: "starting…", tip: null, n: l.n, held: true };
  return { text: "? no sign of it", tip: "Look for its terminal under the agent's pane before you run it again.", n: l.n, held: false };
}

/** How long a result may be on its way: `hc send` waits for a draft you're typing (60 s by default). */
export const SEND_FOR = 2 * 60_000;

/**
 * A finished run's result that didn't reach the agent, from its state's `note`:
 * {text, tip, message, batch}, or null when it arrived, is on its way, or there
 * was none to send (a card that only opened something).
 */
export function undelivered(state, now = Date.now()) {
  const n = state?.note;
  if (!n || (n.sent !== "no" && !(state.ended && now - state.ended > SEND_FOR))) return null;
  return {
    text: n.sent === "no" ? "⚠ Result didn't reach the agent" : "⚠ Result may not have arrived",
    tip: `The ${n.batch > 1 ? "steps" : "command"} ran, and won't run again. Copy the result and paste it to the agent.`,
    message: n.message, batch: n.batch,
  };
}

/**
 * Runs Run cards for the Claude at `address` in a new terminal split under its
 * pane: one card, or a numbered sequence in order. The grid shows terminals,
 * not panes, so it asks herdr-signals for the focus view first. `h` is {panes, shared, setShared, run, notify}
 * from "herdr". Returns false when the Claude's pane is gone or Herdr refuses the split: the card says so
 * (kit.runLaunch), and a toast too, since the card goes with the agent. A remote Claude's
 * split opens on its machine, so the run executes on the Claude's host.
 */
export function runCard(address, steps, h) {
  const list = Array.isArray(steps) ? steps : null;
  // Only a card with an id writes run states, so only it can be waited for.
  const launch = (why = null) => {
    if (list && (why || realRun(list[0]).id)) h.setShared("kit.runLaunch", launchSet(h.shared("kit.runLaunch"), address, list, Date.now(), why));
  };
  const failed = (why) => {
    launch(why);
    h.notify?.({ title: "Run didn't start", body: `${list ? `"${oneLine(list[0].label)}": ` : ""}${why}`, level: "warning" });
    return false;
  };
  const place = runPlace(address, h.panes());
  if (!place) return failed(PANE_GONE);
  const p = place.pane;
  // On another machine ("studio/t12") the split runs there, where the runstate
  // folder and `hc send` know the Claude by its own id, "t12".
  // This Mac's run_log_pipe may not exist there, or files by this Mac's rules: the script reads that machine's own.
  const own = String(address).slice(String(address).lastIndexOf("/") + 1);
  const note = own === String(address) ? { claude: own, pipe: h.shared("kit.runLogPipe") } : { claude: own, ownPipe: true };
  const argv = runArgv(Array.isArray(steps) ? steps.map((r) => ({ ...realRun(r), command: runText(r) })) : steps, place.cwd, note);
  launch();
  const name = runPaneName(list);
  if (handsOver(h)) return viewThen(address, argv, h, list && { key: runKey(address, list[0]), label: oneLine(list[0].label), at: Date.now() }, null, name);
  try {
    h.run("agent.focus", { terminal: address });
    splitNamed(p, argv, name, h);
  } catch {
    return failed(NO_SPLIT);
  }
  return true;
}

/** Why a log didn't open, when Herdr refused its terminal. */
export const NO_LOG_SPLIT = "Herdr couldn't open a terminal for it.";

/** Where a run's log is, for someone to find it: its path, and the machine it's on when that isn't this one. */
const logWhere = (address, log) => (String(address).includes("/") ? `${log} on ${String(address).slice(0, String(address).indexOf("/"))}` : log);

/** The toast for a log that didn't open. (A copy is in herdr-signals/launch.js, for one handed over from the grid.) */
function logToast(why, where, sharing) {
  return { title: "The log didn't open", body: `${why} ${sharing ? "Where it is stays hidden while you share your screen." : `The log is at ${where}`}`, level: "warning" };
}

/**
 * Opens a finished run's log (its `state.log`) in `less -R`, in a split under
 * the Claude's pane: the log keeps the run's colours. Like runCard, it goes to
 * the focus view first. Returns false when there's no log, or when it can't
 * open: a toast then says why and where the log is. `label` is its card's, for the
 * pane's name ("Log: <label>").
 */
export function openRunLog(address, log, h, label = null) {
  if (!log) return false;
  const where = logWhere(address, log);
  const failed = (why) => { h.notify?.(logToast(why, where, h.shared("kit.share") === true)); return false; };
  const p = h.panes().find((x) => x.terminal === address);
  if (!p) return failed("The agent's pane is gone.");
  const argv = ["less", "-R", log];
  const name = logPaneName(label, log);
  if (handsOver(h)) return viewThen(address, argv, h, null, where, name);
  try {
    h.run("agent.focus", { terminal: address });
    splitNamed(p, argv, name, h);
  } catch {
    return failed(NO_LOG_SPLIT);
  }
  return true;
}

/** A running step's clock since `since` (ms): "0:42", "12:05", "1:02:05". */
export function elapsed(since, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "running 0:42" while a step runs (its state's `since`), "running…" without a start time. */
export function runningText(state, now = Date.now()) {
  return state?.since ? `running ${elapsed(state.since, now)}` : "running…";
}

/**
 * How a Run card's last run went, for its row: {text, tone, tip?} or null.
 * tone: "run" (going), "ok", "bad", "dim" (skipped). "stopped" is a run whose
 * terminal was closed before it ended (herdr-signals/stopped.js); `tip` says so.
 */
export function runStatus(state, now = Date.now()) {
  if (!state) return null;
  if (state.state === "running") return { text: runningText(state, now), tone: "run" };
  if (state.state === "away") return { text: "? can't tell", tone: "dim", tip: "Its machine can't be reached, so whether it is still running isn't known." };
  if (state.state === "stopped") return { text: "✗ stopped", tone: "bad", tip: "Its terminal closed before it finished." };
  if (state.state === "skipped") return { text: "– skipped", tone: "dim" };
  if (state.exit === 0) return { text: "✓ exit 0", tone: "ok" };
  if (state.exit === 130) return { text: "✗ stopped", tone: "bad" };
  return { text: `✗ exited ${state.exit}`, tone: "bad" };
}

/** A card's ▶ button: "▶ Run" before it ran, "▶ Retry" after a failure, else "▶ Again". */
export function goLabel(st) {
  if (!st || st.tone === "dim") return "▶ Run";
  return st.tone === "bad" ? "▶ Retry" : "▶ Again";
}

/** When a finished run ended, for its done row: "3m ago", or null without a time. */
export function ranAgo(state, now = Date.now()) {
  return state?.ended ? `${waited(state.ended, now)} ago` : null;
}

/** True when every card's last run finished with exit 0. */
export function ranClean(cards) {
  const list = cards ?? [];
  return list.length > 0 && list.every((r) => r.state?.state === "done" && r.state.exit === 0);
}

/** How long ▶ Again on a card that already ran clean waits for "▶ Run again". */
export const AGAIN_ARMED_FOR = 6000;
/**
 * After a ▶ starts a run, how long that button ignores more presses: the row
 * keeps it until herdr-signals polls the run's "running" state (2 s).
 */
export const RUN_SETTLE_FOR = 2500;

/**
 * Guards one view's ▶ buttons. On 2026-11-09 a merge card that had already
 * worked ran three more times: each run was a real trackpad click that landed
 * on its ▶ Again, which looks and sits just where ▶ Run did. So a press on a
 * card that ran clean only arms it. The run waits for "▶ Run again", drawn on
 * its own line away from the button, while the button turns into Cancel: a
 * second click on the same spot cancels. A card that just started ignores
 * presses until its "running" state shows (a double click).
 * Keys are view-local ids; `now` is epoch ms.
 */
export class RunGate {
  constructor() { this.armedKey = null; this.armedAt = 0; this.started = {}; }

  /** A press on `key`'s ▶: "run" (start it now), "armed" or "busy". */
  press(key, clean, now) {
    if (now - (this.started[key] ?? -Infinity) < RUN_SETTLE_FOR) return "busy";
    if (clean) {
      this.armedKey = key;
      this.armedAt = now;
      return "armed";
    }
    this.cancel(key);
    this.started[key] = now;
    return "run";
  }

  /** Whether `key` waits for its "▶ Run again" at `now`. */
  armed(key, now) {
    return this.armedKey === key && now - this.armedAt < AGAIN_ARMED_FOR;
  }

  /** "▶ Run again": "run" while `key` is still armed, else "expired". */
  confirm(key, now) {
    const ok = this.armed(key, now);
    this.cancel(key);
    if (!ok) return "expired";
    this.started[key] = now;
    return "run";
  }

  cancel(key) {
    if (this.armedKey === key) this.armedKey = null;
  }
}

/**
 * While `going` (a run is going), redraws `owner`'s view in a second, so the
 * running clock ticks; the views' own clock is only every 30 s. One tick is
 * pending at a time, and it stops once nothing runs.
 */
export function runTick(owner, going, cx) {
  if (!going || owner.runTicking) return;
  owner.runTicking = true;
  cx.timer.after(1000, (acx) => { owner.runTicking = false; acx.notify(); });
}

/**
 * Starts a run. One that couldn't start frees its button at once; one that did
 * gets a single redraw when its time to show up is over (launchStatus).
 */
function begin(gate, key, start, cx) {
  const ok = start();
  if (ok === false) delete gate.started[key];
  else if (ok === true) cx.timer.after(RUN_START_FOR + 100, (acx) => acx.notify());
}

/**
 * A ▶ press through `gate`: runs `start()` or arms the card, and redraws
 * (again when an arm runs out). Returns what the gate said.
 */
export function pressRun(gate, key, clean, start, cx, now = Date.now()) {
  const r = gate.press(key, clean, now);
  if (r === "run") begin(gate, key, start, cx);
  if (r === "armed") cx.timer.after(AGAIN_ARMED_FOR, (acx) => acx.notify());
  cx.notify();
  return r;
}

/** "▶ Run again" through `gate`: runs `start()` only while `key` is armed. */
export function confirmRun(gate, key, start, cx, now = Date.now()) {
  const r = gate.confirm(key, now);
  if (r === "run") begin(gate, key, start, cx);
  cx.notify();
  return r;
}

/** The first card whose last run didn't finish with exit 0 (or never ran), or null. */
export function firstOpenRun(runs) {
  return (runs ?? []).find((r) => !(r.state?.state === "done" && r.state.exit === 0)) ?? null;
}

const isClean = (r) => r?.state?.state === "done" && r.state.exit === 0;

/**
 * The numbered sets among `runs`: cards next to each other with the same `of`
 * and rising steps. A lone numbered card is a set of one. (A copy of
 * claude/cards.js runSets: a mod can't import from outside its folder.)
 */
function runSets(runs) {
  const out = [];
  let cur = null;
  for (const r of runs ?? []) {
    const last = cur?.[cur.length - 1];
    if (r?.step && last && r.of === last.of && r.step > last.step) cur.push(r);
    else if (r?.step) out.push((cur = [r]));
    else cur = null;
  }
  return out;
}

/**
 * What the rail and the pane header draw from a Claude's Run cards, in order:
 *   {card}  a card on its own that hasn't run clean;
 *   {seq, of, gaps, wait}  a numbered set's shown steps. `gaps` are the steps
 *     missing from it or dismissed before they ran clean ([{step, why}]); a
 *     step that ran clean counts as done even when dismissed. `wait` is the
 *     first gap's step, or null: a step after it can't run (Copy stays), and
 *     the set has no Run all while any gap is open;
 *   {done}  the cards on their own that ran clean, last.
 * Dismissed cards aren't drawn; a set with nothing left to draw is left out.
 */
export function planRuns(a, dismissed) {
  const d = dismissed ?? {};
  const runs = a?.runs ?? [];
  const hidden = (r) => Boolean(d[runKey(a.address, r)]);
  const setOf = new Map();
  for (const set of runSets(runs)) for (const r of set) setOf.set(r, set);
  const out = [];
  const done = [];
  const seen = new Set();
  for (const r of runs) {
    const set = setOf.get(r);
    if (!set) {
      if (hidden(r)) continue;
      if (isClean(r)) done.push(r); else out.push({ card: r });
      continue;
    }
    if (seen.has(set)) continue;
    seen.add(set);
    const of = set[0].of;
    const gaps = [];
    for (let step = 1; step <= of; step++) {
      const x = set.find((c) => c.step === step);
      if (!x) gaps.push({ step, why: "missing" });
      else if (hidden(x) && !isClean(x)) gaps.push({ step, why: "dismissed" });
    }
    const seq = set.filter((c) => !hidden(c));
    if (seq.length) out.push({ seq, of, gaps, wait: gaps[0]?.step ?? null });
  }
  if (done.length) out.push({ done });
  return out;
}

/** True when `r`, a step of `group`, waits on an earlier step that is missing or dismissed. */
export function waitsOn(group, r) {
  return group?.wait != null && r?.step > group.wait;
}

/** A set's gaps in words: "step 1 missing", "steps 1, 2 missing · step 4 dismissed". */
export function gapText(gaps) {
  const part = (why) => {
    const n = gaps.filter((g) => g.why === why).map((g) => g.step);
    return n.length ? `${n.length > 1 ? "steps" : "step"} ${n.join(", ")} ${why}` : null;
  };
  return [part("missing"), part("dismissed")].filter(Boolean).join(" · ");
}

/**
 * The card the pane header offers from a plan: the first shown card that
 * hasn't run clean, as {card, all, wait}. `all` is its set when the header
 * may offer Run all (a whole set, from its first shown step), `wait` the step
 * it waits on, or null. Null when every card ran clean.
 */
export function paneRun(plan) {
  for (const g of plan ?? []) {
    if (g.card) return { card: g.card, all: null, wait: null };
    if (!g.seq) continue;
    const card = g.seq.find((r) => !isClean(r));
    if (!card) continue;
    return { card, all: g.wait == null && card === g.seq[0] ? g.seq : null, wait: waitsOn(g, card) ? g.wait : null };
  }
  return null;
}

/** How many of a plan's shown cards are open and how many ran clean: {open, done}. */
export function planCounts(plan) {
  let open = 0;
  let done = 0;
  for (const g of plan ?? []) {
    for (const r of g.card ? [g.card] : g.seq ?? g.done ?? []) if (isClean(r)) done++; else open++;
  }
  return { open, done };
}

const COPIED_FOR = 1500;

/** Copies `text`, and marks `key` as copied on `view` for 1.5 s. */
export function copyCommand(view, key, text, cx) {
  cx.write_to_clipboard(text);
  view.copied = key;
  cx.notify();
  cx.timer.after(COPIED_FOR, (acx) => {
    if (view.copied === key) view.copied = null;
    acx.notify();
  });
}

// What a view does to every pill it draws (kit-rail makes each a Tab stop, stops.js); null leaves them as they are.
let onPill = null;
export const setPillHook = (fn) => { onPill = fn; };

/** A small text button that doesn't pass its click to the card under it. `say` is its spoken name where the label isn't enough. */
export function pill(t, id, label, action, color, say = null) {
  const el = div().id(id).flex_none().px(6).py(1).rounded(4).border(1).border_color(t.border)
    .text_size(11).font_medium().text_color(color ?? t.foreground)
    .hover((s) => s.bg(t.hover))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => { cx.stop_propagation(); action(e, cx); })
    .child(label);
  return onPill ? onPill(el, id, label, t, say) : el;
}

/**
 * A model chip: a rounded pill with the model's word on its family's fill from
 * the active scene (set by useTheme). `size` picks the word: "full" (the label,
 * "Opus 5.5"), "short" ("Opus") or "letter" ("O"). An unknown model, or none,
 * is a dashed pill in the theme's dim on its chrome, the word muted, so the
 * rail never drops the chip.
 * @param m an agent's `model` (herdr-signals/models.js modelChip)
 */
export function modelChip(m, t, size = "full") {
  const word = (size === "letter" ? m?.letter : size === "short" ? m?.short : m?.label) ?? (size === "full" ? "model ?" : "?");
  const tones = m && m.family !== "unknown" ? models[m.family] ?? models.other : null;
  // A pane whose program has an icon (Antigravity) wears it before the word; the narrowest size is the icon alone.
  const pic = (ink) => (m?.icon?.path ? (m.icon.tint ? svg(m.icon.path).size(11).flex_none().text_color(ink) : image(m.icon.path).w(11).h(11).flex_none()) : null);
  const base = m?.icon?.path ? h_flex().items_center().gap(4) : div();
  const chip = base.flex_none().px(5).rounded(8).text_size(10.5).font_medium();
  const body = (el, ink) => (pic(ink) ? el.child(pic(ink)).when(size !== "letter", (e) => e.child(word)) : el.child(word));
  if (!tones) {
    const u = models.unknown;
    const ink = t?.muted ?? u.ink;
    return body(chip.border_1().border_dashed().border_color(t?.dim ?? u.ink).bg(t?.chrome ?? u.fill).text_color(ink).when(Boolean(m?.icon?.path), (el) => el.tooltip(m.label)), ink);
  }
  const tip = m.effort ? `${m.label} · reasoning effort: ${m.effort}` : m.label;
  return body(chip.bg(tones.fill).text_color(tones.ink)
    .when(Boolean(tip) && (size !== "full" || Boolean(m.effort)), (el) => el.tooltip(tip)), tones.ink);
}

/** The last reply's rows as plain text, one line per row (bullets kept). */
export function replyText(lines) {
  return lines.join("\n");
}

/**
 * The "✓ LAST REPLY" peek: a heading with a Copy pill, then one row per
 * paragraph or list item. `copied` is the view's flash key; the pill reads
 * "✓ Copied" while it equals `said-<address>`. Null when there are no rows.
 */
export function replyBlock(t, address, lines, copied, onCopy) {
  if (!lines.length) return null;
  const key = `said-${address}`;
  const row = (l, i) => {
    const bullet = l.startsWith("• ");
    return h_flex().id(`said-${address}-${i}`).gap(6).items_start().w_full()
      .when(bullet, (el) => el.child(div().flex_none().w(8).text_size(12).text_color(BLUE).child("•")))
      .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child(bullet ? l.slice(2) : l));
  };
  return v_flex().mt(8).gap(4)
    .child(h_flex().gap(6).items_center()
      .child(div().flex_1().text_size(11).font_semibold().text_color(t.doneInk ?? BLUE).child("✓ LAST REPLY"))
      .child(pill(t, `said-cp-${address}`, copied === key ? "✓ Copied" : "Copy", (_e, cx) => onCopy(key, replyText(lines), cx), null, "Copy the last reply")))
    .children(lines.map(row));
}

/**
 * The key a dismissed Run card is remembered by (kit.runsDismissed): the
 * Claude and the card's id. Printable only: Herdr's shared store cut keys at a
 * NUL, so every card of a Claude once collapsed to one key (2026-11-07).
 */
export function runKey(address, r) {
  if (r.id) return `${address}:${r.id}`;
  let h = 0x811c9dc5;
  for (const ch of `${r.label}|${r.command}`) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return `${address}:~${h.toString(36)}`;
}

/** The Claude's Run cards minus the ones dismissed. */
export function visibleRuns(a, dismissed) {
  const d = dismissed ?? {};
  return (a?.runs ?? []).filter((r) => !d[runKey(a.address, r)]);
}

/** How many of the Claude's Run cards are dismissed (hidden on the rail). */
export function hiddenRuns(a, dismissed) {
  return (a?.runs ?? []).length - visibleRuns(a, dismissed).length;
}

/** The rail's words for `n` hidden cards: "2 hidden". */
export function hiddenText(n) {
  return `${n} hidden`;
}

/** The next kit.runsDismissed after showing every hidden card of `address` again. */
export function showRuns(dismissed, address) {
  const prefix = `${address}:`;
  return Object.fromEntries(Object.entries(dismissed ?? {}).filter(([k]) => !k.startsWith(prefix)));
}

/**
 * The next kit.runsDismissed after clearing every card in `list` of `address`
 * (the rail's Clear). Keeps only keys still on some Claude.
 */
export function dismissRuns(dismissed, agents, address, list) {
  let next = dismissed ?? {};
  for (const r of list ?? []) next = dismissRun(next, agents, address, r);
  return next;
}

/**
 * The next kit.runsDismissed after dismissing `r` of `address`. Keeps only
 * keys still on some Claude, so it can't grow (it is persisted).
 */
export function dismissRun(dismissed, agents, address, r) {
  const live = new Set();
  for (const a of agents ?? []) for (const x of a.runs ?? []) live.add(runKey(a.address, x));
  const next = {};
  for (const k of Object.keys(dismissed ?? {})) if (live.has(k)) next[k] = true;
  next[runKey(address, r)] = true;
  return next;
}

// Share mode (kit.share, README "Share mode"): names that could show a client
// or a private project become neutral placeholders, while states, glyphs,
// counts, timers and context meters stay. Every kit mod masks through these.

/** The rail-order placeholder for the agent at 0-based `index`: "Agent 1". */
export const maskName = (index) => `Agent ${index + 1}`;

/** The placeholder for a space's `order`th appearance (0-based): "space A", then "space B"; past Z, "space 27". */
export const maskSpace = (order) => `space ${order < 26 ? String.fromCharCode(65 + order) : order + 1}`;

/** The placeholder for the machine at 0-based `index` in the spaces list: "machine 1". This computer keeps its own words. */
export const maskMachine = (index) => `machine ${index + 1}`;

/** Each space's place in the placeholders' order: the spaces of the model's agents, by first appearance. */
function spaceOrder(model) {
  const order = new Map();
  for (const a of model?.agents ?? []) if (!order.has(a.space)) order.set(a.space, order.size);
  return order;
}

/** Every space's placeholder by id, for the spaces list: the one its agents' cards say, then the next letters, in list order, for spaces with no agent. */
export function spaceMasks(model, spaces) {
  const order = spaceOrder(model);
  for (const s of spaces ?? []) if (!order.has(s.id)) order.set(s.id, order.size);
  return new Map([...order].map(([id, i]) => [id, maskSpace(i)]));
}

/** A tab with no agent name of its own, by its 0-based place in its space: "Tab 2". */
export const maskTab = (index) => `Tab ${index + 1}`;

/** The pane header's folder text while sharing. */
export const MASK_FOLDER = "folder hidden";

const HIDDEN = "hidden";

/** Where sayToast notes what it posted. */
export const TOASTS_SAID = "kit.toastSaid";

/**
 * Posts one of the kit's own notifications. While sharing its words are masked by whoever made them, so they are
 * noted (the last 8) for kit-toast, which hides the words of any it doesn't find here. `h` is {shared, setShared, notify}.
 */
export function sayToast(n, h) {
  if (h.shared("kit.share") === true) {
    const was = h.shared(TOASTS_SAID);
    h.setShared(TOASTS_SAID, [...(Array.isArray(was) ? was : []), { title: n.title ?? "", body: n.body ?? "" }].slice(-8));
  }
  return h.notify(n);
}

/**
 * The menu a right-click on a tab or a space opens while sharing, in place of Herdr's own, whose Rename and worktree
 * rows open boxes with real names in them. kit-pane draws it (menu.js shareGroups; the heights are its rows').
 * `target` is {id}, and a tab's {id, space}.
 */
export const shareMenu = (kind, target) => ({ mod: "kit-pane", kind: "popup", width: 252, height: kind === "tab" ? 118 : 109, props: { menu: kind, target } });

/**
 * A Run card with its label and command replaced. `real` keeps the original so
 * ▶ Run and Copy still act on the true command, and `id` keeps the dismiss key
 * (runKey) equal to the real card's.
 */
function maskRun(address, r, i) {
  const { state, step, of } = r;
  return { id: runKey(address, r).slice(address.length + 1), label: `Run ${i + 1}`, command: "command hidden", state, step, of, real: r };
}

/** An agent (or a sidebar machine) out of reach: "⊘ can't reach studio since 3:40p". */
export const awayText = (d, name = d.machine) => `⊘ can't reach ${name}${d.when ? ` since ${d.when}` : ""}`;
/** Its tooltip: Herdr's own reason, when it gave one. */
export const awayTip = (d, name = d.machine) => `Herdr can't reach ${name}${d.when ? ` since ${d.when}` : ""}${d.why ? `: ${d.why}` : "."}\nWhat is shown here is from before then.`;

/** The original of a Run card, masked or not. */
export const realRun = (r) => r?.real ?? r;

/**
 * One model row with every free-text field masked. `index` is its place in the
 * rail order (the model's agents order), `space` its space's placeholder.
 * Status, attention, glyph-carrying fields, counts, timers and ctx_left pass through.
 */
export function maskRow(a, index, space) {
  const plan = a.plan_progress;
  const pr = a.pr;
  return {
    ...a,
    name: maskName(index),
    space_name: space,
    hint: a.hint ? HIDDEN : a.hint,
    rawHint: null,
    badge: a.badge ? { tone: a.badge.tone } : null,
    // The state and checks stay; the number, link and title go. `masked` tells the rail to draw "PR" with no link.
    pr: pr ? { state: pr.state, draft: pr.draft, review: pr.review, checks: pr.checks, url: null, masked: true } : pr,
    session: null,
    ask: a.ask ? "question hidden" : a.ask,
    ask_text: a.ask_text ? "question hidden" : a.ask_text,
    said: typeof a.said === "string" && a.said ? "reply hidden" : a.said,
    stopped: a.stopped ? { ...a.stopped, words: a.stopped.words ? "reply hidden" : null } : a.stopped,
    asks: (a.asks ?? []).map((_, i) => `Ask ${i + 1}`),
    menu: a.menu ? { questions: a.menu.questions.map((q, i) => ({ header: "", question: `Question ${i + 1}`, multi: q.multi, options: q.options.map((_o, k) => ({ label: `Option ${k + 1}`, description: "" })) })) } : a.menu,
    perm: a.perm ? { tool: "tool", detail: HIDDEN } : a.perm,
    runs: (a.runs ?? []).map((r, i) => maskRun(a.address, r, i)),
    tool: a.tool ? "tool" : a.tool,
    ...(a.away ? { away: { ...a.away, machine: "its machine", why: null } } : {}),
    plan_progress: plan ? { ...plan, file: "plan", next: plan.next ? "next task" : null } : plan,
  };
}

/**
 * The model with share mode applied, or `model` itself when `share` is off.
 * Claudes are numbered in model order and spaces lettered by first appearance,
 * so the placeholders stay put from one render to the next. A one-Claude tab
 * takes its Claude's placeholder; a split tab keeps null (kit-tabs says "Tab N").
 * Add-on rows for work no Claude is on lose their text and link, and a top row's lines
 * take their agents' placeholders and lose where they work.
 */
const masked = new WeakMap();
export function maskModel(model, share) {
  if (!share || !model) return model;
  if (masked.has(model)) return masked.get(model);
  const order = spaceOrder(model);
  const agents = (model.agents ?? []).map((a, i) => maskRow(a, i, maskSpace(order.get(a.space))));
  const byTab = new Map(agents.map((a) => [String(a.tab), a]));
  const tabs = Object.fromEntries(Object.entries(model.tabs ?? {}).map(([id, t]) => [id, { ...t, name: t.name === null ? null : byTab.get(id)?.name ?? null }]));
  const names = new Map(agents.map((a) => [a.address, a.name]));
  const maskLine = ({ sub: _where, ...l }) => ({ ...l, text: names.get(l.address) ?? "agent" });
  const rows = (model.rows ?? []).map((r, i) => ({ ...r, text: `Item ${i + 1}`, sub: r.sub ? HIDDEN : r.sub, url: null, ...(r.lines ? { lines: r.lines.map(maskLine) } : {}) }));
  const resume = (model.resume ?? []).map((r, i) => ({ ...r, name: `agent ${i + 1}`, space_name: order.has(r.space) ? maskSpace(order.get(r.space)) : HIDDEN }));
  const out = { ...model, agents, tabs, rows, ...(model.resume ? { resume } : {}) };
  masked.set(model, out);
  return out;
}
