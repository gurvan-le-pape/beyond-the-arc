// apps/frontend/shared/components/feedback/EmptyState.tsx
import { type HTMLAttributes, type ReactNode } from "react";

import { Text } from "@/shared/components/typography/Text";
import { cn } from "@/shared/utils/cn";

interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  icon?: ReactNode;
  title: string;
  description?: string;
  ref?: React.Ref<HTMLDivElement>;
}

/** The placeholder shown when there is no data, with an optional icon and description. */
export const EmptyState = ({
  icon,
  title,
  description,
  className,
  ref,
  ...props
}: EmptyStateProps) => {
  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-col items-center justify-center py-12 px-4 text-center",
        className,
      )}
      aria-live="polite"
      {...props}
    >
      {icon && <div className="mb-4 text-text-muted">{icon}</div>}

      <Text variant="h3" as="p" className="mb-2">
        {title}
      </Text>

      {description && (
        <Text variant="caption" as="p" className="mb-6 max-w-md">
          {description}
        </Text>
      )}
    </div>
  );
};
