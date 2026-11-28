import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useLocale } from "gt-react";
import { Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";
import { narrateBoardNote } from "../../state/orchestration";
import { useAtomCommand } from "../../state/use-atom-command";
import { useStableCallback } from "../../hooks/useStableCallback";
import { Button } from "../ui/button";

export function BoardNoteAudio({
  text,
  ply,
  environmentId,
}: {
  text: string;
  ply: number;
  environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const locale = useLocale();
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "blocked">("loading");
  const cache = useRef(new Map<string, Blob>());
  const request = useStableCallback(useAtomCommand(narrateBoardNote, { reportFailure: false }));
  const mountPlayer = useStableCallback((audio: HTMLAudioElement | null) => {
    if (!enabled || !text || !audio) return;
    async function synthesize(signal: AbortSignal) {
      const key = JSON.stringify([environmentId, locale, text]);
      const cached = cache.current.get(key);
      if (cached) return cached;
      const result = await request({ environmentId, input: { text, locale } }, { signal });
      if (result._tag !== "Success") throw new Error("Narration unavailable");
      const bytes = Uint8Array.from(atob(result.value), (char) => char.charCodeAt(0));
      const clip = new Blob([bytes], { type: "audio/wav" });
      if (!signal.aborted) {
        const oldest = cache.current.keys().next();
        if (cache.current.size >= 8 && !oldest.done) cache.current.delete(oldest.value);
        cache.current.set(key, clip);
      }
      return clip;
    }
    const controller = new AbortController();
    let url: string | undefined;
    setStatus("loading");
    void synthesize(controller.signal)
      .then(async (clip) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(clip);
        audio.src = url;
        await audio.play();
        if (!controller.signal.aborted) setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setStatus(
            error instanceof DOMException && error.name === "NotAllowedError"
              ? "blocked"
              : "failed",
          );
      });
    return () => {
      controller.abort();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (url) URL.revokeObjectURL(url);
    };
  });
  return (
    <div className="flex items-center gap-2">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-pressed={enabled}
        aria-label={gt("Narrate review notes")}
        title={gt("Narrate review notes")}
        onClick={() => setEnabled((value) => !value)}
      >
        {enabled ? <Volume2 /> : <VolumeX />}
      </Button>
      <audio
        key={JSON.stringify([environmentId, enabled, locale, ply, text])}
        ref={mountPlayer}
        controls={enabled && status === "blocked"}
        className="max-w-full"
      />
      {enabled && text && status === "loading" && (
        <span role="status" className="text-xs text-muted-foreground">
          {gt("Preparing audio…")}
        </span>
      )}
      {enabled && text && status === "failed" && (
        <span role="status" className="text-xs text-muted-foreground">
          {gt("Narration unavailable. Check the local Kokoro installation.")}
        </span>
      )}
    </div>
  );
}
