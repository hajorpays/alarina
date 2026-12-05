-- ADR 0022: invitations can be emailed. Additive; existing rows are unchanged.
ALTER TYPE "InvitationChannel" ADD VALUE 'EMAIL';
