import { z } from "zod";
export const details = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.int().min(0).max(5),
  icon: z.int().min(0).max(11),
});
export const habit = details.extend({
  id: z.uuid(),
  days: z.record(z.iso.date(), z.int().min(1).max(99)),
});
export type Habit = z.infer<typeof habit>;
export const account = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(256),
});
