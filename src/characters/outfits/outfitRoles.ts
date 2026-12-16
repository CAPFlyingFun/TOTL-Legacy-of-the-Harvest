/* =====================================================================
   v0.3.129 WHICH OUTFITS TOTL USES, AND WHERE (Joshua, 2026-12-16).
   ---------------------------------------------------------------------
   "All the ones (M1-M6) for both (male/female) at home, and the 3 A.R.C.H.'s for combat... obviously color will follow
   the team." "Hide from the game, but leave in the Repo in case I want to add them back in later." "The names are for
   GDM, need to use the names for TOTL." "No weapons or belts at home ... save that for the arena."

   ROLES: 'home' (the Homestead) and 'combat' (the arena: League and Test Battle). An outfit with no role here is kept in
   public/clothing/ (the library as copied from GDM) but not offered in the game. Nathan's casual set (J1-J6) and his
   A.R.C.H. Cavern Explorer and Field Operative are not made yet: they are added here when GDM makes them.
   TITLE: the name TOTL shows (GDM's catalog names carry its own codes, "(casual M1)").
   AT HOME the pieces of an outfit that are a belt, a holster or a pouch are not worn (`armedPiece`).
   ===================================================================== */

export type OutfitRole = 'home' | 'combat';

/** The outfits TOTL offers: their role and TOTL's name for them, by their folder in public/clothing/. */
export const OUTFIT_ROLES: Readonly<Record<string, { readonly role: OutfitRole; readonly title: string }>> = {
  // Aurora at home
  'Female/Tech-Tee-And-Leggings-Casual-M1': { role: 'home', title: 'Tech Tee & Leggings' },
  'Female/Explorer-Tank-Set-Casual-M2': { role: 'home', title: 'Explorer Tank Set' },
  'Female/Zip-Top-And-Leggings-Casual-M3': { role: 'home', title: 'Zip Top & Leggings' },
  'Female/Utility-Romper-Casual-M4': { role: 'home', title: 'Utility Romper' },
  'Female/Casual-Jacket-Set-Casual-M5': { role: 'home', title: 'Casual Jacket Set' },
  'Female/Field-Casual-Casual-M6': { role: 'home', title: 'Field Casual' },
  // Aurora in combat (the team's colour)
  'Female/ARCH-Research-Suit-M1': { role: 'combat', title: 'A.R.C.H. Research Suit' },
  'Female/Subterranean-Explorer-M2': { role: 'combat', title: 'Subterranean Explorer' },
  'Female/Stealth-Operative-M3': { role: 'combat', title: 'Stealth Operative' },
  // Nathan in combat (the team's colour)
  'Male/Black-Suit-Any-Colour': { role: 'combat', title: 'A.R.C.H. Engineer Suit' },
};

export const roleOf = (folder: string): OutfitRole | null => OUTFIT_ROLES[folder]?.role ?? null;
export const titleOf = (folder: string, fallback: string): string => OUTFIT_ROLES[folder]?.title ?? fallback;

/** A piece of an outfit not worn at home: its belt and straps, holsters, pouches. */
export const armedPiece = (name: string): boolean => /belt|strap|holster|pouch|clip/i.test(name);
