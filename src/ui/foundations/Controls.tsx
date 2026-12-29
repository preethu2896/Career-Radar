import {
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";

type ButtonProps = ComponentPropsWithoutRef<"button"> & {
  variant?: "primary" | "secondary" | "text" | "danger" | "icon";
  busyLabel?: string;
};

export function Button({
  variant = "secondary",
  busyLabel,
  children,
  disabled,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`kit-button kit-${variant} ${className}`}
      disabled={disabled || Boolean(busyLabel)}
      aria-busy={busyLabel ? true : undefined}
    >
      {busyLabel || children}
    </button>
  );
}

// The native top layer handles focus containment, Escape and inert siblings.
export function DialogAction({
  label,
  title,
  sheet = false,
  children,
}: {
  label: string;
  title: string;
  sheet?: boolean;
  children: ReactNode;
}) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="kit-button"
        aria-haspopup="dialog"
        onClick={() => panel.current?.showModal()}
      >
        {label}
      </button>
      <dialog
        className={sheet ? "kit-dialog kit-sheet" : "kit-dialog"}
        aria-labelledby={id}
        ref={panel}
        onClose={() => trigger.current?.focus()}
      >
        <div className="kit-stack">
          <h3 className="kit-heading" id={id}>
            {title}
          </h3>
          {children}
          <Button onClick={() => panel.current?.close()}>Close</Button>
        </div>
      </dialog>
    </>
  );
}

export function Hint({
  label,
  description,
}: {
  label: string;
  description: string;
}) {
  const id = useId(),
    [open, setOpen] = useState(false);
  return (
    <span
      className="kit-tip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <Button
        variant="text"
        aria-describedby={id}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <span role="tooltip" id={id} hidden={!open}>
        {description}
      </span>
    </span>
  );
}
