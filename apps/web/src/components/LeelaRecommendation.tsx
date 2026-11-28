import type { EnvironmentId } from "@t3tools/contracts";
import { T } from "gt-react";
import { useServerConfigs } from "../state/entities";
import { Button } from "./ui/button";

export function LeelaRecommendation({ environmentId }: { environmentId: EnvironmentId | null }) {
  const configs = useServerConfigs();
  if (!environmentId || configs.get(environmentId)?.leelaInstalled !== false) return null;
  return (
    <aside className="flex flex-wrap items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
      <T>Install Leela Chess Zero on this environment to analyze positions in chat.</T>
      <Button
        size="sm"
        variant="outline"
        render={
          <a href="https://lczero.org/play/download/" target="_blank" rel="noopener noreferrer" />
        }
      >
        <T>Install Leela</T>
      </Button>
    </aside>
  );
}
