-- A receipt exists only after the draft and its required protection steps succeed.
CREATE TABLE public.document_draft_save_receipts (
  document_id uuid PRIMARY KEY REFERENCES public.documentos(id) ON DELETE CASCADE,
  request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
  response_data jsonb NOT NULL
);

ALTER TABLE public.document_draft_save_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_draft_save_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.document_draft_save_receipts TO service_role;
