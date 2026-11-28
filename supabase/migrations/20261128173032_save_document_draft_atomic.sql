CREATE OR REPLACE FUNCTION public.save_document_draft_atomic(
  p_document jsonb,
  p_request_digest text,
  p_actor_email text,
  p_legal_hold jsonb,
  p_view_access jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  draft public.documentos%ROWTYPE;
  saved public.documentos%ROWTYPE;
  receipt public.document_draft_save_receipts%ROWTYPE;
  hold_id uuid;
  legacy_request_role text;
  jwt_request_role text;
BEGIN
  IF p_legal_hold IS NOT NULL THEN
    legacy_request_role := NULLIF(current_setting('request.jwt.claim.role', true), '');
    jwt_request_role := NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'role';
    IF current_user <> 'service_role'
       OR COALESCE(jwt_request_role, legacy_request_role) IS DISTINCT FROM 'service_role'
       OR COALESCE(legacy_request_role, 'service_role') <> 'service_role' THEN
      RAISE EXCEPTION 'LEGAL_HOLD_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
    END IF;
  END IF;

  draft := jsonb_populate_record(NULL::public.documentos, p_document);

  INSERT INTO public.documentos (
    owner_id, workspace_id, documento_id, file_hash_sha256,
    file_name, file_size, file_type, nombre,
    descripcion, numero_oficio, grupo_tipo_documento_id, tipo_documento_id,
    otro_tipo_documento, ruta_guardado, etiquetas_ids, estado,
    ultimo_paso, participation_order, participant_mode, participantes,
    tiene_vencimiento, fecha_vencimiento, fecha_vencimiento_timezone, tiene_codigo_acceso,
    proteccion_firmado, impedir_impresion, evitar_copia_texto, impedir_modificacion,
    impedir_extraccion, evitar_montaje, recordatorio_frecuencia, es_urgente,
    priority, es_publico, sello_digital, sello_ubicacion,
    estampa_autenticacion, blockchain_evidence_enabled, metadatos_adicionales, campos_solicitados,
    source_template_id, additional_metadata
  ) VALUES (
    draft.owner_id, draft.workspace_id, draft.documento_id, draft.file_hash_sha256,
    draft.file_name, draft.file_size, draft.file_type, draft.nombre,
    draft.descripcion, draft.numero_oficio, draft.grupo_tipo_documento_id, draft.tipo_documento_id,
    draft.otro_tipo_documento, draft.ruta_guardado, draft.etiquetas_ids, 'borrador',
    draft.ultimo_paso, draft.participation_order, draft.participant_mode, draft.participantes,
    draft.tiene_vencimiento, draft.fecha_vencimiento, draft.fecha_vencimiento_timezone, draft.tiene_codigo_acceso,
    draft.proteccion_firmado, draft.impedir_impresion, draft.evitar_copia_texto, draft.impedir_modificacion,
    draft.impedir_extraccion, draft.evitar_montaje, draft.recordatorio_frecuencia, draft.es_urgente,
    draft.priority, draft.es_publico, draft.sello_digital, draft.sello_ubicacion,
    draft.estampa_autenticacion, draft.blockchain_evidence_enabled, draft.metadatos_adicionales, draft.campos_solicitados,
    draft.source_template_id, COALESCE(draft.additional_metadata, '[]'::jsonb)
  )
  ON CONFLICT (documento_id) DO NOTHING
  RETURNING * INTO saved;

  IF NOT FOUND THEN
    SELECT r.* INTO receipt
    FROM public.documentos AS d
    JOIN public.document_draft_save_receipts AS r ON r.document_id = d.id
    WHERE d.documento_id = draft.documento_id
      AND d.owner_id = draft.owner_id
      AND d.workspace_id IS NOT DISTINCT FROM draft.workspace_id
      AND d.estado = 'borrador'
      AND d.deleted_at IS NULL
      AND r.request_digest = p_request_digest;

    IF FOUND THEN
      RETURN jsonb_build_object('data', receipt.response_data);
    END IF;
    RETURN jsonb_build_object('conflict', true);
  END IF;

  IF p_legal_hold IS NOT NULL THEN
    -- The existing Legal Hold routine reads the legacy setting. Carry the verified
    -- PostgREST service role into that setting only for this call.
    IF legacy_request_role IS NULL THEN
      PERFORM set_config('request.jwt.claim.role', jwt_request_role, true);
    END IF;
    SELECT h.id INTO hold_id
    FROM public.activate_document_legal_hold(
      p_document_id => saved.id,
      p_reason_code => p_legal_hold->>'reason_code',
      p_reason_label => p_legal_hold->>'reason_label',
      p_actor_id => saved.owner_id,
      p_actor_email => p_actor_email,
      p_case_reference => p_legal_hold->>'case_reference',
      p_notes => p_legal_hold->>'notes',
      p_review_at => (p_legal_hold->>'review_at')::timestamptz,
      p_request_id => p_legal_hold->>'request_id',
      p_ip_address => (p_legal_hold->>'ip_address')::inet,
      p_user_agent => p_legal_hold->>'user_agent'
    ) AS h;
    IF legacy_request_role IS NULL THEN
      PERFORM set_config('request.jwt.claim.role', '', true);
    END IF;
  END IF;

  IF p_view_access IS NOT NULL THEN
    PERFORM public.configure_document_view_access(
      p_document_id => saved.id,
      p_tenant_id => COALESCE(saved.workspace_id, saved.owner_id),
      p_document_owner_id => saved.owner_id,
      p_actor_id => saved.owner_id,
      p_actor_email => p_actor_email,
      p_code => p_view_access->>'code',
      p_request_id => p_view_access->>'request_id',
      p_ip_address => (p_view_access->>'ip_address')::inet,
      p_user_agent => p_view_access->>'user_agent'
    );
  END IF;

  INSERT INTO public.document_draft_save_receipts (document_id, request_digest, response_data)
  VALUES (saved.id, p_request_digest, to_jsonb(saved));

  RETURN jsonb_build_object('data', to_jsonb(saved), 'legal_hold_id', hold_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.save_document_draft_atomic(jsonb, text, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_document_draft_atomic(jsonb, text, text, jsonb, jsonb)
  TO service_role;
