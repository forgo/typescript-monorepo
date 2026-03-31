import type { Size, Variant } from "../../core/types.ts";
import classes from "./Button.module.css";

export interface ButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "className"
> {
  size?: Size;
  variant?: Variant;
}

export function Button({
  size = "md",
  variant = "filled",
  children,
  ...props
}: ButtonProps) {
  const className = [classes.button, classes[size], classes[variant]]
    .filter(Boolean)
    .join(" ");

  return (
    <button className={className} {...props}>
      {children}
    </button>
  );
}
