import {
  Users, DoorOpen, ShieldCheck, ClipboardList, Link2, CheckCircle2,
  FileText, CreditCard, Settings, UserRound,
} from 'lucide-react';

import { isHrOrManager } from '../utils/format';

export function companyDestinations(user, pending = 0) {
  const admin = user?.role === 'company_admin';
  const invite = admin || isHrOrManager(user?.role) || user?.canInviteVisitors !== false;
  return [
    {
      title: 'Visitor workspace',
      items: [
        ...(invite ? [
          { to: '/app/invitations/new', icon: UserRound, title: 'New invitation', description: 'Enter details for an upcoming visitor.', primary: true },
          { to: '/app/registration-links', icon: Link2, title: 'Registration links', description: 'Share a link for visitors to fill in their details.' },
        ] : []),
        { to: '/app/visitors', icon: Users, title: 'Visitors', description: 'Search visits and view their status.' },
        { to: '/app/approvals', icon: CheckCircle2, title: 'Approvals', description: 'Review pending visitor requests.', count: pending },
        { to: '/app/reports', icon: FileText, title: 'Reports', description: admin ? 'Explore and export visit reports.' : 'View and download your own visitor logs.' },
      ],
    },
    ...(admin ? [{
      title: 'Administration',
      items: [
        { to: '/app/gates', icon: DoorOpen, title: 'Gates', description: 'Manage office entrances.' },
        { to: '/app/employees', icon: Users, title: 'Employees', description: 'Manage staff and their workspace roles.' },
        { to: '/app/security', icon: ShieldCheck, title: 'Security team', description: 'View and manage guard assignments.' },
        { to: '/app/settings', icon: Settings, title: 'Office settings', description: 'Update company and office details.' },
        { to: '/app/subscription', icon: CreditCard, title: 'Subscription', description: 'View your plan and usage.' },
        { to: '/app/audit', icon: ClipboardList, title: 'Audit logs', description: 'Review recorded workspace activity.' },
      ],
    }] : []),
  ];
}
