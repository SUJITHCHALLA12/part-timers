import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON
} from "@simplewebauthn/server";
import type { WebAuthnConfig } from "../../config";
import { ApiError } from "../../errors";
import type { AuthUser } from "./auth.repository";
import type { LoginResult } from "./auth.service";
import type { PasskeyCredential, PasskeyRepository } from "./passkey.repository";

export const PASSKEY_CHALLENGE_TTL_SECONDS = 5 * 60;

export interface WebAuthnLib {
  generateRegistrationOptions: typeof generateRegistrationOptions;
  verifyRegistrationResponse: typeof verifyRegistrationResponse;
  generateAuthenticationOptions: typeof generateAuthenticationOptions;
  verifyAuthenticationResponse: typeof verifyAuthenticationResponse;
}

const defaultLib: WebAuthnLib = {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse
};

export interface PasskeyServiceOptions {
  repository: PasskeyRepository;
  config: WebAuthnConfig;
  getUserById: (id: string) => Promise<AuthUser | null>;
  issueSession: (user: AuthUser) => Promise<LoginResult>;
  lib?: WebAuthnLib;
  now?: () => Date;
}

const unavailable = () =>
  new ApiError(503, "PASSKEY_UNAVAILABLE", "Passkey sign-in is temporarily unavailable");
const invalid = () =>
  new ApiError(401, "PASSKEY_INVALID", "That passkey could not be verified; try again");

export class PasskeyService {
  private lib: WebAuthnLib;
  private now: () => Date;

  constructor(private options: PasskeyServiceOptions) {
    this.lib = options.lib ?? defaultLib;
    this.now = options.now ?? (() => new Date());
  }

  private requireConfigured(): { rpId: string; rpName: string; origins: string[] } {
    const { rpId, rpName, origins } = this.options.config;
    // Production without RP ID/origins fails closed; OTP remains available.
    if (!rpId || origins.length === 0) throw unavailable();
    return { rpId, rpName, origins };
  }

  private async storeChallenge(
    userId: string | null,
    type: "registration" | "authentication",
    challenge: string
  ): Promise<string> {
    const row = await this.options.repository.createChallenge({
      userId, challenge, type,
      expiresAt: new Date(this.now().getTime() + PASSKEY_CHALLENGE_TTL_SECONDS * 1000)
    });
    return row.id;
  }

  async registrationOptions(user: AuthUser) {
    const { rpId, rpName } = this.requireConfigured();
    const existing = await this.options.repository.listCredentials(user.id);
    const options = await this.lib.generateRegistrationOptions({
      rpName,
      rpID: rpId,
      // Opaque user handle: never put phone numbers in passkey metadata.
      userName: user.displayName ?? "Part-Timers user",
      userID: new TextEncoder().encode(user.id),
      attestationType: "none",
      excludeCredentials: existing.map((c) => ({
        id: c.credentialId,
        transports: c.transports as never
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        // Passkey creation/login use the device screen lock or biometric;
        // no OTP is involved in the passkey flow.
        userVerification: "required"
      }
    });
    const challengeId = await this.storeChallenge(user.id, "registration", options.challenge);
    return { challenge_id: challengeId, options };
  }

  async verifyRegistration(
    user: AuthUser,
    challengeId: string,
    response: RegistrationResponseJSON,
    name?: string
  ): Promise<PasskeyCredential> {
    const { rpId, origins } = this.requireConfigured();
    const challenge = await this.options.repository.consumeChallenge({
      id: challengeId, type: "registration", userId: user.id, now: this.now()
    });
    if (!challenge) throw invalid();
    let verification;
    try {
      verification = await this.lib.verifyRegistrationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origins,
        expectedRPID: rpId,
        requireUserVerification: true
      });
    } catch {
      throw invalid();
    }
    if (!verification.verified || !verification.registrationInfo) throw invalid();
    const info = verification.registrationInfo;
    try {
      return await this.options.repository.createCredential({
        userId: user.id,
        credentialId: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey),
        counter: info.credential.counter,
        transports: (response.response.transports ?? []) as string[],
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
        name: name?.trim() ? name.trim().slice(0, 80) : null
      });
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        throw new ApiError(409, "PASSKEY_EXISTS", "This passkey is already registered");
      }
      throw err;
    }
  }

  async loginOptions() {
    const { rpId } = this.requireConfigured();
    const options = await this.lib.generateAuthenticationOptions({
      rpID: rpId,
      // Discoverable credentials: the device offers the user's passkey.
      allowCredentials: [],
      userVerification: "required"
    });
    const challengeId = await this.storeChallenge(null, "authentication", options.challenge);
    return { challenge_id: challengeId, options };
  }

  async verifyLogin(
    challengeId: string,
    response: AuthenticationResponseJSON
  ): Promise<LoginResult> {
    const { rpId, origins } = this.requireConfigured();
    const challenge = await this.options.repository.consumeChallenge({
      id: challengeId, type: "authentication", userId: null, now: this.now()
    });
    if (!challenge) throw invalid();
    const credential = await this.options.repository
      .findCredentialByCredentialId(response.id);
    if (!credential) throw invalid();
    let verification;
    try {
      verification = await this.lib.verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origins,
        expectedRPID: rpId,
        credential: {
          id: credential.credentialId,
          publicKey: new Uint8Array(credential.publicKey),
          counter: credential.counter,
          transports: credential.transports as never
        },
        requireUserVerification: true
      });
    } catch {
      throw invalid();
    }
    if (!verification.verified) throw invalid();
    const { newCounter, credentialBackedUp } = verification.authenticationInfo;
    // Clone detection: a counter that goes backwards (synced passkeys
    // legitimately report 0 forever) means a copied authenticator.
    if (newCounter <= credential.counter &&
        !(newCounter === 0 && credential.counter === 0)) {
      throw invalid();
    }
    const user = await this.options.getUserById(credential.userId);
    if (!user) throw invalid();
    await this.options.repository.updateCredentialAfterLogin(
      credential.id, newCounter, credentialBackedUp);
    return this.options.issueSession(user);
  }

  async list(userId: string): Promise<PasskeyCredential[]> {
    return this.options.repository.listCredentials(userId);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.options.repository.deleteCredential(userId, id);
    if (!deleted) throw new ApiError(404, "NOT_FOUND", "Passkey not found");
  }
}
