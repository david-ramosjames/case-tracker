begin;

update public.sms_contact_gap_scripts
set message_en = 'Hi there! 👋 Just wanted to check in and see how you''re doing. If you have any questions or anything you''d like to share with us, feel free to reply here!

As a reminder, here''s Laura''s short video explaining why cases can sometimes seem quiet.',
    message_es = '¡Hola! 👋 Queríamos saber cómo está. Si tiene alguna pregunta o algo que quiera compartir con nosotros, ¡puede responder a este mensaje!

Como recordatorio, le compartimos nuevamente el breve video de Laura que explica por qué a veces puede haber períodos sin novedades en un caso.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 1;

update public.sms_contact_gap_scripts
set message_en = 'It''s been a little while since we''ve connected, so we wanted to check in! We hope you''re doing well and want to remind you that you can always reach out to our team.

We''re including Laura''s video again in case you''d like a quick refresher.',
    message_es = 'Ha pasado un tiempo desde la última vez que estuvimos en contacto, así que queríamos saludarle. Esperamos que esté bien y le recordamos que siempre puede comunicarse con nuestro equipo.

Le compartimos nuevamente el video de Laura por si desea volver a verlo.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 2;

update public.sms_contact_gap_scripts
set message_en = 'Hope you''re having a good week! We know waiting can sometimes be a frustrating part of the legal process. Please don''t hesitate to reach out if you have any questions.

Here''s a quick reminder from Laura about why there can be quieter periods during your case.',
    message_es = '¡Esperamos que esté teniendo una buena semana! Sabemos que la espera puede ser una parte frustrante del proceso legal. No dude en comunicarse con nosotros si tiene alguna pregunta.

Le dejamos nuevamente el video de Laura como recordatorio de por qué puede haber períodos sin novedades en su caso.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 3;

update public.sms_contact_gap_scripts
set message_en = 'A quick hello from your Ramos James Law team! 😊 Is there anything on your mind or anything you''d like to discuss with us?

We''ve included Laura''s video again below as a helpful reminder.',
    message_es = '¡Un saludo de su equipo de Ramos James Law! 😊 ¿Tiene alguna inquietud o algo que quisiera conversar con nosotros?

Le compartimos nuevamente el video de Laura como recordatorio.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 4;

update public.sms_contact_gap_scripts
set message_en = 'Just checking in! We hope all is well. Remember, you don''t have to wait for us to reach out if you have a question or something new to share.

Here''s Laura''s video again as a reminder of why there can be stretches of time between case updates.',
    message_es = '¡Queríamos saber cómo está! Esperamos que todo vaya bien. Recuerde que no tiene que esperar a que nos comuniquemos con usted si tiene alguna pregunta o algo nuevo que compartir.

Aquí está nuevamente el video de Laura como recordatorio de por qué puede pasar un tiempo entre las actualizaciones de un caso.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 5;

update public.sms_contact_gap_scripts
set message_en = 'Hello from Ramos James Law! We wanted to see how you''re doing and remind you that we''re just a text away.

We''re also resharing Laura''s short video in case you''d like to revisit it.',
    message_es = '¡Saludos de Ramos James Law! Queríamos saber cómo está y recordarle que puede comunicarse con nosotros por mensaje de texto.

También le compartimos nuevamente el breve video de Laura por si desea volver a verlo.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 6;

update public.sms_contact_gap_scripts
set message_en = 'Hi there! We know the legal process can feel long at times, and we wanted to take a moment to check in. How have you been doing?

As always, here''s Laura''s video as a reminder of what may be happening behind the scenes during quieter periods.',
    message_es = '¡Hola! Sabemos que el proceso legal puede parecer largo a veces y queríamos tomarnos un momento para saludarle. ¿Cómo ha estado?

Como siempre, le dejamos el video de Laura para recordar lo que puede estar ocurriendo en un caso durante los períodos sin novedades.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 7;

update public.sms_contact_gap_scripts
set message_en = 'Sending a quick hello your way! 👋 We hope you''re doing well. If there''s anything you''d like our team to know, we''d love to hear from you.

We''ve included Laura''s video again as a quick reminder of why cases can sometimes seem quiet.',
    message_es = '¡Le enviamos un saludo! 👋 Esperamos que esté bien. Si hay algo que quisiera compartir con nuestro equipo, nos gustaría saberlo.

Le compartimos nuevamente el video de Laura como recordatorio de por qué a veces puede haber períodos sin novedades en un caso.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 8;

update public.sms_contact_gap_scripts
set message_en = 'We wanted to check in and make sure you know you can always reach out to us. Whether it''s a question, a concern, or something new you''d like to share, feel free to reply right here.

Here''s a refresher from Laura on why there may be time between case updates.',
    message_es = 'Queríamos saber cómo está y recordarle que siempre puede comunicarse con nosotros. Si tiene alguna pregunta, inquietud o algo nuevo que compartir, puede responder directamente a este mensaje.

Le dejamos nuevamente el video de Laura para recordar por qué puede pasar un tiempo entre las actualizaciones de un caso.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 9;

update public.sms_contact_gap_scripts
set message_en = 'Hope all is well! Just a friendly check-in from your team at Ramos James Law. Please let us know if there''s anything you''d like to talk about.

We''re sharing Laura''s video again below as a helpful reminder.',
    message_es = '¡Esperamos que todo vaya bien! Su equipo de Ramos James Law quería saludarle. Por favor, avísenos si hay algo que quisiera conversar con nosotros.

Le compartimos nuevamente el video de Laura como recordatorio.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 10;

update public.sms_contact_gap_scripts
set message_en = 'We hope you''re taking care of yourself and doing well. 💗 We know that quieter periods during a case aren''t always easy, and we want you to feel comfortable reaching out whenever you have questions.

Here''s Laura''s video again as a reminder of why those quieter periods can happen.',
    message_es = 'Esperamos que esté bien y que se esté cuidando. 💗 Sabemos que los períodos sin novedades en un caso no siempre son fáciles y queremos que tenga la confianza de comunicarse con nosotros cuando tenga preguntas.

Le dejamos nuevamente el video de Laura como recordatorio de por qué pueden ocurrir esos períodos.',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 11;

update public.sms_contact_gap_scripts
set message_en = 'Just wanted to reach out and see how things are going with you! Remember, our team is here if you have questions or anything you''d like to discuss.

We''re including Laura''s video once again in case you need a refresher on why cases can sometimes seem quiet.

Feel free to text us anytime!',
    message_es = '¡Queríamos comunicarnos con usted para saber cómo le va! Recuerde que nuestro equipo está a su disposición si tiene preguntas o algo que quisiera conversar.

Le compartimos una vez más el video de Laura por si desea recordar por qué a veces puede haber períodos sin novedades en un caso.

¡Puede enviarnos un mensaje cuando lo necesite!',
    youtube_url_en = 'https://casepath.ramosjames.com/v/dead-time',
    youtube_url_es = 'https://casepath.ramosjames.com/v/dead-time?lang=es',
    enabled = true,
    updated_at = now()
where step = 12;

insert into public.case_tracker_settings (key, value, description)
values (
  'sms_contact_gap',
  jsonb_build_object(
    'enabled', true,
    'checkpoint_days', 28,
    'min_case_age_days', 65,
    'excluded_attorney_contact_ids', '[]'::jsonb
  ),
  'Client Contact gap SMS sequence: checkpoint days, min case age, attorney exclusions.'
)
on conflict (key) do update set
  value = excluded.value,
  description = excluded.description;

commit;
