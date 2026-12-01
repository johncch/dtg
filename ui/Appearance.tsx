import { Moon, Sun } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { parseColor, toOklab, type Color } from "../src/engine/color-math.js";
import type { SnapshotBackground } from "../src/engine/snapshot.js";
import { paintCss } from "./paint.js";
import { Popup } from "./Popup.js";

const ACTIVE = "colors.activeBackground";
const EMBEDDED = window.parent !== window;
/** OKLab lightness under which the page's own text and borders switch to their light-on-dark set. */
const DARK_BELOW = 0.6;

const PageBackground = createContext<Color>(parseColor("#ffffff", "background"));

export const PageBackgroundProvider = PageBackground.Provider;

/** The background the app is drawn on now. */
export function usePageBackground(): Color {
  return useContext(PageBackground);
}

/**
 * Which background the app is drawn on: one per distinct mode background, and
 * the choice is this browser's, remembered by the first mode seen on it. Inside an
 * iframe, the host page can override it with `{ type: "dtg:background",
 * color }` (hex or `oklch()`); `color: null` hands the choice back. The host
 * can set the tint behind the selected page in the sidebar the same way, with
 * `{ type: "dtg:tint", color }`.
 */
export function useAppearance(backgrounds: SnapshotBackground[]): { color: Color; choose: (mode: string) => void } {
  const [activeName, setActiveName] = useState(() => localStorage.getItem(ACTIVE));
  const [hostColor, setHostColor] = useState<Color | null>(null);
  const [hostTint, setHostTint] = useState<Color | null>(null);
  const active = backgrounds.find((background) => background.modes.includes(activeName ?? "")) ?? backgrounds[0];
  const color = hostColor ?? active.color;
  const css = paintCss(color);
  const dark = toOklab(color)[0] < DARK_BELOW;

  useEffect(() => {
    document.body.style.background = css;
    document.body.style.setProperty("--page-bg", css);
    document.body.style.setProperty("--surface-canvas", css);
    document.body.classList.toggle("on-dark", dark);
    document.documentElement.classList.toggle("dark", dark);
  }, [css, dark]);

  const tintCss = hostTint && paintCss(hostTint);
  useEffect(() => {
    if (tintCss) document.body.style.setProperty("--state-selected-tint", tintCss);
    else document.body.style.removeProperty("--state-selected-tint");
  }, [tintCss]);

  useEffect(() => {
    if (!EMBEDDED) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; color?: unknown } | null;
      if (event.source !== parent || (data?.type !== "dtg:background" && data?.type !== "dtg:tint")) return;
      const set = data.type === "dtg:background" ? setHostColor : setHostTint;
      if (data.color == null) {
        set(null);
        return;
      }
      try {
        set(parseColor(data.color, data.type));
      } catch (error) {
        console.warn((error as Error).message);
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

  return {
    color,
    choose: (mode) => {
      localStorage.setItem(ACTIVE, mode);
      setActiveName(mode);
      setHostColor(null);
    },
  };
}

export function Appearance({ backgrounds, color, onChoose }: { backgrounds: SnapshotBackground[]; color: Color; onChoose: (mode: string) => void }) {
  const css = paintCss(color);
  const dark = toOklab(color)[0] < DARK_BELOW;
  return (
    <Popup title="Appearance" className="nav-add" label={<>{dark ? <Moon size={16} aria-hidden /> : <Sun size={16} aria-hidden />}<span className="sr-only">Appearance</span></>} focus="panel">
      {(panel) => (
        <div className="ref-editor">
          <div className="editor-head" {...panel.handle}>
            <span className="ref-editor-heading">Appearance</span>
            {panel.close}
          </div>
          <div className="editor-palette-colors">
            {backgrounds.map((background) => {
              const chosen = paintCss(background.color) === css;
              return (
                <button
                  key={background.modes[0]}
                  type="button"
                  className={chosen ? "editor-palette-color editor-palette-chosen" : "editor-palette-color"}
                  aria-pressed={chosen}
                  onClick={() => onChoose(background.modes[0])}
                >
                  <span className="swatch editor-before">
                    <span className="swatch-color" style={{ background: paintCss(background.color) }} />
                  </span>
                  {background.modes.join(", ")}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Popup>
  );
}
