import type { AmbientSound } from '../types';

export class AudioController {
  setSound(_sound: AmbientSound | null): void {
    throw new Error('Not implemented');
  }

  setVolume(_volume: number): void {
    throw new Error('Not implemented');
  }
}
