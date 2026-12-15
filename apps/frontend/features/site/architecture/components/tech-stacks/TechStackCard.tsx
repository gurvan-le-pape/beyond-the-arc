// apps/frontend/features/site/architecture/components/tech-stacks/TechStackCard.tsx
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  STACK_TONE_CLASSES,
  type StackTone,
} from "@/features/site/architecture/constants/stackTones";
import { Card } from "@/shared/components/primitives/Card";
import { Text } from "@/shared/components/typography/Text";

interface TechStackCardProps {
  readonly title: string;
  readonly icon: LucideIcon;
  readonly tone: StackTone;
  /** The layer's technologies, as `TechStackItem`s. */
  readonly children: ReactNode;
}

/**
 * A titled group of technologies — one layer of the stack.
 *
 * The caller supplies the rows; this adds the heading and the frame.
 */
export function TechStackCard({
  title,
  icon: Icon,
  tone,
  children,
}: TechStackCardProps) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className={`${STACK_TONE_CLASSES[tone]} p-6`}>
        <div className="flex items-center gap-3">
          <Icon className="w-8 h-8" />
          <Text variant="h2" className="text-inherit">
            {title}
          </Text>
        </div>
      </div>
      <div className="p-6 space-y-4">{children}</div>
    </Card>
  );
}
