export function auditOptions([view, ...args]) {
  if (!['usage', 'candidates', 'edit-recovery'].includes(view)) return;
  const days = args[0] && /^(?:[1-9]|1[0-4])$/.test(args[0]) ? Number(args.shift()) : 7;
  const opts = { view, days };
  while (args.length) {
    const [flag, value] = args.splice(0, 2);
    if (flag === '--sessions' && opts.sessions === undefined && value &&
        !value.startsWith('-') && !/\p{Cc}/u.test(value)) opts.sessions = value;
    else if (flag === '--cohort' && opts.cohort === undefined && ['imported', 'unlisted'].includes(value)) opts.cohort = value;
    else if (flag === '--end' && opts.end === undefined && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value ?? '')) {
      const end = new Date(value);
      if (!Number.isFinite(+end) || end.toISOString() !== value.replace('Z', '.000Z')) return;
      opts.end = end;
    } else return;
  }
  if (opts.sessions && opts.cohort || view === 'edit-recovery' && (opts.sessions || opts.cohort)) return;
  return opts;
}
