// ============================================================================
// homestead/mind/food.ts -- WHAT IS IN THE FRIDGE AND THE PANTRY: TOTL'S OWN COPY, NOT A SECOND ONE.
//
// (TOTL Homestead, 2026-12-13: "reuse and extend [TOTL's systems] rather than duplicating them".) Galaxy Defenders' mind
// keeps its food items in `mind/food.ts`; TOTL already brought that file over for its reload table's snacks
// (`src/vitals/food/food.ts`, v0.3.100), word for word. The mind reads TOTL's, through this one line, so there is only
// ever one list of foods in the game. (TOTL's writes the mind's `StockKind` out itself: the same three shelves.)
// ============================================================================
export * from '../../vitals/food/food';
