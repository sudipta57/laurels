import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { eq, and, isNull } from "drizzle-orm";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import {
  account,
  apiKey,
  jwks,
  oauthAccessToken,
  oauthClient,
  oauthClientAssertion,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  session,
  user,
  verification,
  type Database,
} from "@laurels/db";
import { ACCOUNT_SUSPENDED, ADMIN_SIGNUP_REFUSED, isAdmin, WAITLIST_CLOSED, type Config } from "./config.ts";
import { mayEnter } from "./instance.ts";
import { passwordResetEmail, verifyEmailEmail } from "./email.ts";

/** Sends one of the server's own emails (password resets). */
export type SendAuthEmail = (msg: { to: string; subject: string; html: string; text: string }) => Promise<void>;

/** The scope AI apps ask for to use the MCP server: everything the person can do in their projects. */
export const MCP_SCOPE = "laurels";
/** Where AI apps send people to approve access. The dashboard serves it. */
export const CONSENT_PAGE = "/app/oauth/consent";

/** The MCP server's address, which OAuth tokens for it are bound to. */
export const mcpResource = (config: Pick<Config, "publicUrl">) => `${config.publicUrl}/mcp`;

/**
 * Fetches an AI app's client metadata document (CIMD) without following redirects.
 * Fine on Workers, which can't reach private networks; Node passes Better Auth's own
 * version instead, which also refuses private addresses.
 */
export const fetchClientMetadataPlain: ClientMetadataResourceFetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.protocol !== "https:") throw new Error("Client metadata must be served over https");
  return fetch(url, { ...init, redirect: "manual" });
};

/**
 * After a password reset: whoever had the old password may have made API keys or
 * connected AI apps, so those go too. Signing out browsers alone would leave them working.
 */
export async function revokeAppAccess(db: Database, userId: string): Promise<void> {
  const now = new Date();
  await db.delete(apiKey).where(eq(apiKey.userId, userId)).run();
  // MCP checks consent on every request, so this disconnects at once; the tokens are revoked too.
  await db.delete(oauthConsent).where(eq(oauthConsent.userId, userId)).run();
  await db.update(oauthRefreshToken).set({ revoked: now }).where(and(eq(oauthRefreshToken.userId, userId), isNull(oauthRefreshToken.revoked))).run();
  await db.update(oauthAccessToken).set({ revoked: now }).where(and(eq(oauthAccessToken.userId, userId), isNull(oauthAccessToken.revoked))).run();
}

export function createAuth(
  db: Database,
  config: Config,
  opts: {
    fetchClientMetadata?: ClientMetadataResourceFetch;
    sendEmail?: SendAuthEmail;
    /** Runs while the account and its projects still exist; returns what to do once they're gone. */
    beforeDeleteUser?: (userId: string) => Promise<() => Promise<void>>;
  } = {},
) {
  /** Work for after each deletion in progress, by user id. */
  const afterDelete = new Map<string, () => Promise<void>>();
  const scopes = ["openid", "profile", "offline_access", MCP_SCOPE];
  return betterAuth({
    baseURL: config.publicUrl,
    basePath: "/api/auth",
    secret: config.authSecret,
    trustedOrigins: config.trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user,
        session,
        account,
        verification,
        jwks,
        oauthClient,
        oauthResource,
        oauthClientResource,
        oauthRefreshToken,
        oauthAccessToken,
        oauthConsent,
        oauthClientAssertion,
      },
    }),
    // Session JWTs would share the access tokens' signing key: nobody needs them, so they're off.
    disabledPaths: ["/token"],
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      // A reset signs out every device, in case someone else had the old password,
      // and removes the API keys and AI apps such a person could have set up.
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }: { user: { id: string } }) => revokeAppAccess(db, user.id),
      // Only with an email sender: without one, the sign-in page says to ask whoever runs the server.
      ...(opts.sendEmail
        ? {
            sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => {
              await opts.sendEmail!({ to: user.email, ...passwordResetEmail({ link: url }) }).catch((err: unknown) =>
                console.error("[laurels] password reset email failed", err),
              );
            },
          }
        : {}),
    },
    // Confirming an address is asked for only where it matters (joining a team, Ask by email),
    // and only with an email sender: without one, nobody could.
    ...(opts.sendEmail
      ? {
          emailVerification: {
            autoSignInAfterVerification: true,
            expiresIn: 24 * 60 * 60,
            sendVerificationEmail: async ({ user, url }: { user: { email: string }; url: string }) => {
              await opts.sendEmail!({ to: user.email, ...verifyEmailEmail({ link: url }) }).catch((err: unknown) =>
                console.error("[laurels] verification email failed", err),
              );
            },
          },
        }
      : {}),
    // While the waitlist is on, only admins and people invited from the waitlist can make an account
    // or get a session, however they try (password, a social button, an emailed link, an AI app's sign-in).
    databaseHooks: {
      user: {
        create: {
          before: async (u: { email: string }) => {
            // The admin account is made beforehand (pnpm create-admin), never by signing up: otherwise
            // whoever signed up first with that address would run the server.
            if (isAdmin(config, u.email)) throw new APIError("FORBIDDEN", { message: config.waitlist ? WAITLIST_CLOSED : ADMIN_SIGNUP_REFUSED });
            if (!(await mayEnter(db, config, u.email))) throw new APIError("FORBIDDEN", { message: WAITLIST_CLOSED });
          },
        },
      },
      account: {
        create: {
          // Nor can a GitHub or Google sign-in be linked to it: the admin signs in with the password only.
          before: async (a: { userId: string; providerId: string }) => {
            if (a.providerId === "credential") return;
            const u = await db.select({ email: user.email }).from(user).where(eq(user.id, a.userId)).get();
            if (u && isAdmin(config, u.email)) throw new APIError("FORBIDDEN", { message: ADMIN_SIGNUP_REFUSED });
          },
        },
      },
      session: {
        create: {
          before: async (s: { userId: string }) => {
            const u = await db.select({ email: user.email, suspendedAt: user.suspendedAt }).from(user).where(eq(user.id, s.userId)).get();
            if (u?.suspendedAt) throw new APIError("FORBIDDEN", { message: ACCOUNT_SUSPENDED });
            if (!(await mayEnter(db, config, u?.email))) throw new APIError("FORBIDDEN", { message: WAITLIST_CLOSED });
          },
        },
      },
    },
    // People can delete their own account; projects they own, their keys and team places go with it.
    user: {
      deleteUser: {
        enabled: true,
        ...(opts.beforeDeleteUser && {
          beforeDelete: async (user: { id: string }) => {
            afterDelete.set(user.id, await opts.beforeDeleteUser!(user.id));
          },
          afterDelete: async (user: { id: string }) => {
            const run = afterDelete.get(user.id);
            afterDelete.delete(user.id);
            await run?.();
          },
        }),
      },
    },
    socialProviders: {
      ...(config.github ? { github: config.github } : {}),
      ...(config.google ? { google: config.google } : {}),
    },
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      // Makes Laurels the OAuth server AI apps (Claude, ChatGPT…) sign in through for the MCP server.
      mcp({
        loginPage: "/app/",
        consentPage: CONSENT_PAGE,
        resource: mcpResource(config),
        scopes,
        // No grace period for reusing a rotated refresh token.
        refreshTokenReuseInterval: 0,
        // Older AI apps register themselves (RFC 7591); newer ones use a metadata URL as their id (CIMD, below).
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: scopes,
      }),
      cimd({ fetchClientMetadataResource: opts.fetchClientMetadata ?? fetchClientMetadataPlain, metadataProfile: "mcp-2026-07-28" }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
