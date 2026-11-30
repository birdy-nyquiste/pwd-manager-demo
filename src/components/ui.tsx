"use client";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { XIcon } from "./icons";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "outline" | "dangerSolid";
  size?: "sm" | "md" | "icon";
};

export function Button({ variant = "outline", size = "md", className, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors duration-150",
        "disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" && "h-8 px-2.5 text-[13px]",
        size === "md" && "h-10 px-4 text-sm",
        size === "icon" && "h-10 w-10 text-sm",
        variant === "primary" && "bg-teal-700 text-white hover:bg-teal-800 active:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500",
        variant === "outline" &&
          "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 active:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800",
        variant === "ghost" && "text-stone-700 hover:bg-stone-200/70 active:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800",
        variant === "danger" &&
          "text-red-700 hover:bg-red-50 active:bg-red-100 dark:text-red-400 dark:hover:bg-red-950/60",
        variant === "dangerSolid" && "bg-red-700 text-white hover:bg-red-800 active:bg-red-900 dark:bg-red-600 dark:hover:bg-red-500",
        className,
      )}
    />
  );
}

export function Field({
  label,
  hint,
  children,
  error,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (id: string, describedBy?: string) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-stone-700 dark:text-stone-300">
        {label}
      </label>
      {children(id, note ? noteId : undefined)}
      {note && (
        <p
          id={noteId}
          role={error ? "alert" : undefined}
          className={cx("text-xs leading-relaxed", error ? "text-red-700 dark:text-red-400" : "text-stone-500 dark:text-stone-400")}
        >
          {note}
        </p>
      )}
    </div>
  );
}

export const inputCls =
  "h-10 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900 outline-none transition-colors placeholder:text-stone-400 hover:border-stone-400 focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:placeholder:text-stone-500 dark:hover:border-stone-600 dark:disabled:bg-stone-800/60";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  closeLabel,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  closeLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-stone-950/50 sm:items-center sm:p-6" onMouseDown={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cx(
          "flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_24px_48px_-12px_rgb(0_0_0/0.35)] outline-none sm:rounded-2xl dark:bg-stone-900 dark:ring-1 dark:ring-stone-800",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-stone-200 py-3 pr-3 pl-5 dark:border-stone-800">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={closeLabel} className="h-9 w-9 text-stone-500">
            <XIcon size={18} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 bg-white px-5 py-3 dark:border-stone-800 dark:bg-stone-900">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm text-white shadow-[0_8px_24px_-6px_rgb(0_0_0/0.4)] dark:bg-stone-100 dark:text-stone-900"
    >
      {message}
    </div>
  );
}

/** Copy text and overwrite the clipboard 30 s later. */
export async function copySecret(text: string) {
  await navigator.clipboard.writeText(text);
  setTimeout(() => {
    navigator.clipboard.writeText("").catch(() => {});
  }, 30_000);
}
