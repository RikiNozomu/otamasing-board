import { z } from "zod";

/**
 * Horses on the board: saddle-number colours and nations as in otamasing-broadcast-shared (lib/colors,
 * lib/nations), plus Australia, and the part of the broadcast's compact race JSON the board imports.
 */
export const NUMBER_SCHEMES = ["jp", "us", "fr", "hk", "uk", "au"] as const;
export type NumberScheme = (typeof NUMBER_SCHEMES)[number];
export const SCHEME_TH: Record<NumberScheme, string> = {
  jp: "ญี่ปุ่น (สีซอง JRA)",
  us: "อเมริกา",
  fr: "ฝรั่งเศส",
  hk: "ฮ่องกง",
  uk: "อังกฤษ",
  au: "ออสเตรเลีย",
};

/** Background, number and edge colour of a saddle number. */
export type NumberColors = { bg: string; fg: string; edge: string };

/** JRA bracket (waku) colours 1–8. */
const JRA: Record<number, [string, string]> = {
  1: ["#FFFFFF", "#000000"], 2: ["#000000", "#FFFFFF"], 3: ["#E8392A", "#FFFFFF"], 4: ["#1239B5", "#FFFFFF"],
  5: ["#FFEF3A", "#000000"], 6: ["#8CD43A", "#FFFFFF"], 7: ["#EE7330", "#FFFFFF"], 8: ["#E672A8", "#FFFFFF"],
};
/** US saddle towel colours 1–24. */
const US: Record<number, [string, string]> = {
  1: ["#E23419", "#FFFFFF"], 2: ["#FFFFFF", "#000000"], 3: ["#0F147C", "#FFFFFF"], 4: ["#F8EF4A", "#000000"],
  5: ["#4CB632", "#FFFFFF"], 6: ["#000000", "#FFED0D"], 7: ["#E26E35", "#000000"], 8: ["#DE72A6", "#000000"],
  9: ["#70E2E3", "#000000"], 10: ["#4D2F6D", "#FFFFFF"], 11: ["#C0BEC3", "#E23419"], 12: ["#92D43F", "#000000"],
  13: ["#382B1B", "#FFFFFF"], 14: ["#5D302B", "#FFED0D"], 15: ["#B5AC81", "#000000"], 16: ["#A3CDF7", "#E23419"],
  17: ["#101B2D", "#FFFFFF"], 18: ["#102214", "#FFED0D"], 19: ["#10137E", "#E23419"], 20: ["#E46FA3", "#FFED0D"],
  21: ["#B5B3DB", "#0F147C"], 22: ["#21446A", "#FFFFFF"], 23: ["#C4D8CF", "#000000"], 24: ["#3F4A2A", "#FFFFFF"],
};

/**
 * JRA bracket of horse `no` in a field of `n`: up to 8 runners each has its own bracket; above that the extra
 * horses go to the LAST brackets first (9 runners: bracket 8 holds 8 and 9).
 */
export function bracket(no: number, n: number): number {
  if (n <= 8) return Math.min(Math.max(no, 1), 8);
  const base = Math.floor(n / 8);
  const extra = n % 8;
  let acc = 0;
  for (let b = 1; b <= 8; b++) {
    acc += base + (b > 8 - extra ? 1 : 0);
    if (no <= acc) return b;
  }
  return 8;
}

/** The colours of saddle number `no` in a field of `field` horses. */
export function schemeColors(scheme: NumberScheme, no: number, field: number): NumberColors {
  const pair = (p: [string, string] | undefined, edge = "#0A056B"): NumberColors => ({ bg: p?.[0] ?? "#5A5F8C", fg: p?.[1] ?? "#FFFFFF", edge });
  switch (scheme) {
    case "jp":
      return pair(JRA[bracket(no, field)]);
    case "us":
      return pair(US[no]);
    case "fr":
      return pair(["#C00F0C", "#FFFFFF"], "#FFFFFF");
    case "hk":
      return pair(["#FFFFFF", "#135B33"], "#135B33");
    case "uk":
      return pair(["#0B0069", "#FFFFFF"], "#FFFFFF");
    case "au":
      return pair(["#FFFFFF", "#000000"], "#000000");
  }
}

/** The nations the broadcast's flag picker lists, then Thailand: [ISO code, Thai name]. */
export const NATIONS: readonly (readonly [string, string])[] = [
  ["JP", "ญี่ปุ่น"], ["AR", "อาร์เจนตินา"], ["IT", "อิตาลี"], ["BE", "เบลเยียม"], ["US", "สหรัฐอเมริกา"], ["HK", "ฮ่องกง"],
  ["PR", "เปอร์โตริโก"], ["BB", "บาร์เบโดส"], ["IE", "ไอร์แลนด์"], ["DE", "เยอรมนี"], ["PA", "ปานามา"], ["GB", "สหราชอาณาจักร"],
  ["FR", "ฝรั่งเศส"], ["VE", "เวเนซุเอลา"], ["AU", "ออสเตรเลีย"], ["NZ", "นิวซีแลนด์"], ["DO", "โดมินิกัน"], ["CA", "แคนาดา"],
  ["AE", "สหรัฐอาหรับเอมิเรตส์"], ["MX", "เม็กซิโก"], ["ZA", "แอฟริกาใต้"], ["CL", "ชิลี"], ["PE", "เปรู"], ["TH", "ไทย"],
];

const text = (max: number) => z.string().trim().max(max);
const country = z
  .string()
  .regex(/^[A-Za-z]{2}$/)
  .transform((c) => c.toUpperCase())
  .or(z.literal(""))
  .catch("");

/** A runner of a compact race file: only what the board shows. Unknown fields are ignored. */
const runner = z.object({
  number: z.number().int().min(1).max(30),
  name: text(60),
  jockey: text(60).catch(""),
  horseCountry: country.optional(),
  jockeyCountry: country.optional(),
});
const race = z.object({
  name: text(120).catch(""),
  course: text(60).catch(""),
  surface: z.enum(["Turf", "Dirt"]).optional().catch(undefined),
  distanceM: z.number().int().min(800).max(4300).optional().catch(undefined),
  runners: z.array(runner).max(30),
});
/** The broadcast's compact race JSON (otamasing-broadcast-compact), as far as the board reads it. */
export const compactFile = z.object({ races: z.array(race).min(1).max(100) });
export type CompactRace = z.infer<typeof race>;
export type CompactRunner = z.infer<typeof runner>;
