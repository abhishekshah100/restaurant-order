// zod/mini: the same rules without the full library's every-language messages (~80 KB gz).
import * as z from 'zod/mini';

// No eval: the site's Content-Security-Policy forbids it (scripts/add-csp.mjs), so zod doesn't
// even try (trying is reported as a policy violation).
z.config({ jitless: true });

/** Validation messages for the admin login form (content: `adminLogin.validation`). */
export interface AdminLoginMessages {
  identityRequired: string;
  identityInvalid: string;
  passwordRequired: string;
}

/** A mobile number in international form: an optional "+", then 10–15 digits (spaces, dashes and brackets allowed). */
const isPhone = (value: string) => /^\+?\d{10,15}$/.test(value.replace(/[\s()-]/g, ''));

/**
 * An email address or a mobile number from any region. Only the shape is checked here; the
 * server decides whether it belongs to an account.
 */
export const isAdminIdentity = (value: string) =>
  z.email().safeParse(value).success || isPhone(value);

export const adminLoginSchema = (messages: AdminLoginMessages) =>
  z.object({
    identity: z
      .string()
      .check(
        z.trim(),
        z.minLength(1, { message: messages.identityRequired, abort: true }),
        z.refine(isAdminIdentity, messages.identityInvalid),
      ),
    password: z.string().check(z.minLength(1, messages.passwordRequired)),
  });

export type AdminLoginValues = z.infer<ReturnType<typeof adminLoginSchema>>;
