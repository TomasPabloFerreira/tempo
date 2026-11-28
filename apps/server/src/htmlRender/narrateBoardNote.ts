import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import { OrchestrationV2GetShellSnapshotError } from "@t3tools/contracts";

const run = NodeUtil.promisify(NodeChildProcess.execFile);

export const narrateBoardNote = Effect.fn("narrateBoardNote")(function* ({
  text,
  locale,
}: {
  text: string;
  locale: string;
}) {
  const env = yield* HostProcess.Environment;
  const platform = yield* HostProcess.Platform;
  return yield* Effect.tryPromise({
    try: async (signal) => {
      const home = env.TEMPO_KOKORO_HOME ?? NodePath.join(NodeOS.homedir(), ".tempo", "kokoro");
      const python = NodePath.join(
        home,
        "venv",
        platform === "win32" ? "Scripts/python.exe" : "bin/python",
      );
      const { stdout } = await run(python, ["-X", "utf8", "speak.py", text, locale], {
        cwd: home,
        signal,
        timeout: 90_000,
        maxBuffer: 12_000_000,
        encoding: "buffer",
      });
      if (stdout.toString("ascii", 0, 4) !== "RIFF") throw new Error("Missing audio");
      return stdout.toString("base64");
    },
    catch: () =>
      new OrchestrationV2GetShellSnapshotError({ message: "Kokoro narration unavailable." }),
  });
});
