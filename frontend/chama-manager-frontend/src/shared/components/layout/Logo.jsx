import BrandMark from "./BrandMark";
import VeriCircleLogo from "./VeriCircleLogo";

export default function Logo({ brand = "VeriCircle", height = 60 }) {
  // The VeriCircle brand gets the full gradient lockup; other product
  // surfaces (e.g. GiveTogether) keep the square mark + wordmark text.
  if (brand === "VeriCircle") {
    return <VeriCircleLogo height={height} />;
  }
  return (
    <div className="flex items-center gap-3">
      <BrandMark size={Math.round(height * 1.1)} className="shrink-0" title={brand} />
      <div>
        <h2 className="text-lg font-black leading-tight text-slate-950 dark:text-mist">
          {brand}
        </h2>
        <p className="text-xs text-slate-500 dark:text-mist-muted">
          Trust • Connect • Grow
        </p>
      </div>
    </div>
  );
}
