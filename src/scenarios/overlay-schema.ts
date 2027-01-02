import { z } from 'zod';
import { EventSchema } from '../schemas/event';
import { EpochSchema } from '../schemas/epoch';
import { GrowthProfileSchema } from '../schemas/account';
import { AssumptionProfileSchema } from '../schemas/assumption';

/**
 * A scenario overlay is a validated patch document against PlanData. The AI proposes
 * one; merge-scenario applies it purely; apply-to-db writes the diff transactionally.
 *
 * Drafts omit ids: those are assigned at merge time, so the model can never
 * invent or collide with entity ids.
 */
export const OverlayEventSchema = EventSchema.omit({ id: true });
export const OverlayEpochSchema = EpochSchema.omit({ id: true });

const hasKeys = (v: Record<string, unknown>) => Object.keys(v).length > 0;

export const OverlayEpochChangeSchema = z.object({
  epochId: z.string().uuid(),
  changes: OverlayEpochSchema.partial().refine(hasKeys, 'changes must include at least one field'),
});

export const OverlayEventChangeSchema = z.object({
  eventId: z.string().uuid(),
  changes: OverlayEventSchema.partial().refine(hasKeys, 'changes must include at least one field'),
});

export const OverlayAccountChangeSchema = z.object({
  accountId: z.string().uuid(),
  changes: z
    .object({
      returnRate: z.number().optional(),
      interestRate: z.number().optional(),
      /** Liability borrowable cap in dollars. 0 models "product unavailable" (no further draws). */
      creditLimit: z.number().optional(),
      /** Opening balance in dollars at the plan's first forecast year. Relevant for every
       *  account type: assets/liabilities/super open from it, income/expense accounts use it
       *  as the prior-year inflow baseline. */
      initialValue: z.number().optional(),
      growthProfile: GrowthProfileSchema.optional(),
    })
    .refine(hasKeys, 'changes must include at least one field'),
});

export const OverlayPersonChangeSchema = z.object({
  personId: z.string().uuid(),
  retirementYear: z.number().int(),
});

export const OverlayAssumptionsSchema = z.object({
  cpi: AssumptionProfileSchema.partial().optional(),
  startYear: z.number().int().optional(),
  endYear: z.number().int().optional(),
});

export const ScenarioOverlaySchema = z
  .object({
    name: z.string().min(1, 'name is required'),
    description: z.string().optional(),
    epochs: z
      .object({
        add: z.array(OverlayEpochSchema).optional(),
        modify: z.array(OverlayEpochChangeSchema).optional(),
        remove: z.array(z.string().uuid()).optional(),
      })
      .optional(),
    events: z
      .object({
        add: z.array(OverlayEventSchema).optional(),
        modify: z.array(OverlayEventChangeSchema).optional(),
        remove: z.array(z.string().uuid()).optional(),
      })
      .optional(),
    accounts: z.array(OverlayAccountChangeSchema).optional(),
    persons: z.array(OverlayPersonChangeSchema).optional(),
    assumptions: OverlayAssumptionsSchema.optional(),
  })
  .refine(
    (o) =>
      (o.epochs &&
        ((o.epochs.add?.length ?? 0) + (o.epochs.modify?.length ?? 0) + (o.epochs.remove?.length ?? 0) > 0)) ||
      (o.events &&
        ((o.events.add?.length ?? 0) + (o.events.modify?.length ?? 0) + (o.events.remove?.length ?? 0) > 0)) ||
      (o.accounts?.length ?? 0) > 0 ||
      (o.persons?.length ?? 0) > 0 ||
      o.assumptions !== undefined,
    { message: 'Overlay must contain at least one operation' },
  );

export type OverlayEvent = z.infer<typeof OverlayEventSchema>;
export type OverlayEpoch = z.infer<typeof OverlayEpochSchema>;
export type OverlayEpochChange = z.infer<typeof OverlayEpochChangeSchema>;
export type OverlayEventChange = z.infer<typeof OverlayEventChangeSchema>;
export type OverlayAccountChange = z.infer<typeof OverlayAccountChangeSchema>;
export type OverlayPersonChange = z.infer<typeof OverlayPersonChangeSchema>;
export type ScenarioOverlay = z.infer<typeof ScenarioOverlaySchema>;
