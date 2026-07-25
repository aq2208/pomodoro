export type AmbientSound =
  'rain' | 'coffeeShop' | 'forest' | 'whiteNoise' | 'brownNoise' | 'ocean' | 'fireplace';

export class AudioController {
  setSound(_sound: AmbientSound | null): void {
    throw new Error('Not implemented');
  }

  setVolume(_volume: number): void {
    throw new Error('Not implemented');
  }
}
