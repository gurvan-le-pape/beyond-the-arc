// apps/frontend/shared/components/filters/CategoryGenderSelects.tsx
import { useTranslations } from "next-intl";

import { Select } from "@/shared/components/forms/Select";
import { type Category, CATEGORY_LIST } from "@/shared/constants/categories";
import { type Gender, GENDER_LIST } from "@/shared/constants/genders";
import type { FilterProps } from "@/shared/hooks/useFilterState";

interface CategoryGenderFilters {
  category: Category | undefined;
  gender: Gender | undefined;
}

/**
 * The category + gender pair rendered by the teams, matches and players filter
 * panels: an "all" entry followed by every category / gender, translated. It
 * renders the two bare, as a fragment: the panel's own grid places them.
 *
 * It resolves its own labels from the `common` namespace rather than taking a
 * `t`: these strings belong to no feature.
 */
export function CategoryGenderSelects({
  filters: { category, gender },
  set,
}: FilterProps<CategoryGenderFilters>) {
  const tCommon = useTranslations("common");
  const categoryOptions = [
    { value: undefined, label: tCommon("filters.allCategories") },
    ...CATEGORY_LIST.map((cat) => ({
      value: cat,
      label: tCommon(`category.${cat}`),
    })),
  ];
  const genderOptions = [
    { value: undefined, label: tCommon("filters.allGenders") },
    ...GENDER_LIST.map((g) => ({ value: g, label: tCommon(`gender.${g}`) })),
  ];

  return (
    <>
      <Select
        label={tCommon("filters.categories")}
        options={categoryOptions}
        value={category}
        onChange={(category) => set({ category })}
      />

      <Select
        label={tCommon("filters.genders")}
        options={genderOptions}
        value={gender}
        onChange={(gender) => set({ gender })}
      />
    </>
  );
}
