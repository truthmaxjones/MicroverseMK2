/**
 * Small explicitly labeled geographic test fixture for CI & unit tests.
 * Verifies real-world landmark land/ocean/continent/elevation classification against
 * imported Natural Earth 1:50m data and labeled Lunar catalog features.
 */

export interface EarthLandmarkFixture {
  name: string;
  continent: string;
  latDeg: number;
  lonDeg: number;
  expectedLand: boolean;
  minElevRealM?: number;
  maxElevRealM?: number;
}

export interface MoonLandmarkFixture {
  name: string;
  latDeg: number;
  lonDeg: number;
  expectedMare: boolean;
}

export const EARTH_LANDMARK_FIXTURES: EarthLandmarkFixture[] = [
  { name: 'Central Europe (Danube Basin)', continent: 'Europe', latDeg: 47.5, lonDeg: 19.0, expectedLand: true },
  { name: 'East Asia (Yangtze Valley)', continent: 'Asia', latDeg: 31.0, lonDeg: 114.0, expectedLand: true },
  { name: 'Himalayas (Near Everest)', continent: 'Asia', latDeg: 28.0, lonDeg: 86.9, expectedLand: true, minElevRealM: 3500 },
  { name: 'East Africa (Ethiopian/Kenyan Highlands)', continent: 'Africa', latDeg: 0.5, lonDeg: 36.0, expectedLand: true },
  { name: 'North America (Mississippi Valley)', continent: 'North America', latDeg: 38.5, lonDeg: -90.2, expectedLand: true },
  { name: 'South America (Parana Basin)', continent: 'South America', latDeg: -27.5, lonDeg: -58.8, expectedLand: true },
  { name: 'Australia (Murray-Darling Basin)', continent: 'Oceania', latDeg: -34.0, lonDeg: 144.0, expectedLand: true },
  { name: 'Antarctica Interior', continent: 'Antarctica', latDeg: -82.0, lonDeg: 45.0, expectedLand: true },
  { name: 'Central Pacific Ocean', continent: 'Ocean', latDeg: 0.0, lonDeg: -150.0, expectedLand: false },
  { name: 'Mid-Atlantic Ocean', continent: 'Ocean', latDeg: 25.0, lonDeg: -42.0, expectedLand: false },
  { name: 'Indian Ocean', continent: 'Ocean', latDeg: -22.0, lonDeg: 78.0, expectedLand: false },
  { name: 'Antimeridian Pacific Seam (+180/-180)', continent: 'Ocean', latDeg: 10.0, lonDeg: 179.9, expectedLand: false },
];

export const MOON_LANDMARK_FIXTURES: MoonLandmarkFixture[] = [
  { name: 'Mare Imbrium', latDeg: 32.8, lonDeg: -15.6, expectedMare: true },
  { name: 'Mare Tranquillitatis', latDeg: 8.5, lonDeg: 31.4, expectedMare: true },
  { name: 'South Pole-Aitken Basin', latDeg: -53.0, lonDeg: -169.0, expectedMare: true },
  { name: 'Farside Equatorial Highlands', latDeg: 12.0, lonDeg: 115.0, expectedMare: false },
];
