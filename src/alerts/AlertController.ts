import type { Phase } from '../types';

const BANNER_DISMISS_MS = 5000;
const TITLE_FLASH_INTERVAL_MS = 1000;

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
  private readonly originalTitle: string;
  private titleFlashTimer: ReturnType<typeof setInterval> | null = null;
  private visibilityHandler: (() => void) | null = null;
  private bannerListeners = new Set<BannerHandler>();
  private bannerDismissTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.originalTitle = document.title;
  }

  onPhaseTransition(nextPhase: Phase): void {
    const message = messageForPhase(nextPhase);
    this.startTitleFlash(message);
    this.showBanner(message);
  }

  on(handler: BannerHandler): () => void {
    this.bannerListeners.add(handler);
    return () => {
      this.bannerListeners.delete(handler);
    };
  }

  private startTitleFlash(message: string): void {
    this.stopTitleFlash();
    let showingMessage = true;
    document.title = message;
    this.titleFlashTimer = setInterval(() => {
      showingMessage = !showingMessage;
      document.title = showingMessage ? message : this.originalTitle;
    }, TITLE_FLASH_INTERVAL_MS);
    this.visibilityHandler = () => {
      if (document.visibilityState === 'visible') {
        this.stopTitleFlash();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private stopTitleFlash(): void {
    if (this.titleFlashTimer !== null) {
      clearInterval(this.titleFlashTimer);
      this.titleFlashTimer = null;
    }
    if (this.visibilityHandler !== null) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    document.title = this.originalTitle;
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
