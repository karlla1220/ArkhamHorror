import { useCompactLayout } from '@/arkham/composables/useLayout'

/** The phone layout, kept for the components that still branch on it. Being
 *  removed: lay out with CSS at `--layout-compact-max`, and ask
 *  `useFinePointer` when the input (hover vs tap) is what matters. ESLint
 *  blocks new imports of this file. */
export function IsMobile() {
  return { isMobile: useCompactLayout() }
}
