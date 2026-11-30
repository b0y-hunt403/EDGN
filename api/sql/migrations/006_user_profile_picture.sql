-- Add profile picture reference to platform_user
ALTER TABLE platform_user
  ADD COLUMN IF NOT EXISTS avatar_document_id UUID REFERENCES document(id) ON DELETE SET NULL;
