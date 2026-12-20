ALTER TABLE "project_members" ADD COLUMN "edit_requested_at" timestamp with time zone;--> statement-breakpoint
-- Invite links give view access only from now on; people who joined through an edit link keep their role
DELETE FROM "project_invites" WHERE "role" = 'editor';
