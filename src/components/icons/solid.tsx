import { useState, type ReactElement, type ComponentType } from "react";
import type { LucideProps } from "lucide-react";
import {
  Settings,
  Download,
  Archive,
  FileText,
  Folder,
  FolderOpen,
  Palette,
  Languages,
  Search,
  RefreshCw,
  Play,
  Pause,
  Info,
  Grid2x2,
  Terminal,
  Activity,
  Plus,
  Trash2,
  Check,
  ExternalLink,
} from "kineticons";
const Kineticons = {
  Settings,
  Download,
  Archive,
  FileText,
  Folder,
  FolderOpen,
  Palette,
  Languages,
  Search,
  RefreshCw,
  Play,
  Pause,
  Info,
  Grid2x2,
  Terminal,
  Activity,
  Plus,
  Trash2,
  Check,
  ExternalLink,
};

type Solid = ComponentType<{
  size: number;
  variant: string;
  css: boolean;
  active: boolean;
  trigger: string;
}>;
export default function SolidIcon({
  name,
  props,
  fallback,
}: {
  name: string;
  props: LucideProps;
  fallback: ReactElement;
}) {
  const [active, setActive] = useState(false);
  const Icon = (Kineticons as unknown as Record<string, Solid>)[name];
  if (!Icon) return fallback;
  return (
    <span
      className="sf-animated-icon sf-solid-icon"
      style={props.style}
      aria-label={props["aria-label"]}
      aria-hidden={props["aria-label"] ? undefined : true}
      onMouseEnter={() =>
        setActive(
          document.documentElement.dataset.animatedIcons !== "off" &&
            !matchMedia("(prefers-reduced-motion: reduce)").matches,
        )
      }
      onMouseLeave={() => setActive(false)}
    >
      <Icon
        size={typeof props.size === "number" ? props.size : 24}
        variant="filled"
        trigger="manual"
        active={active}
        css={true}
      />
    </span>
  );
}
