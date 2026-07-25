import type { Phase } from '../types';

export class AlertController {
  onPhaseTransition(_nextPhase: Phase): void {
    throw new Error('Not implemented');
  }
}
