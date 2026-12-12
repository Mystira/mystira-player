import { z } from 'zod';
import { RegionSchema } from './node-base';
import { MediaUrlSchema } from './media-url';

/**
 * The themed home an Engine may return from `getHome` (tech spec, "Engine interface"). Its doors are tap regions on the
 * background picture, so they parse through the same RegionSchema as hotspot spots and count targets. No Player view
 * renders a hub yet; whatever first reads `getHome` must parse its `hub` with this schema before drawing any door.
 */
export const HubSchema = z.object({
  background: z.object({ imageUrl: MediaUrlSchema, alt: z.string() }),
  doors: z.array(z.object({ activityId: z.string().min(1), region: RegionSchema, label: z.string().trim().min(1) })),
  keys: z.array(z.object({ activityId: z.string().min(1), label: z.string().trim().min(1), iconUrl: MediaUrlSchema })).optional(),
});
export type Hub = z.infer<typeof HubSchema>;
