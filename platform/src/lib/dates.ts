/** Today in Malaysia as YYYY-MM-DD, the platform's calendar for "has this date passed". */
export const todayMy = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(now);

/** True for a YYYY-MM-DD date before today. Empty means "no date" and is allowed. */
export const isPastDate = (date: string, now = new Date()) => date !== '' && date < todayMy(now);
