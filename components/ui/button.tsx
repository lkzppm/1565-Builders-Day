import { Button as UiButton } from "@ui-sdk/react/button";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ArrowRightIcon } from "./icons";

// The site's one button language (styles/buttons.css). `Button` is ui-sdk's Button, so a press
// handler that returns a Promise shows a spinner until it settles; `ButtonLink` is a Next.js Link
// with the same look. Ranked: primary, secondary, ghost, quiet; glow for the one hero action;
// danger for destructive ones.
export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "glow" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

type Look = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  // An arrow that nudges ahead on hover.
  arrow?: boolean;
  // A square button holding only an icon: give it an aria-label.
  iconOnly?: boolean;
};

export function buttonClass(
  { variant = "primary", size = "md", iconOnly = false }: Look = {},
  className?: string,
) {
  return ["btn", `btn-${variant}`, `btn-${size}`, iconOnly ? "btn-icon" : null, className]
    .filter(Boolean)
    .join(" ");
}

function Face({
  variant,
  arrow,
  pending,
  children,
}: {
  variant?: ButtonVariant;
  arrow?: boolean;
  pending?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      {variant === "glow" ? <span className="btn-shine" aria-hidden="true" /> : null}
      <span className="btn-label">{children}</span>
      {arrow ? <ArrowRightIcon className="btn-arrow" /> : null}
      {pending ? <span className="btn-spinner" aria-hidden="true" /> : null}
    </>
  );
}

type ButtonProps = Omit<ComponentProps<typeof UiButton>, "className" | "children"> &
  Look & { className?: string; children?: ReactNode };

export function Button({
  variant,
  size,
  arrow,
  iconOnly,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <UiButton {...props} className={buttonClass({ variant, size, iconOnly }, className)}>
      <Face variant={variant} arrow={arrow} pending>
        {children}
      </Face>
    </UiButton>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & Look;

export function ButtonLink({
  variant,
  size,
  arrow,
  iconOnly,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link {...props} className={buttonClass({ variant, size, iconOnly }, className)}>
      <Face variant={variant} arrow={arrow}>
        {children}
      </Face>
    </Link>
  );
}
