-- App Store review only (docs/app-store-submission.md): Apple's reviewer and fictional demo people,
-- who only ever see each other and never a real member.
ALTER TABLE "users" ADD COLUMN "review_demo" BOOLEAN NOT NULL DEFAULT false;
