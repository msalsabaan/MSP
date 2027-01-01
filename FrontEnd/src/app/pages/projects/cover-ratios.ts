/**
 * PROTOTYPE DATA. Width/height ratio of each project's cover, measured from the
 * image files on 2026-12-31. Production would store image dimensions at upload.
 */
export const COVER_RATIOS: Readonly<Record<string, number>> = {
  'al-munsiyah-residential-compound-diyari-real-estate': 1.7902,
  'madinah-hotel': 1.7778,
  'diyari-al-arid-residential': 1.7902,
  'palace-resort-estate': 1.7902,
  'radisson-blu-hotel-suites': 1.3403,
  'commercial-building-parametric-facade': 1.7902,
  'rihana-plaza-riyadh': 1.7902,
  'SBC': 1.7902,
  'al-ateeq-commercial-residential-al-qirawan': 1.7902,
  'al-ateeq-real-estate-commercial-residential': 1.6,
  'commercial-residential-compound': 1.7778,
  'residential-villa-compound-riyadh': 1.4993,
  'wedding-hall': 1.7902,
  'serviced-apartments-al-sahafah-riyadh': 1.7933,
  'contemporary-courtyard-villas': 1.7902,
  'al-sadda-restaurant': 1.7902,
  'al-majed-restaurant': 1.7933,
  'turkish-hammam-spa': 1.3386,
  'music-warehouse': 1.7902,
  'bic-corporate-office-interior': 1.3386,
  'blue-tuk-tuk-restaurant': 1.7902,
  'sikka-8-cafe': 1.7996,
  'private-residential-villa-02': 1.7902,
  'private-residential-villa-stacked-volumes': 1.3316,
  'private-residential-villa-andalusian': 1.7933,
  'private-residential-villa': 1.7902,
  'private-residential-villa-courtyard-pool': 1.7809,
  'luxury-residence-interior-design': 1.3386,
  'private-residential-villa-wood-accents': 1.3403,
  'private-residential-villa-stone-facade': 1.3386,
  'private-residential-villa-monochrome': 1.3333,
  'contemporary-duplex-villa-riyadh': 1.3333,
  'contemporary-private-villa-riyadh': 1.3333,
  'private-residential-villa-glass-facade': 1.7902,
  'private-villa-interior-design': 1.784,
};

/** Covers are landscape; 16:9 is the most common ratio and the safe default. */
export const DEFAULT_COVER_RATIO = 16 / 9;
