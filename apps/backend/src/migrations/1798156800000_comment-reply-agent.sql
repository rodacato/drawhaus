-- Name of the API key that wrote the reply; NULL when a person wrote it in the app
ALTER TABLE comment_replies ADD COLUMN IF NOT EXISTS agent_name TEXT;
