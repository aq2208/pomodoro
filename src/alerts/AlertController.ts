import type { Phase } from '../types';

const BANNER_DISMISS_MS = 5000;

type BannerHandler = (message: string | null) => void;

function messageForPhase(nextPhase: Phase): string {
  switch (nextPhase) {
    case 'shortBreak':
    case 'longBreak':
      return 'Break time!';
    case 'idle':
    case 'work':
      return 'Back to work!';
  }
}

export class AlertController {
  private bannerListeners = new Set<BannerHandler>();
  private bannerDismissTimer: ReturnType<typeof setTimeout> | null = null;

  onPhaseTransition(nextPhase: Phase): void {
    const message = messageForPhase(nextPhase);
    this.showBanner(message);
  }

  on(handler: BannerHandler): () => void {
    this.bannerListeners.add(handler);
    return () => {
      this.bannerListeners.delete(handler);
    };
  }

  private showBanner(message: string): void {
    if (this.bannerDismissTimer !== null) {
      clearTimeout(this.bannerDismissTimer);
    }
    this.emitBanner(message);
    this.bannerDismissTimer = setTimeout(() => {
      this.bannerDismissTimer = null;
      this.emitBanner(null);
    }, BANNER_DISMISS_MS);
  }

  private emitBanner(message: string | null): void {
    for (const listener of this.bannerListeners) {
      listener(message);
    }
  }
}
