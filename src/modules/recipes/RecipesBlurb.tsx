import { useRecipeCount } from './useRecipeCount'

/** The line in Everything: how many recipes are in the book. */
export function RecipesBlurb() {
  const count = useRecipeCount()
  if (!count) return <>Our recipe book</>
  return <>{count === 1 ? '1 recipe' : `${count} recipes`}</>
}
