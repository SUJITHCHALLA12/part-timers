import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialShiftPayTiming, shiftPayTimingPatch } from './jobEdit.js';

test('prefills stored shift and pay timing', () => {
  assert.deepEqual(
    initialShiftPayTiming({
      shift_start_time: '17:00', shift_end_time: '21:00', pay_timing: 'daily',
    }),
    { shift_start_time: '17:00', shift_end_time: '21:00', pay_timing: 'daily' },
  );
});

test('legacy nulls prefill blank, unknown pay timing is dropped', () => {
  assert.deepEqual(
    initialShiftPayTiming({
      shift_start_time: null, shift_end_time: null, pay_timing: null,
    }),
    { shift_start_time: '', shift_end_time: '', pay_timing: '' },
  );
  assert.equal(initialShiftPayTiming({ pay_timing: 'later' }).pay_timing, '');
  assert.deepEqual(initialShiftPayTiming(null), {
    shift_start_time: '', shift_end_time: '', pay_timing: '',
  });
});

test('all blank omits the fields so stored values stay untouched', () => {
  assert.deepEqual(
    shiftPayTimingPatch({ shift_start_time: '', shift_end_time: '', pay_timing: '' }),
    { patch: {} },
  );
});

test('complete fields are sent, night shift included', () => {
  assert.deepEqual(
    shiftPayTimingPatch({
      shift_start_time: '22:00', shift_end_time: '06:00', pay_timing: 'end_of_shift',
    }),
    {
      patch: {
        shift_start_time: '22:00', shift_end_time: '06:00',
        pay_timing: 'end_of_shift',
      },
    },
  );
});

test('partial or invalid fields fail like the post form', () => {
  const missing = 'Add the shift start and end time.';
  assert.equal(shiftPayTimingPatch({
    shift_start_time: '09:00', shift_end_time: '', pay_timing: 'daily',
  }).error, missing);
  assert.equal(shiftPayTimingPatch({
    shift_start_time: '', shift_end_time: '', pay_timing: 'daily',
  }).error, missing);
  assert.equal(shiftPayTimingPatch({
    shift_start_time: '9am', shift_end_time: '17:00', pay_timing: 'daily',
  }).error, missing);
  assert.match(shiftPayTimingPatch({
    shift_start_time: '09:00', shift_end_time: '09:00', pay_timing: 'daily',
  }).error, /must differ/);
  assert.equal(shiftPayTimingPatch({
    shift_start_time: '09:00', shift_end_time: '17:00', pay_timing: '',
  }).error, 'Pick when the worker is paid.');
  assert.equal(shiftPayTimingPatch({
    shift_start_time: '09:00', shift_end_time: '17:00', pay_timing: 'later',
  }).error, 'Pick when the worker is paid.');
});
