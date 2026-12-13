-- ==============================================================================
-- Device sync queue: which employee each terminal command is for, so the Devices page can show
-- what "Sync Users" sent to a terminal and whether the terminal accepted it, and the employee's
-- state on the terminal (device_users.sync_status) can follow the terminal's answer.
-- Statuses: pending -> sent -> completed / failed; "replaced" when a new sync supersedes it.
-- Idempotent.
-- ==============================================================================
ALTER TABLE device_commands ADD COLUMN IF NOT EXISTS user_id UUID;
CREATE INDEX IF NOT EXISTS idx_device_commands_device_status ON device_commands (device_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_commands_device_user ON device_commands (device_id, user_id) WHERE user_id IS NOT NULL;

-- Commands queued before this change: link them to the employee by the Pin in the command.
UPDATE device_commands dc
SET user_id = du.user_id
FROM device_users du
WHERE dc.user_id IS NULL
  AND dc.command_type IN ('SYNC_USER', 'AUTHORIZE_USER')
  AND du.device_id = dc.device_id
  AND du.enrollment_number = substring(dc.command_content from 'Pin=([0-9]+)');

-- Employees on terminals take the state of their latest sync (synced / failed / pending).
UPDATE device_users du
SET sync_status = s.state,
    last_synced_at = CASE WHEN s.state = 'synced' THEN COALESCE(s.executed, du.last_synced_at) ELSE du.last_synced_at END,
    updated_at = CURRENT_TIMESTAMP
FROM (
  SELECT device_id, user_id,
         CASE WHEN bool_or(status = 'failed') THEN 'failed'
              WHEN bool_and(status = 'completed') THEN 'synced'
              ELSE 'pending' END AS state,
         max(executed_at) AS executed
  FROM (
    SELECT dc.*, max(created_at) OVER (PARTITION BY device_id, user_id) AS latest
    FROM device_commands dc
    WHERE user_id IS NOT NULL AND status <> 'replaced'
  ) x
  WHERE created_at > latest - INTERVAL '60 seconds'
  GROUP BY device_id, user_id
) s
WHERE du.device_id = s.device_id AND du.user_id = s.user_id AND du.sync_status IS DISTINCT FROM s.state;
