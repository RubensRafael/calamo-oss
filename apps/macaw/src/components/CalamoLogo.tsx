import { cn } from "@/lib/utils";

interface CalamoLogoProps {
  className?: string;
  iconClassName?: string;
  textClassName?: string;
}

export function CalamoLogo({
  className,
  iconClassName,
  textClassName,
}: CalamoLogoProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className={cn("font-semibold tracking-tight", textClassName)}>
        Calamo
      </span>
      <CalamoIcon className={iconClassName} />
    </div>
  );
}

export function CalamoIcon({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/calamo-icon.png"
      alt="Calamo"
      className={cn("h-6 w-auto", className)}
    />
  );
}
