import * as Tooltip from "@radix-ui/react-tooltip";
import { useRef, useState, type ReactElement, type ReactNode } from "react";
import {
  channelsIn,
  formatColor,
  isOpaque,
  needsMapping,
  NO_HUE_BELOW_CHROMA,
  oklabToOklch,
  roundChannel,
  rgbToHex,
  toOklab,
  type Color,
} from "../src/engine/color-math.js";
import { gradientCss, stopPositions } from "../src/engine/emit.js";
import type { ResolvedGradientRef } from "../src/engine/resolve.js";
import { useColorName } from "./names.js";
import { isGradient, paintCss, paintIsOpaque, type Paint } from "./paint.js";

const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));

type Reach = "srgb" | "p3" | "beyond";

function reachOf(color: Color): Reach {
  if (!needsMapping(color, "srgb")) return "srgb";
  return needsMapping(color, "display-p3") ? "beyond" : "p3";
}

/** The gamut a color is in, as a tag under its swatch, and what that means for the values beside it. */
const GAMUT_TAG: Record<Reach, { label: string; meaning: string }> = {
  srgb: { label: "sRGB", meaning: "Inside sRGB. Every value shown is exact." },
  p3: { label: "P3", meaning: "Inside Display P3, outside sRGB. Hex, rgb and hsl are the nearest sRGB color." },
  beyond: { label: "Beyond P3", meaning: "Outside Display P3. Only oklch is exact; the rest are the nearest color." },
};

const INSIDE_INSET = 128;

/** Hovering the child shows the color large, with its OKLCH value and which displays can show it; a gradient large, with its stops. */
export function ColorTip({
  color,
  reference,
  suppressed = false,
  side = "top",
  inside = false,
  children,
}: {
  color: Paint;
  /** Shown under the color's name: the ref it comes from, where it has one. */
  reference?: ReactNode;
  /** Keeps the tooltip shut while something else, like the picker, is open on the same element. */
  suppressed?: boolean;
  /** Where it opens; it flips to the opposite side when that runs off the screen. */
  side?: "top" | "right";
  /** Opens over the top of the child, for one large enough to hold it. */
  inside?: boolean;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [triggerHeight, setTriggerHeight] = useState(0);
  return (
    // Its own provider, so a neighboring swatch's open tooltip never skips this one's delay.
    <Tooltip.Provider delayDuration={400} skipDelayDuration={0}>
      <Tooltip.Root
        open={open && !suppressed}
        onOpenChange={(next) => {
          if (next && inside) setTriggerHeight(trigger.current?.offsetHeight ?? 0);
          setOpen(next);
        }}
      >
        <Tooltip.Trigger asChild ref={trigger}>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            className="tip"
            side={inside ? "bottom" : side}
            sideOffset={inside ? INSIDE_INSET - triggerHeight : 6}
            collisionPadding={8}
          >
            <ColorFacts color={color} reference={reference} />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

/** The sRGB color nearest to it, as hex, rgb() and hsl(). */
function srgbFormsOf(color: Color): { hex: string; rgb: string; hsl: string } {
  const [r, g, b] = channelsIn(color, "srgb").map((channel) => Math.max(0, Math.min(255, roundChannel(channel))));
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const lightness = (max + min) / 2;
  const spread = max - min;
  const saturation = spread === 0 ? 0 : spread / (1 - Math.abs(2 * lightness - 1));
  const sixth =
    spread === 0
      ? 0
      : max === r / 255
        ? ((g - b) / 255 / spread + 6) % 6
        : max === g / 255
          ? (b - r) / 255 / spread + 2
          : (r - g) / 255 / spread + 4;
  const hsl = `${Math.round(sixth * 60) % 360}, ${Math.round(saturation * 100)}%, ${Math.round(lightness * 100)}%`;
  const alpha = trim(color.alpha, 3);
  if (isOpaque(color)) {
    return { hex: rgbToHex([r, g, b]), rgb: `rgb(${r}, ${g}, ${b})`, hsl: `hsl(${hsl})` };
  }
  return {
    hex: rgbToHex([r, g, b]) + Math.round(color.alpha * 255).toString(16).padStart(2, "0"),
    rgb: `rgba(${r}, ${g}, ${b}, ${alpha})`,
    hsl: `hsla(${hsl}, ${alpha})`,
  };
}

/** What is known of a swatch, laid out the same for a color and for a gradient: it large, then where it comes from and what it is made of. */
export function ColorFacts({ color, reference }: { color: Paint; reference?: ReactNode }) {
  return isGradient(color) ? <GradientFacts gradient={color} reference={reference} /> : <SolidFacts color={color} reference={reference} />;
}

/** The gradient large, with where it comes from, the CSS it draws as, and each stop with its place along the line. */
function GradientFacts({ gradient, reference }: { gradient: ResolvedGradientRef; reference?: ReactNode }) {
  const places = stopPositions(gradient.stops);
  return (
    <div className="color-facts">
      {reference && <div className="color-facts-head">{reference}</div>}
      <div className="color-facts-body">
        <div className={paintIsOpaque(gradient) ? "tip-swatch" : "tip-swatch tip-swatch-translucent"}>
          <span style={{ background: paintCss(gradient) }} />
        </div>
        <div className="tip-facts">
          {gradient.stops.map((stop, index) => (
            <span key={index} className="tip-stop">
              <span className={isOpaque(stop.color.color) ? "swatch" : "swatch swatch-alpha"}>
                <span className="swatch-color" style={{ background: paintCss(stop.color.color) }} />
              </span>
              <code>{stop.color.ref}</code>
              <span className="muted">{trim(places[index], 1)}%</span>
            </span>
          ))}
          <Copyable value={gradientCss(gradient, gradient.stops.map((stop) => formatColor(stop.color.color, "srgb")))} />
        </div>
      </div>
    </div>
  );
}

/** The color large, with its name, where it comes from, its values, and which displays can show it. */
function SolidFacts({ color, reference }: { color: Color; reference?: ReactNode }) {
  const [L, C, H] = oklabToOklch(toOklab(color));
  // A gray has no hue; atan2 of two rounding errors is not worth printing.
  const hue = C < NO_HUE_BELOW_CHROMA ? 0 : H;
  const alpha = isOpaque(color) ? "" : ` / ${trim(color.alpha, 3)}`;
  const srgb = srgbFormsOf(color);
  const reach = reachOf(color);
  const name = useColorName(color);
  const gamut = GAMUT_TAG[reach];
  const nearestSrgb = reach === "srgb" ? undefined : "Nearest sRGB color";
  const p3 = formatColor(color, "display-p3");

  return (
    <div className="color-facts">
      {(name || reference) && (
        <div className="color-facts-head">
          {name && <span className="tip-name">{name}</span>}
          {reference}
        </div>
      )}
      <div className="color-facts-body">
        <div className={isOpaque(color) ? "tip-swatch" : "tip-swatch tip-swatch-translucent"}>
          <span style={{ background: paintCss(color) }} />
          <div className="tag gamut" title={gamut.meaning}>
            {gamut.label}
          </div>
        </div>
        <div className="tip-facts">
          <Copyable value={srgb.hex} nearest={nearestSrgb} />
          <Copyable value={srgb.rgb} nearest={nearestSrgb} />
          <Copyable value={srgb.hsl} nearest={nearestSrgb} />
          <Copyable value={`oklch(${trim(L, 3)} ${trim(C, 3)} ${trim(hue, 1)}${alpha})`} />
          <Copyable value={p3} shown={p3.replace("color(display-p3 ", "p3(")} nearest={reach === "beyond" ? "Nearest Display P3 color" : undefined} />
          {!isOpaque(color) && <span className="tip-status">{trim(color.alpha * 100, 1)}% opacity</span>}
        </div>
      </div>
    </div>
  );
}

/** One value, with a button that copies it; the button says so for a moment after. */
function Copyable({
  value,
  shown = value,
  nearest,
}: {
  /** What is copied. */
  value: string;
  /** What is read, where the value has a shorter way to be written that is not CSS. */
  shown?: string;
  /** Said on hover of the mark that the value only approximates the color. */
  nearest?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <span className="copyable">
      {nearest && (
        <span className="approximate" title={nearest} aria-label={nearest}>
          ≈
        </span>
      )}
      <code title={value}>{shown}</code>
      <button type="button" className="copy" aria-label={`Copy ${value}`} onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
