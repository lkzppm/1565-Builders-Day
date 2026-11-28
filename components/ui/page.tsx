import { type ReactNode, ViewTransition } from "react";
import { PageMain } from "./page-main";

// Wraps a route's content so navigations animate (styles/motion.css, the .page-* rules).
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      <PageMain className={className}>{children}</PageMain>
    </ViewTransition>
  );
}
