export const SLIDERS = {
  faceWidth: 'Face width', jaw: 'Jaw', chin: 'Chin length', cheekbones: 'Cheekbones',
  eyeSize: 'Eye size', eyeSpacing: 'Eye spacing', eyeTilt: 'Eye tilt',
  noseWidth: 'Nose width', noseLength: 'Nose length', noseBridge: 'Nose bridge',
  mouthWidth: 'Mouth width', lips: 'Lip fullness',
} as const;
export type SliderId = keyof typeof SLIDERS;
export const HAIR_STYLES = { ponytail: 'Ponytail', slick: 'Swept back', crop: 'Cropped', buzz: 'Buzz cut', shaved: 'Shaved' } as const;
export type HairStyle = keyof typeof HAIR_STYLES;

export interface Look {
  /** 0 = feminine structure, 1 = masculine structure */
  structure: number;
  african: number;
  asian: number;
  /** 0 = young adult, 1 = older */
  age: number;
  /** -1 = lean, 1 = full */
  build: number;
  face: Partial<Record<SliderId, number>>;
  skin: string;
  hairStyle: HairStyle;
  hair: string;
  eyes: string;
  outfit: string;
  /** 0 = clean shaven, 1 = short beard */
  beard: number;
}

export const SKINS = ['#e0b299', '#d9a384', '#c98f6c', '#a86e4b', '#7d4c32', '#54321f'];
export const HAIRS = ['#1b1513', '#3a241a', '#6b4226', '#a77a48', '#8a3b1f', '#8d9096', '#dcdad4'];
export const EYES = ['#4a2a17', '#7a5a2c', '#5d7a4a', '#4f7fa8', '#7d8a94'];
export const OUTFITS = ['#10151f', '#1d2b45', '#2b2f36', '#3b2438', '#cfd4db'];

const base: Look = {
  structure: 0, african: 0, asian: 0, age: 0.1, build: 0, face: {}, skin: SKINS[1],
  hairStyle: 'slick', hair: HAIRS[1], eyes: EYES[0], outfit: OUTFITS[0], beard: 0,
};
export const PRESETS: { name: string; look: Look }[] = [
  { name: 'One', look: { ...base, hairStyle: 'ponytail' } },
  { name: 'Two', look: { ...base, structure: 1, hairStyle: 'crop', hair: HAIRS[0], beard: 0.55, skin: SKINS[1], eyes: EYES[3] } },
  { name: 'Three', look: { ...base, african: 0.9, skin: SKINS[4], hair: HAIRS[0], hairStyle: 'buzz' } },
  { name: 'Four', look: { ...base, structure: 1, african: 0.9, skin: SKINS[5], hair: HAIRS[0], hairStyle: 'buzz', beard: 0.4 } },
  { name: 'Five', look: { ...base, asian: 0.9, skin: SKINS[0], hair: HAIRS[0], hairStyle: 'slick' } },
  { name: 'Six', look: { ...base, structure: 1, asian: 0.4, african: 0.15, skin: SKINS[2], hair: HAIRS[0], hairStyle: 'crop', beard: 0.75, age: 0.25 } },
];
export const DEFAULT_LOOK = PRESETS[0].look;
