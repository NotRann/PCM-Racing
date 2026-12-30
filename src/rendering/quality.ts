export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  /** Upper limit for the device pixel ratio. */
  pixelRatio: number;
  antialias: boolean;
  bloom: boolean;
  /** Darkens corners and the underside of things from the depth of the picture. */
  ambientOcclusion: boolean;
  /** Side of each shadow map in pixels. */
  shadowMap: number;
  /** Shadow maps nested around the viewer; 1 uses a single box. */
  cascades: number;
  /** Distance to which there are sun shadows, metres. */
  shadowReach: number;
  anisotropy: number;
  wallTexture: number;
  /** Scales the distance at which small objects are drawn. */
  detail: number;
  /** Lines in the picture of each mirror; 0 leaves the mirrors plain. */
  mirrorHeight: number;
  /** Raindrops on the windscreen bend the picture behind them. */
  refraction: boolean;
  /** Clouds of spray behind vehicles on wet roads. */
  spray: number;
  /** Size of the reflection in wet roads, as a share of the picture; 0 for none. */
  roadReflection: number;
  /** Glass and paint show the buildings around, not only the sky. */
  surroundings: boolean;
  /** Street lamps near the driver that are real lights. */
  streetLights: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: {
    pixelRatio: 1,
    antialias: false,
    bloom: false,
    ambientOcclusion: false,
    shadowMap: 1024,
    cascades: 1,
    shadowReach: 60,
    anisotropy: 2,
    wallTexture: 256,
    detail: 0.45,
    mirrorHeight: 0,
    refraction: false,
    spray: 0,
    roadReflection: 0,
    surroundings: false,
    streetLights: 0,
  },
  medium: {
    pixelRatio: 1.25,
    antialias: true,
    bloom: true,
    ambientOcclusion: false,
    shadowMap: 1536,
    cascades: 2,
    shadowReach: 150,
    anisotropy: 8,
    wallTexture: 512,
    detail: 0.75,
    mirrorHeight: 128,
    refraction: true,
    spray: 160,
    roadReflection: 0.25,
    surroundings: true,
    streetLights: 2,
  },
  high: {
    pixelRatio: 2,
    antialias: true,
    bloom: true,
    ambientOcclusion: true,
    shadowMap: 2048,
    cascades: 3,
    shadowReach: 260,
    anisotropy: 16,
    wallTexture: 512,
    detail: 1,
    mirrorHeight: 224,
    refraction: true,
    spray: 320,
    roadReflection: 0.5,
    surroundings: true,
    streetLights: 4,
  },
};
