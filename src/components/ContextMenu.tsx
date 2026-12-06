import { useLayoutEffect, useRef, type ReactNode } from "react";
export default function ContextMenu({
  x,
  y,
  label,
  onClose,
  children,
}: {
  x: number;
  y: number;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null),
    close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = ref.current!;
    const position = () => {
      const rect = element.getBoundingClientRect();
      element.style.left = `${Math.max(6, Math.min(x, innerWidth - rect.width - 6))}px`;
      element.style.top = `${Math.max(34, Math.min(y, innerHeight - rect.height - 12))}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(element);
    element.querySelector<HTMLElement>("button:not(:disabled),input")?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) close.current();
    };
    const resize = () => close.current();
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("resize", resize);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [x, y]);
  return (
    <div
      ref={ref}
      className="manager-menu context"
      role="menu"
      aria-label={label}
      style={{ left: x, top: y }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
        if ((event.target as HTMLElement).matches("input")) return;
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          event.preventDefault();
          const buttons = [
            ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
              "button:not(:disabled)",
            ),
          ];
          const at = buttons.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? buttons.length - 1
                : (at + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) %
                  buttons.length;
          buttons[next]?.focus();
        }
      }}
    >
      {children}
    </div>
  );
}
