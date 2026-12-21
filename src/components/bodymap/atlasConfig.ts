export type AtlasViewSide = 'front' | 'back';
export type AtlasLayerId = 'surface' | 'muscular' | 'skeletal' | 'organs';

export interface AtlasLayerDef {
  id: AtlasLayerId;
  labelKey: string;
  fallbackLabel: string;
  frontImage: string;
  backImage: string;
  femaleFrontImage: string;
  femaleBackImage: string;
  zOffset: number; // Depth separation multiplier in 3D view
}

export const ATLAS_LAYERS: AtlasLayerDef[] = [
  {
    id: 'surface',
    labelKey: 'anatomy.layer_surface',
    fallbackLabel: 'Surface',
    frontImage: '/anatomy/front_surface.jpg',
    backImage: '/anatomy/back_muscular.jpg',
    femaleFrontImage: '/anatomy/female_front_surface.jpg',
    femaleBackImage: '/anatomy/female_back_muscular.jpg',
    zOffset: 0.9,
  },
  {
    id: 'muscular',
    labelKey: 'anatomy.layer_muscular',
    fallbackLabel: 'Muscular',
    frontImage: '/anatomy/front_muscular.jpg',
    backImage: '/anatomy/back_muscular.jpg',
    femaleFrontImage: '/anatomy/female_front_muscular.jpg',
    femaleBackImage: '/anatomy/female_back_muscular.jpg',
    zOffset: 0.35,
  },
  {
    id: 'skeletal',
    labelKey: 'anatomy.layer_skeletal',
    fallbackLabel: 'Skeletal',
    frontImage: '/anatomy/front_skeletal.jpg',
    backImage: '/anatomy/back_organs.jpg',
    femaleFrontImage: '/anatomy/female_front_skeletal.jpg',
    femaleBackImage: '/anatomy/female_back_organs.jpg',
    zOffset: -0.25,
  },
  {
    id: 'organs',
    labelKey: 'anatomy.layer_organs',
    fallbackLabel: 'Internal Organs',
    frontImage: '/anatomy/front_organs.jpg',
    backImage: '/anatomy/back_organs.jpg',
    femaleFrontImage: '/anatomy/female_front_organs.jpg',
    femaleBackImage: '/anatomy/female_back_organs.jpg',
    zOffset: -0.75,
  },
];

export interface AtlasOrganAnchor {
  id: string;
  front: { x: number; y: number }; // percentage 0..100 inside 2:3 atlas frame
  back?: { x: number; y: number }; // present when best seen or also visible posteriorly
  preferredView: AtlasViewSide;
  depthZ: number; // relative 3D depth for node placement inside organ plane
  region: 'head' | 'chest' | 'abdomen' | 'pelvis' | 'system';
  bestLayer: AtlasLayerId;
}

/**
 * Exact anatomical coordinates mapped onto the 960×1440 (2:3) photorealistic
 * anterior and posterior medical atlas plates.
 */
export const ATLAS_ORGAN_ANCHORS: AtlasOrganAnchor[] = [
  // Head
  { id: 'brain', front: { x: 50.0, y: 8.8 }, back: { x: 50.0, y: 7.8 }, preferredView: 'front', depthZ: 0.08, region: 'head', bestLayer: 'organs' },
  { id: 'eyes', front: { x: 47.0, y: 11.4 }, preferredView: 'front', depthZ: 0.14, region: 'head', bestLayer: 'surface' },
  { id: 'ears', front: { x: 43.8, y: 11.8 }, back: { x: 43.8, y: 10.6 }, preferredView: 'front', depthZ: 0.04, region: 'head', bestLayer: 'surface' },
  { id: 'teeth', front: { x: 50.0, y: 14.3 }, preferredView: 'front', depthZ: 0.12, region: 'head', bestLayer: 'skeletal' },

  // Chest & upper limbs
  { id: 'lungs', front: { x: 55.6, y: 29.0 }, back: { x: 45.2, y: 28.0 }, preferredView: 'front', depthZ: 0.06, region: 'chest', bestLayer: 'organs' },
  { id: 'heart', front: { x: 51.3, y: 29.6 }, preferredView: 'front', depthZ: 0.10, region: 'chest', bestLayer: 'organs' },
  { id: 'muscles', front: { x: 35.5, y: 26.8 }, back: { x: 63.0, y: 23.8 }, preferredView: 'front', depthZ: 0.25, region: 'system', bestLayer: 'muscular' },

  // Upper abdomen & back
  { id: 'liver', front: { x: 45.8, y: 36.2 }, back: { x: 56.2, y: 35.0 }, preferredView: 'front', depthZ: 0.08, region: 'abdomen', bestLayer: 'organs' },
  { id: 'gallbladder', front: { x: 44.7, y: 39.2 }, preferredView: 'front', depthZ: 0.10, region: 'abdomen', bestLayer: 'organs' },
  { id: 'stomach', front: { x: 53.6, y: 38.6 }, preferredView: 'front', depthZ: 0.09, region: 'abdomen', bestLayer: 'organs' },
  { id: 'spleen', front: { x: 56.8, y: 37.5 }, back: { x: 42.6, y: 34.8 }, preferredView: 'front', depthZ: 0.05, region: 'abdomen', bestLayer: 'organs' },
  { id: 'pancreas', front: { x: 51.0, y: 41.2 }, preferredView: 'front', depthZ: 0.05, region: 'abdomen', bestLayer: 'organs' },
  { id: 'kidneys', front: { x: 45.0, y: 40.4 }, back: { x: 44.6, y: 39.2 }, preferredView: 'back', depthZ: -0.05, region: 'abdomen', bestLayer: 'organs' },

  // Lower abdomen & pelvis
  { id: 'large_intestine', front: { x: 43.8, y: 44.5 }, back: { x: 55.6, y: 43.2 }, preferredView: 'front', depthZ: 0.07, region: 'abdomen', bestLayer: 'organs' },
  { id: 'small_intestine', front: { x: 50.2, y: 46.0 }, preferredView: 'front', depthZ: 0.09, region: 'abdomen', bestLayer: 'organs' },
  { id: 'bladder', front: { x: 50.0, y: 52.8 }, preferredView: 'front', depthZ: 0.08, region: 'pelvis', bestLayer: 'organs' },
  { id: 'reproductive', front: { x: 50.0, y: 55.4 }, preferredView: 'front', depthZ: 0.06, region: 'pelvis', bestLayer: 'organs' },

  // Systemic anchors
  { id: 'bones', front: { x: 41.6, y: 63.0 }, back: { x: 50.0, y: 29.0 }, preferredView: 'front', depthZ: 0.0, region: 'system', bestLayer: 'skeletal' },
  { id: 'skin', front: { x: 64.0, y: 42.5 }, back: { x: 38.2, y: 41.5 }, preferredView: 'front', depthZ: 0.30, region: 'system', bestLayer: 'surface' },
  { id: 'nails', front: { x: 75.0, y: 53.6 }, back: { x: 24.4, y: 53.0 }, preferredView: 'front', depthZ: 0.25, region: 'system', bestLayer: 'surface' },
];

export const ANCHOR_BY_ID: Record<string, AtlasOrganAnchor> = Object.fromEntries(
  ATLAS_ORGAN_ANCHORS.map((a) => [a.id, a])
);

export function statusHex(status: 'green' | 'yellow' | 'red' | undefined): string {
  if (status === 'red') return '#f87171';
  if (status === 'yellow') return '#fbbf24';
  return '#34d399';
}
