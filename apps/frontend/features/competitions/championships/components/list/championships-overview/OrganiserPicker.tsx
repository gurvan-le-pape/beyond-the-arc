// apps/frontend/features/competitions/championships/components/list/championships-overview/OrganiserPicker.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type { MapHighlightRowProps } from "@/features/organizations/hooks/useMapHighlight";
import type { Organiser } from "@/features/organizations/utils/organiser";
import { matchesDepartment } from "@/features/organizations/utils/organiser";
import { NoMatch } from "@/shared/components/feedback/NoMatch";
import { SearchField } from "@/shared/components/forms/SearchField";
import { normalizeString } from "@/shared/utils/normalizeString";

import { LEVEL_TAB_CONFIG } from "./levelTabConfig";
import { OrganiserList } from "./OrganiserList";
import type { OrganiserLevel } from "./useOrganisers";

interface OrganiserPickerProps {
  readonly level: OrganiserLevel;
  readonly organisers: readonly Organiser[];
  readonly highlighted: string | null;
  readonly onHighlight: (code: string | null) => void;
  readonly rowProps: (code: string | undefined) => MapHighlightRowProps;
  readonly hrefFor: (id: number) => string;
  readonly onSelect: (id: number) => void;
}

/**
 * The list half of the picker: a prompt, then the leagues or committees. The
 * 96 committees get a search by department name or number, the way the
 * committees page narrows them; thirteen leagues need none.
 */
export function OrganiserPicker({
  level,
  organisers,
  highlighted,
  onHighlight,
  rowProps,
  hrefFor,
  onSelect,
}: OrganiserPickerProps) {
  const t = useTranslations("competitions");
  const tCommon = useTranslations("common");
  const tOrganizations = useTranslations("organizations");
  const [query, setQuery] = useState("");
  const searchable = level === "departmental";
  const folded = normalizeString(query.trim());
  const visible = folded
    ? organisers.filter((o) => matchesDepartment(o, folded))
    : organisers;

  return (
    <div className="space-y-4">
      <p className="text-text-secondary">{t(LEVEL_TAB_CONFIG[level].pick)}</p>
      {searchable && (
        <SearchField
          label={tOrganizations("committees.searchLabel")}
          placeholder={tOrganizations("committees.searchPlaceholder")}
          value={query}
          onChange={(value) => {
            // A row the search removes never fires its mouse-leave.
            onHighlight(null);
            setQuery(value);
          }}
          onClear={() => setQuery("")}
          labels={{ clear: tCommon("clearSearch") }}
        />
      )}
      {visible.length > 0 && (
        <OrganiserList
          organisers={visible}
          tone={level}
          highlighted={highlighted}
          rowProps={rowProps}
          hrefFor={hrefFor}
          onSelect={onSelect}
        />
      )}
      {visible.length === 0 && organisers.length > 0 && (
        <NoMatch>
          {tOrganizations("committees.noMatch", { query: query.trim() })}
        </NoMatch>
      )}
    </div>
  );
}
