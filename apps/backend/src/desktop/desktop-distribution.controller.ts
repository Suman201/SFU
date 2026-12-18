import { ReleaseControls } from '../release-controls/release-controls.service';
import { Controller, Get, Header } from '@nestjs/common';
import { DesktopDistributionService } from './desktop-distribution.service';
@Controller({ path: 'desktop/releases', version: '1' })
export class DesktopDistributionController {
  constructor(private readonly distribution: DesktopDistributionService, private readonly releases?: ReleaseControls) {}
  @Get() @Header('Cache-Control', 'no-store')
  async catalogue() {
    if ((await this.releases?.snapshot())?.paused.includes('desktopDownloads')) return { available: false, downloads: [] };
    return this.distribution.catalogue();
  }
}
