import React, { useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { validJobDate } from '../job-dates';
import type { Job } from '../jobs.types';
import { errorText, iso } from '../jobs.utils';
import { jobFormChanged, jobFormValues } from '../job-form';

export function useJobForm({
  record,
  mode,
  permissions,
  onAccessError,
  onSaved,
}: {
  record: Job | null;
  mode: string;
  permissions: string[];
  onAccessError: (error: Error) => void;
  onSaved: (job: Job) => void;
}) {
  const [values, setValues] = useState(() => jobFormValues(record));
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  // Every reason, in order, for the banner (a field can have more than one).
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const monthlyScheduled = record?.hireType === 'monthly' && record.state === 'scheduled';
  const canSchedule = permissions.includes('jobs.schedule');
  const planLocked = monthlyScheduled || (record?.state === 'scheduled' && !canSchedule);
  const hasChanges = mode !== 'edit' || jobFormChanged(record, values);
  const original = jobFormValues(record);
  const plannedTime = (key: 'plannedStart' | 'plannedEnd') =>
    record && (planLocked || values[key] === original[key]) ? record[key] : iso(values[key]);
  const booking =
    mode === 'schedule' || record?.state === 'scheduled' || (mode === 'create' && canSchedule);
  const formId = React.useId();
  const form = React.useRef<HTMLFormElement>(null);
  const alert = React.useRef<HTMLDivElement>(null);
  const field = <Key extends keyof typeof values>(key: Key, value: (typeof values)[Key]) => {
    setValues((d) => ({ ...d, [key]: value }));
    setErrors((old) => {
      const next = { ...old };
      delete next[key];
      return next;
    });
    if (
      error === 'Please correct the highlighted fields.' &&
      Object.keys(errors).every((k) => k === key)
    )
      setError('');
  };

  const fieldProps = (key: string) => ({
    id: formId + key,
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? formId + key + '-error' : undefined,
  });

  const issue = (key: string) =>
    errors[key] ? (
      <span className="field-error" id={formId + key + '-error'}>
        {errors[key]}
      </span>
    ) : null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !hasChanges) return;
    const draft = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'draft';
    const schedule = booking && !draft;
    const next: Record<string, string> = {};
    if (mode === 'cancel') {
      if (!values.reason.trim()) next.reason = 'Cancellation reason is required.';
    } else {
      if (mode !== 'schedule') {
        if (!values.customerName.trim()) next.customerName = 'Customer name is required.';
        if (!values.title.trim()) next.title = 'Job title is required.';
        if (!values.site.trim()) next.site = 'Site / location is required.';
      }
      for (const [key, label] of [
        ['plannedStart', 'Start date and time'],
        ['plannedEnd', 'End date and time'],
      ] as const) {
        if (schedule && !values[key]) next[key] = label + ' is required.';
        else if (values[key] && !validJobDate(values[key], true))
          next[key] = 'Enter a valid date and time (dd/mm/yyyy HH:mm).';
      }
      if (
        validJobDate(values.plannedStart, true) &&
        validJobDate(values.plannedEnd, true) &&
        values.plannedEnd <= values.plannedStart
      )
        next.plannedEnd = 'End date and time must be after start date and time.';
      if (schedule) {
        if (!values.workerIds.length && !values.workerOthers)
          next.workerIds = 'Select at least one worker or Others.';
        if (!values.vehicleIds.length && !values.vehicleOthers)
          next.vehicleIds = 'Select at least one vehicle or Others.';
      }
      if (values.workerIds.length > 30) next.workerIds = 'Select no more than 30 workers.';
      if (values.vehicleIds.length > 30) next.vehicleIds = 'Select no more than 30 vehicles.';
    }
    setErrors(next);
    setProblems(Object.values(next));
    setError('');
    setConflict(false);
    if (Object.keys(next).length) {
      setError('Please correct the highlighted fields.');
      requestAnimationFrame(() => {
        const namedField = document.getElementById(formId + Object.keys(next)[0]);
        (
          namedField ||
          form.current?.querySelector<HTMLElement>(
            '[aria-invalid="true"] input, input[aria-invalid="true"], textarea[aria-invalid="true"]',
          )
        )?.focus();
      });
      return;
    }
    setBusy(true);
    try {
      const body =
        mode === 'cancel'
          ? { version: record!.version, reason: values.reason }
          : mode === 'schedule'
            ? {
                version: record!.version,
                plannedStart: plannedTime('plannedStart'),
                plannedEnd: plannedTime('plannedEnd'),
                workerIds: values.workerIds,
                vehicleIds: values.vehicleIds,
                workerOthers: values.workerOthers,
                workerOtherDetails: values.workerOtherDetails,
                vehicleOthers: values.vehicleOthers,
                vehicleOtherDetails: values.vehicleOtherDetails,
              }
            : {
                hireType: values.hireType,
                title: values.title,
                customerName: values.customerName,
                customerContact: values.customerContact,
                site: values.site,
                notes: values.notes,
                plannedStart: plannedTime('plannedStart'),
                plannedEnd: plannedTime('plannedEnd'),
                workerIds: values.workerIds,
                vehicleIds: values.vehicleIds,
                workerOthers: values.workerOthers,
                workerOtherDetails: values.workerOtherDetails,
                vehicleOthers: values.vehicleOthers,
                vehicleOtherDetails: values.vehicleOtherDetails,
                ...(record
                  ? { version: record.version }
                  : { state: schedule ? 'scheduled' : 'draft' }),
              };
      onSaved(
        await api<Job>(
          mode === 'create' ? '/jobs' : `/jobs/${record!.id}${mode === 'edit' ? '' : '/' + mode}`,
          mode === 'edit' ? 'PUT' : 'POST',
          body,
        ),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : errorText(e));
      setProblems(e instanceof ApiError ? e.fields.map((f) => f.message) : []);
      if (e instanceof ApiError) {
        const byField: Record<string, string> = {};
        for (const f of e.fields)
          byField[f.field] = byField[f.field] ? byField[f.field] + ' ' + f.message : f.message;
        setErrors(byField);
        // Only a stale-version clash (no field reasons) needs reloading the job.
        setConflict(e.status === 409 && !e.fields.length);
        if ([401, 403].includes(e.status)) onAccessError(e);
      }
      requestAnimationFrame(() => alert.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  function reset(next: Job | null) {
    setValues(jobFormValues(next));
    setError('');
    setErrors({});
    setProblems([]);
    setConflict(false);
  }
  return {
    values,
    field,
    fieldProps,
    issue,
    errors,
    problems,
    error,
    conflict,
    busy,
    hasChanges,
    formId,
    form,
    alert,
    booking,
    canSchedule,
    monthlyScheduled,
    planLocked,
    submit,
    reset,
  };
}

export type JobFormController = ReturnType<typeof useJobForm>;
