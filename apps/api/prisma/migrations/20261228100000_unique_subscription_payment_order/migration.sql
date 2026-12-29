-- Payments made while confirming a renewal were saved without a place in the
-- ledger (0). Number those ledgers again, oldest line first. Others stay as
-- they are.
UPDATE "subscription_payments" AS p
SET "sequence" = numbered.place
FROM (
  SELECT "id",
         row_number() OVER (
           PARTITION BY "subscriptionId"
           ORDER BY "createdAt", "sequence", "id"
         ) AS place
  FROM "subscription_payments"
  WHERE "subscriptionId" IN (
    SELECT "subscriptionId" FROM "subscription_payments" WHERE "sequence" = 0
    UNION
    SELECT "subscriptionId" FROM "subscription_payments"
    GROUP BY "subscriptionId", "sequence" HAVING count(*) > 1
  )
) AS numbered
WHERE p."id" = numbered."id" AND p."sequence" <> numbered.place;

-- Lines without a place are left out, so that the earlier version of the app,
-- which writes 0 for them, still runs on this database after a rollback.
CREATE UNIQUE INDEX "subscription_payments_subscriptionId_sequence_key" ON "subscription_payments"("subscriptionId", "sequence") WHERE ("sequence" > 0);
