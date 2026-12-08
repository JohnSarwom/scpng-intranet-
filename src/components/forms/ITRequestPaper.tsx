import React from 'react';
import { format } from 'date-fns';
import { FormSubmission } from '@/types/forms';
import { ACCESS_LABELS, EQUIPMENT_LABELS, PRIORITY_LABELS, REQUEST_TYPE_LABELS } from '@/modules/it-request/config';
import type { ItRequester } from '@/modules/it-request/fields';

interface ITRequestPaperProps {
  submission: FormSubmission;
  requester?: ItRequester;
}

const asText = (value: unknown) => (typeof value === 'string' ? value : '');
const asList = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const showDate = (value: unknown) => {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : format(date, 'd MMMM yyyy');
};

const Line: React.FC<{ label: string; value?: string; wide?: boolean }> = ({ label, value, wide }) => (
  <div className={wide ? 'col-span-2' : undefined}>
    <p className="font-bold">{label}</p>
    <p className="min-h-[1.25rem] border-b border-dotted border-black/40">{value || ' '}</p>
  </div>
);

/** Printable view of the request, filled live from the digital form. */
export const ITRequestPaper: React.FC<ITRequestPaperProps> = ({ submission, requester }) => {
  const data = (submission.data ?? {}) as Record<string, unknown>;
  const type = asText(data.requestAccessType);
  const equipment = asList(data.equipment);
  const access = asList(data.access);

  return (
    <div className="p-8 bg-white text-black font-sans text-sm">
      <div className="text-center mb-8">
        <h1 className="text-2xl font-bold">IT Equipment & Access Request Form</h1>
      </div>

      {requester && (
        <div className="border border-black p-4 mb-4">
          <h2 className="text-lg font-bold mb-2">Requested By</h2>
          <div className="grid grid-cols-2 gap-4">
            <Line label="Name:" value={requester.name} />
            <Line label="Email:" value={requester.email} />
            <Line label="Position:" value={requester.jobTitle} />
            <Line label="Unit / Division:" value={[requester.unit, requester.division].filter(Boolean).join(', ')} />
          </div>
        </div>
      )}

      <div className="border border-black p-4 mb-4">
        <h2 className="text-lg font-bold mb-2">Request Information</h2>
        <div className="grid grid-cols-2 gap-4">
          <Line label="Priority Level:" value={PRIORITY_LABELS[asText(data.priority)]} />
          <Line label="Request/Access Type:" value={REQUEST_TYPE_LABELS[type]} />
          {type === 'other' && <Line label="Other Specification:" value={asText(data.otherRequestType)} wide />}
        </div>
      </div>

      {type === 'equipment' && (
        <div className="border border-black p-4 mb-4">
          <h2 className="text-lg font-bold mb-2">Equipment Request</h2>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(EQUIPMENT_LABELS).map(([value, label]) => (
              <label key={value} className="flex items-center">
                <input type="checkbox" checked={equipment.includes(value)} readOnly className="mr-2" />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {equipment.includes('other') && (
            <div className="mt-4 grid grid-cols-2"><Line label="Other Specification:" value={asText(data.otherEquipment)} wide /></div>
          )}
        </div>
      )}

      {type === 'access' && (
        <div className="border border-black p-4 mb-4">
          <h2 className="text-lg font-bold mb-2">Access Request</h2>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(ACCESS_LABELS).map(([value, label]) => (
              <label key={value} className="flex items-center">
                <input type="checkbox" checked={access.includes(value)} readOnly className="mr-2" />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {access.includes('other') && (
            <div className="mt-4 grid grid-cols-2"><Line label="Other Specification:" value={asText(data.otherAccess)} wide /></div>
          )}
        </div>
      )}

      <div className="border border-black p-4 mb-4">
        <h2 className="text-lg font-bold mb-2">Request Details / Access Details</h2>
        <p className="whitespace-pre-wrap min-h-[3rem]">{asText(data.details)}</p>
      </div>

      {type === 'equipment' && (
        <div className="border border-black p-4 mb-4">
          <h2 className="text-lg font-bold mb-2">Duration of Use</h2>
          <div className="grid grid-cols-2 gap-4">
            <Line label="Intended Start Date:" value={showDate(data.startDate)} />
            <Line label="Intended Return Date:" value={showDate(data.returnDate)} />
            <Line label="Other Duration:" value={asText(data.duration)} wide />
          </div>
        </div>
      )}

      <div className="mt-8">
        <div className="grid grid-cols-2 gap-8">
          <div>
            <p className="mb-8">Signature: _________________________</p>
            <p>Date: _________________________</p>
          </div>
          <div className="border border-black p-4">
            <p className="font-bold text-center mb-4">For Office Use Only</p>
            <p className="mb-4">Received by: ____________________</p>
            <p>Action taken: ___________________</p>
          </div>
        </div>
      </div>
    </div>
  );
};
