import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readmeRunArgs, shellBlocks } from "../herdr/mods/kit-readme/shell-blocks.js";

test("README Run links map to complete shell fences and preserve surrounding Markdown", () => {
  const source = [
    "[Guide][guide]", "", "````text", "```sh", "example", "```", "````",
    "  ~~~bash", "  cat <<'EOF'", "  hello", "  EOF", "  ~~~",
    "```sh", "  ", "```", "",
    "[guide]: https://example.com", "```zsh", "unclosed",
  ].join("\r\n");
  const { markdown, commands } = shellBlocks(source, "https://kit-readme.invalid/test/");
  const link = "\n\n[▶ Run](https://kit-readme.invalid/test/0)\n";
  assert.deepEqual([...commands.values()], [{ shell: "/bin/bash", command: "cat <<'EOF'\nhello\nEOF" }]);
  assert.equal(markdown.replace(link, ""), source.replaceAll("\r\n", "\n"));
});

test("README runner starts in the README folder and reports a failing command", () => {
  const { argv, folder, space } = readmeRunArgs("/tmp/README.md", "project", {
    shell: "/bin/sh", command: 'printf "%s\\n" "$PWD"\nfalse\nprintf "should not run"',
  });
  assert.equal(folder, "/tmp");
  assert.equal(space, "project");
  const result = spawnSync(argv[0], argv.slice(1), { cwd: folder, input: "\n", encoding: "utf8" });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /\/tmp\n/);
  assert.match(result.stdout, /Exit 1/);
  assert.doesNotMatch(result.stdout, /should not run/);
});
