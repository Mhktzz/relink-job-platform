-- Tabel pesan koordinasi & chat realtime antara Perusahaan (UMKM) dan Mitra Pekerja
CREATE TABLE IF NOT EXISTS public.task_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_msg_id TEXT UNIQUE,
  room_key TEXT NOT NULL,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  task_code TEXT,
  task_title TEXT,
  client_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  client_name TEXT,
  worker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  worker_name TEXT,
  sender_id TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('klien', 'mitra')),
  sender_name TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'guidance', 'checklist_update', 'system')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_task_messages_room_created
  ON public.task_messages (room_key, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_task_messages_client_created
  ON public.task_messages (client_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_messages_worker_created
  ON public.task_messages (worker_id, created_at DESC);

ALTER TABLE public.task_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.task_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.task_messages TO authenticated;

DROP POLICY IF EXISTS "Peserta tugas dapat membaca pesan chat" ON public.task_messages;
DROP POLICY IF EXISTS "Peserta tugas dapat mengirim pesan chat" ON public.task_messages;
DROP POLICY IF EXISTS "Peserta tugas dapat memperbarui status baca pesan" ON public.task_messages;

CREATE POLICY "Peserta tugas dapat membaca pesan chat"
  ON public.task_messages FOR SELECT TO authenticated
  USING (
    sender_id = (select auth.uid())::text
    OR client_id = (select auth.uid())
    OR worker_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE (t.id = task_messages.task_id OR t.task_code = task_messages.task_code)
        AND (
          t.client_id = (select auth.uid())
          OR t.worker_id = (select auth.uid())
          OR (t.worker_id IS NULL AND t.status IN ('open', 'in_progress'))
        )
    )
  );

CREATE POLICY "Peserta tugas dapat mengirim pesan chat"
  ON public.task_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (select auth.uid())::text
    AND (
      client_id = (select auth.uid())
      OR worker_id = (select auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.tasks t
        WHERE (t.id = task_messages.task_id OR t.task_code = task_messages.task_code)
          AND (
            t.client_id = (select auth.uid())
            OR t.worker_id = (select auth.uid())
            OR (t.worker_id IS NULL AND t.status IN ('open', 'in_progress'))
          )
      )
    )
  );

CREATE POLICY "Peserta tugas dapat memperbarui status baca pesan"
  ON public.task_messages FOR UPDATE TO authenticated
  USING (
    client_id = (select auth.uid())
    OR worker_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE (t.id = task_messages.task_id OR t.task_code = task_messages.task_code)
        AND (t.client_id = (select auth.uid()) OR t.worker_id = (select auth.uid()))
    )
  )
  WITH CHECK (
    client_id = (select auth.uid())
    OR worker_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE (t.id = task_messages.task_id OR t.task_code = task_messages.task_code)
        AND (t.client_id = (select auth.uid()) OR t.worker_id = (select auth.uid()))
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.task_messages;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
