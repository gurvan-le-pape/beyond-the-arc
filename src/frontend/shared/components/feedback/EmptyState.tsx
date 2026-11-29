// src/frontend/shared/components/feedback/EmptyState.tsx
import { type HTMLAttributes, type ReactNode } from "react";

import { cn } from "@/shared/utils";

import { Button } from "../primitives/Button";
import { Text } from "../typography";

interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  ref?: React.Ref<HTMLDivElement>;
}

/** The placeholder shown when there is no data, with an optional icon, description and action. */
export const EmptyState = ({
  icon,
  title,
  description,
  action,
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

      {action && (
        <Button onPress={action.onClick} variant="outline">
          {action.label}
        </Button>
      )}
    </div>
  );
};
