import { z } from "zod";

const source = z.strictObject({
  title: z.string().trim().min(1).max(300),
  url: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password;
    }),
});

export const draftInput = z.strictObject({
  id: z.string().regex(/^[A-Z0-9]{26}$/),
  revision: z.string().min(1).max(1024),
  markdown: z.string().trim().min(1).max(100000),
  model: z.string().trim().min(1).max(100),
  sources: z.array(source).min(1).max(20),
});
