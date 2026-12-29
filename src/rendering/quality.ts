export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  /** Upper limit for the device pixel ratio. */
  pixelRatio: number;
  antialias: boolean;
  bloom: boolean;
  shadowMap: number;
  /** Half the side of the area with sun shadows, metres. */
  shadowReach: number;
  anisotropy: number;
  wallTexture: number;
  /** Scales the distance at which small objects are drawn. */
  detail: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: {
    pixelRatio: 1,
    antialias: false,
    bloom: false,
    shadowMap: 1024,
    shadowReach: 60,
    anisotropy: 2,
    wallTexture: 256,
    detail: 0.45,
  },
  medium: {
    pixelRatio: 1.25,
    antialias: true,
    bloom: true,
    shadowMap: 2048,
    shadowReach: 90,
    anisotropy: 8,
    wallTexture: 512,
    detail: 0.8,
  },
  high: {
    pixelRatio: 2,
    antialias: true,
    bloom: true,
    shadowMap: 4096,
    shadowReach: 130,
    anisotropy: 16,
    wallTexture: 512,
    detail: 1.1,
  },
};
