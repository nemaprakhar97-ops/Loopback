-- Earlier versions stored an overall outcome of "No response" with the tracker
-- stage "Interviewing", so ghosted processes looked active. Move exactly those
-- records to the new "No reply" stage. Only the stage field changes; the
-- original outcome stays in the record, so this can be reversed with:
-- UPDATE interviews SET payload = json_set(payload, '$.stage', 'Interviewing')
--   WHERE json_extract(payload, '$.stage') = 'No reply' AND json_extract(payload, '$.result') = 'No response';
UPDATE interviews
SET payload = json_set(payload, '$.stage', 'No reply')
WHERE json_extract(payload, '$.result') = 'No response'
  AND json_extract(payload, '$.stage') = 'Interviewing';
