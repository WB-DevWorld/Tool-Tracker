-- Who an invitation link is meant for, and the branch and department the
-- new member starts in.
ALTER TABLE "workspace_invitations" ADD COLUMN "name" VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE "workspace_invitations" ADD COLUMN "email" VARCHAR(254);
ALTER TABLE "workspace_invitations" ADD COLUMN "branch" VARCHAR(80);
ALTER TABLE "workspace_invitations" ADD COLUMN "department" VARCHAR(160);
