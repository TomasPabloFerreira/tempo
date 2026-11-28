import type { EnvironmentId } from "@t3tools/contracts";
import { BoardNoteAudio } from "./BoardNoteAudio";
import { createContext } from "react";
import { useGT } from "gt-react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "../ui/button";
import * as Schema from "effect/Schema";

export const BoardReplayOutlet = createContext<HTMLDivElement | null>(null);
const Part = Schema.Union([
  Schema.String,
  Schema.Struct({
    label: Schema.String,
    target: Schema.String,
    offset: Schema.Int,
    color: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/i))),
  }),
]);
const ReplayStep = Schema.Struct({
  move: Schema.String,
  ply: Schema.Int,
  total: Schema.Int,
  summary: Schema.Array(Part),
  details: Schema.Array(Part),
  canGoBack: Schema.Boolean,
});
export const isReplayStep = Schema.is(ReplayStep);
export type ReplayStep = typeof ReplayStep.Type;
export type ReplayCommand = "back" | "next" | "exit" | "reference";

export function BoardReplayPanel({
  environmentId,
  step,
  title,
  send,
}: {
  environmentId: EnvironmentId;
  step: ReplayStep;
  title: string;
  send: (action: ReplayCommand, target?: string | null) => void;
}) {
  const gt = useGT();
  const finished = step.ply === step.total;
  const text = (parts: ReplayStep["summary"]) =>
    parts.map((part) =>
      typeof part === "string" ? (
        part
      ) : (
        <button
          key={part.offset}
          type="button"
          className="cursor-pointer rounded-sm font-semibold underline decoration-dotted underline-offset-4 hover:bg-accent focus-visible:bg-accent"
          style={
            part.color
              ? { backgroundColor: part.color + "44", textDecorationColor: part.color }
              : undefined
          }
          onPointerEnter={() => send("reference", part.target)}
          onPointerLeave={() => send("reference", null)}
          onFocus={() => send("reference", part.target)}
          onBlur={() => send("reference", null)}
          onClick={() => send("reference", part.target)}
        >
          {part.label}
        </button>
      ),
    );
  return (
    <section
      aria-label={gt("Game review")}
      className="mx-auto flex h-full min-h-0 w-full max-w-xl flex-col gap-6 p-4 sm:p-6"
      onKeyDown={(event) => {
        if (event.key === "Escape") send("exit");
      }}
    >
      <header className="flex items-center justify-between gap-2 border-b pb-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{gt("Game review")}</h2>
          <p className="truncate text-sm text-muted-foreground">{title}</p>
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={gt("Back to chat")}
          title={gt("Back to chat")}
          onClick={() => send("exit")}
        >
          <X />
        </Button>
      </header>
      <BoardNoteAudio
        environmentId={environmentId}
        ply={step.ply}
        text={step.summary
          .map((part) => (typeof part === "string" ? part : part.label))
          .join("")
          .trim()}
      />
      <div className="min-h-0 flex-1 overflow-auto" key={step.ply}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-2xl font-semibold">{step.move}</h3>
          <span className="text-xs tabular-nums text-muted-foreground">
            {step.ply} / {step.total}
          </span>
        </div>
        {step.summary.length > 0 && (
          <p className="mt-3 whitespace-pre-wrap leading-relaxed" aria-live="polite">
            {text(step.summary)}
          </p>
        )}
        {step.details.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground">{gt("Full note")}</summary>
            <p className="mt-2 whitespace-pre-wrap">{text(step.details)}</p>
          </details>
        )}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" disabled={!step.canGoBack} onClick={() => send("back")}>
          <ArrowLeft />
          {gt("Previous")}
        </Button>
        <Button className="flex-1" onClick={() => send("next")}>
          {finished ? gt("Done") : gt("Next")}
          <ArrowRight />
        </Button>
      </div>
    </section>
  );
}
