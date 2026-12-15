import { getShortLang } from '../core/i18n.js';

export const GREETING_PERIODS = [
  { id: 'lateNight', startHour: 0, endHour: 5 },
  { id: 'dawn', startHour: 5, endHour: 8 },
  { id: 'morning', startHour: 8, endHour: 12 },
  { id: 'midday', startHour: 12, endHour: 16 },
  { id: 'sunset', startHour: 16, endHour: 20 },
  { id: 'evening', startHour: 20, endHour: 24 }
];

export const GREETING_BANK = {
  es: {
    dawn: {
      plain: [
        'Madrugando con calma',
        'Primeras luces, mente despejada',
        'Café listo y horizonte en paz',
        'Arrancando antes que el resto',
        'El mundo aún duerme; buen momento para crear',
        'Qué buen amanecer para empezar'
      ],
      named: [
        'Madrugando con calma, {name}',
        'Primeras luces y buena energía, {name}',
        'Café listo para empezar, {name}',
        'Arrancando temprano, {name}',
        'El mundo aún duerme, {name} — buena hora para crear',
        'Qué buen amanecer para empezar, {name}'
      ]
    },
    morning: {
      plain: [
        'Buenos días, mente en calma',
        '¿Qué vamos a construir esta mañana?',
        'Mañana fresca para buenas ideas',
        'Un paso a la vez esta mañana',
        'Buenos días, que fluya el enfoque',
        'Energía serena para hoy'
      ],
      named: [
        'Buenos días, {name}',
        '¿Qué vamos a construir hoy, {name}?',
        'Mañana fresca para buenas ideas, {name}',
        'Un paso a la vez, {name}',
        'Que fluya el enfoque esta mañana, {name}',
        'Buen día para crear, {name}'
      ]
    },
    midday: {
      plain: [
        'Buenas tardes, buen ritmo hoy',
        'Mitad del día, respiración profunda',
        '¿Cómo va ese enfoque de mediodía?',
        'Pausa breve, ideas claras',
        'La tarde apenas comienza',
        'Sosteniendo el pulso del día'
      ],
      named: [
        'Buenas tardes, {name}',
        'Mitad del día y buen ritmo, {name}',
        '¿Cómo va ese enfoque, {name}?',
        'Pausa breve y seguimos, {name}',
        'La tarde es tuya, {name}',
        'Mente serena para esta tarde, {name}'
      ]
    },
    sunset: {
      plain: [
        'Hora dorada para cerrar pendientes',
        'El atardecer trae buena inspiración',
        'Recta final de la tarde, sin prisas',
        'Luces cálidas, mente enfocada',
        'Buen atardecer para un último impulso',
        'Despidiendo la tarde con calma'
      ],
      named: [
        'Hora dorada para cerrar pendientes, {name}',
        'Qué buen atardecer para crear, {name}',
        'Recta final sin prisas, {name}',
        'Luces cálidas y mente clara, {name}',
        'Un último impulso sereno, {name}',
        'Despidiendo la tarde con calma, {name}'
      ]
    },
    evening: {
      plain: [
        'Buenas noches, noctámbulo',
        'La noche es el mejor estudio silencioso',
        'Calma nocturna para pensar mejor',
        '¿Una última idea antes de desconectar?',
        'Buenas noches, que la quietud inspire',
        'Bajo el cielo nocturno, sin distracciones'
      ],
      named: [
        'Buenas noches, {name} — modo noctámbulo',
        'La noche es tranquila para crear, {name}',
        'Calma nocturna para pensar mejor, {name}',
        '¿Una última idea hoy, {name}?',
        'Buenas noches, {name}',
        'Silencio nocturno y buen enfoque, {name}'
      ]
    },
    lateNight: {
      plain: [
        'Buenas noches, noctámbulo',
        'Club de la madrugada en sesión',
        'Las mejores ideas llegan tras la medianoche',
        'Despierto con las estrellas',
        'Silencio total — solo tú y tus ideas',
        'Madrugada serena; recuerda descansar también'
      ],
      named: [
        'Buenas noches, noctámbulo {name}',
        'Club de la madrugada contigo, {name}',
        '¿Inspiración de medianoche, {name}?',
        'Despierto con las estrellas, {name}',
        'Silencio total para crear, {name}',
        'Madrugada serena, {name} — cuida tu descanso'
      ]
    }
  },
  en: {
    dawn: {
      plain: [
        'Quiet dawn, clear mind',
        'Early riser — the calmest hour of the day',
        'Fresh coffee, fresh canvas',
        'First light, steady focus',
        'Ahead of the sunrise',
        'A peaceful start to the day'
      ],
      named: [
        'Quiet dawn, clear mind, {name}',
        'Early start today, {name}',
        'Fresh coffee, fresh canvas, {name}',
        'First light and steady focus, {name}',
        'Good morning, early bird {name}',
        'A peaceful start to your day, {name}'
      ]
    },
    morning: {
      plain: [
        'Good morning — ready when you are',
        'What are we building this morning?',
        'Fresh morning, clear priorities',
        'One calm step at a time',
        'Good morning, let focus flow',
        'Bright morning for sharp ideas'
      ],
      named: [
        'Good morning, {name}',
        'What are we building today, {name}?',
        'Fresh morning for good ideas, {name}',
        'One calm step at a time, {name}',
        'Let focus flow this morning, {name}',
        'Good to see you this morning, {name}'
      ]
    },
    midday: {
      plain: [
        'Good afternoon — steady rhythm',
        'Midday reset, clear thoughts',
        'How is the flow going today?',
        'Deep breath, second wind',
        'Cruising through the afternoon',
        'Calm pace, strong momentum'
      ],
      named: [
        'Good afternoon, {name}',
        'Midday reset — great pace, {name}',
        'How is the flow going, {name}?',
        'Second wind for the afternoon, {name}',
        'Calm pace, clear mind, {name}',
        'Glad you are here this afternoon, {name}'
      ]
    },
    sunset: {
      plain: [
        'Golden hour — unhurried focus',
        'Warm twilight, calm momentum',
        'Winding down or one last spark?',
        'Dusk light, clear thoughts',
        'A gentle close to the afternoon',
        'Sunset glow, steady pace'
      ],
      named: [
        'Golden hour focus, {name}',
        'Warm twilight, clear mind, {name}',
        'One last calm spark today, {name}',
        'Unhurried evening ahead, {name}',
        'Good evening, {name} — golden hour',
        'Winding down smoothly, {name}'
      ]
    },
    evening: {
      plain: [
        'Good evening, night owl',
        'Quiet night, sharpest thoughts',
        'After-hours calm, zero distractions',
        'One more idea before calling it a night?',
        'Good evening — peaceful skies ahead',
        'The quietest hours make the best studio'
      ],
      named: [
        'Good evening, night owl {name}',
        'Quiet night for clear thinking, {name}',
        'After-hours focus, {name}',
        'One more spark tonight, {name}?',
        'Good evening, {name}',
        'Peaceful night ahead, {name}'
      ]
    },
    lateNight: {
      plain: [
        'Burning the midnight oil, night owl?',
        'Late-night studio is officially open',
        'The best ideas arrive after midnight',
        'Awake with the stars',
        'Pure midnight quiet — just you and your ideas',
        'Still up? Stay cozy and pace yourself'
      ],
      named: [
        'Burning the midnight oil, {name}?',
        'Late-night club is open, {name}',
        'Midnight inspiration striking, {name}?',
        'Awake with the stars, {name}',
        'Pure quiet to create, {name}',
        'Still going strong, {name} — remember to rest too'
      ]
    }
  }
};

export function getGreetingPeriod(hour) {
  const h = ((Math.floor(Number(hour)) % 24) + 24) % 24;
  for (const period of GREETING_PERIODS) {
    if (h >= period.startHour && h < period.endHour) {
      return period;
    }
  }
  return GREETING_PERIODS[GREETING_PERIODS.length - 1];
}

export function getCreativeGreeting(options = {}) {
  const {
    date = new Date(),
    hour = date.getHours(),
    userName = '',
    lang = getShortLang()
  } = options;

  const normalizedLang = String(lang || 'es').toLowerCase().startsWith('en') ? 'en' : 'es';
  const period = getGreetingPeriod(hour);
  const bank = GREETING_BANK[normalizedLang][period.id];
  const cleanName = typeof userName === 'string' ? userName.trim() : '';
  const list = cleanName ? bank.named : bank.plain;

  const normalizedHour = ((Math.floor(Number(hour)) % 24) + 24) % 24;
  const hourInPeriod = normalizedHour - period.startHour;
  const dayOrdinal =
    date instanceof Date && Number.isFinite(date.getTime())
      ? date.getFullYear() * 366 + date.getMonth() * 31 + date.getDate()
      : 0;
  const idx = (((dayOrdinal * 3 + hourInPeriod) % list.length) + list.length) % list.length;

  const template = list[idx];
  return cleanName ? template.replace('{name}', cleanName) : template;
}
