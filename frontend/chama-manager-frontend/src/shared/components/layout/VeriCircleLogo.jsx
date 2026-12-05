/**
 * The VeriCircle logo lockup — renders the tight-cropped light-theme
 * lockup (/vericircle-logo-lockup.png) on light surfaces and the white
 * knockout (/vericircle-logo-light.png) on dark surfaces.
 *
 * NOTE: Keep display classes (block / hidden) out of inline `style` so
 * Tailwind's `dark:hidden` and `dark:block` toggle cleanly without both
 * variants rendering side-by-side.
 */

export default function VeriCircleLogo({ height = 48, className = "", title = "VeriCircle", onDark = false }) {
  const style = { height, width: "auto" };
  const imgClass = `shrink-0 ${className}`;

  if (onDark) {
    return (
      <img
        src="/vericircle-logo-light.png"
        alt={title}
        style={style}
        className={`block ${imgClass}`}
        draggable={false}
      />
    );
  }

  return (
    <span className="inline-flex items-center">
      <img
        src="/vericircle-logo-lockup.png"
        alt={title}
        style={style}
        className={`block dark:hidden ${imgClass}`}
        draggable={false}
      />
      <img
        src="/vericircle-logo-light.png"
        alt=""
        aria-hidden
        style={style}
        className={`hidden dark:block ${imgClass}`}
        draggable={false}
      />
    </span>
  );
}
