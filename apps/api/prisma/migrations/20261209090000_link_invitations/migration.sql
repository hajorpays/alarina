-- ADR 0045: an invitation shared as a link, with no contact details.
ALTER TYPE "InvitationChannel" ADD VALUE IF NOT EXISTS 'LINK';
