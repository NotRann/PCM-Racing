/**
 * Ellipsoidal transverse Mercator projection (Krüger series to n^4, inverse latitude by Newton
 * iteration). Checked against PROJ in tests/unit/geography.test.ts.
 */
export interface GeoPoint {
  /** Degrees, WGS84. */
  lon: number;
  lat: number;
}

export interface ProjectedPoint {
  /** Metres. */
  east: number;
  north: number;
}

export interface TransverseMercatorParams {
  lon0: number;
  lat0: number;
  k0: number;
  falseEast: number;
  falseNorth: number;
}

const DEG = Math.PI / 180;
const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;

export class TransverseMercator {
  private readonly e = Math.sqrt(WGS84_F * (2 - WGS84_F));
  private readonly scale: number;
  private readonly alpha: readonly number[];
  private readonly beta: readonly number[];
  private readonly xi0: number;

  constructor(readonly params: TransverseMercatorParams) {
    const n = WGS84_F / (2 - WGS84_F);
    const n2 = n * n;
    const n3 = n2 * n;
    const n4 = n3 * n;
    this.scale = params.k0 * (WGS84_A / (1 + n)) * (1 + n2 / 4 + n4 / 64);
    this.alpha = [
      n / 2 - (2 * n2) / 3 + (5 * n3) / 16 + (41 * n4) / 180,
      (13 * n2) / 48 - (3 * n3) / 5 + (557 * n4) / 1440,
      (61 * n3) / 240 - (103 * n4) / 140,
      (49561 * n4) / 161280,
    ];
    this.beta = [
      n / 2 - (2 * n2) / 3 + (37 * n3) / 96 - n4 / 360,
      n2 / 48 + n3 / 15 - (437 * n4) / 1440,
      (17 * n3) / 480 - (37 * n4) / 840,
      (4397 * n4) / 161280,
    ];
    this.xi0 = this.toXiEta(params.lat0 * DEG, 0).xi;
  }

  forward(p: GeoPoint): ProjectedPoint {
    if (!Number.isFinite(p.lon) || !Number.isFinite(p.lat) || Math.abs(p.lat) >= 90) {
      throw new RangeError(`Invalid geographic coordinate: ${p.lon}, ${p.lat}`);
    }
    const { xi, eta } = this.toXiEta(p.lat * DEG, (p.lon - this.params.lon0) * DEG);
    return {
      east: this.params.falseEast + this.scale * eta,
      north: this.params.falseNorth + this.scale * (xi - this.xi0),
    };
  }

  inverse(p: ProjectedPoint): GeoPoint {
    const xi = (p.north - this.params.falseNorth) / this.scale + this.xi0;
    const eta = (p.east - this.params.falseEast) / this.scale;
    let xiP = xi;
    let etaP = eta;
    this.beta.forEach((b, i) => {
      const k = 2 * (i + 1);
      xiP -= b * Math.sin(k * xi) * Math.cosh(k * eta);
      etaP -= b * Math.cos(k * xi) * Math.sinh(k * eta);
    });
    const sinhEta = Math.sinh(etaP);
    const cosXi = Math.cos(xiP);
    const tauP = Math.sin(xiP) / Math.hypot(sinhEta, cosXi);
    const e2 = this.e * this.e;
    let tau = tauP;
    for (let i = 0; i < 6; i++) {
      const current = this.conformalTan(tau);
      const step =
        ((tauP - current) / Math.hypot(1, current)) *
        ((1 + (1 - e2) * tau * tau) / ((1 - e2) * Math.hypot(1, tau)));
      tau += step;
      if (Math.abs(step) < 1e-15) break;
    }
    return {
      lon: this.params.lon0 + Math.atan2(sinhEta, cosXi) / DEG,
      lat: Math.atan(tau) / DEG,
    };
  }

  private conformalTan(tau: number): number {
    const h = Math.hypot(1, tau);
    const sigma = Math.sinh(this.e * Math.atanh((this.e * tau) / h));
    return tau * Math.hypot(1, sigma) - sigma * h;
  }

  private toXiEta(lat: number, dLon: number): { xi: number; eta: number } {
    const tauP = this.conformalTan(Math.tan(lat));
    const cosLon = Math.cos(dLon);
    const xiP = Math.atan2(tauP, cosLon);
    const etaP = Math.asinh(Math.sin(dLon) / Math.hypot(tauP, cosLon));
    let xi = xiP;
    let eta = etaP;
    this.alpha.forEach((a, i) => {
      const k = 2 * (i + 1);
      xi += a * Math.sin(k * xiP) * Math.cosh(k * etaP);
      eta += a * Math.cos(k * xiP) * Math.sinh(k * etaP);
    });
    return { xi, eta };
  }
}
