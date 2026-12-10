-- Contact-gap SMS sequence: rotating 12 scripts on Client Contact checkpoints
-- (default cadence 28 days; settings key sms_contact_gap; min case age 65 days).

begin;

create table if not exists public.sms_contact_gap_scripts (
  step smallint primary key check (step between 1 and 12),
  enabled boolean not null default true,
  message_en text not null,
  message_es text not null,
  youtube_url_en text,
  youtube_url_es text,
  updated_at timestamptz not null default now()
);

comment on table public.sms_contact_gap_scripts is
  'Rotating EN/ES SMS bodies for the Client Contact days-without-contact sequence (wraps after 12).';

create table if not exists public.sms_contact_gap_state (
  case_id text not null,
  phone text not null,
  next_step smallint not null default 1 check (next_step between 1 and 12),
  gap_anchor_interaction_at timestamptz,
  sent_checkpoint integer not null default 0 check (sent_checkpoint >= 0),
  pending_approval_id uuid references public.sms_pending_approvals(id) on delete set null,
  pending_checkpoint integer,
  updated_at timestamptz not null default now(),
  primary key (case_id, phone)
);

comment on table public.sms_contact_gap_state is
  'Per-case/phone playlist cursor for contact-gap SMS. next_step persists across contact resets; checkpoints reset with lastInteraction.';

alter table public.sms_pending_approvals
  add column if not exists contact_gap_step smallint,
  add column if not exists contact_gap_of smallint,
  add column if not exists contact_gap_checkpoint integer;

comment on column public.sms_pending_approvals.contact_gap_step is
  '1-based index in the contact-gap playlist when this approval was queued.';
comment on column public.sms_pending_approvals.contact_gap_of is
  'Playlist length (12) for Slack “N of 12” labeling.';
comment on column public.sms_pending_approvals.contact_gap_checkpoint is
  'Days-without-contact checkpoint (28, 56, 84, … by default) that triggered this approval.';

-- Placeholder copy — replace via SQL or a future settings UI before enabling in production.
insert into public.sms_contact_gap_scripts (step, message_en, message_es, youtube_url_en, youtube_url_es)
values
  (1,
   'Hi {{clientName}}, it''s Ramos | James. We''ve been trying to reach you about your case (#{{caseNumber}}). Please reply or use this link so we can help: ',
   'Hola {{clientName}}, somos Ramos | James. Hemos tratado de comunicarnos sobre su caso (#{{caseNumber}}). Responda o use este enlace para que podamos ayudarle: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (2,
   'Hi {{clientName}}, checking in again from Ramos | James on case #{{caseNumber}}. A quick reply helps us keep things moving: ',
   'Hola {{clientName}}, le escribimos de nuevo de Ramos | James sobre el caso #{{caseNumber}}. Una respuesta rápida nos ayuda a avanzar: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (3,
   '{{clientName}}, Ramos | James here — we still need to connect about case #{{caseNumber}}. Tap the link or text us back: ',
   '{{clientName}}, somos Ramos | James — aún necesitamos hablar sobre el caso #{{caseNumber}}. Toque el enlace o contésteneos: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (4,
   'Following up on your case (#{{caseNumber}}), {{clientName}}. Please open this link when you can: ',
   'Dando seguimiento a su caso (#{{caseNumber}}), {{clientName}}. Abra este enlace cuando pueda: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (5,
   '{{clientName}}, we want to make sure you''re supported on case #{{caseNumber}}. Reply or use: ',
   '{{clientName}}, queremos asegurarnos de apoyarle en el caso #{{caseNumber}}. Responda o use: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (6,
   'Ramos | James — case #{{caseNumber}}. {{clientName}}, please reconnect with us here: ',
   'Ramos | James — caso #{{caseNumber}}. {{clientName}}, vuelva a conectar con nosotros aquí: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (7,
   'Hi {{clientName}}, another check-in on case #{{caseNumber}}. We''re here when you''re ready: ',
   'Hola {{clientName}}, otro seguimiento del caso #{{caseNumber}}. Estamos aquí cuando pueda: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (8,
   '{{clientName}}, please don''t hesitate to reach out about case #{{caseNumber}}: ',
   '{{clientName}}, no dude en comunicarse sobre el caso #{{caseNumber}}: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (9,
   'Case #{{caseNumber}} — {{clientName}}, a short update from you helps us help you: ',
   'Caso #{{caseNumber}} — {{clientName}}, una breve actualización de su parte nos ayuda a ayudarle: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (10,
   'Hi {{clientName}}, Ramos | James still needs to hear from you on case #{{caseNumber}}: ',
   'Hola {{clientName}}, Ramos | James aún necesita saber de usted sobre el caso #{{caseNumber}}: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (11,
   '{{clientName}}, circling back on case #{{caseNumber}}. Link to reconnect: ',
   '{{clientName}}, volviendo al caso #{{caseNumber}}. Enlace para reconectar: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es'),
  (12,
   'Final rotating check-in for now, {{clientName}} (case #{{caseNumber}}). Please reply or open: ',
   'Último mensaje de este ciclo por ahora, {{clientName}} (caso #{{caseNumber}}). Responda o abra: ',
   'https://casepath.ramosjames.com/contact?lang=en',
   'https://casepath.ramosjames.com/contact?lang=es')
on conflict (step) do nothing;

commit;
