import type { Route } from '../../lib/route'

export type Go = (to: Route) => void

/** #/m/recipes, #/m/recipes/<id>, #/m/recipes/<id>/edit, #/m/recipes/<new id>/new */
export const recipesRoute = (...sub: string[]): Route => ({ name: 'module', key: 'recipes', ...(sub.length ? { sub } : {}) })
