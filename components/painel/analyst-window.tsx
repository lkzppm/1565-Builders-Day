"use client";

import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import {
  AnimatePresence,
  animate,
  motion,
  type PanInfo,
  useDragControls,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { buttonClass } from "@/components/ui/button";
import { BotIcon } from "@/components/ui/icons";
import type { MapHighlight } from "@/lib/agent/events";
import { type Agent, AgentPanel, agentState } from "./agent-panel";
import {
  type AnalystPlace,
  bottomClearance,
  CORNER_NAMES,
  CORNERS,
  type Corner,
  cornerAfterKey,
  type Insets,
  nearestCorner,
  project,
  restBoxes,
  sideOf,
} from "./analyst-place";

// What the map draws near the bottom edge, which a resting window keeps clear of: the dock
// (components/map/traffic-map.tsx) and MapLibre's zoom and attribution controls.
const OBSTACLES = ".map-dock, .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left";

const ORIGIN: Record<Corner, string> = {
  "top-left": "0% 0%",
  "top-right": "100% 0%",
  "bottom-left": "0% 100%",
  "bottom-right": "100% 100%",
};

type Limits = { left: number; right: number; top: number; bottom: number };

// The window keeps 1rem from the viewport's sides and stays under the 4rem header.
function edges() {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return { top: 5 * rem, side: rem };
}
type Release = { left: number; top: number; vx: number; vy: number; bounce: number };

/**
 * The analyst as a floating window over the map, from 60rem up. It rests in a corner, folds into
 * a pill that keeps the agent's state in view, and moves like picture in picture: dragged by its
 * header 1:1, thrown toward a corner by the release velocity, settled by a spring that starts at
 * that velocity. A menu moves it without dragging.
 */
export function AnalystWindow({
  agent,
  onHighlights,
  place,
  setPlace,
  demo,
}: {
  agent: Agent;
  onHighlights: (highlights: MapHighlight[]) => void;
  place: AnalystPlace;
  setPlace: (next: AnalystPlace) => void;
  demo: boolean;
}) {
  const reduce = useReducedMotion() ?? false;
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const controls = useDragControls();
  const float = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const release = useRef<Release | null>(null);
  const dragged = useRef(false);
  const focusNext = useRef<"pill" | "composer" | null>(null);
  const [limits, setLimits] = useState<Limits>({ left: 0, right: 0, top: 0, bottom: 0 });
  const [clearance, setClearance] = useState({ left: 16, right: 16 });
  const [dragging, setDragging] = useState(false);
  const { corner, collapsed } = place;
  const state = agentState(agent);

  const insets = (): Insets => {
    const { top, side } = edges();
    return { top, side, bottom: clearance };
  };

  // Measures the room the window has: drag limits around its resting box, and how high a bottom
  // corner has to sit on each side to stay clear of the map's controls.
  const measure = useCallback(() => {
    const element = float.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const { top, side } = edges();
    const rest = { left: box.left - x.get(), top: box.top - y.get() };
    setLimits({
      left: side - rest.left,
      right: viewport.width - side - (rest.left + box.width),
      top: top - rest.top,
      bottom: viewport.height - side - (rest.top + box.height),
    });
    const obstacles = [...document.querySelectorAll(OBSTACLES)]
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.top > viewport.height / 2);
    const next = {
      left: bottomClearance("left", box.width, viewport, { side }, obstacles),
      right: bottomClearance("right", box.width, viewport, { side }, obstacles),
    };
    setClearance((current) =>
      current.left === next.left && current.right === next.right ? current : next,
    );
  }, [x, y]);

  useEffect(() => {
    const element = float.current;
    if (!element) return;
    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(element);
    window.addEventListener("resize", measure);
    // The map adds its controls after it loads; measure again once they exist.
    const late = window.setTimeout(measure, 1500);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.clearTimeout(late);
    };
  }, [measure]);

  // After the corner changes, the window sits at its new resting box with the old offset still
  // applied. Re-express where it is on screen as an offset from the new box, then let a spring
  // take that offset to zero: the motion starts where the window is, never where it was going.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the corner is the trigger.
  useLayoutEffect(() => {
    const element = float.current;
    const from = release.current;
    release.current = null;
    if (!element || !from) return;
    const box = element.getBoundingClientRect();
    x.jump(from.left - (box.left - x.get()));
    y.jump(from.top - (box.top - y.get()));
    if (reduce) {
      x.jump(0);
      y.jump(0);
    } else {
      const spring = { type: "spring", duration: 0.5, bounce: from.bounce } as const;
      animate(x, 0, { ...spring, velocity: from.vx });
      animate(y, 0, { ...spring, velocity: from.vy });
    }
    measure();
  }, [corner]);

  useEffect(() => {
    const target = focusNext.current === "pill" ? pill.current : composer.current;
    if (!focusNext.current || !target) return;
    if ((focusNext.current === "pill") === collapsed) {
      focusNext.current = null;
      target.focus();
    }
  });

  const settleAt = (next: Corner, velocity: { x: number; y: number }, bounce: number) => {
    const element = float.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    release.current = { left: box.left, top: box.top, vx: velocity.x, vy: velocity.y, bounce };
    if (next === corner) {
      // Same corner: no re-render to wait for, settle from here.
      const from = release.current;
      release.current = null;
      if (reduce) {
        x.jump(0);
        y.jump(0);
        return;
      }
      const spring = { type: "spring", duration: 0.5, bounce: from.bounce } as const;
      animate(x, 0, { ...spring, velocity: from.vx });
      animate(y, 0, { ...spring, velocity: from.vy });
      return;
    }
    setPlace({ corner: next, collapsed });
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    setDragging(false);
    const element = float.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    // Momentum picks the corner: aim where the throw would come to rest, not where it let go.
    const heading = {
      x: box.left + box.width / 2 + project(info.velocity.x),
      y: box.top + box.height / 2 + project(info.velocity.y),
    };
    const next = nearestCorner(heading, restBoxes(box, viewport, insets()));
    // A throw applied force, so it may overshoot a little; a slow drop settles without bounce.
    const speed = Math.hypot(info.velocity.x, info.velocity.y);
    settleAt(next, info.velocity, speed > 600 ? 0.18 : 0);
  };

  const startDrag = (event: PointerEvent) => {
    if (event.button !== 0) return;
    // Buttons in the header keep their own press; the rest of the header, and the whole pill, is
    // the handle.
    const control =
      event.target instanceof Element ? event.target.closest("button, a, [role=menuitem]") : null;
    if (control && control !== pill.current) return;
    dragged.current = false;
    controls.start(event, { distanceThreshold: 6 });
  };

  const fold = (next: boolean) => {
    focusNext.current = next ? "pill" : "composer";
    setPlace({ corner, collapsed: next });
  };

  const moveTo = (next: Corner) => {
    if (next !== corner) settleAt(next, { x: 0, y: 0 }, 0);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || collapsed) return;
    const target = event.target as Element;
    if (target.closest("[data-slot=menu-content], [data-slot=popover-content]")) return;
    event.preventDefault();
    fold(true);
  };

  const fade = { duration: 0.16, ease: [0.23, 1, 0.32, 1] } as const;
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92 };
  const shown = reduce ? { opacity: 1 } : { opacity: 1, scale: 1 };

  return (
    <motion.div
      ref={float}
      className="analyst-float"
      data-corner={corner}
      data-dragging={dragging || undefined}
      drag
      dragListener={false}
      dragControls={controls}
      dragConstraints={limits}
      dragElastic={0.12}
      dragMomentum={false}
      onDragStart={() => {
        dragged.current = true;
        setDragging(true);
      }}
      onDragEnd={onDragEnd}
      onKeyDown={onKeyDown}
      style={{
        x,
        y,
        ["--analyst-bottom" as string]: `${clearance[sideOf(corner)]}px`,
      }}
    >
      <AnimatePresence
        mode="popLayout"
        initial={false}
        anchorX={sideOf(corner)}
        anchorY={corner.startsWith("top") ? "top" : "bottom"}
      >
        {collapsed ? (
          <motion.button
            key="pill"
            ref={pill}
            type="button"
            className="analyst-pill"
            data-tone={state.tone}
            aria-label={`Abrir o analista de mobilidade (${[state.label, state.decisions].filter(Boolean).join(", ")})`}
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
            onPointerDown={startDrag}
            onClick={() => {
              if (!dragged.current) fold(false);
            }}
            onKeyDown={(event) => {
              const next = cornerAfterKey(corner, event.key);
              if (next && event.altKey) {
                event.preventDefault();
                moveTo(next);
              }
            }}
            initial={hidden}
            animate={shown}
            exit={{ ...hidden, transition: { duration: 0.12 } }}
            transition={fade}
            style={{ transformOrigin: ORIGIN[corner] }}
          >
            <BotIcon aria-hidden="true" className="analyst-pill-icon" />
            <span className="analyst-pill-name">Analista</span>
            <span className="analyst-state" data-tone={state.tone}>
              <span className="analyst-state-dot" aria-hidden="true" />
              {state.label}
            </span>
            {state.decisions ? <span className="analyst-pill-count">{state.decisions}</span> : null}
          </motion.button>
        ) : (
          <motion.section
            key="window"
            className="analyst-window"
            aria-label="Analista de mobilidade"
            initial={hidden}
            animate={shown}
            exit={{ ...hidden, transition: { duration: 0.12 } }}
            transition={fade}
            style={{ transformOrigin: ORIGIN[corner] }}
          >
            <header className="analyst-head" onPointerDown={startDrag}>
              <span className="analyst-grip" aria-hidden="true" />
              <BotIcon aria-hidden="true" className="analyst-head-icon" />
              <div className="analyst-title">
                <h2>Analista de mobilidade</h2>
                <p className="analyst-state" data-tone={state.tone} role="status">
                  <span className="analyst-state-dot" aria-hidden="true" />
                  {state.label}
                  {state.decisions ? <span> · {state.decisions}</span> : null}
                  {demo ? <span className="analyst-demo">dados de demonstração</span> : null}
                </p>
              </div>
              <Menu onAction={(value) => moveTo(value as Corner)}>
                <MenuTrigger
                  className={buttonClass({ variant: "quiet", size: "sm", iconOnly: true })}
                  aria-label="Mover o analista"
                >
                  <MoveIcon />
                </MenuTrigger>
                <MenuContent className="analyst-menu">
                  {CORNERS.map((item) => (
                    <MenuItem key={item} value={item} disabled={item === corner}>
                      {CORNER_NAMES[item]}
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
              <button
                type="button"
                className={buttonClass({ variant: "quiet", size: "sm", iconOnly: true })}
                aria-label="Recolher o analista"
                aria-keyshortcuts="Escape"
                onClick={() => fold(true)}
              >
                <FoldIcon />
              </button>
            </header>
            <AgentPanel agent={agent} onHighlights={onHighlights} composer={composer} />
          </motion.section>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function MoveIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
    >
      <path
        d="M8 1.75v12.5M1.75 8h12.5M6 3.75 8 1.75l2 2M6 12.25l2 2 2-2M3.75 6 1.75 8l2 2M12.25 6l2 2-2 2"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FoldIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
    >
      <path d="M3.5 8h9" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
