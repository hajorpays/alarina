-- ADR 0036: a circle never exists without people. Close every circle that has nobody in it:
-- no member, and no friend still deciding (invited) or waiting (requested).
-- Passes, visit requests, Spotlights and pending likes in those circles go with them (cascade);
-- matches and their chats don't depend on the circle and are kept.
DELETE FROM "circles" c
WHERE NOT EXISTS (
  SELECT 1 FROM "circle_members" m
  WHERE m."circle_id" = c."id" AND m."status" IN ('ACTIVE', 'INVITED', 'REQUESTED')
);
