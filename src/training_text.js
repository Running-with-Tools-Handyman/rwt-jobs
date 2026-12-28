// Words on the safety training pages, in English and Spanish. The lessons and tests themselves live in the
// database (title_es, lesson_es, question_es…); this file is only the buttons, labels and notes around them.
export const OFFICE_PHONE = '(314) 941-4573';
export const OFFICE_TEL = 'tel:+13149414573';

const en = {
  state: { overdue: 'overdue', expired: 'expired', 'due soon': 'due soon', assigned: 'assigned', current: 'current' },
  mine: 'My safety trainings', all: 'Safety trainings', none: 'Nothing assigned to you yet.', loading: 'Loading…',
  todo: (n) => `${n} to do.`,
  how: 'Open each one, read the lesson, watch every video, then take the test. The test unlocks after the videos.',
  done: (d) => `Done ${d}`, nextDue: (d) => ` · next due ${d}`, due: (d) => `Due ${d}`, best: (n) => ` · best test score ${n}%`,
  waiting: ' · test passed, waiting for hands-on sign-off',
  take: 'Take the test', retake: 'Retake the test', firstVideos: 'Watch every video first',
  locked: (n) => `Locked until you watch ${n === 1 ? 'the last video' : `all ${n} videos`}.`,
  noTest: 'No online test for this one. Your supervisor signs it off.',
  record: 'See my record',
  noSpanish: '',
  // videos
  reqVideos: 'Required videos',
  watchAll: (n, left) => `Watch all ${n} to unlock the test. ${left} to go. Skipping ahead doesn't count, and you can stop and come back later.`,
  allWatched: 'All videos watched.', watched: 'Watched', excused: 'Excused', watch: 'Watch', hide: 'Hide', keep: (p) => `Keep watching (${p}%)`,
  wontPlay: "Won't play in the app. The office has been told.", closeVideo: 'Close video', moreVideos: '',
  osha: 'OSHA videos', reading: 'Official reading',
  // questions to the trainer
  askTitle: 'Something not clear? Ask us.',
  askNote: 'Ask before you take the test. A trainer in the office answers here. For an answer right away, call',
  askLabel: 'Your question', askSend: 'Send question', asked: 'You asked', answered: (n) => `Answer from ${n || 'the office'}`, noAnswer: 'Waiting for an answer.',
  // test
  loadingTest: 'Loading test…', test: 'Test', rules: (n, p) => `${n} questions. Pass at ${p}%. If you don't pass, you can retake it an hour later.`,
  ack: 'I read this lesson in a language I understand, and I had the chance to ask questions.',
  needAll: 'Answer every question first.', needAck: 'Check the box above the button first.', submit: 'Submit answers', grading: 'Grading…', cancel: 'Cancel',
  passed: 'Passed', notPassed: 'Not passed yet', of: 'of',
  handsOn: 'Your supervisor still needs to check you hands-on before this training counts as done.',
  retry: (p, t) => `You need ${p}% to pass. Review the lesson, then try again${t ? ` after ${t}` : ''}.`,
  review: 'Review', missed: 'Questions you missed', answer: 'Answer:', ok: 'Done',
};
const es = {
  state: { overdue: 'atrasada', expired: 'vencida', 'due soon': 'vence pronto', assigned: 'asignada', current: 'al día' },
  mine: 'Mis capacitaciones de seguridad', all: 'Capacitaciones de seguridad', none: 'Todavía no tiene nada asignado.', loading: 'Cargando…',
  todo: (n) => `${n} por hacer.`,
  how: 'Abra cada una, lea la lección, vea todos los videos y luego tome el examen. El examen se abre después de los videos.',
  done: (d) => `Terminada el ${d}`, nextDue: (d) => ` · se repite el ${d}`, due: (d) => `Fecha límite: ${d}`, best: (n) => ` · mejor calificación: ${n}%`,
  waiting: ' · examen aprobado, falta la revisión práctica',
  take: 'Tomar el examen', retake: 'Repetir el examen', firstVideos: 'Primero vea todos los videos',
  locked: (n) => `Cerrado hasta que vea ${n === 1 ? 'el último video' : `los ${n} videos`}.`,
  noTest: 'Esta no tiene examen en línea. Su supervisor la aprueba.',
  record: 'Ver mi registro',
  noSpanish: 'Esta lección todavía no está en español. Llame a la oficina si algo no queda claro:',
  reqVideos: 'Videos obligatorios',
  watchAll: (n, left) => `Vea ${n === 1 ? 'el video' : `los ${n} videos`} para abrir el examen. ${left === 1 ? 'Falta 1' : `Faltan ${left}`}. Adelantar el video no cuenta. Puede parar y seguir después.`,
  allWatched: 'Ya vio todos los videos.', watched: 'Visto', excused: 'Dispensado', watch: 'Ver', hide: 'Ocultar', keep: (p) => `Seguir viendo (${p}%)`,
  wontPlay: 'No se puede ver en la aplicación. La oficina ya lo sabe.', closeVideo: 'Cerrar video',
  moreVideos: 'Estos videos oficiales solo existen en inglés. No son obligatorios: la lección en español cubre lo mismo.',
  osha: 'Videos de OSHA', reading: 'Lectura oficial (en inglés)',
  askTitle: '¿Algo no quedó claro? Pregunte.',
  askNote: 'Pregunte antes de tomar el examen. Un capacitador de la oficina le contesta aquí. Para una respuesta inmediata, llame al',
  askLabel: 'Su pregunta', askSend: 'Enviar pregunta', asked: 'Usted preguntó', answered: (n) => `Respuesta de ${n || 'la oficina'}`, noAnswer: 'Esperando respuesta.',
  loadingTest: 'Cargando el examen…', test: 'Examen', rules: (n, p) => `${n} preguntas. Se aprueba con ${p}%. Si no aprueba, puede repetirlo una hora después.`,
  ack: 'Leí esta lección en un idioma que entiendo y tuve la oportunidad de hacer preguntas.',
  needAll: 'Primero conteste todas las preguntas.', needAck: 'Primero marque la casilla que está arriba del botón.', submit: 'Enviar respuestas', grading: 'Calificando…', cancel: 'Cancelar',
  passed: 'Aprobado', notPassed: 'Todavía no aprueba', of: 'de',
  handsOn: 'Su supervisor todavía tiene que revisarlo en la práctica para que esta capacitación cuente como terminada.',
  retry: (p, t) => `Necesita ${p}% para aprobar. Repase la lección y vuelva a intentar${t ? ` después de las ${t}` : ''}.`,
  review: 'Repaso', missed: 'Preguntas que falló', answer: 'Respuesta:', ok: 'Listo',
};
export const words = (lang) => (lang === 'es' ? es : en);
export const dateIn = (lang, d) => (d ? new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(lang === 'es' ? 'es-US' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '');
