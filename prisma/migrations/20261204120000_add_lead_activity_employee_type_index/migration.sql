-- Speeds up the dashboard stats query, which filters LeadActivity by
-- employeeId (not null) + type (CALL/WHATSAPP/EMAIL/...) with no index
-- backing that filter today.
CREATE INDEX "LeadActivity_employeeId_type_idx" ON "LeadActivity"("employeeId", "type");
