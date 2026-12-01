import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, Ellipsis, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { contrastRatio, formatAuthored, toOklab, type Color } from "../../src/engine/color-math.js";
import type { SnapshotConstant } from "../../src/engine/snapshot.js";
import { Hint } from "../Hint.js";
import { paintCss } from "../paint.js";
import { Popup, type PopupPanel } from "../Popup.js";
import { colorOf, ValueEditor, type Choice } from "./ValueEditor.js";

/** What a color is measured on, and what to call it: "dark background". */
export type ContrastGround = { name: string; color: Color };

const SHOWN_SAVED = "dtg.editor.contrast";
const GROUND_SAVED = "dtg.editor.contrast.ground";

/** WCAG 2's minimum ratios for text. Large is 24px and up, or 18.66px and up in bold. */
const CHECKS = [
  { name: "AA", least: 4.5 },
  { name: "AA large", least: 3 },
  { name: "AAA", least: 7 },
  { name: "AAA large", least: 4.5 },
];

export function useContrastShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => localStorage.getItem(SHOWN_SAVED) === "true");
  return [
    shown,
    (next) => {
      localStorage.setItem(SHOWN_SAVED, String(next));
      setShown(next);
    },
  ];
}

export function EditorMenu({ contrastShown, onContrastShown }: { contrastShown: boolean; onContrastShown: (shown: boolean) => void }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="editor-close editor-more" aria-label="More" title="More">
          <Ellipsis size={16} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="editor-menu" align="end" sideOffset={4}>
          <DropdownMenu.CheckboxItem className="editor-menu-item" checked={contrastShown} onCheckedChange={onContrastShown}>
            <span className="editor-menu-check">
              <DropdownMenu.ItemIndicator>
                <Check size={14} aria-hidden />
              </DropdownMenu.ItemIndicator>
            </span>
            Contrast
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * One value's contrast on a ground. The ground is the backdrop until another is
 * chosen, in the same editor any color is chosen in; the choice is this browser's,
 * kept as written, so a role chosen as the ground is that role in whichever mode is open.
 */
export function ContrastSection({
  color,
  backdrop,
  constants,
  roles,
}: {
  /** Null where the value is a gradient, which has no one contrast. */
  color: Color | null;
  backdrop: ContrastGround;
  constants: SnapshotConstant[];
  /** The roles a ground can be, as each is in the mode being edited. */
  roles: Choice[];
}) {
  const [saved, setSaved] = useState(() => localStorage.getItem(GROUND_SAVED));
  const [tried, setTried] = useState<string | null>(null);
  const written = tried ?? saved;
  const chosen = written == null ? null : colorOf(written, constants, roles);
  const ground = written != null && chosen ? { name: written, color: chosen } : backdrop;
  const ratio = color ? contrastRatio(color, ground.color) : null;
  const keep = (next: string | null) => {
    if (next == null) localStorage.removeItem(GROUND_SAVED);
    else localStorage.setItem(GROUND_SAVED, next);
    setSaved(next);
    setTried(null);
  };
  return (
    <div className="editor-contrast">
      <div className="editor-contrast-row">
        <span className="editor-contrast-label">Contrast on</span>
        <Popup
          title="Choose what to measure against"
          className="chip chip-small chip-editable editor-contrast-ground"
          label={
            <>
              <span className="swatch">
                <span className="swatch-color" style={{ background: paintCss(ground.color) }} />
              </span>
              <span className="editor-contrast-name">{ground.name}</span>
            </>
          }
          focus="panel"
        >
          {(panel) => (
            <GroundEditor
              opened={ground === backdrop ? formatAuthored(toOklab(backdrop.color), backdrop.color.alpha) : ground.name}
              color={ground.color}
              constants={constants}
              roles={roles}
              panel={panel}
              onPreview={setTried}
              onCommit={keep}
            />
          )}
        </Popup>
        {ground !== backdrop && (
          <Hint text={`Back to ${backdrop.name}`}>
            <button type="button" className="editor-contrast-reset" aria-label={`Back to ${backdrop.name}`} onClick={() => keep(null)}>
              <RotateCcw size={14} aria-hidden />
            </button>
          </Hint>
        )}
      </div>
      {color && ratio != null ? (
        <div className="editor-contrast-result">
          <span className="editor-contrast-sample" style={{ background: paintCss(ground.color), color: paintCss(color) }} aria-hidden>
            <span>Aa</span>
            <span className="editor-contrast-large">Aa</span>
          </span>
          <code>{ratio.toFixed(2)}</code>
          <div className="editor-contrast-checks">
            {CHECKS.map((check) => {
              const passes = ratio >= check.least;
              return (
                <Hint key={check.name} text={`${check.name} text needs ${check.least}`}>
                  <span className={passes ? "editor-contrast-check editor-contrast-pass" : "editor-contrast-check"} aria-label={`${check.name}: ${passes ? "passes" : "fails"}`}>
                    <span className="editor-contrast-mark">{passes ? <Check size={10} strokeWidth={3} aria-hidden /> : <X size={10} strokeWidth={3} aria-hidden />}</span>
                    {check.name}
                  </span>
                </Hint>
              );
            })}
          </div>
        </div>
      ) : (
        <span className="muted">A gradient has no one contrast.</span>
      )}
    </div>
  );
}

function GroundEditor({
  opened: value,
  color,
  constants,
  roles,
  panel,
  onPreview,
  onCommit,
}: {
  opened: string;
  color: Color;
  constants: SnapshotConstant[];
  roles: Choice[];
  panel: PopupPanel;
  onPreview: (value: string | null) => void;
  onCommit: (value: string) => void;
}) {
  // The ground follows what is tried, so what the editor opened on is taken once.
  const [opened] = useState(value);
  return (
    <ValueEditor
      value={opened}
      drawn={{ kind: "color", color }}
      sources={roles.length > 0 ? ["picker", "palette", "roles"] : ["picker", "palette"]}
      constants={constants}
      roles={roles}
      panel={panel}
      onPreview={onPreview}
      onCommit={onCommit}
    />
  );
}
