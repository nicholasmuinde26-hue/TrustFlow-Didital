/**
 * The VeriCircle mark — the glossy green app icon.
 *
 * Kept as a component (rather than inlining <img> everywhere) so the
 * sidebar, auth layout, landing page and workspace headers all scale it
 * the same way. `tile` is accepted for backwards compatibility; the icon
 * already carries its own rounded tile, so it just gets slightly rounder
 * corners when `tile` is set.
 */

export default function BrandMark({ size = 40, tile = true, className = "", title = "VeriCircle" }) {
  return (
    <img
      src="/vericircle-icon.png"
      alt={title}
      width={size}
      height={size}
      className={className}
      style={{
        width: size,
        height: size,
        objectFit: "cover",
        borderRadius: tile ? "22%" : "18%",
        display: "block",
        flexShrink: 0,
      }}
    />
  );
}
