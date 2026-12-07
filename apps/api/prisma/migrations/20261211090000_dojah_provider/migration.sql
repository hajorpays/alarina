-- ADR 0047: Dojah (NIN + selfie on its hosted flow) as the identity-verification provider.
ALTER TYPE "VerificationProvider" ADD VALUE IF NOT EXISTS 'DOJAH';
