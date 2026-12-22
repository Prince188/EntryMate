import React, { useEffect, useState } from 'react';
import client, { apiErrorMessage } from '../api/client';
import { useSocketEvent } from '../context/SocketContext';
import { Badge, Button, Modal, Spinner } from './ui';
import { fmtDate, fmtDateTime, formatIdProof, formatAccompanying } from '../utils/format';
import { ChevronDown } from 'lucide-react';
import './link-details-motion.css';

export default function LinkDetailsModal({ id, onClose }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(null);
  useEffect(() => {
    let active = true;
    setResult(null); setError('');
    client.get('/registration-links/' + id + '/submissions', { params: { page, limit: 10 } })
      .then(({ data }) => { if (active) setResult(data); })
      .catch((e) => { if (active) setError(apiErrorMessage(e, 'Could not load link details.')); });
    return () => { active = false; };
  }, [id, page, attempt]);
  useSocketEvent(['registration_link:updated', 'visitor:updated'], () => setAttempt((n) => n + 1));
  const link = result?.data.link;
  const status = link?.status === 'active' && new Date(link.expiresAt) <= new Date() ? 'expired'
    : link?.status === 'active' && link.submissionCount >= link.maxSubmissions ? 'exhausted' : link?.status;
  return <Modal open onClose={onClose} title="Registration link details" wide>
    {error ? <div role="alert"><p className="text-sm text-red-700">{error}</p>
      <Button variant="secondary" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>Retry</Button></div> :
      !result ? <Spinner label="Loading link details…" /> : <>
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{link.linkName || 'Visitor registration'}</h3>
            <Badge status={status} />
          </div>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            {[
              ['Approver', link.assignedApprover?.fullName],
              ['Created by', link.createdBy?.fullName],
              ['Created', fmtDateTime(link.createdAt)],
              ['Expires', fmtDate(link.expiresAt)],
              ['Office', link.locationId?.locationName],
              ['Default gate', link.gateId?.gateName || 'Auto (primary gate)'],
              ['Submissions', link.submissionCount + ' / ' + link.maxSubmissions],
            ].map(([label, value]) => <div key={label}><dt className="text-xs text-zinc-500">{label}</dt><dd className="font-medium">{value || '—'}</dd></div>)}
          </dl>
        </div>
        <h3 className="mt-5 text-base font-semibold">Form submissions ({result.meta.total})</h3>
        {!result.data.submissions.length ? <p className="mt-3 text-sm text-zinc-600">No one has submitted this form yet.</p> :
          <div className="mt-3 space-y-2">
            {result.data.submissions.map((s) => <div key={s._id} className="submission-accordion">
              <button type="button" className="submission-toggle"
                aria-expanded={expanded === s._id} aria-controls={'submission-' + s._id}
                onClick={() => setExpanded((id) => id === s._id ? null : s._id)}>
                <span className="inline-flex flex-1 flex-wrap items-center justify-between gap-2">
                  <span><b className="block text-sm">{s.visitorId?.fullName || 'Visitor'}</b>
                    <small className="block text-zinc-500">{s.referenceId} · Submitted {fmtDateTime(s.createdAt)}</small></span>
                  <Badge status={s.approvalStatus} />
                </span>
                <ChevronDown size={18} className="submission-chevron" aria-hidden="true" />
              </button>
              <div id={'submission-' + s._id} className="submission-expand" data-open={expanded === s._id}
                aria-hidden={expanded !== s._id}>
              <div className="submission-expand-inner">
              <dl className="submission-fields grid gap-3 border-t border-zinc-200 pt-3 text-sm sm:grid-cols-2">
                {[
                  ['Phone', s.visitorId?.phone], ['Email', s.visitorId?.email],
                  ['Organization', s.visitorId?.organization], ['Vehicle', s.visitorId?.vehicleNumber],
                  ['Host', s.hostUserId?.fullName], ['Department', s.department],
                  ['Office', s.locationId?.locationName], ['Gate', s.gateId?.gateName],
                  ['Visit date', fmtDate(s.visitDate)], ['Expected arrival', s.expectedArrival],
                  ['Expected departure', s.expectedDeparture],
                  ['Accompanying guests', formatAccompanying(s.accompanyingCount, s.accompanyingNames)],
                  ['ID proof check', formatIdProof(s.idProofType, s.idProofLast4)],
                  ['Items carried', s.assetsCarried],
                  ['Policy accepted', s.policyAccepted ? `Yes (${fmtDateTime(s.policyAcceptedAt)})` : 'No'],
                  ['Purpose', s.purpose],
                  ['Notes', s.notes], ['Rejection reason', s.rejectionReason],
                ].map(([label, value]) => <div key={label}><dt className="text-xs text-zinc-500">{label}</dt><dd className="break-words">{value || '—'}</dd></div>)}
              </dl>
              </div>
              </div>
            </div>)}
          </div>}
        {result.meta.totalPages > 1 && <div className="mt-4 flex items-center justify-between gap-2 text-sm">
          <span>Page {page} of {result.meta.totalPages}</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="secondary" disabled={page >= result.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>}
      </>}
  </Modal>;
}
