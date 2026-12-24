/**
 * Written by `scripts/build.mjs`: the editor, packed (see `pack.ts`), and a
 * name for this particular pack, so a plugin update unpacks again.
 */
declare module "archyne:app-pack" {
  export const PACK: string;
  export const PACK_ID: string;
}
