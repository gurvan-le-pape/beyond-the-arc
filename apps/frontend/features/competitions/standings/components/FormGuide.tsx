// apps/frontend/features/competitions/standings/components/FormGuide.tsx
import { useTranslations } from "next-intl";

import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import { cn } from "@/shared/utils/cn";

const RESULTS = {
  W: {
    abbr: "winAbbr",
    word: "win",
    tile: "bg-solid-primary text-on-solid-primary",
  },
  L: {
    abbr: "lossAbbr",
    word: "loss",
    tile: "border border-divide text-text-body",
  },
  F: {
    abbr: "forfeitAbbr",
    word: "forfeit",
    tile: "border border-dashed border-divide text-text-body",
  },
} as const;

interface FormGuideProps {
  /** Oldest first, as the API sends it. */
  readonly games: StandingRow["form"];
  /** Lets the tiles break onto a second line, in a column that can be narrower than the five of them. */
  readonly wrap?: boolean;
}

/**
 * A team's last results as a row of letter tiles, oldest first: a win filled,
 * a loss outlined, a forfeit outlined in dashes, so they differ in more than
 * colour. A screen reader
 * hears the full word for each instead of the letter.
 */
export function FormGuide({ games, wrap = false }: FormGuideProps) {
  const t = useTranslations("competitions.form");

  if (games.length === 0) {
    return (
      <>
        <span aria-hidden>–</span>
        <span className="sr-only">{t("none")}</span>
      </>
    );
  }

  return (
    <ol className={cn("inline-flex gap-1", wrap && "flex-wrap")}>
      {games.map(({ matchId, result }) => {
        const { abbr, word, tile } = RESULTS[result];
        return (
          <li
            key={matchId}
            className={cn(
              "inline-flex size-5 items-center justify-center rounded-sm text-xs font-bold",
              tile,
            )}
          >
            <span aria-hidden>{t(abbr)}</span>
            <span className="sr-only">{t(word)}</span>
          </li>
        );
      })}
    </ol>
  );
}
