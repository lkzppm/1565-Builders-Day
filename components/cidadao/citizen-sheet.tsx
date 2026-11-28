"use client";

import {
  createDrawerController,
  Drawer,
  DrawerBackdrop,
  DrawerContent,
  DrawerHandle,
} from "@ui-sdk/react/drawer";
import { type ReactNode, useEffect, useState } from "react";
import { useWindowHeight } from "./use-screen";

export type SheetSnap = "peek" | "half" | "full";

/** The folded sheet, in rem: the handle and the head of what it shows. */
export const PEEK_REM = 8;
export const HALF = 0.45;
export const FULL = 0.86;

const NEXT: Record<SheetSnap, string> = {
  peek: "Abrir o painel",
  half: "Abrir o painel inteiro",
  full: "Recolher o painel",
};

/**
 * Below 60rem everything the Civil screen says lives in a bottom sheet that never closes, with
 * three heights (spec/07-celular.md): folded (the head of the content over a usable map), half (a
 * list beside the map) and full. The map stays usable up to half (modalAbove), like the results of
 * a map app. The same pattern as the analyst's sheet (components/painel/analyst-sheet.tsx).
 *
 * The drawer keeps its own height and reports it; the screen asks for another through the
 * controller. Handing it a controlled `snapPoint` instead loses a race on a fling that skips the
 * middle height: the drawer springs back to the old value while React is still rendering the new
 * one, and the two end up disagreeing about where the sheet is (ui-sdk 0.1.0-beta.17).
 */
export function CitizenSheet({
  snap,
  onSnap,
  peekPx,
  label,
  float,
  children,
}: {
  /** The height the screen wants: a pick opens the sheet, typing in a bar folds it. */
  snap: SheetSnap;
  /** The passenger moved it: a drag, the handle, Escape. */
  onSnap: (next: SheetSnap) => void;
  /** The folded height in CSS pixels: PEEK_REM plus the safe area at the bottom. */
  peekPx: number;
  /** The sheet's accessible name: what it is showing. */
  label: string;
  /** What rides just above the sheet's edge ("Minha localização"). */
  float?: ReactNode;
  children: ReactNode;
}) {
  const [controller] = useState(() => createDrawerController());
  const wanted = snap === "full" ? FULL : snap === "half" ? HALF : peekPx;
  // How much of the map the sheet covers once it rests. Full counts as half: behind a full sheet
  // there is no map left to frame, and half is where it comes back to.
  const windowHeight = useWindowHeight();
  const covers = Math.round(snap === "peek" ? peekPx : HALF * windowHeight);
  // A no-op when the drawer is already there, which is the case after it reported a move itself.
  useEffect(() => {
    controller.setSnapPoint(wanted);
  }, [controller, wanted]);
  return (
    // The map's overlay positions its direct children; the drawer positions itself.
    <div className="citizen-sheet-root">
      <Drawer
        open
        dismissible={false}
        controller={controller}
        snapPoints={[peekPx, HALF, FULL]}
        defaultSnapPoint={wanted}
        onSnapPointChange={(next) =>
          onSnap(next === FULL ? "full" : next === HALF ? "half" : "peek")
        }
        modalAbove={HALF}
        // Escape and a swipe down past the fold cannot close it; they fold it instead.
        onDismissAttempt={() => onSnap("peek")}
      >
        <DrawerBackdrop className="citizen-sheet-backdrop" />
        <DrawerContent
          className="citizen-sheet"
          aria-label={label}
          initialFocus="content"
          // The camera keeps what it frames above the sheet (TrafficMap reads these). The size is
          // where the sheet is going, not where its animation is now.
          data-map-pad="bottom"
          data-map-pad-size={covers}
        >
          {float ? <div className="citizen-sheet-float">{float}</div> : null}
          <DrawerHandle className="citizen-sheet-handle" aria-label={NEXT[snap]} />
          {children}
        </DrawerContent>
      </Drawer>
    </div>
  );
}
