-- Days were in UTC; recompute every rolled-up day with the new time zone
UPDATE "daily_stats" SET "rolled_up_at" = NULL;
