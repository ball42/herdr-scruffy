const SHELLS = new Map([
  ["sh", "/bin/sh"],
  ["bash", "/bin/bash"],
  ["zsh", "/bin/zsh"],
  ["shell", "/bin/zsh"],
]);

// Keep the README in one TextView so Markdown references and selection still work.
export function shellBlocks(source, linkPrefix) {
  const lines = source.split(/\r?\n/);
  const commands = new Map();
  const markdown = [];
  let fence = null;

  for (const line of lines) {
    markdown.push(line);
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (!fence) {
      if (!marker || (marker[1][0] === "`" && marker[2].includes("`"))) continue;
      fence = {
        marker: marker[1],
        shell: SHELLS.get(marker[2].trim().toLowerCase()),
        indent: line.length - line.trimStart().length,
        start: markdown.length,
      };
      continue;
    }
    if (!marker || !marker[1].startsWith(fence.marker) || marker[2].trim()) continue;

    if (fence.shell) {
      const command = markdown.slice(fence.start, -1)
        .map((line) => line.slice(Math.min(fence.indent, line.match(/^ */)[0].length)))
        .join("\n");
      if (command.trim()) {
        const url = linkPrefix + commands.size;
        commands.set(url, { shell: fence.shell, command });
        markdown.push("", `[▶ Run](${url})`, "");
      }
    }
    fence = null;
  }
  return { markdown: markdown.join("\n"), commands };
}

export function readmeRunArgs(file, space, { shell, command }) {
  const folder = file.slice(0, file.lastIndexOf("/")) || "/";
  const wrapper = [
    'if "$1" -ec "$2"; then kit_exit=0; else kit_exit=$?; fi',
    'printf "\\nExit %s. Press Enter to close. " "$kit_exit"',
    'IFS= read -r ignored || true',
    'exit "$kit_exit"',
  ].join("\n");
  return { space, folder, name: "README Run", argv: ["/bin/zsh", "-lc", wrapper, "README Run", shell, command] };
}
