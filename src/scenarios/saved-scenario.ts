import { z } from 'zod';
import { ScenarioOverlaySchema } from './overlay-schema';

/**
 * A user-saved scenario: an overlay plus the identity of the plan it was created
 * against. Scenarios are stored separately from the live plan and applied in
 * memory (non-destructively) when previewing or comparing.
 */
export const SavedScenarioSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  description: z.string().optional(),
  overlay: ScenarioOverlaySchema,
  /** Hash of the plan the overlay was created from; used to flag stale scenarios. */
  basePlanHash: z.string(),
  /** Chart line colour (hex). */
  color: z.string().optional(),
  /** Manual display order (ascending). Scenarios without it sort first, newest first. */
  order: z.number().int().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type SavedScenario = z.infer<typeof SavedScenarioSchema>;
