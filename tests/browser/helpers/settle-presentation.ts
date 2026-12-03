import type { Page } from '@playwright/test';

/** Wait for readable theme snapshots without waiting on hidden or live widgets. */
export async function settlePresentation(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.playState === 'running' &&
              animation.effect?.getComputedTiming().iterations !== Infinity,
          )
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
      // An animation may become paused when a disclosure closes mid-transition.
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  });
}
