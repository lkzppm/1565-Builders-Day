"use client";

import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "@ui-sdk/react/toast";

// The page's one toast region (app/layout.tsx). Call `toast()` from "@ui-sdk/react/toast"
// anywhere; the dot before the title takes the toast's type (styles/ui.css).
export function Toaster() {
  return (
    <ToastRegion side="bottom" align="end" aria-label="Notifications">
      {(item) => (
        <Toast>
          <ToastTitle />
          <ToastDescription />
          {item.action ? <ToastAction className="btn btn-secondary btn-sm" /> : null}
          <ToastClose aria-label="Dismiss" />
        </Toast>
      )}
    </ToastRegion>
  );
}
