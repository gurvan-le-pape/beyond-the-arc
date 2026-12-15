// apps/frontend/features/site/architecture/components/system-architecture/ArchitectureDiagramNode.tsx
import type { LucideIcon } from "lucide-react";

import {
  STACK_TONE_CLASSES,
  type StackTone,
} from "@/features/site/architecture/constants/stackTones";
import { Text } from "@/shared/components/typography/Text";

interface ArchitectureDiagramNodeProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly subtitle: string;
  readonly tone: StackTone;
}

/**
 * One box in the architecture diagram: icon, its role, and the technology
 * that fills it. Narrow enough for five in a row from `lg`.
 */
export function ArchitectureDiagramNode({
  icon: Icon,
  title,
  subtitle,
  tone,
}: ArchitectureDiagramNodeProps) {
  return (
    <div
      className={`${STACK_TONE_CLASSES[tone]} flex w-32 shrink-0 flex-col items-center justify-center rounded-lg p-4 text-center shadow-card`}
    >
      <Icon aria-hidden="true" className="mb-2 h-8 w-8" />
      <Text variant="title" as="p" className="text-inherit">
        {title}
      </Text>
      <p className="mt-1 text-xs">{subtitle}</p>
    </div>
  );
}
