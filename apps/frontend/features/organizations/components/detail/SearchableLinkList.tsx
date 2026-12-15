// apps/frontend/features/organizations/components/detail/SearchableLinkList.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Section } from "@/shared/components/blocks/Section";
import { NoMatch } from "@/shared/components/feedback/NoMatch";
import { SearchField } from "@/shared/components/forms/SearchField";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { normalizeString } from "@/shared/utils/normalizeString";

interface SearchableLinkListItem {
  id: number;
  name: string;
}

interface SearchableLinkListProps {
  readonly items: readonly SearchableLinkListItem[];
  readonly title: string;
  readonly basePath: string;
  /** Off for a short list, such as a league's few committees. */
  readonly showSearch?: boolean;
}

/**
 * A filterable list of links, used for the committees and clubs under an
 * organisation. The names flow down one to four columns, so a committee's
 * fifty clubs read as an index rather than a wall of buttons.
 *
 * Filtering ignores case and accents, as every other name search does, and is
 * **client-side over the whole list** — everything is already
 * loaded, so there is no query behind the box and the list is expected to stay
 * small enough to hold in memory.
 *
 * `basePath` is joined with each item's id to build its href, so the items need
 * carry only an id and a name.
 */
export function SearchableLinkList({
  items,
  title,
  basePath,
  showSearch = true,
}: SearchableLinkListProps) {
  const t = useTranslations("organizations");
  const tCommon = useTranslations("common");

  const [search, setSearch] = useState("");

  const query = normalizeString(search);
  const filteredItems = items.filter((item) =>
    normalizeString(item.name).includes(query),
  );

  if (items.length === 0) return null;

  return (
    <Section
      title={
        <>
          {title}
          <span className="ml-2 text-sm font-normal text-text-secondary">
            ({items.length})
          </span>
        </>
      }
    >
      {showSearch && (
        <div className="mb-4 max-w-xs">
          <SearchField
            labels={{ clear: tCommon("clearSearch") }}
            aria-label={title}
            value={search}
            placeholder={tCommon("searchPlaceholder")}
            onChange={setSearch}
          />
        </div>
      )}
      {filteredItems.length === 0 ? (
        <NoMatch>{t("noSearchResults", { search })}</NoMatch>
      ) : (
        <ul className="columns-1 gap-x-8 sm:columns-2 lg:columns-3 xl:columns-4">
          {filteredItems.map((item) => (
            <li key={item.id} className="break-inside-avoid py-1.5 text-sm">
              <TextLink href={`${basePath}/${item.id}`} variant="plain">
                {item.name}
              </TextLink>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
