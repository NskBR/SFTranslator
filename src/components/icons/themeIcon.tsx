import { useSyncExternalStore, type ComponentType } from "react";
import type { LucideProps } from "lucide-react";
import { lazy, Suspense } from "react";
const SolidIcon = lazy(() => import("./solid"));
import { Retro98Icon } from "./retro98";
const subscribe = (fn: () => void) => {
  window.addEventListener("sf-icon-style", fn);
  return () => window.removeEventListener("sf-icon-style", fn);
};
const names: Record<string, string> = {
  CircleHelp: "Info",
  Library: "Folder",
  Box: "Archive",
  Boxes: "Grid2x2",
  LayoutGrid: "Grid2x2",
  BarChart3: "ChartNoAxesColumnIncreasing",
  Settings2: "Sliders",
  Music2: "Music",
};
export function themeIcon(Normal: ComponentType<LucideProps>, name: string) {
  return function ThemeIcon(props: LucideProps) {
    const mode = useSyncExternalStore(
      subscribe,
      () => document.documentElement.dataset.visualIcons ?? "normal",
    );
    if (mode === "retro98")
      return <Retro98Icon {...props} name={names[name] ?? name} />;
    const solidName = names[name] ?? name;
    if (mode === "solid") {
      const fallback = <Normal {...props} />;
      return (
        <Suspense fallback={fallback}>
          <SolidIcon name={solidName} fallback={fallback} props={props} />
        </Suspense>
      );
    }
    return <Normal {...props} />;
  };
}
