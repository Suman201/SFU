import { ServiceUnavailableException } from '@nestjs/common';
import { RELEASE_FEATURES, type ReleaseFeature } from '@native-sfu/contracts';

// Only the public feature name is safe to show. Never include the operator's reason.
export class ReleasePausedException extends ServiceUnavailableException {
  constructor(readonly feature: ReleaseFeature) {
    super('Temporarily paused — ' + RELEASE_FEATURES[feature][0] + '.');
  }
}
