import { cn } from "@/lib/utils";
import { TextH3, TextMuted } from "./typography";
import { Button } from "./button";

interface HoverableCardProps {
  title: string;
  description: string;
  Icon?: React.ReactNode;
  onClick?: () => void;
  onIconClick?: () => void;
  className?: string;
}

export function HoverableCard({
  title,
  description,
  className,
  Icon,
  onClick,
  onIconClick,
}: HoverableCardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "p-8 bg-background relative rounded-lg border border-gray-200 transition-all duration-300 hover:shadow-lg hover:border-primary/50 hover:-translate-y-1 cursor-pointer",
        className
      )}
    >
      <div className="mb-3">
        <TextH3>{title}</TextH3>
      </div>
      <TextMuted>{description}</TextMuted>
      {Icon && (
        <Button
          onClick={onIconClick}
          variant="ghost"
          className="absolute top-4 right-4"
          size="icon"
        >
          {Icon}
        </Button>
      )}
    </div>
  );
}
