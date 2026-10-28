import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Confidence } from "@/lib/songmatch/types";
import { cn } from "@/lib/utils";

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  verified: "Verified",
  estimated: "Estimated",
  metadata: "Based on available metadata",
};

export const CONFIDENCE_HELP: Record<Confidence, string> = {
  verified: "Confirmed by a connected, reliable data source.",
  estimated: "Approximated from descriptions. Not measured, so it may be wrong.",
  metadata: "Taken from tags, genre labels, or descriptions attached to the track. No audio was analysed.",
};

export function ConfidenceBadge({ level, basis, className }: { level: Confidence; basis?: string; className?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
          level === "verified" ? "border-primary/50 text-primary" : "border-border text-muted-foreground hover:text-foreground",
          className,
        )}
        aria-label={`${CONFIDENCE_LABELS[level]}: what does this mean?`}
      >
        {CONFIDENCE_LABELS[level]} <Info className="h-3 w-3" />
      </PopoverTrigger>
      <PopoverContent className="w-72 border-border bg-popover text-xs">
        <p className="font-semibold">{CONFIDENCE_LABELS[level]}</p>
        <p className="mt-1 text-muted-foreground">{CONFIDENCE_HELP[level]}</p>
        {basis && <p className="mt-2">{basis}</p>}
      </PopoverContent>
    </Popover>
  );
}

export function ConfidenceLegend() {
  return (
    <dl className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
      {(["verified", "estimated", "metadata"] as Confidence[]).map((c) => (
        <div key={c}>
          <dt className="font-semibold text-foreground">{CONFIDENCE_LABELS[c]}</dt>
          <dd>{CONFIDENCE_HELP[c]}{c === "verified" && " Not used in this demo."}</dd>
        </div>
      ))}
    </dl>
  );
}
