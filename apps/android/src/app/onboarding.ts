import type { OnboardingAssets } from '../../../../packages/onboarding/src/content'
import { pushBackStop } from './back-stop'

export { showOnboarding } from '../../../../packages/onboarding/src/launch'

export const assets: OnboardingAssets = {
  phone: { pushBackStop },
}
