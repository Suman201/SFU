import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ReleaseFeature } from '@native-sfu/contracts';
import { ReleaseControls } from './release-controls.service';

const policy = Symbol('release');
export const RequireRelease = (...features: ReleaseFeature[]) => SetMetadata(policy, features);

@Injectable()
export class ReleaseGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly releases: ReleaseControls) {}
  async canActivate(context: ExecutionContext) {
    const keys = this.reflector.getAllAndOverride<ReleaseFeature[]>(policy, [context.getHandler(), context.getClass()]);
    if (keys) await this.releases.require(...keys);
    return true;
  }
}
