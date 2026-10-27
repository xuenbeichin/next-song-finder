import { Link } from "@tanstack/react-router";
import { AudioWaveform, Bookmark, Compass, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@/lib/songmatch/brand";
import { useSaved } from "@/lib/songmatch/store";

const linkCls =
  "inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";
const activeCls = "bg-secondary text-foreground";

export function SiteNav() {
  const [saved] = useSaved();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
      <nav className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3 sm:px-6" aria-label="Main">
        <Link to="/" className="mr-auto flex items-center gap-2 rounded-full">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground">
            <AudioWaveform className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight">{BRAND.name}</span>
        </Link>
        <Link to="/" className={linkCls} activeProps={{ className: activeCls }} activeOptions={{ exact: true }}>
          <Compass className="h-4 w-4" /> <span className="hidden sm:inline">Discover</span>
        </Link>
        <Link to="/saved" className={linkCls} activeProps={{ className: activeCls }}>
          <Bookmark className="h-4 w-4" /> <span className="hidden sm:inline">Saved</span>
          {saved.length > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">{saved.length}</span>
          )}
        </Link>
        <button
          type="button"
          aria-label="Profile and settings"
          onClick={() => toast("Accounts are coming soon", { description: "Your saves and filters are kept on this device." })}
          className="grid h-9 w-9 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground"
        >
          <Settings2 className="h-4 w-4" />
        </button>
      </nav>
    </header>
  );
}
