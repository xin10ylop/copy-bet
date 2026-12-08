"use client";
import { createContext } from "react";

/**
 * True once a Showcase deck has finished dealing its cards into a row. The animations inside the cards wait
 * for it, so they don't all start at the same moment as the deal (that pile-up made the page stutter).
 * Defaults to true for art used outside a deck.
 */
export const DealtContext = createContext(true);
