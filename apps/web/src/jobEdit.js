// Shift / pay-timing handling for the edit-job form, mirroring the
// post-a-job form and the PATCH /api/v1/jobs/:jobId contract: the
// three fields are optional on edit, the shift bounds must be sent
// together, and there is no way to clear stored values back to null.
// Jobs posted before shift/pay-timing existed may have nulls; leaving
// all three blank omits them so the stored nulls stay untouched and a
// typo fix is never blocked, while filling in any one requires all
// three, exactly like a new post.

export const PAY_TIMINGS = [
  'end_of_shift', 'daily', 'weekly', 'monthly', 'on_completion',
];

const SHIFT_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Form values for a job's stored shift/pay-timing ('' when unset). */
export function initialShiftPayTiming(job) {
  const time = (value) => (value ? String(value).slice(0, 5) : '');
  return {
    shift_start_time: time(job?.shift_start_time),
    shift_end_time: time(job?.shift_end_time),
    pay_timing: PAY_TIMINGS.includes(job?.pay_timing) ? job.pay_timing : '',
  };
}

/**
 * Validate the edit form's shift/pay-timing fields.
 * Returns { patch } to merge into the PATCH body (empty when all
 * three are blank), or { error } with the post form's message.
 */
export function shiftPayTimingPatch(form) {
  const start = form.shift_start_time ?? '';
  const end = form.shift_end_time ?? '';
  const payTiming = form.pay_timing ?? '';
  if (!start && !end && !payTiming) return { patch: {} };
  if (!SHIFT_TIME.test(start) || !SHIFT_TIME.test(end)) {
    return { error: 'Add the shift start and end time.' };
  }
  if (start === end) {
    return {
      error: 'Shift end must differ from shift start. An end earlier than the start means the shift ends the next day.',
    };
  }
  if (!PAY_TIMINGS.includes(payTiming)) {
    return { error: 'Pick when the worker is paid.' };
  }
  return {
    patch: {
      shift_start_time: start, shift_end_time: end, pay_timing: payTiming,
    },
  };
}
