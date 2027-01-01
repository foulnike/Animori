import type { OnboardingAssets } from '../../../../packages/onboarding/src/content'

import WindowControls from './components/WindowControls.vue'

export { showOnboarding } from '../../../../packages/onboarding/src/launch'

export const assets = { windowControls: WindowControls } satisfies OnboardingAssets
